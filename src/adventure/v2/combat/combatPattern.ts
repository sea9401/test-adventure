// v2 전투 패턴 (갬빗) — 플레이어가 "조건 → 행동" 블록을 우선순위로 배열하면, 매 턴 위에서부터
// 조건이 맞고 실행 가능한(쿨다운·MP) 첫 블록의 스킬을 발동한다. 옛 pickAutoCastV2Skill(슬롯순서
// +procChance)을 대체 — 조건 충족 시 확정 발동(procChance 은퇴), throttle 은 MP·쿨다운·패턴 자체
// (낮은 우선순위 "항상→평타" 폴백)로 넘어간다. UI: "전투 패턴" 에디터(C2).
//
// 이 모듈은 순수 — V2_SKILLS/MP비용 등 스킬 카탈로그는 import 하지 않는다(순환 회피). 스킬
// 사용 가능 판정(쿨다운/MP/효과유무)은 호출부(combatShared)가 isUsable 콜백으로 주입한다.
// 조건 평가에 필요한 전투 상태는 PatternCtx 로 받는다(엔진이 매 턴 합성).

import { STAT_KEYS, type StatKey } from "@/adventure/data/stats";
import type { V2WeaponType } from "@/adventure/data/v2/v2Equipment";

// 🚩 기능 플래그 — C1~C3(데이터/엔진·UI·재밸런스) 완성 전까지 off. on 이면 엔진이 패턴 평가기로
//    스킬을 고르고 procChance 를 건너뛴다(확정 발동). off 면 옛 슬롯순서+proc 경로 유지(무변).
export const V2_COMBAT_PATTERN_ENABLED = true;

// 적 상태 태그 — 적에게 쌓인 DoT/취약/한기 스택.
export type V2PatternEnemyStatus =
  | "bleed"
  | "poison"
  | "vuln"
  | "frostChill";
export type V2PatternEnemyDebuff =
  | StatKey
  | "vulnerability"
  | "damageDown"
  | "skillProcDown"
  | "healReduction"
  | "dotVulnerability";
export type V2PatternSelfStatus =
  | "evasion"
  | "crit"
  | "damageReduction"
  | "reflectDamage"
  | "regen"
  | "guaranteedEvade"
  | "duelistDeclaration"
  | "berserkerFinisher"
  | "berserkerDeathOvercome";
/** 미개척지 우두머리 고유 장비가 쌓는 내 쪽 자원. 영겁은 발동한 뒤 1이다. */
export const BOSS_UNIQUE_PATTERN_RESOURCES = [
  "bossOrbit",
  "bossPursuit",
  "bossCoagulation",
  "bossToxicBlood",
  "bossFocus",
  "bossEternal",
] as const;
export type BossUniquePatternResource = (typeof BOSS_UNIQUE_PATTERN_RESOURCES)[number];

/** 변이자 신규 계보의 자원. 홀씨는 상대에게 붙어 있지만 내가 심은 것이라 내 자원으로 센다. */
export const MUTANT_LINE_PATTERN_RESOURCES = ["spores", "husk", "molt", "bond"] as const;

export type V2PatternSelfResource =
  | BossUniquePatternResource
  | (typeof MUTANT_LINE_PATTERN_RESOURCES)[number]
  | "windCurrent"
  | "pain" | "darkSanctuary" | "painAbsolution" | "painCondemnation" | "darkSanctuaryUsed"
  | "holyPower"
  | "sanctuary"
  | "impact"
  | "ironWallReflect"
  | "inscription"
  | "weight"
  | "physicalWard"
  | "magicWard"
  | "purificationWard"
  | "bloodlineBurstReady"
  | "crystalFocus";

