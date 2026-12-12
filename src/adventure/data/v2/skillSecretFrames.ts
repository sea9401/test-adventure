// 비결 종류의 모양: 종류 한 줄은 "대상 + 자리(전환형·강화형) + 틀 + 등급 범위 + 문장"이다.
//   틀은 전투가 그 종류를 처리하는 방식이다. custom은 종류마다 전용 함수가 있다는 뜻이다.
//   설계 docs/superpowers/specs/2026-12-12-skill-secrets-complete-design.md 5절·10절.
import type { SkillSecretGrade } from "./skillSecrets";
import { skillSecretTarget } from "./skillSecretTargets";
import type { UnexploredPoolId } from "./unexploredMonsterPools";

export type SkillSecretFrame = { frame: "custom" };

export const CUSTOM: SkillSecretFrame = { frame: "custom" };

export type SkillSecretRange = readonly [number, number];

/** 종류 한 줄의 모양. ID를 종류표의 ID로 좁힌 타입은 skillSecrets.ts의 SkillSecretKind다. */
export type SkillSecretKindShape = {
  id: string;
  targetId: string;
  poolId: UnexploredPoolId;
  name: string;
  /** 전환형 = 무언가를 버리고 다른 것을 얻는다, 강화형 = 조건을 달아 키운다. 대상마다 하나씩이다. */
  type: "convert" | "boost";
  frame: SkillSecretFrame;
  ranges: Record<SkillSecretGrade, SkillSecretRange>;
  step: 1 | 0.1;
  effectText: (value: number) => string;
  /** 수치 자리를 n으로 둔 규칙 문장(안내서 종류표용). */
  ruleText: string;
};

export function formatSkillSecretValue(value: number, step: 1 | 0.1 = 1): string {
  return step === 1 ? String(Math.round(value)) : (Math.round(value * 10) / 10).toFixed(1);
}

/** 문장 속 수치 자리. 한글 문장 안에 홀로 선 n이다. */
const VALUE_SLOT = /(?<![A-Za-z])n(?![A-Za-z])/g;

/**
 * 종류 한 줄. 문장은 수치 자리를 n으로 둔 글이거나 수치를 받아 글을 만드는 함수다.
 * ID를 리터럴로 남겨 전투 코드가 종류 이름을 틀리면 타입 검사에서 걸리게 한다.
 */
export function kind<Id extends string>(
  id: Id,
  targetId: string,
  name: string,
  type: SkillSecretKindShape["type"],
  frame: SkillSecretFrame,
  ranges: readonly [SkillSecretRange, SkillSecretRange, SkillSecretRange, SkillSecretRange],
  text: string | ((value: string) => string),
  options: { step?: 0.1 } = {},
): SkillSecretKindShape & { id: Id } {
  const target = skillSecretTarget(targetId);
  if (!target) throw new Error(`비결 ${id}: 대상 ${targetId} 없음`);
  const step = options.step ?? 1;
  const render = typeof text === "string" ? (value: string) => text.replace(VALUE_SLOT, value) : text;
  return {
    id,
    targetId,
    poolId: target.poolId,
    name,
    type,
    frame,
    ranges: { low: ranges[0], mid: ranges[1], high: ranges[2], apex: ranges[3] },
    step,
    effectText: (value) => render(formatSkillSecretValue(value, step)),
    ruleText: render("n"),
  };
}

export const one = (value: number): SkillSecretRange => [value, value];
