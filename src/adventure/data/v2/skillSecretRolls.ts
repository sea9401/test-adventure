// 비결 드롭·등급·종류·수치 굴림. 굴림 순서(확률 → 등급 → 종류 → 수치)는 시험이 고정한다.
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

export function rollSkillSecretGrade(rng: () => number): SkillSecretGrade {
  const total = SKILL_SECRET_GRADES.reduce(
    (sum, grade) => sum + SKILL_SECRET_GRADE_WEIGHTS[grade],
    0,
  );
  let cursor = unit(rng) * total;
  for (const grade of SKILL_SECRET_GRADES) {
    cursor -= SKILL_SECRET_GRADE_WEIGHTS[grade];
    if (cursor < 0) return grade;
  }
  return SKILL_SECRET_GRADES[0];
}

export function rollSkillSecretKind(
  poolId: UnexploredPoolId,
  rng: () => number,
): SkillSecretKind {
  const kinds = skillSecretKindsForPool(poolId);
  return kinds[Math.floor(unit(rng) * kinds.length)];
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

export function rollSkillSecretDrop(
  input: {
    monsterKind: "base" | "special";
    poolId: UnexploredPoolId | null;
    secretPoolIds: readonly UnexploredPoolId[];
  },
  rng: () => number,
): RolledSkillSecret | null {
  if (input.monsterKind !== "special" || input.poolId === null) return null;
  if (!input.secretPoolIds.includes(input.poolId)) return null;
  if (unit(rng) >= SKILL_SECRET_DROP_CHANCE) return null;
  const grade = rollSkillSecretGrade(rng);
  const kind = rollSkillSecretKind(input.poolId, rng);
  return { kindId: kind.id, grade, value: rollSkillSecretValue(kind, grade, rng) };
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
