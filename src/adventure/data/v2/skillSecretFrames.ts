// 비결 종류의 모양: 종류 한 줄은 "대상 + 자리(전환형·강화형) + 틀 + 등급 범위 + 문장"이다.
//   틀은 전투가 그 종류를 처리하는 방식이다. custom은 종류마다 전용 함수가 있다는 뜻이다.
//   설계 docs/superpowers/specs/2026-12-12-skill-secrets-complete-design.md 5절·10절.
import type { SkillSecretGrade } from "./skillSecrets";
import { skillSecretTarget } from "./skillSecretTargets";
import type { UnexploredPoolId } from "./unexploredMonsterPools";
import type { V2SkillEffect } from "./v2Skills";

/** 종류표의 틀 이름. 설명용 분류이며 전투 처리는 아래 "부품"이 정한다. */
export type SkillSecretFrameName =
  | "custom"
  | "trade"
  | "split"
  | "widen"
  | "stacks"
  | "conditional"
  | "next"
  | "extend"
  | "shield"
  | "extra"
  | "refund"
  | "guard"
  | "flow"
  | "again";

export const SKILL_SECRET_FRAME_LABEL: Record<SkillSecretFrameName, string> = {
  custom: "전용",
  trade: "버리고 얻기",
  split: "나눠 바꾸기",
  widen: "넓히기",
  stacks: "중첩 바꾸기",
  conditional: "조건부 증가",
  next: "다음 행동",
  extend: "범위 넓히기",
  shield: "보호막 바꾸기",
  extra: "추가 발동",
  refund: "MP 환류",
  guard: "피해 대응",
  flow: "전투 흐름",
  again: "한 번 더",
};

/**
 * 대상 스킬의 패시브 수치를 고치는 연산. key는 패시브 경로다("defPct", "statPct.str").
 * n은 비결의 수치다.
 *   drop      그 수치를 버린다
 *   scale     그 수치를 pct%로 한다
 *   scaleToN  그 수치를 원래의 n%로 한다
 *   set       그 수치를 n으로 한다
 *   add       그 수치에 n × factor(기본 1)를 더한다
 *   const     그 수치를 정해진 값으로 한다
 *   move      그 수치를 to 자리로 옮긴다(물리·마법 방어 증가를 물리 방어에만 걸리는 몫으로 옮기는 식)
 *   focusStat 능력치 증가(statPct)를 그 패시브가 올리는 능력치 가운데 가장 많이 기른 것에 몬다. boost = 그 능력치 +n, 나머지 절반.
 *             민첩은 행동 속도에 닿아 고르지 않는다(설계 4.2).
 *             only = 그 능력치만 n. 기른 능력치를 모르는 곳(전투 밖)에서는 아무것도 하지 않는다.
 */
export type SecretPassiveOp =
  | { op: "drop"; key: string }
  | { op: "scale"; key: string; pct: number }
  | { op: "scaleToN"; key: string }
  | { op: "set"; key: string }
  | { op: "add"; key: string; factor?: number }
  | { op: "const"; key: string; value: number | boolean }
  | { op: "move"; key: string; to: string }
  | { op: "focusStat"; mode: "boost" | "only" };

/**
 * 대상 스킬(액티브)의 효과 목록을 고치는 연산. kind는 효과 종류다("shield", "enemyDelay").
 *   remove     그 종류의 효과를 뺀다
 *   set        그 종류 효과의 field를 n으로 한다
 *   scale      그 종류 효과의 field를 pct%로 한다(pct가 없으면 n%). plus가 있으면 그만큼 더한 비율이다(plus 100 = n% 늘어난다)
 *   damagePct  직접 피해 효과의 최종 피해를 n%로 한다
 *   add        effect를 뒤에 더한다. field가 있으면 그 값을 n으로 채운다
 *   const      그 종류 효과의 field를 정해진 값으로 한다
 */
export type SecretEffectOp =
  | { op: "remove"; kind: V2SkillEffect["kind"] }
  | { op: "set"; kind: V2SkillEffect["kind"]; field: string }
  | { op: "scale"; kind: V2SkillEffect["kind"]; field: string; pct?: number; plus?: number }
  | { op: "damagePct" }
  | { op: "add"; effect: V2SkillEffect; field?: string }
  | { op: "const"; kind: V2SkillEffect["kind"]; field: string; value: number };

/** 수정자가 닿는 판정. 값은 모두 % 또는 %p다. */
export type SecretChannel =
  /** 직접 피해(기본 공격·스킬) 증가 % */
  | "damagePct"
  /** 지속 피해 증가 %. 중독·연소·출혈을 가리지 않는다(종류별 증가는 패시브 수치로 준다). */
  | "dotDamagePct"
  /** 스킬 치명타 확률 %p */
  | "critPct"
  /** 스킬 치명타 피해 % */
  | "critDmgPct"
  /** 적중도 % */
  | "accuracyPct"
  /** 적 방어 무시 % */
  | "defIgnorePct"
  /** 받는 직접 피해 감소 %p */
  | "damageTakenReductionPct";

export type SecretStatusTag = "poison" | "bleed" | "burn" | "chill" | "magicVuln";