// 조건 — "언제 이 블록을 발동하나". 아군/위치는 1:1 자동전투엔 없어 미포함(파티 도입 시 확장).
export type V2CombatCondition =
  | { kind: "always" }
  // 선택한 행동의 스킬이 현재 주문식 주기를 완성하는지 판정한다.
  | { kind: "formula_completion"; active: boolean }
  // 복합 조건. all = 모든 하위 조건 만족, any = 하나 이상 만족.
  | { kind: "all"; conditions: readonly V2CombatCondition[] }
  | { kind: "any"; conditions: readonly V2CombatCondition[] }
  // 내 HP/MP 비율(0~100). below = 이하, above = 이상(둘 다 경계 포함).
  | { kind: "self_hp"; op: "below" | "above"; pct: number }
  | { kind: "self_mp"; op: "below" | "above"; pct: number }
  // 내 보호막 보유 여부 또는 현재 보호막 포인트(경계 포함).
  | { kind: "self_shield"; active: boolean }
  | { kind: "self_shield"; op: "atMost" | "atLeast"; value: number }
  // 내 상태 — 특정 스탯 버프 활성/미활성(재버프 낭비 방지 등). v2SelfBuffs 키 = StatKey.
  | { kind: "self_buff"; stat: StatKey; active: boolean }
  // 내 파생 버프(회피/치명/받피감/반사피해 = selfBuffPct) 활성/미활성 — 만료 시 재시전.
  | {
      kind: "self_buff_pct";
      target: V2PatternSelfStatus;
      active: boolean;
    }
  // 전투 한정 숫자 자원. none 은 0, atLeast/atMost 는 경계 포함 비교.
  | {
      kind: "self_resource";
      resource: V2PatternSelfResource;
      op: "atLeast" | "atMost" | "none";
      value: number;
    }
  // 적 HP 비율.
  | { kind: "enemy_hp"; op: "below" | "above"; pct: number }
  // 상대의 전투 시작 장비 및 최대 MP. 알 수 없으면 미충족.
  | { kind: "enemy_weapon"; weaponType: V2WeaponType }
  | { kind: "enemy_max_mp"; op: "atLeast" | "atMost"; value: number }
  // 적 상태 — DoT/취약 스택. atLeast/atMost = stacks 이상/이하, none = 0(스택 없을 때).
  | {
      kind: "enemy_status";
      tag: V2PatternEnemyStatus;
      metric?: "stacks" | "remainingTurns";
      op: "atLeast" | "atMost" | "none";
      stacks: number;
    }
  // 적에게 걸린 봉쇄 계열 디버프 — 봉마진 같은 순수 유틸의 중복 시전을 막고 만료 시 갱신한다.
  | { kind: "enemy_debuff"; target: V2PatternEnemyDebuff; active: boolean }
  // 내 공격 차례(턴, 1-based). atMost/atLeast = 이하/이상, every = N 배수(주기).
  | { kind: "turn"; op: "atMost" | "atLeast" | "every"; value: number };

// 행동 — 일반 공격, 특정 스킬 사용 또는 현재 로드아웃에서 역할에 맞는 스킬 사용.
// role 은 패턴 블록을 장착 스킬 id 에서 분리하는 QoL 경로다. 실제 발동은 호출부가 현재 equipped
// 안에서만 resolve 하므로 SP/장착 게이트는 그대로 유지된다.
export type V2CombatRole = "main_attack" | "heal" | "buff" | "debuff";
export type V2CombatAction =
  | { kind: "basic_attack" }
  | { kind: "skill"; skillId: string }
  | {
      kind: "alternate";
      firstSkillId: string;
      secondSkillId: string;
    }
  | { kind: "role"; role: V2CombatRole };

export type V2CombatPatternCandidate =
  | { kind: "basic_attack" }
  | {
      kind: "skill";
      skillId: string;
      /** 교대 후보일 때만 존재. 실제 발동 성공 뒤 해당 순서쌍의 진행 상태를 갱신한다. */
      alternatePairKey?: string;
    };

type PatternAlternateTransition = { key: string; skillId: string };

export function preservePatternAlternateTransition<T extends { patternAlternateTransition?: PatternAlternateTransition }>(current: T, rerun: T): T {
  return current.patternAlternateTransition
    ? { ...rerun, patternAlternateTransition: current.patternAlternateTransition }
    : rerun;
}

export function advancePatternAlternateState(current: Readonly<Record<string, string>> | undefined, transition: PatternAlternateTransition | undefined): Record<string, string> | undefined {
  return transition ? { ...current, [transition.key]: transition.skillId } : current;
}

export type V2CombatBlock = {
  condition: V2CombatCondition;
  action: V2CombatAction;
};

export type V2CombatPattern = { blocks: V2CombatBlock[] };

// 조건 평가용 전투 상태 — 엔진이 매 턴(공격자 시점) 합성.
export type V2PatternCtx = {
  selfHpPct: number; // 0~100
  selfMpPct: number; // 0~100
  selfShield: number; // 현재 보호막 포인트
  selfShieldActive: boolean;
  selfBuffStats: ReadonlySet<StatKey>; // 활성 자버프의 스탯들
  // 내부 필드명은 기존 저장/호출부 호환을 위해 유지. 능력치 밖의 활성 상태 효과 전체를 담는다.
  selfBuffPctTargets: ReadonlySet<V2PatternSelfStatus>;
  selfResources: Readonly<Partial<Record<V2PatternSelfResource, number>>>;
  enemyHpPct: number; // 0~100
  enemyWeaponType?: V2WeaponType;
  enemyMaxMp?: number;
  enemyBleed: number; // 스택
  enemyBleedTurns: number; // 앞으로 출혈 피해가 발동할 횟수
  enemyPoison: number;
  enemyPoisonTurns: number; // 앞으로 중독 피해가 발동할 횟수
  enemyVuln: number;
  enemyFrostChill: number;
  enemyVulnerabilityActive?: boolean;
  enemyDamageDownActive?: boolean;
  enemySkillProcDownActive?: boolean;
  enemyHealReductionActive?: boolean;
  enemyDotVulnerabilityActive?: boolean;
  enemyStatDebuffs?: ReadonlySet<StatKey>;
  /** 정렬된 A/B 순서쌍별 마지막 실제 발동 스킬. */
  alternateLastSkillByPair?: Readonly<Record<string, string>>;
  formulaCompletionSkillIds?: ReadonlySet<string>;
  turn: number; // 1-based 공격 차례
};

