// 비결 합성·분해·제작의 순수 계산. 골드·특화 재료 차감은 서버(API)가 한다.
//   거래소에 올린 비결은 저장 items에서 빠져 있으므로 여기서는 따로 보지 않는다.
import { mintSkillSecretItem, rollSkillSecretKind, rollSkillSecretValue } from "./skillSecretRolls";
import {
  isSkillSecretEquipped,
  skillSecretCapReached,
  type SkillSecretItem,
  type SkillSecretSave,
} from "./skillSecretSave";
import {
  SKILL_SECRET_CRAFT_FRAGMENTS,
  SKILL_SECRET_DISMANTLE_FRAGMENTS,
  SKILL_SECRET_GRADES,
  SKILL_SECRET_KINDS,
  SKILL_SECRET_MERGE_SUCCESS,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKindId,
} from "./skillSecrets";
import type { UnexploredPoolId } from "./unexploredMonsterPools";

export type SkillSecretWorkshopError =
  | "not_found"
  | "locked"
  | "equipped"
  | "listed"
  | "mismatch"
  | "need_three"
  | "max_grade"
  | "cap"
  | "fragments";

type Failure = { ok: false; error: SkillSecretWorkshopError };

function unit(rng: () => number): number {
  return Math.min(1 - Number.EPSILON, Math.max(0, rng()));
}

function poolOf(entry: SkillSecretItem): UnexploredPoolId {
  return skillSecretKind(entry.kindId)!.poolId;
}

/** 재료로 쓸 수 있는 비결을 iid 순서대로 고른다. 없거나 잠겼거나 장착 중이면 실패. */
function takeMaterials(
  save: SkillSecretSave,
  iids: readonly string[],
): { ok: true; items: SkillSecretItem[] } | Failure {
  const byIid = new Map(save.items.map((entry) => [entry.iid, entry]));
  const items: SkillSecretItem[] = [];
  for (const iid of iids) {
    const entry = byIid.get(iid);
    if (!entry) return { ok: false, error: "not_found" };
    if (entry.locked) return { ok: false, error: "locked" };
    if (isSkillSecretEquipped(save, iid)) return { ok: false, error: "equipped" };
    items.push(entry);
  }
  return { ok: true, items };
}

function withoutItems(save: SkillSecretSave, iids: ReadonlySet<string>): SkillSecretItem[] {
  return save.items.filter((entry) => !iids.has(entry.iid));
}

const KIND_ORDER = new Map(SKILL_SECRET_KINDS.map((entry, index) => [entry.id, index]));

/** 자동 채우기: 많이 가진 종류부터, 같은 종류는 나쁜 수치부터 3개까지. */
export function pickMergeMaterials(
  save: SkillSecretSave,
  poolId: UnexploredPoolId,
  grade: SkillSecretGrade,
): string[] {
  const candidates = save.items.filter(
    (entry) =>
      entry.grade === grade &&
      !entry.locked &&
      !isSkillSecretEquipped(save, entry.iid) &&
      poolOf(entry) === poolId,
  );
  const byKind = new Map<SkillSecretKindId, SkillSecretItem[]>();
  for (const entry of candidates) {
    byKind.set(entry.kindId, [...(byKind.get(entry.kindId) ?? []), entry]);
  }
  const groups = [...byKind.entries()].sort(
    ([kindA, itemsA], [kindB, itemsB]) =>
      itemsB.length - itemsA.length || KIND_ORDER.get(kindA)! - KIND_ORDER.get(kindB)!,
  );
  const ordered = groups.flatMap(([kindId, items]) => {
    const worseFirst = skillSecretKind(kindId)?.lowerIsBetter ? -1 : 1;
    return [...items].sort((a, b) => (a.value - b.value) * worseFirst);
  });
  return ordered.slice(0, 3).map((entry) => entry.iid);
}

export function mergeSkillSecrets(
  save: SkillSecretSave,
  iids: readonly string[],
  rng: () => number,
  newIid: string,
  now: Date,
):
  | {
      ok: true;
      save: SkillSecretSave;
      success: boolean;
      poolId: UnexploredPoolId;
      fromGrade: SkillSecretGrade;
      item: SkillSecretItem | null;
    }
  | Failure {
  const unique = new Set(iids);
  if (iids.length !== 3 || unique.size !== 3) return { ok: false, error: "need_three" };
  const taken = takeMaterials(save, iids);
  if (!taken.ok) return taken;
  const [first, ...rest] = taken.items;
  const poolId = poolOf(first);
  const fromGrade = first.grade;
  if (rest.some((entry) => entry.grade !== fromGrade || poolOf(entry) !== poolId)) {
    return { ok: false, error: "mismatch" };
  }
  if (fromGrade === "apex") return { ok: false, error: "max_grade" };
  const remaining = withoutItems(save, unique);
  const success = unit(rng) < SKILL_SECRET_MERGE_SUCCESS[fromGrade];
  if (!success) {
    return { ok: true, save: { ...save, items: remaining }, success, poolId, fromGrade, item: null };
  }
  const toGrade = SKILL_SECRET_GRADES[SKILL_SECRET_GRADES.indexOf(fromGrade) + 1];
  const kind = rollSkillSecretKind(poolId, rng);
  const item = {
    ...mintSkillSecretItem(
      { kindId: kind.id, grade: toGrade, value: rollSkillSecretValue(kind, toGrade, rng) },
      newIid,
      now,
    ),
    seen: true,
  };
  return {
    ok: true,
    save: { ...save, items: [...remaining, item] },
    success,
    poolId,
    fromGrade,
    item,
  };
}

export function dismantleSkillSecrets(
  save: SkillSecretSave,
  iids: readonly string[],
): { ok: true; save: SkillSecretSave; fragmentsGained: number } | Failure {
  const unique = [...new Set(iids)];
  if (unique.length === 0) return { ok: false, error: "not_found" };
  const taken = takeMaterials(save, unique);
  if (!taken.ok) return taken;
  const fragmentsGained = taken.items.reduce(
    (sum, entry) => sum + SKILL_SECRET_DISMANTLE_FRAGMENTS[entry.grade],
    0,
  );
  return {
    ok: true,
    save: {
      ...save,
      items: withoutItems(save, new Set(unique)),
      fragments: save.fragments + fragmentsGained,
    },
    fragmentsGained,
  };
}

export function craftSkillSecret(
  save: SkillSecretSave,
  kindId: SkillSecretKindId,
  grade: SkillSecretGrade,
  rng: () => number,
  newIid: string,
  now: Date,
): { ok: true; save: SkillSecretSave; item: SkillSecretItem } | Failure {
  const kind = skillSecretKind(kindId);
  if (!kind || !SKILL_SECRET_GRADES.includes(grade)) return { ok: false, error: "not_found" };
  if (skillSecretCapReached(save)) return { ok: false, error: "cap" };
  const cost = SKILL_SECRET_CRAFT_FRAGMENTS[grade];
  if (save.fragments < cost) return { ok: false, error: "fragments" };
  const item = {
    ...mintSkillSecretItem(
      { kindId: kind.id, grade, value: rollSkillSecretValue(kind, grade, rng) },
      newIid,
      now,
    ),
    seen: true,
  };
  return {
    ok: true,
    save: { ...save, items: [...save.items, item], fragments: save.fragments - cost },
    item,
  };
}