/**
 * "다음 행동" 표시. 사건이 남기고, 직접 피해를 준 다음 스킬이 쓴다(전투가 끝나면 버린다).
 * 표시 조건을 단 수정자는 attack을 스킬 쪽("skill"·"physicalSkill"·"magicSkill")으로 적는다.
 *   afterDodge          회피한 뒤
 *   afterSkillCrit      스킬이 치명타로 맞은 뒤
 *   afterPhysicalSkill  물리 스킬이 피해를 준 뒤
 *   afterMagicSkill     마법 스킬이 피해를 준 뒤
 *   afterHeal           회복 스킬을 쓴 뒤
 *   afterOwnSkill       대상 스킬을 쓴 뒤
 */
/**
 * 공격 스킬이 이어질 때 세는 횟수(전투 한정). 쓰는 비결이 있을 때만 센다.
 *   hitStreak   잇달아 맞은 횟수. 빗나가면 0
 *   critStreak  잇달아 난 스킬 치명타. 치명타가 아닌 적중에서 0
 *   critDrought 치명타가 아닌 적중이 이어진 횟수. 치명타가 나면 0
 */
export type SecretStreak = "hitStreak" | "critStreak" | "critDrought";
export const SECRET_STREAK_MAX: Record<SecretStreak, number> = { hitStreak: 3, critStreak: 3, critDrought: 5 };

export type SecretFlag =
  | "afterDodge"
  | "afterSkillCrit"
  | "afterPhysicalSkill"
  | "afterMagicSkill"
  | "afterHeal"
  | "afterOwnSkill"
  /** 공격 스킬이 빗나갔다. 다음에 맞을 때까지 남는다. */
  | "afterMiss";

export type SecretCondition =
  | { kind: "selfHp" | "selfMp" | "enemyHp"; op: "gte" | "lte"; pct: number }
  | { kind: "selfShield" }
  /** 마나 실드 내구도가 남아 있다. */
  | { kind: "selfBarrier" }
  /** 성역 선포가 이어지고 있다. */
  | { kind: "sanctuary" }
  /** 성력이 min 이상이다. */
  | { kind: "holyPower"; min: number }
  /** 적에게 내가 건 약화가 남아 있다. */
  | { kind: "enemyDebuffed" }
  /** 내게 지속 피해가 걸려 있다. */
  | { kind: "selfDot" }
  /** 고통(검은 축복의 유예된 피해)이 쌓여 있다. */
  | { kind: "pain" }
  /** 적에게 취약이 걸려 있다. */
  | { kind: "enemyVuln" }
  /** 기류가 가득 찼다(농류를 끼면 2개). */
  | { kind: "windFull" }
  /** 적에게 지속 피해 취약이 걸려 있다. */
  | { kind: "enemyDotVuln" }
  /** 표시한 일(heal = 회복 스킬 사용)이 있은 뒤 within행동이 지나지 않았다. */
  | { kind: "since"; mark: "heal" | "freeze"; within: number }
  | { kind: "enemyStatus"; tag: SecretStatusTag; min: number }
  | { kind: "crit" }
  | { kind: "notCrit" }
  /** 내가 끝낸 행동 수 */
  | { kind: "actions"; op: "gte" | "lte"; count: number }
  | { kind: "flag"; flag: SecretFlag }
  /** 사망 극복(광기 계열): unused = 아직 일어나지 않음, ready = 일어난 뒤 다음 공격 강화가 남아 있음. */
  | { kind: "deathDefy"; state: "unused" | "ready" }
  | { kind: "all"; of: readonly SecretCondition[] };

/**
 * 조건이 맞을 때 판정 하나에 n을 더하는 부품.
 *   attack        걸리는 공격. 없으면 직접 피해 전부. 적중도·지속 피해·받는 피해에는 쓰지 않는다.
 *                 방어 무시는 "physical"(물리 방어)이나 "magicSkill"(마법 방어)로 가른다.
 *   ownSkillOnly  대상 스킬을 시전할 때만
 *   scale         n을 다 받는 기준. by 값이 full에 못 미치면 그 비율만큼만 받는다.
 *   factor        n에 곱하는 배수(기본 1)
 */
export type SecretModifier = {
  channel: SecretChannel;
  attack?: "basic" | "skill" | "physicalSkill" | "magicSkill" | "physical";
  ownSkillOnly?: boolean;
  when?: SecretCondition;
  scale?: { by: "selfHpPct" | "selfMpPct" | "missingHpPct" | "actionsElapsed" | SecretStreak; full: number };
  factor?: number;
};

/**
 * 틀. 부품이 하나도 없으면 종류마다 전용 함수가 처리한다는 뜻이다(전투 코드의 skillSecretCustom).
 * 부품과 전용 함수를 함께 쓸 수 있다(예: 패시브 수치를 버리는 것은 부품, 조건 판정은 전용).
 */
export type SkillSecretFrame = {
  frame: SkillSecretFrameName;
  passive?: readonly SecretPassiveOp[];
  effects?: readonly SecretEffectOp[];
  modifiers?: readonly SecretModifier[];
};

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

/** 규칙 문장(ruleText)의 수치 자리에 글을 넣는다. 범위("25~100")를 넣을 때 쓴다. */
export function fillSkillSecretRule(ruleText: string, value: string): string {
  return ruleText.replace(VALUE_SLOT, value);
}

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