function alternatePairKey(
  action: Extract<V2CombatAction, { kind: "alternate" }>,
): string {
  return `${action.firstSkillId}\u0000${action.secondSkillId}`;
}

function enemyStatusStacks(ctx: V2PatternCtx, tag: V2PatternEnemyStatus): number {
  switch (tag) {
    case "bleed":
      return ctx.enemyBleed;
    case "poison":
      return ctx.enemyPoison;
    case "vuln":
      return ctx.enemyVuln;
    case "frostChill":
      return ctx.enemyFrostChill;
  }
}

function enemyStatusValue(
  ctx: V2PatternCtx,
  cond: Extract<V2CombatCondition, { kind: "enemy_status" }>,
): number {
  if (cond.metric === "remainingTurns") {
    if (cond.tag === "bleed") return ctx.enemyBleedTurns;
    if (cond.tag === "poison") return ctx.enemyPoisonTurns;
  }
  return enemyStatusStacks(ctx, cond.tag);
}

function enemyDebuffActive(
  ctx: V2PatternCtx,
  target: V2PatternEnemyDebuff,
): boolean {
  switch (target) {
    case "vulnerability":
      return ctx.enemyVulnerabilityActive ?? false;
    case "damageDown":
      return ctx.enemyDamageDownActive ?? false;
    case "skillProcDown":
      return ctx.enemySkillProcDownActive ?? false;
    case "dotVulnerability":
      return ctx.enemyDotVulnerabilityActive ?? false;
    case "healReduction":
      return ctx.enemyHealReductionActive ?? false;
    default:
      return ctx.enemyStatDebuffs?.has(target) ?? false;
  }
}

// 단일 조건 충족 여부. 알 수 없는 kind 는 false(보수적).
export function conditionPasses(
  cond: V2CombatCondition,
  ctx: V2PatternCtx,
  skillId?: string,
): boolean {
  switch (cond.kind) {
    case "always":
      return true;
    case "formula_completion":
      return (skillId != null && (ctx.formulaCompletionSkillIds?.has(skillId) ?? false)) === cond.active;
    case "all":
      return cond.conditions.length > 0 && cond.conditions.every((c) => conditionPasses(c, ctx, skillId));
    case "any":
      return cond.conditions.some((c) => conditionPasses(c, ctx, skillId));
    case "self_hp":
      return cond.op === "below"
        ? ctx.selfHpPct <= cond.pct
        : ctx.selfHpPct >= cond.pct;
    case "self_mp":
      return cond.op === "below"
        ? ctx.selfMpPct <= cond.pct
        : ctx.selfMpPct >= cond.pct;
    case "self_shield":
      return "active" in cond
        ? ctx.selfShieldActive === cond.active
        : cond.op === "atMost"
          ? ctx.selfShield <= cond.value
          : ctx.selfShield >= cond.value;
    case "self_buff":
      return ctx.selfBuffStats.has(cond.stat) === cond.active;
    case "self_buff_pct":
      return ctx.selfBuffPctTargets.has(cond.target) === cond.active;
    case "self_resource": {
      const value = ctx.selfResources[cond.resource] ?? 0;
      return cond.op === "none"
        ? value === 0
        : cond.op === "atMost"
          ? value <= cond.value
          : value >= cond.value;
    }
    case "enemy_hp":
      return cond.op === "below"
        ? ctx.enemyHpPct <= cond.pct
        : ctx.enemyHpPct >= cond.pct;
    case "enemy_weapon":
      return ctx.enemyWeaponType != null && ctx.enemyWeaponType === cond.weaponType;
    case "enemy_max_mp":
      return ctx.enemyMaxMp != null && (cond.op === "atMost"
        ? ctx.enemyMaxMp <= cond.value
        : ctx.enemyMaxMp >= cond.value);
    case "enemy_status": {
      const stacks = enemyStatusValue(ctx, cond);
      return cond.op === "none"
        ? stacks === 0
        : cond.op === "atMost"
          ? stacks <= cond.stacks
          : stacks >= cond.stacks;
    }
    case "enemy_debuff":
      return enemyDebuffActive(ctx, cond.target) === cond.active;
    case "turn":
      if (cond.value <= 0) return false;
      return cond.op === "atMost"
        ? ctx.turn <= cond.value
        : cond.op === "atLeast"
          ? ctx.turn >= cond.value
          : ctx.turn % cond.value === 0; // every
  }
  // 모든 kind 처리됨 — 새 kind 추가 시 컴파일 에러로 누락 방지.
  const _exhaustive: never = cond;
  return false;
}

