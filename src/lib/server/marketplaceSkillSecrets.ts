// 비결 거래소 품목. 희귀 지도처럼 개체를 매물 보관 내용(instancePayload)에 통째로 넣고,
//   등록 때 저장에서 빼고, 낙찰 때 새 iid로, 취소·유찰 때 원래 iid로 되돌린다.
//   품목 id에 종류와 등급을 넣어 시세·둘러보기가 등급별로 묶인다. DB 마이그레이션 없음.
import { randomUUID } from "node:crypto";
import {
  SKILL_SECRETS_SAVE_KEY,
  addSkillSecretItems,
  isSkillSecretEquipped,
  normalizeSkillSecretValue,
  parseSkillSecretSave,
  skillSecretCapReached,
  type SkillSecretItem,
  type SkillSecretSave,
} from "@/adventure/data/v2/skillSecretSave";
import {
  isSkillSecretGrade,
  skillSecretDisplayName,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKindId,
} from "@/adventure/data/v2/skillSecrets";
import { lockSaveForUpdate, readSave, upsertSave, type DbExecutor } from "@/lib/server/savesKv";

const PREFIX = "skill_secret:";

export type SkillSecretListingPayload = {
  kind: "skill_secret";
  iid: string;
  grade: SkillSecretGrade;
  value: number;
  obtainedAt: string;
};

export type SkillSecretListingError = "not_found" | "bound" | "locked" | "equipped";

export function skillSecretListingItemId(kindId: SkillSecretKindId, grade: SkillSecretGrade): string {
  return `${PREFIX}${kindId}:${grade}`;
}

export function parseSkillSecretListingItemId(
  itemId: string,
): { kindId: SkillSecretKindId; grade: SkillSecretGrade } | null {
  if (!itemId.startsWith(PREFIX)) return null;
  const [kindId, grade, extra] = itemId.slice(PREFIX.length).split(":");
  const kind = skillSecretKind(kindId ?? "");
  if (!kind || !isSkillSecretGrade(grade) || extra !== undefined) return null;
  return { kindId: kind.id, grade };
}

export function skillSecretListingName(kindId: SkillSecretKindId, grade: SkillSecretGrade): string {
  return skillSecretDisplayName(kindId, grade);
}

export function skillSecretListingPayload(item: SkillSecretItem): SkillSecretListingPayload {
  return {
    kind: "skill_secret",
    iid: item.iid,
    grade: item.grade,
    value: item.value,
    obtainedAt: item.obtainedAt,
  };
}

export function takeSkillSecretForListing(
  save: SkillSecretSave,
  iid: string,
):
  | { ok: true; save: SkillSecretSave; item: SkillSecretItem }
  | { ok: false; error: SkillSecretListingError } {
  const item = save.items.find((entry) => entry.iid === iid);
  if (!item) return { ok: false, error: "not_found" };
  if (item.bound) return { ok: false, error: "bound" };
  if (item.locked) return { ok: false, error: "locked" };
  if (isSkillSecretEquipped(save, iid)) return { ok: false, error: "equipped" };
  return {
    ok: true,
    item,
    save: { ...save, items: save.items.filter((entry) => entry.iid !== iid) },
  };
}

/** 낙찰은 `{ iid }`(새 iid), 판매자 반환은 `{ preserveIid: true }`. 항상 묶이지 않고 새로 얻음 표시. */
export function restoreMarketplaceSkillSecret(
  itemId: string,
  payload: unknown,
  target: { iid: string } | { preserveIid: true },
): SkillSecretItem | null {
  const parsedId = parseSkillSecretListingItemId(itemId);
  if (!parsedId || !payload || typeof payload !== "object") return null;
  const raw = payload as Partial<Record<keyof SkillSecretListingPayload, unknown>>;
  if (raw.kind !== "skill_secret" || raw.grade !== parsedId.grade) return null;
  if (typeof raw.value !== "number" || !Number.isFinite(raw.value)) return null;
  const iid = "iid" in target ? target.iid : raw.iid;
  if (typeof iid !== "string" || iid.length === 0) return null;
  const kind = skillSecretKind(parsedId.kindId)!;
  return {
    iid,
    kindId: parsedId.kindId,
    grade: parsedId.grade,
    value: normalizeSkillSecretValue(kind, parsedId.grade, raw.value),
    bound: false,
    locked: false,
    obtainedAt: typeof raw.obtainedAt === "string" ? raw.obtainedAt : "",
    seen: false,
  };
}

/** 등록: 판매자 비결 저장을 잠그고 그 개체를 뺀다. 잠금 순서는 character.v2 다음. */
export async function escrowSkillSecretForListing(
  tx: DbExecutor,
  userId: string,
  iid: string,
): Promise<{ ok: true; item: SkillSecretItem } | { ok: false; error: SkillSecretListingError }> {
  const save = parseSkillSecretSave(await lockSaveForUpdate<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}));
  const taken = takeSkillSecretForListing(save, iid);
  if (!taken.ok) return taken;
  await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, taken.save);
  return { ok: true, item: taken.item };
}

/**
 * 낙찰 배달·판매자 반환. 비결 품목이 아니면 "not_skill_secret".
 * 보유 한도는 여기서 보지 않는다(입찰 때 막고, 이미 낸 골드와 판매자 물건은 되돌려야 하므로).
 */
export async function grantMarketplaceSkillSecret(
  tx: DbExecutor,
  userId: string,
  listing: { itemId: string; instancePayload: unknown },
  mode: "buyer" | "seller_return",
): Promise<"granted" | "invalid_item" | "not_skill_secret"> {
  if (!parseSkillSecretListingItemId(listing.itemId)) return "not_skill_secret";
  const restored = restoreMarketplaceSkillSecret(
    listing.itemId,
    listing.instancePayload,
    mode === "buyer" ? { iid: randomUUID() } : { preserveIid: true },
  );
  if (!restored) return "invalid_item";
  const save = parseSkillSecretSave(await lockSaveForUpdate<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {}));
  const taken = save.items.some((entry) => entry.iid === restored.iid);
  const item = taken ? { ...restored, iid: randomUUID() } : restored;
  await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, addSkillSecretItems(save, [item]));
  return "granted";
}

/** 입찰 전 확인. 500개를 가진 사람은 비결 매물에 입찰할 수 없다. */
export async function skillSecretBidBlocked(
  tx: DbExecutor,
  userId: string,
  itemId: string,
): Promise<boolean> {
  if (!parseSkillSecretListingItemId(itemId)) return false;
  return skillSecretCapReached(
    parseSkillSecretSave(await readSave<unknown>(tx, userId, SKILL_SECRETS_SAVE_KEY, {})),
  );
}
