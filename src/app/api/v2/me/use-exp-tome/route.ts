import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";
import { parseRareMaps } from "@/adventure/data/v2/rareMaps";
import { applyExpTomeGrant, EXP_TOME_GRANT } from "@/lib/server/expTomeGrant";
import { resolveHpGrowthStages } from "@/lib/server/hpGrowthStages";
import { V2_EQUIPMENT_LIBERATION } from "@/adventure/data/v2/coreLoopConfig";
import { deriveEquippedLiberationEffects } from "@/adventure/data/v2/equipmentLiberationEffects";
import { applyLiberationLevelGrowth } from "@/lib/server/equipmentLiberationLevelGrowth";

// POST /api/v2/me/use-exp-tome — 「경험치의 비약」(레어맵 utility, 테스트 전용) 1회 소모.
//   body: { map: <iid> }
// EXP 100만으로 레벨업과 스탯 성장을 적용한다. 직업 숙련도는 사냥 승리 보상이라 오르지 않는다. 관리자 지급으로
// 보유 → 인벤토리 소모품 탭에서 사용. 락 순서는 전 라우트 공통 character.v2 우선.

type CharSave = {
  class?: unknown;
  level?: number;
  exp?: number;
  rareMaps?: unknown;
  [k: string]: unknown;
};

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:me:use-exp-tome",
    userLimit: 60,
    ipLimit: 360,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: { map?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const iid = typeof body.map === "string" ? body.map : "";
  if (!iid) {
    return Response.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  try {
    const result = await db.transaction(async (tx) => {
      const now = Date.now();
      // character.v2 먼저 락(전 라우트 공통 순서 — 데드락 회피).
      const charSave = await lockSaveForUpdate<CharSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const maps = parseRareMaps(charSave.rareMaps, now);
      const map = maps.find((m) => m.iid === iid && m.kind === "exp_tome");
      if (!map) {
        return { status: 403, body: { ok: false as const, error: "no_map" } };
      }

      const equipmentSave = V2_EQUIPMENT_LIBERATION
        ? await lockSaveForUpdate(tx, userId, "equipment.v2", {})
        : undefined;
      const proficiencyRaw = await lockSaveForUpdate(
        tx,
        userId,
        "proficiency.v2",
        {},
      );
      const hpGrowth = await resolveHpGrowthStages(tx, userId, charSave, now);
      const grant = applyExpTomeGrant(charSave, proficiencyRaw, EXP_TOME_GRANT, Math.random, hpGrowth.count);
      const liberationGrowth =
        V2_EQUIPMENT_LIBERATION && grant.levelsGained > 0
          ? applyLiberationLevelGrowth({
              proficiency: grant.proficiency,
              levelsGained: grant.levelsGained,
              effects: deriveEquippedLiberationEffects(equipmentSave),
              rng: Math.random,
            })
          : null;

      // 지도 1회 소모 — runsLeft 차감(0 이면 다음 read 의 parseRareMaps 가 purge).
      const nextMaps = maps.map((m) =>
        m.iid === iid ? { ...m, runsLeft: m.runsLeft - 1 } : m,
      );
      await upsertSave(tx, userId, "character.v2", {
        ...charSave,
        level: grant.level,
        exp: grant.exp,
        rareMaps: nextMaps,
      });
      await upsertSave(
        tx,
        userId,
        "proficiency.v2",
        liberationGrowth?.proficiency ?? grant.proficiency,
      );

      return {
        status: 200,
        body: {
          ok: true as const,
          level: grant.level,
          levelsGained: grant.levelsGained,
          hpGain: grant.hpGain,
          mpGain: grant.mpGain,
          grantedExp: EXP_TOME_GRANT,
          liberationHpGained: liberationGrowth?.hpGained ?? 0,
          liberationMpGained: liberationGrowth?.mpGained ?? 0,
          runsLeft: map.runsLeft - 1,
        },
      };
    });
    return Response.json(result.body, { status: result.status });
  } catch {
    return Response.json(
      { ok: false, error: "server_error" },
      { status: 500 },
    );
  }
}
