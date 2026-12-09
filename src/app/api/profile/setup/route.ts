import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users, savesKv } from "@/db/schema";
import { ensureOriginalUser } from "@/lib/server/ensureUser";
import { requireActiveDeviceSession } from "@/lib/server/checkSession";
import { upsertSave } from "@/lib/server/savesKv";
import { insertFeedEntry } from "@/lib/server/serverFeed";
import { reconcileV2EquippedSkills } from "@/lib/server/v2Skills";
import { type V2EquipmentId } from "@/adventure/data/v2/v2Equipment";
import { mintEquipInstance } from "@/adventure/data/v2/v2EquipMint";
import { PROFILE_STORAGE_KEY } from "@/lib/storage-keys";
import {
  isStoredAvatarId,
  isValidAvatarId,
  type Avatar,
} from "@/adventure/profile/avatars";
import { validateCharacterName } from "@/adventure/profile/characterNamePolicy";
import { attributeReferral, REFERRAL_COOKIE } from "@/lib/server/referrals";
import { recordCharacterMilestone } from "@/lib/server/characterMilestones";
import { requireCurrentUgcConsent } from "@/lib/server/ugcSafety";

// 트랜잭션 안에서 "이름 중복" 신호용 — Postgres 23505 또는 legacy hit 양쪽을 한곳에서 처리.
class TakenError extends Error {
  constructor() {
    super("taken");
  }
}

