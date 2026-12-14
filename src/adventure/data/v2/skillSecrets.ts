// 룬: 스킬 하나의 규칙을 바꾸는 파밍 아이템. 상수와 종류 찾기만 둔다.
//   종류표는 skillSecretKinds/, 대상은 skillSecretTargets.ts, 종류의 모양은 skillSecretFrames.ts.
//   설계 docs/superpowers/specs/2026-12-10-skill-secrets-design.md 3~5절, 2026-12-12-skill-secrets-complete-design.md.
//   수치는 시작값이며 측정 단계에서 확정한다. 종류 ID는 저장에 남으므로 바꾸지 않는다.
import type { SkillSecretKindShape } from "./skillSecretFrames";
import { ALL_SKILL_SECRET_KINDS } from "./skillSecretKinds";
import { skillSecretTarget } from "./skillSecretTargets";
import type { UnexploredPoolId } from "./unexploredMonsterPools";
import type { V2SkillId } from "./v2Skills";

export { fillSkillSecretRule, formatSkillSecretValue } from "./skillSecretFrames";

export const SKILL_SECRET_GRADES = ["low", "mid", "high", "apex"] as const;
export type SkillSecretGrade = (typeof SKILL_SECRET_GRADES)[number];

export const SKILL_SECRET_GRADE_LABEL: Record<SkillSecretGrade, string> = {
  low: "하급",
  mid: "중급",
  high: "상급",
  apex: "극의",
};

export const SKILL_SECRET_SLOT_COUNT = 3;
/** 룬 탐색 노드를 찍은 무리의 특화 몬스터를 이길 때마다 굴리는 확률. */
export const SKILL_SECRET_DROP_CHANCE = 1 / 1500;
export const SKILL_SECRET_GRADE_WEIGHTS: Record<SkillSecretGrade, number> = {
  low: 7600,
  mid: 2000,
  high: 400,
  apex: 2,
};
/** 합성 성공 확률. 키는 재료 등급이다. */
export const SKILL_SECRET_MERGE_SUCCESS: Record<
  Exclude<SkillSecretGrade, "apex">,
  number
> = {
  low: 0.2,
  mid: 0.05,
  high: 0.01,
};
export const SKILL_SECRET_DISMANTLE_FRAGMENTS: Record<SkillSecretGrade, number> = {
  low: 1,
  mid: 5,
  high: 80,
  apex: 400,
};
export const SKILL_SECRET_CRAFT_FRAGMENTS: Record<SkillSecretGrade, number> = {
  low: 40,
  mid: 150,
  high: 220,
  apex: 24000,
};
/** 합성·제작 1회 비용. */
export const SKILL_SECRET_ACTION_GOLD = 1_000_000;
export const SKILL_SECRET_ACTION_MATERIAL = 10;
export const SKILL_SECRET_ITEM_CAP = 500;

/** 종류 ID. 종류표에서 나오므로 따로 적지 않는다. */
export type SkillSecretKindId = (typeof ALL_SKILL_SECRET_KINDS)[number]["id"];

/**
 * 룬 효과 문장의 두 표현(건의 #962). 문장은 skillSecretRuleText.test.ts가 이 두 꼴로만 쓰게 막는다.
 * 룬 목록·제작·도움말·안내서에 같은 글로 싣는다.
 */
export const SKILL_SECRET_WORDING_NOTE =
  "효과 문장의 \"늘어납니다·줄어듭니다·오릅니다\"는 원래 값에 그만큼 더한다는 뜻이고, \"~가 됩니다\"는 원래 값 대신 그 수치가 된다는 뜻입니다.";

export type SkillSecretKind = Omit<SkillSecretKindShape, "id"> & { id: SkillSecretKindId };

export const SKILL_SECRET_KINDS: readonly SkillSecretKind[] = ALL_SKILL_SECRET_KINDS;

const kindById = new Map<string, SkillSecretKind>(
  SKILL_SECRET_KINDS.map((entry) => [entry.id, entry]),
);

export function isSkillSecretKindId(value: unknown): value is SkillSecretKindId {
  return typeof value === "string" && kindById.has(value);
}

export function skillSecretKind(id: string): SkillSecretKind | undefined {
  return kindById.get(id);
}

export function skillSecretKindsForPool(poolId: UnexploredPoolId): readonly SkillSecretKind[] {
  return SKILL_SECRET_KINDS.filter((entry) => entry.poolId === poolId);
}

/** 종류가 걸리는 스킬들. 계열이면 낮은 단계부터다. */
export function skillSecretKindSkillIds(kind: SkillSecretKind): readonly V2SkillId[] {
  return skillSecretTarget(kind.targetId)?.skillIds ?? [];
}

/** 장착한 스킬 가운데 이 종류가 실제로 걸리는 하나. 계열을 여러 단계 장착했으면 가장 높은 단계다. */
export function activeSkillSecretTargetSkill(
  kind: SkillSecretKind,
  equippedSkillIds: readonly string[],
): V2SkillId | undefined {
  const equipped = new Set(equippedSkillIds);
  return skillSecretKindSkillIds(kind).findLast((skillId) => equipped.has(skillId));
}

/** 대상 이름. "독침", "갑주 간파 계열". */
export function skillSecretKindTargetName(kind: SkillSecretKind): string {
  return skillSecretTarget(kind.targetId)?.name ?? kind.targetId;
}

export function isSkillSecretGrade(value: unknown): value is SkillSecretGrade {
  return typeof value === "string" && (SKILL_SECRET_GRADES as readonly string[]).includes(value);
}

/** `삼침 룬`, 등급을 주면 `삼침 룬(극의)`. 모르는 종류는 ID를 그대로 쓴다. */
export function skillSecretDisplayName(kindId: string, grade?: SkillSecretGrade): string {
  const base = `${skillSecretKind(kindId)?.name ?? kindId} 룬`;
  return grade ? `${base}(${SKILL_SECRET_GRADE_LABEL[grade]})` : base;
}
