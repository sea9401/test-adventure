// 룬 합성·분해·제작의 순수 계산. 골드·특화 재료 차감은 서버(API)가 한다.
//   거래소에 올린 룬은 저장 items에서 빠져 있으므로 여기서는 따로 보지 않는다.
//   가지(skillSecretBranch.ts): 합성 결과는 표적 지정을, 분해는 회수를 읽는다. 숙련은 여기서 오르지 않는다.
import { SECRET_SALVAGE_BONUS, secretBranchState } from "./skillSecretBranch";
import { mintSkillSecretItem, rollSkillSecretKind, rollSkillSecretValue } from "./skillSecretRolls";
import {
  discoveredSkillSecretKinds,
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
import type { UnexploredPresetIndex } from "./unexploredState";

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

/** 재료로 쓸 수 있는 룬을 iid 순서대로 고른다. 없거나 잠겼거나 장착 중이면 실패. */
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
  const ordered = groups.flatMap(([, items]) => [...items].sort((a, b) => a.value - b.value));
  return ordered.slice(0, 3).map((entry) => entry.iid);
}

/** 합성. 결과 종류의 표적은 presetIndex(지금 켜진 탐사망 프리셋)의 가지를 따른다. */
export function mergeSkillSecrets(
  save: SkillSecretSave,
  iids: readonly string[],
  rng: () => number,
  newIid: string,
  now: Date,
  presetIndex: UnexploredPresetIndex,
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
  const kind = rollSkillSecretKind(poolId, rng, secretBranchState(save, presetIndex).targetOf(poolId));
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
    save: {
      ...save,
      items: [...remaining, item],
      discovered: discoveredSkillSecretKinds(save.discovered, [item]),
    },
    success,
    poolId,
    fromGrade,
    item,
  };
}

/**
 * 분해. 회수를 찍은 무리의 룬은 조각을 30% 더 주고, 한 번에 분해한 몫을 합친 뒤 소수를 확률로
 * 올린다. 회수 몫에 소수가 없으면 굴리지 않는다. 회수는 presetIndex(지금 켜진 탐사망 프리셋)의 가지를 따른다.
 */
export function dismantleSkillSecrets(
  save: SkillSecretSave,
  iids: readonly string[],
  presetIndex: UnexploredPresetIndex,
  rng: () => number = Math.random,
): { ok: true; save: SkillSecretSave; fragmentsGained: number; salvageBonus: number } | Failure {
  const unique = [...new Set(iids)];
  if (unique.length === 0) return { ok: false, error: "not_found" };
  const taken = takeMaterials(save, unique);
  if (!taken.ok) return taken;
  const branch = secretBranchState(save, presetIndex);
  let base = 0;
  let salvageable = 0;
  for (const entry of taken.items) {
    const fragments = SKILL_SECRET_DISMANTLE_FRAGMENTS[entry.grade];
    base += fragments;
    if (branch.salvage(poolOf(entry))) salvageable += fragments;
  }
  // 천분율 정수로 계산해 부동소수 오차로 한 조각이 오가지 않게 한다.
  const bonusMilli = Math.round(salvageable * SECRET_SALVAGE_BONUS * 1000);
  const remainder = bonusMilli % 1000;
  const salvageBonus =
    Math.floor(bonusMilli / 1000) + (remainder > 0 && unit(rng) < remainder / 1000 ? 1 : 0);
  const fragmentsGained = base + salvageBonus;
  return {
    ok: true,
    save: {
      ...save,
      items: withoutItems(save, new Set(unique)),
      fragments: save.fragments + fragmentsGained,
    },
    fragmentsGained,
    salvageBonus,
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
    save: {
      ...save,
      items: [...save.items, item],
      fragments: save.fragments - cost,
      discovered: discoveredSkillSecretKinds(save.discovered, [item]),
    },
    item,
  };
}