// POST /api/profile/setup
// 본문: { name: string, gender: Avatar }
//
// 멱등 + 원자성:
// 1) users.gameName 이 이미 박혀 있으면(권위 컬럼) 절대 덮어쓰지 않음.
//    savesKv 프로필이 비어있거나 name 이 어긋났으면 동기화(자가 치유)만 수행.
//    "다른 디바이스 첫 진입 시 모달이 잘못 떠서 다시 이름을 제출한" 경로 보호.
// 2) 신규(gameName NULL)면 중복 검사 후 users.gameName + savesKv 를 한 트랜잭션에서
//    함께 쓴다 — 한쪽만 성공한 partial state(부분 쓰기) 차단.
//
// 응답:
// 200 { ok: true, profile: { name, gender } } — 성공(신규) 또는 자가 치유. 클라가 이 값으로
//      React state 갱신해야 모달 사라짐 (사용자 입력이 아니라 권위 닉네임을 채택).
// 400 { error: "invalid", reason } — 유효성 실패
// 409 { error: "taken" } — 다른 유저가 이미 사용 중
export async function POST(req: Request) {
  let userId: string | null;
  try {
    userId = await ensureOriginalUser();
  } catch (e) {
    const err = e as { code?: string; name?: string; message?: string };
    console.error("[/api/profile/setup] ensureUser threw", {
      code: err.code,
      name: err.name,
      message: err.message,
    });
    return new Response("server error (auth)", { status: 500 });
  }
  if (!userId) return new Response("unauthorized", { status: 401 });
  const sessionFail = await requireActiveDeviceSession(userId, req);
  if (sessionFail) return sessionFail;
  const consentFailure = await requireCurrentUgcConsent(userId);
  if (consentFailure) return consentFailure;
  const uid = userId;
  const cookieStore = await cookies();
  const referralCode = cookieStore.get(REFERRAL_COOKIE)?.value;

  let body: { name?: unknown; gender?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "invalid" }, { status: 400 });
  }

  const nameCheck = validateCharacterName(body.name);
  if (!nameCheck.ok) {
    return Response.json(
      { error: "invalid", reason: nameCheck.reason },
      { status: 400 },
    );
  }
  const name = nameCheck.name;
  const gender = typeof body.gender === "string" ? body.gender : "";
  if (!isValidAvatarId(gender)) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  const submittedGender = gender as Avatar;

  try {
    const finalProfile = await db.transaction(async (tx) => {
      // 권위 컬럼(users.gameName)과 savesKv 프로필을 한 트랜잭션 안에서 조회.
      const userRows = await tx
        .select({ gameName: users.gameName })
        .from(users)
        .where(eq(users.id, uid))
        .limit(1);
      const existingGameName = userRows[0]?.gameName ?? null;

      const profileRows = await tx
        .select({ value: savesKv.value })
        .from(savesKv)
        .where(
          and(eq(savesKv.userId, uid), eq(savesKv.key, PROFILE_STORAGE_KEY)),
        )
        .limit(1);
      const existingProfile = (profileRows[0]?.value ?? null) as
        | { name?: string; gender?: string }
        | null;

      // ── 멱등 경로 — gameName 이 이미 박혀 있다 = 신규가 아님. 절대 덮어쓰지 않음.
      // savesKv 가 비었거나 name 이 어긋났으면 권위값으로 동기화(자가 치유).
      if (existingGameName) {
        const healedGender = isStoredAvatarId(existingProfile?.gender ?? "")
          ? (existingProfile!.gender as Avatar)
          : submittedGender;
        const healedProfile = {
          name: existingGameName,
          gender: healedGender,
        };
        const needsHeal =
          !existingProfile || existingProfile.name !== existingGameName;
        if (needsHeal) {
          console.warn("[/api/profile/setup] heal savesKv", {
            userId: uid,
            gameName: existingGameName,
            hadSavesKv: !!existingProfile,
          });
          await upsertSave(tx, uid, PROFILE_STORAGE_KEY, healedProfile);
        }
        return { profile: healedProfile, isNew: false, referralAttributed: false };
      }

      // ── 신규 경로 — 중복 검사 후 둘 다 쓰기. 트랜잭션 안에서 진행돼 한쪽만 박히는 일 없음.
      const legacyHit = await tx
        .select({ userId: savesKv.userId })
        .from(savesKv)
        .where(
          sql`${savesKv.key} = ${PROFILE_STORAGE_KEY} and ${savesKv.userId} <> ${uid} and lower(${savesKv.value}->>'name') = lower(${name})`,
        )
        .limit(1);
      if (legacyHit.length > 0) {
        throw new TakenError();
      }

      // users.gameName UNIQUE 위반(23505) → TakenError 로 변환. 트랜잭션은 자동 롤백.
      try {
        await tx
          .update(users)
          .set({ gameName: name, updatedAt: new Date() })
          .where(eq(users.id, uid));
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === "23505") throw new TakenError();
        throw e;
      }

      const profile = { name, gender: submittedGender };
      await upsertSave(tx, uid, PROFILE_STORAGE_KEY, profile);
      // v2 스킬 키트 = 숙련도로 학습한 시그니처뿐 (자동부여 폐지). 신규 캐는 모험가(none)·
      // 미학습이라 시드할 스킬 없음 — 학습/전직 시 reconcileV2EquippedSkills 가 equipped reconcile.
      // 장비 시드보다 먼저 호출 — reconcile 이 character.v2 → skills.v2 를 잠그므로 character-first
      // 락 순서(다른 경로의 character→equipment 와 prefix 일치)를 지켜 데드락을 막는다.
      await reconcileV2EquippedSkills(tx, uid);
      // v2 시작 장비 — 균형형 세트 (철검 + 가죽갑옷 + 은가락지). 개체(instance) 모델:
      // 각 부위를 개체(iid)로 만들고 그 iid 를 슬롯에 장착. 시작 장비는 굴림 없음(기본값 고정).
      // equipment.v2 는 SYNCED_KEYS 화이트리스트에 없는 서버 권위 키라 STARTER_SAVES
      // (클라 부트스트랩) 경로로 시드 못 함. 신규 캐릭터 분기에서만 직접 박는다.
      const starterDefs: Array<[string, V2EquipmentId]> = [
        ["weapon", "v2_iron_sword"],
        ["armor", "v2_leather_armor"],
        ["gloves", "v2_leather_gloves"],
        ["boots", "v2_leather_boots"],
        ["ring", "v2_silver_ring"],
        ["necklace", "v2_jade_amulet"],
      ];
      // 시작 장비는 굴림 없음(기본값 고정) — mintEquipInstance 의 무굴림 모드.
      const starterOwned = starterDefs.map(([, id]) => mintEquipInstance(id));
      const starterEquipped: Record<string, string> = {};
      starterDefs.forEach(([slot], i) => {
        starterEquipped[slot] = starterOwned[i].iid;
      });
      await upsertSave(tx, uid, "equipment.v2", {
        owned: starterOwned,
        equipped: starterEquipped,
      });
      // 프로필 모험 이력의 시작일 — 캐릭터를 만든 시각은 다른 곳에 남지 않는다.
      await recordCharacterMilestone(tx, uid, "character_created");
      const referral = await attributeReferral(tx, uid, referralCode, name);
      return {
        profile,
        isNew: true,
        referralAttributed: referral.attributed,
      };
    });

    // 완료된 온보딩에서는 유효/무효 여부와 무관하게 후보를 소비한다. 캐릭터 생성 트랜잭션이
    // 실패한 경우에는 이 줄에 도달하지 않아 쿠키가 남고, 재시도 때 정상 처리된다.
    if (referralCode) cookieStore.delete(REFERRAL_COOKIE);

    // 새 모험가 합류를 서버 전체 소식/전광판에 한 줄 알림(첫 캐릭터 생성에서만). 부수 효과 —
    // insertFeedEntry 가 실패를 자체 삼키므로 캐릭터 생성 응답에는 영향 없음. 닉네임은 이미
    // users.gameName 에 박혔으므로 actorName 해석이 새 이름을 집어낸다.
    if (finalProfile.isNew) {
      await insertFeedEntry(uid, "newcomer", { newcomer: true });
    }

    return Response.json({
      ok: true,
      profile: finalProfile.profile,
      referralApplied: finalProfile.referralAttributed,
    });
  } catch (e) {
    if (e instanceof TakenError) {
      return Response.json({ error: "taken" }, { status: 409 });
    }
    const err = e as { code?: string; message?: string; name?: string };
    console.error("[/api/profile/setup] db failure", {
      userId: uid,
      code: err.code,
      name: err.name,
      message: err.message,
    });
    return new Response("server error", { status: 500 });
  }
}