// 패턴 평가 — 우선순위(배열 순서)대로, 조건 충족 + 실행 가능(isUsable: 쿨다운/MP/효과)한
// 첫 스킬 id 반환. 없으면 null(엔진이 평타로 폴백). 조건만 맞고 실행 불가(쿨다운/MP)면 다음 블록으로.
export function evaluateCombatPattern(
  pattern: V2CombatPattern,
  ctx: V2PatternCtx,
  isUsable: (skillId: string) => boolean,
  resolveRole?: (role: V2CombatRole) => string | null,
): string | null {
  const candidate = evaluateCombatPatternCandidates(
    pattern,
    ctx,
    isUsable,
    resolveRole,
  )[0];
  return candidate?.kind === "skill" ? candidate.skillId : null;
}

// 패턴 평가 후보 목록 — 우선순위 순서대로 조건 충족 + 실행 가능한 행동을 반환한다.
// 일반 공격을 만나면 그 아래 블록은 평가하지 않는다.
// 발동확률(procChance)처럼 "선택 후 실패"할 수 있는 게이트는 호출부가 이 목록을 순회해 다음 순위로
// 넘어갈 수 있다. MP/쿨다운/효과 없음은 isUsable 단계에서 이미 걸러져 다음 블록으로 이동한다.
export function evaluateCombatPatternCandidates(
  pattern: V2CombatPattern,
  ctx: V2PatternCtx,
  isUsable: (skillId: string) => boolean,
  resolveRole?: (role: V2CombatRole) => string | null,
  onConditionRejected?: (block: V2CombatPattern["blocks"][number]) => void,
): V2CombatPatternCandidate[] {
  const out: V2CombatPatternCandidate[] = [];
  for (const block of pattern.blocks) {
    if (block.action.kind === "basic_attack") {
      if (!conditionPasses(block.condition, ctx)) { onConditionRejected?.(block); continue; }
      out.push({ kind: "basic_attack" });
      break;
    }
    let id: string | null;
    let alternateKey: string | undefined;
    if (block.action.kind === "skill") {
      id = block.action.skillId;
    } else if (block.action.kind === "alternate") {
      alternateKey = alternatePairKey(block.action);
      id =
        ctx.alternateLastSkillByPair?.[alternateKey] ===
        block.action.firstSkillId
          ? block.action.secondSkillId
          : block.action.firstSkillId;
    } else {
      id = resolveRole?.(block.action.role) ?? null;
    }
    if (!id) continue;
    if (!conditionPasses(block.condition, ctx, id)) { onConditionRejected?.(block); continue; }
    if (!isUsable(id)) continue;
    out.push({
      kind: "skill",
      skillId: id,
      ...(alternateKey ? { alternatePairKey: alternateKey } : {}),
    });
  }
  return out;
}

// 패턴 경로 스킬 "평타 기준 보너스" 배율 (C3 — proc 은퇴 재밸런스, "위력 중립"). 패턴은 proc 없이
// 확정 발동이라 스킬 빈도가 ~5배. 단순 ×배율로 깎으면 강스킬은 중립이어도 약스킬·DoT 빌드는 평타
// 이하로 너프된다(빌드별 중립 불가) → combatShared 에서 평타 바닥은 보존하고 그 위 초과분만 이 배율로
// 깎는다(패턴피해 = 평타바닥 + max(0, 스킬피해 − 평타바닥) × 이값). sim 캘리브 다이얼 — 작을수록 약함.
//   캘리브(2026-06-07 sim, 4빌드): 0.14 → 전사~중립·도적~중립·마법 +23%(강아키타입 잔여 outlier),
//   전 빌드 너프 0. 옛 flat 0.28(전사+38%·마법+56%) 대비 인플레 절반.
export const V2_PATTERN_SKILL_POWER_MULT = 0.14;

// PR2/3 — 차수별 스킬 위력 통과율. 스킬일수록 평타 초과분을 더 많이 반영해 "쓸 가치"(SP·MP 비용)를
//   보답. 전투 시점 곱이라 skillPowerScore(=SP 비용)는 불변 — 스킬 = 데미지↑·SP 불변(값어치↑).
//   PR3: 기본선 전반 상향(t1 0.14→0.18 등) — 기본 스킬도 평타보다 우위. 옛 0.14 "위력 중립"(스킬≈평타)
//   은 "SP 써도 평타와 비슷=값어치 없음"이라, 빌드 다양성 적은 현 단계에서 폐기. 라이브 watch 다이얼.
export const V2_PATTERN_SKILL_POWER_MULT_BY_TIER: Record<1 | 2 | 3, number> = {
  1: 0.18,
  2: 0.24,
  3: 0.32,
};

