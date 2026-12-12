// 비결 드롭·등급·종류·수치 굴림. 굴림 순서(확률 → 등급 → 종류 → 수치)는 시험이 고정한다.
//   가지(skillSecretBranch.ts)의 표적 지정은 종류 굴림에, 정련은 등급 굴림에 걸린다. 굴림 수는 그대로다.
import {
  SECRET_REFINE_WEIGHT_MULT,
  SECRET_TARGET_SHARE,
  type SecretBranchState,
} from "./skillSecretBranch";
import type { SkillSecretItem } from "./skillSecretSave";
import {
  SKILL_SECRET_DROP_CHANCE,
  SKILL_SECRET_GRADES,
  SKILL_SECRET_GRADE_WEIGHTS,
  skillSecretKindsForPool,
  type SkillSecretGrade,
  type SkillSecretKind,
  type SkillSecretKindId,
} from "./skillSecrets";
import type { UnexploredPoolId } from "./unexploredMonsterPools";

export type RolledSkillSecret = {
  kindId: SkillSecretKindId;
  grade: SkillSecretGrade;
  value: number;
};

function unit(rng: () => number): number {
  return Math.min(1 - Number.EPSILON, Math.max(0, rng()));
}

/** 등급 가중치. 정련을 찍은 무리에서는 중급·상급만 늘고 극의는 그대로다. */
export function skillSecretGradeWeight(grade: SkillSecretGrade, refined = false): number {
  const boosted = refined && (grade === "mid" || grade === "high");
  return SKILL_SECRET_GRADE_WEIGHTS[grade] * (boosted ? SECRET_REFINE_WEIGHT_MULT : 1);
}

export function rollSkillSecretGrade(rng: () => number, refined = false): SkillSecretGrade {
  const total = SKILL_SECRET_GRADES.reduce((sum, grade) => sum + skillSecretGradeWeight(grade, refined), 0);
  let cursor = unit(rng) * total;
  for (const grade of SKILL_SECRET_GRADES) {
    cursor -= skillSecretGradeWeight(grade, refined);
    if (cursor < 0) return grade;
  }
  return SKILL_SECRET_GRADES[0];
}

/**
 * 종류를 고른다. 표적(그 무리의 대상)이 있으면 굴림의 앞 60%는 표적의 두 종류 가운데 하나,
 * 나머지 40%는 무리 전체에서 고른다. 굴림은 하나만 쓴다.
 */
export function rollSkillSecretKind(
  poolId: UnexploredPoolId,
  rng: () => number,
  targetId?: string,
): SkillSecretKind {
  const kinds = skillSecretKindsForPool(poolId);
  const pick = (from: readonly SkillSecretKind[], share: number) =>
    from[Math.min(from.length - 1, Math.floor(share * from.length))];
  const roll = unit(rng);
  const targetKinds = targetId ? kinds.filter((entry) => entry.targetId === targetId) : [];
  if (targetKinds.length === 0) return pick(kinds, roll);
  return roll < SECRET_TARGET_SHARE
    ? pick(targetKinds, roll / SECRET_TARGET_SHARE)
    : pick(kinds, (roll - SECRET_TARGET_SHARE) / (1 - SECRET_TARGET_SHARE));
}

/** 범위 안의 값(정수 또는 소수 첫째 자리)을 고르게 고른다. */
export function rollSkillSecretValue(
  kind: SkillSecretKind,
  grade: SkillSecretGrade,
  rng: () => number,
): number {
  const [min, max] = kind.ranges[grade];
  const scale = kind.step === 1 ? 1 : 10;
  const low = Math.round(min * scale);
  const high = Math.round(max * scale);
  const picked = low + Math.floor(unit(rng) * (high - low + 1));
  return picked / scale;
}

type SecretDropEncounter = { monsterKind: "base" | "special"; poolId: UnexploredPoolId | null };

/** 드롭 확률 굴림. 무리 특화 몬스터를 이긴 판에서만 굴린다. 가지를 몰라도 굴릴 수 있다. */
export function skillSecretDropChanceHit(
  input: SecretDropEncounter,
  rng: () => number,
): input is { monsterKind: "special"; poolId: UnexploredPoolId } {
  return input.monsterKind === "special" && input.poolId !== null && unit(rng) < SKILL_SECRET_DROP_CHANCE;
}

/** 확률에 든 뒤의 굴림(등급 → 종류 → 수치). 탐색을 찍지 않은 무리면 굴리지 않는다. */
export function rollSkillSecretReward(
  poolId: UnexploredPoolId,
  branch: SecretBranchState,
  rng: () => number,
): RolledSkillSecret | null {
  if (!branch.searchPoolIds.includes(poolId)) return null;
  const grade = rollSkillSecretGrade(rng, branch.refined(poolId));
  const kind = rollSkillSecretKind(poolId, rng, branch.targetOf(poolId));
  return { kindId: kind.id, grade, value: rollSkillSecretValue(kind, grade, rng) };
}

export function rollSkillSecretDrop(
  input: SecretDropEncounter & { branch: SecretBranchState },
  rng: () => number,
): RolledSkillSecret | null {
  if (input.poolId === null || !input.branch.searchPoolIds.includes(input.poolId)) return null;
  if (!skillSecretDropChanceHit(input, rng)) return null;
  return rollSkillSecretReward(input.poolId, input.branch, rng);
}

export function mintSkillSecretItem(
  rolled: RolledSkillSecret,
  iid: string,
  now: Date,
): SkillSecretItem {
  return {
    iid,
    kindId: rolled.kindId,
    grade: rolled.grade,
    value: rolled.value,
    bound: false,
    locked: false,
    obtainedAt: now.toISOString(),
    seen: false,
  };
}