// 직접 피해 스킬의 공격력 기반선. 고정 기본 피해 대신 장비 성장(공격력/마법공격력)이 스킬에도
// 그대로 이어지게 한다. 다단 스킬은 combatShared 에서 이 총계수를 타격 수로 나눈다.
export const V2_SKILL_ATTACK_BASE_COEF_BY_TIER: Record<1 | 2 | 3, number> = {
  1: 1.3,
  2: 1.5,
  3: 1.75,
};

// DEX/LUK/SPI/DEF 등 특화 스탯 스킬은 공격 기반선과 특화 계수를 합산한다. 특화 계수 자체가
// 추가 피해이므로 순수 공격기보다 낮은 공격 기반선을 쓰고, 아래 평타 최저 배율로 가치 하한을 보장한다.
export const V2_SKILL_HYBRID_ATTACK_BASE_COEF_BY_TIER: Record<1 | 2 | 3, number> = {
  1: 0.9,
  2: 1.05,
  3: 1.2,
};

// 스킬이 장비 공격력뿐 아니라 육성한 주·특화 스탯에도 더 민감하게 성장하도록 직접 스탯
// 기여분만 높인다. 공격력 기반선·최대 HP 비례·조건부 배수·DoT 계수에는 적용하지 않는다.
export const V2_DIRECT_SKILL_STAT_COEF_MULT = 1.15;
export const V2_HEAL_SKILL_STAT_COEF_MULT = 1.1;

function scaledSkillStatCoef(statCoef: number, multiplier: number): number {
  return Math.round((statCoef * multiplier + 1e-9) * 1_000_000) / 1_000_000;
}

export function v2SpecializedSkillStatCoef(
  statCoef: number,
  scaling?: string,
): number {
  return scaling === "maxHp"
    ? statCoef
    : scaledSkillStatCoef(statCoef, V2_DIRECT_SKILL_STAT_COEF_MULT);
}

export function v2SkillHealStatCoef(statCoef: number): number {
  return scaledSkillStatCoef(statCoef, V2_HEAL_SKILL_STAT_COEF_MULT);
}

// 순수 물리/마법 공격기는 공격력 계수만 받으면 레벨업으로 쌓은 STR/INT보다 무기 위력에 성장이
// 치우친다. 라이브 기준 공격력≈1000/주스탯≈300에서 총 피해가 거의 같도록 공격력 예산을 직접
// 주스탯 항으로 옮긴다. 그보다 오래 주스탯을 수행한 캐릭터는 비용에 맞는 추가 보상을 받는다.
// 혼합형(def/dex/luk/spi/all/maxHp)은 단위가 다르므로 이 표를 공유하지 않고 기존 산식을 유지한다.
const V2_PURE_SKILL_PRIMARY_STAT_FORMULA_BY_TIER = {
  physical: {
    1: { attackTransfer: 0.22, primaryStatCoef: 0.5 },
    2: { attackTransfer: 0.38, primaryStatCoef: 0.9 },
    3: { attackTransfer: 0.55, primaryStatCoef: 1.3 },
  },
  magic: {
    1: { attackTransfer: 0.25, primaryStatCoef: 0.35 },
    2: { attackTransfer: 0.42, primaryStatCoef: 0.65 },
    3: { attackTransfer: 0.65, primaryStatCoef: 1.1 },
  },
} as const;

// STR/INT의 공격력 환산이 0.35에서 0.7로 늘어난 만큼 순수 스킬의 직접 주스탯 계수에서
// 같은 피해 기여분을 옮긴다. 특화 스킬은 직접 STR/INT 항이 없으므로 이 보정을 쓰지 않는다.
export const V2_PRIMARY_STAT_ATTACK_CONVERSION_GAIN = 0.35;

/** 순수 직접 피해 효과 1개의 공격력 계수와 STR/INT 계수. 다단기는 총계수를 타수로 나눈다. */
export function v2PureSkillFormulaCoefficients({
  tier,
  scaling,
  directDamageEffectCount,
  resolvedAttackCoef,
}: {
  tier: 1 | 2 | 3;
  scaling: "physical" | "magic";
  directDamageEffectCount: number;
  resolvedAttackCoef: number;
}): {
  attackCoef: number;
  primaryStatCoef: number;
  uncompensatedPrimaryStatCoef: number;
} {
  const hitCount = Math.max(1, directDamageEffectCount);
  const formula = V2_PURE_SKILL_PRIMARY_STAT_FORMULA_BY_TIER[scaling][tier];
  const attackCoef = Math.max(
    0,
    resolvedAttackCoef - formula.attackTransfer / hitCount,
  );
  const previousPrimaryStatCoef =
    scaledSkillStatCoef(
      formula.primaryStatCoef,
      V2_DIRECT_SKILL_STAT_COEF_MULT,
    ) / hitCount;
  return {
    attackCoef,
    uncompensatedPrimaryStatCoef: previousPrimaryStatCoef,
    primaryStatCoef: Math.max(
      0,
      scaledSkillStatCoef(
        previousPrimaryStatCoef -
          attackCoef * V2_PRIMARY_STAT_ATTACK_CONVERSION_GAIN,
        1,
      ),
    ),
  };
}

/** 직접 피해 효과 1개의 실제 공격력 계수. 기본 계수는 스킬 전체 타수에 나눠 적용한다. */
export function v2SkillAttackCoef({
  tier,
  statCoef,
  specialized,
  directDamageEffectCount,
  attackCoef,
}: {
  tier: 1 | 2 | 3;
  statCoef: number;
  specialized: boolean;
  directDamageEffectCount: number;
  attackCoef?: number;
}): number {
  if (attackCoef != null) return attackCoef;
  const hitCount = Math.max(1, directDamageEffectCount);
  if (specialized) {
    return V2_SKILL_HYBRID_ATTACK_BASE_COEF_BY_TIER[tier] / hitCount;
  }
  return Math.max(
    statCoef,
    V2_SKILL_ATTACK_BASE_COEF_BY_TIER[tier] / hitCount,
  );
}

// 패턴 스킬은 초과 피해 통과율로 빈도를 제어하되, SP·MP를 쓰는 직접 공격이 평타보다 약해지지 않도록
// 차수별 최소 가치를 보장한다. 조건부 추가 피해와 DoT는 기존 별도 보정을 유지한다.
export const V2_PATTERN_SKILL_MIN_BASIC_MULT_BY_TIER: Record<1 | 2 | 3, number> = {
  1: 1.3,
  2: 1.5,
  3: 1.75,
};

// 패턴 경로 DoT(출혈·중독·연소) 틱 위력 배율. DoT 도 확정 발동으로 ~5배 자주 적용돼(특히 saturate
// 하는 독·연소) 빈도 이득이 큼. 평타 등가가 없어 보너스 모델 대신 단순 배율로 throttle — 직타가 이미
// 평타 바닥으로 보호되므로 이 값으로 DoT 만 깎아도 DoT 빌드가 평타 이하로 안 떨어진다. sim 캘리브:
//   0.35 → 도적(독)~중립·마법 burn outlier 완화. (off 경로/몹 cast 는 미적용 — viaPattern 게이트.)
export const V2_PATTERN_DOT_POWER_MULT = 0.35;

// 기본 패턴 — 장착 스킬을 슬롯 순서대로 "항상 → 스킬" 블록으로. 커스텀 패턴(C2 UI) 없을 때의
// 폴백 + 기존 캐릭 마이그(옛 슬롯순서 발동을 재현, 단 procChance 없이 확정 발동).
export function defaultPatternFromEquipped(
  equipped: readonly string[],
): V2CombatPattern {
  return {
    blocks: equipped.map((skillId) => ({
      condition: { kind: "always" as const },
      action: { kind: "skill" as const, skillId },
    })),
  };
}

// === 저장/파싱 (C2 — 커스텀 패턴 영속) ================================
// 손상/구버전 raw 도 안전하게 정규화: 블록 단위 검증, 알 수 없는 조건·행동 kind 나 잘못된
// 파라미터는 그 블록을 drop(통째 폐기 아님). skillId 는 문자열만 확인(실재 여부는 런타임 게이트).
export const V2_COMBAT_PATTERN_MAX_BLOCKS = 16; // 폭주 방지 상한.
export const V2_COMBAT_PATTERN_MAX_SUBCONDITIONS = 4;
const V2_COMBAT_PATTERN_MAX_CONDITION_DEPTH = 2;

function isFinitePct(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isStatKey(value: unknown): value is StatKey {
  return (
    typeof value === "string" &&
    (STAT_KEYS as readonly string[]).includes(value)
  );
}

function parseCondition(raw: unknown, depth = 0): V2CombatCondition | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  switch (c.kind) {
    case "always":
      return { kind: "always" };
    case "all":
    case "any": {
      if (depth >= V2_COMBAT_PATTERN_MAX_CONDITION_DEPTH) return null;
      if (!Array.isArray(c.conditions)) return null;
      const conditions = c.conditions
        .slice(0, V2_COMBAT_PATTERN_MAX_SUBCONDITIONS)
        .map((child) => parseCondition(child, depth + 1))
        .filter((child): child is V2CombatCondition => child != null);
      if (conditions.length === 0) return null;
      return { kind: c.kind, conditions };
    }
    case "self_hp":
    case "self_mp":
    case "enemy_hp": {
      const op = c.op === "below" || c.op === "above" ? c.op : null;
      if (!op || !isFinitePct(c.pct)) return null;
      return { kind: c.kind, op, pct: Math.max(0, Math.min(100, c.pct)) };
    }
    case "enemy_weapon": {
      const weaponType = c.weaponType;
      return weaponType === "greatsword" || weaponType === "staff" ||
        weaponType === "bow" || weaponType === "dagger"
        ? { kind: "enemy_weapon", weaponType }
        : null;
    }
    case "enemy_max_mp": {
      const op = c.op === "atLeast" || c.op === "atMost" ? c.op : null;
      return op && typeof c.value === "number" && Number.isSafeInteger(c.value) && c.value >= 0
        ? { kind: "enemy_max_mp", op, value: c.value }
        : null;
    }
    case "formula_completion":
      return typeof c.active === "boolean"
        ? { kind: "formula_completion", active: c.active }
        : null;
    case "self_shield": {
      if (typeof c.active === "boolean") {
        return { kind: "self_shield", active: c.active };
      }
      const op = c.op === "atMost" || c.op === "atLeast" ? c.op : null;
      if (!op || !isFinitePct(c.value)) return null;
      return {
        kind: "self_shield",
        op,
        value: Math.max(0, Math.floor(c.value)),
      };
    }
    case "self_buff": {
      if (typeof c.stat !== "string" || typeof c.active !== "boolean") return null;
      return { kind: "self_buff", stat: c.stat as StatKey, active: c.active };
    }
    case "self_buff_pct": {
      const target =
        c.target === "evasion" ||
        c.target === "crit" ||
        c.target === "damageReduction" ||
        c.target === "reflectDamage" ||
        c.target === "regen" ||
        c.target === "guaranteedEvade" ||
        c.target === "duelistDeclaration" ||
        c.target === "berserkerFinisher" ||
        c.target === "berserkerDeathOvercome"
          ? c.target
          : null;
      if (!target || typeof c.active !== "boolean") return null;
      return { kind: "self_buff_pct", target, active: c.active };
    }
    case "self_resource": {
      const resource =
        c.resource === "windCurrent" ||
        (c.resource === "pain" || c.resource === "darkSanctuary" || c.resource === "painAbsolution" || c.resource === "painCondemnation" || c.resource === "darkSanctuaryUsed") ||
        c.resource === "holyPower" ||
        c.resource === "sanctuary" ||
        c.resource === "impact" ||
        c.resource === "ironWallReflect" ||
        c.resource === "inscription" ||
        c.resource === "weight" ||
        c.resource === "physicalWard" ||
        c.resource === "magicWard" ||
        c.resource === "purificationWard" ||
        c.resource === "bloodlineBurstReady" ||
        c.resource === "crystalFocus" ||
        (MUTANT_LINE_PATTERN_RESOURCES as readonly unknown[]).includes(c.resource) ||
        (BOSS_UNIQUE_PATTERN_RESOURCES as readonly unknown[]).includes(c.resource)
          ? (c.resource as V2PatternSelfResource)
          : null;
      const op =
        c.op === "atLeast" || c.op === "atMost" || c.op === "none"
          ? c.op
          : null;
      if (!resource || !op || !isFinitePct(c.value)) return null;
      return {
        kind: "self_resource",
        resource,
        op,
        value: Math.max(0, Math.floor(c.value)),
      };
    }
    case "enemy_status": {
      const tag =
        c.tag === "bleed" ||
        c.tag === "poison" ||
        c.tag === "vuln" ||
        c.tag === "frostChill"
          ? c.tag
          : null;
      const op =
        c.op === "atLeast" || c.op === "atMost" || c.op === "none"
          ? c.op
          : null;
      if (!tag || !op || !isFinitePct(c.stacks)) return null;
      const metric =
        (tag === "bleed" || tag === "poison") &&
        c.metric === "remainingTurns"
          ? "remainingTurns"
          : undefined;
      return {
        kind: "enemy_status",
        tag,
        ...(metric ? { metric } : {}),
        op,
        stacks: Math.min(
          tag === "frostChill" ? 5 : Number.MAX_SAFE_INTEGER,
          Math.max(0, Math.floor(c.stacks)),
        ),
      };
    }
    case "enemy_debuff": {
      const target =
        c.target === "vulnerability" ||
        c.target === "damageDown" ||
        c.target === "skillProcDown" ||
        c.target === "healReduction" ||
        c.target === "dotVulnerability"
          ? c.target
          : isStatKey(c.target)
            ? c.target
            : null;
      if (!target || typeof c.active !== "boolean") return null;
      return { kind: "enemy_debuff", target, active: c.active };
    }
    case "turn": {
      const op =
        c.op === "atMost" || c.op === "atLeast" || c.op === "every" ? c.op : null;
      if (!op || !isFinitePct(c.value)) return null;
      return { kind: "turn", op, value: Math.max(1, Math.floor(c.value)) };
    }
    default:
      return null;
  }
}

function parseAction(raw: unknown): V2CombatAction | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  if (a.kind === "basic_attack") return { kind: "basic_attack" };
  if (a.kind === "skill" && typeof a.skillId === "string" && a.skillId.length > 0) {
    return { kind: "skill", skillId: a.skillId };
  }
  if (
    a.kind === "alternate" &&
    typeof a.firstSkillId === "string" &&
    a.firstSkillId.length > 0 &&
    typeof a.secondSkillId === "string" &&
    a.secondSkillId.length > 0
  ) {
    return {
      kind: "alternate",
      firstSkillId: a.firstSkillId,
      secondSkillId: a.secondSkillId,
    };
  }
  if (
    a.kind === "role" &&
    (a.role === "main_attack" ||
      a.role === "heal" ||
      a.role === "buff" ||
      a.role === "debuff")
  ) {
    return { kind: "role", role: a.role };
  }
  return null;
}

export function parseCombatPattern(raw: unknown): V2CombatPattern {
  if (!raw || typeof raw !== "object") return { blocks: [] };
  const rawBlocks = (raw as { blocks?: unknown }).blocks;
  if (!Array.isArray(rawBlocks)) return { blocks: [] };
  // 비정상 거대 입력은 통째 거부(상한 16의 8배 초과 = 손상/공격). 전부 순회 전에 컷.
  if (rawBlocks.length > V2_COMBAT_PATTERN_MAX_BLOCKS * 8) return { blocks: [] };
  const blocks: V2CombatBlock[] = [];
  for (const rb of rawBlocks) {
    if (blocks.length >= V2_COMBAT_PATTERN_MAX_BLOCKS) break;
    if (!rb || typeof rb !== "object") continue;
    const condition = parseCondition((rb as { condition?: unknown }).condition);
    const action = parseAction((rb as { action?: unknown }).action);
    if (!condition || !action) continue;
    blocks.push({ condition, action });
  }
  return { blocks };
}

// === 프리셋 (C4 — 명명 패턴 라이브러리) =================================
// 플레이어가 패턴을 이름 붙여 여러 개 저장해두고 빠르게 바꿔 끼우는 라이브러리. 엔진이 쓰는 "활성
// 패턴"(V2SkillsState.pattern)과는 별개 — 프리셋 불러오기 = 그 블록을 활성 패턴으로 적용(combat-
// pattern 라우트). 엔진은 프리셋을 모름(C4 는 순수 저장+UI). 보스용/사냥용 등 빌드 스왑 용도.
export const V2_COMBAT_PATTERN_MAX_PRESETS = 8; // 폭주 방지 상한.
export const V2_COMBAT_PRESET_NAME_MAXLEN = 24;

export type V2CombatPreset = { name: string; pattern: V2CombatPattern };

// 손상/구버전 raw 도 안전하게 정규화: 항목 단위 검증, 이름 없는 항목 drop, 이름 trim+길이 클램프,
// pattern 은 parseCombatPattern 재사용(블록 단위 drop). 상한 초과분은 잘라낸다.
export function parseCombatPresets(raw: unknown): V2CombatPreset[] {
  if (!Array.isArray(raw)) return [];
  // 비정상 거대 입력은 통째 거부(상한의 8배 초과 = 손상/공격). 전부 순회 전에 컷.
  if (raw.length > V2_COMBAT_PATTERN_MAX_PRESETS * 8) return [];
  const out: V2CombatPreset[] = [];
  const seen = new Set<string>(); // 이름 = 키(UI React key·덮어쓰기 의미) — 중복 이름 drop(first-wins).
  for (const rp of raw) {
    if (out.length >= V2_COMBAT_PATTERN_MAX_PRESETS) break;
    if (!rp || typeof rp !== "object") continue;
    const nameRaw = (rp as { name?: unknown }).name;
    const name =
      typeof nameRaw === "string"
        ? nameRaw.trim().slice(0, V2_COMBAT_PRESET_NAME_MAXLEN)
        : "";
    if (!name || seen.has(name)) continue; // 이름 없음/중복 → drop.
    seen.add(name);
    const pattern = parseCombatPattern((rp as { pattern?: unknown }).pattern);
    out.push({ name, pattern });
  }
  return out;
}
