// 룬 전투 효과의 공용 진입점. 엔진은 대상 스킬을 판정하는 지점에서 이 값으로 규칙을 바꾼다.
//   값이 없으면(룬 없음·대상 스킬 미장착) 지금 동작 그대로다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";
import { V2_SKILLS, type V2SkillDefinition, type V2SkillEffect, type V2SkillId } from "@/adventure/data/v2/v2Skills";
import type { PlayerCombat } from "./engineState";
import { manaBarrierSecretStats } from "./skillSecretCustom/mana_barrier";
import { windCurrentAfterDodge } from "./skillSecretCustom/crystal_artillery";
import { accuracySecretStats } from "./skillSecretCustom/precision_hunters";
import { balancedStatsSecretStats } from "./skillSecretCustom/red_berserkers";
import { amplifySecretStats } from "./skillSecretCustom/frozen_legion";
import { hybridSecretStats } from "./skillSecretCustom/runaway_machines";
import { triadSecretStats } from "./skillSecretCustom/shadow_stalkers";
import { secretFlagsAfterDodge } from "./skillSecretModifiers";
import type { SecretFlag } from "@/adventure/data/v2/skillSecretFrames";
import { countedMagicVulnStacks } from "./magicVulnStacks";

export function skillSecretValue(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  kindId: SkillSecretKindId,
): number | undefined {
  return effects?.find((effect) => effect.kindId === kindId)?.value;
}

/** 결사: 극한일격이 검의 두 개를 주는 체력 비율(기본 40%). */
export function limitStrikeLowHpRatio(
  effects: readonly SkillSecretCombatEffect[] | undefined,
): number {
  return (skillSecretValue(effects, "gyeolsa") ?? 40) / 100;
}

/**
 * 능력치 단계에서 바로 거는 룬. 전투 시작 전에 한 번 적용한다.
 *   간파: 갑주 간파 I의 방어 감소가 마법 공격에도 걸린다(마법 방어 n% 감소).
 */
export function withSkillSecretPassives(player: PlayerCombat): PlayerCombat {
  let next = [manaBarrierSecretStats, balancedStatsSecretStats, accuracySecretStats, hybridSecretStats, triadSecretStats, amplifySecretStats]
    .reduce((stats, apply) => apply(stats), player);
  const ganpa = skillSecretValue(player.skillSecrets, "ganpa");
  if (ganpa !== undefined) {
    next = { ...next, enemyMagicDefReductionPct: (next.enemyMagicDefReductionPct ?? 0) + ganpa };
  }
  // 사연: 천룡의 호흡 절초가 셋째 적중마다, 폭발 피해 30% → n%.
  const sayeon = skillSecretValue(player.skillSecrets, "sayeon");
  if (sayeon !== undefined) {
    const breathPct = V2_SKILLS.v2c_celestialdragon_breath.passive?.comboFinisherBonusPct ?? 0;
    next = {
      ...next,
      comboFinisherBonusPct: (next.comboFinisherBonusPct ?? 0) - breathPct + sayeon,
      comboFinisherPeriod: SAYEON_COMBO_PERIOD,
    };
  }
  // 동결: 빙점 지배의 빙결 지연 40%를 버리고(다른 출처가 더 크면 유지) 빙결 피해 50% → n%.
  const donggyeol = skillSecretValue(player.skillSecrets, "donggyeol");
  if (donggyeol !== undefined) {
    const freezing = V2_SKILLS.v2c_cryomancer_freezingpoint.passive;
    const delay = next.freezeDelayPct ?? 0;
    next = {
      ...next,
      freezeDamagePct: (next.freezeDamagePct ?? 0) - (freezing?.freezeDamagePct ?? 0) + donggyeol,
      freezeDelayPct: delay > (freezing?.freezeDelayPct ?? 0) ? delay : undefined,
    };
  }
  // 과전: 과충전의 마법 스킬 피해 +5%를 빼고 MP 50% 이상일 때만 +n%(엔진 판정).
  if (skillSecretValue(player.skillSecrets, "gwajeon") !== undefined) {
    const overchargePct = V2_SKILLS.v2c_lightningmage_overcharge.passive?.magicSkillDamagePct ?? 0;
    next = { ...next, magicSkillDamagePct: (next.magicSkillDamagePct ?? 0) - overchargePct };
  }
  return next;
}

/** 잠영: 적 적중도 감소 최대 중첩. */
export const JAMYEONG_MAX_STACKS = 3;
/** 사연: 절초 주기. */
export const SAYEON_COMBO_PERIOD = 3;

/** 전투 안에서만 쓰는 룬 상태. 전투가 끝나면 버린다. */
export type SkillSecretRuntime = {
  /** 전투당 한 번 스킬을 이번 전투에 쓴 횟수(두 번 쓰게 하는 룬이 있을 때만 센다). */
  onceUses?: Partial<Record<V2SkillId, number>>;
  /** 허보: 회피한 뒤 다음 물리 스킬 피해 보너스 대기. */
  heoboReady?: boolean;
  /** 방전: 치명타가 아닌 스킬로 쌓은 전류(최대 3). */
  bangjeonCharge?: number;
  /** 월영: 회피한 뒤 다음 피해 스킬 치명타 피해 보너스 대기. */
  wolyeongReady?: boolean;
  /** 잠영: 회피로 쌓은 적 적중도 감소 중첩(최대 3, 전투 동안). */
  jamyeongStacks?: number;
  /** 영옥: 빙결을 일으켰을 때 적(상대)의 완료 행동 수. 같으면 아직 빙결 중이다. */
  frozenAtEnemyAction?: number;
  /** 마지막으로 적을 빙결시킨 때의 내 행동 수("빙결시킨 뒤" 조건을 쓰는 룬을 낀 때만 적는다). */
  freezeAction?: number;
  /** 부동: 마지막 시전이 끝났을 때 보호막이 있었는지. 다음 시전 한 번은 보호막이 없어도 조건을 채운다. */
  budongShielded?: boolean;
  /** 분영: 그림자 도약을 쓴 뒤 아직 확정 회피 되돌려받기를 굴리지 않았다. */
  bunyeongReady?: boolean;
  /** 틀 종류의 "다음 행동" 표시(skillSecretModifiers.ts). */
  flags?: readonly SecretFlag[];
  /** 공격 스킬이 이어질 때 세는 횟수(SecretStreak). 쓰는 룬이 있을 때만 적는다. */
  hitStreak?: number;
  critStreak?: number;
  critDrought?: number;
  /** 마지막으로 회복 스킬을 쓴 때의 내 행동 수("회복 스킬을 쓴 뒤 몇 행동 동안" 조건). 쓰는 룬이 있을 때만 적는다. */
  healAction?: number;
};

function isPhysicalDamageSkill(def: V2SkillDefinition): boolean {
  const damage = def.effects.filter((effect) => effect.kind === "damage");
  return damage.length > 0 && damage.every((effect) => effect.kind === "damage" && effect.scaling !== "magic");
}

/** 회피에 성공했을 때 켜지는 룬 상태. 해당 룬이 없으면 같은 객체를 돌려준다. */
export function skillSecretRuntimeAfterDodge(
  runtime: SkillSecretRuntime | undefined,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): SkillSecretRuntime | undefined {
  let next = runtime;
  if (skillSecretValue(effects, "heobo") !== undefined) next = { ...next, heoboReady: true };
  if (skillSecretValue(effects, "wolyeong") !== undefined) next = { ...next, wolyeongReady: true };
  if (skillSecretValue(effects, "jamyeong") !== undefined) {
    next = { ...next, jamyeongStacks: Math.min(JAMYEONG_MAX_STACKS, (next?.jamyeongStacks ?? 0) + 1) };
  }
  const flags = secretFlagsAfterDodge(next?.flags, effects);
  if (flags !== next?.flags) next = { ...next, flags };
  return next;
}

/** 이번 스킬의 최종 피해 +%(판정형 룬). 엔진의 스킬 최종 피해 보정에 더한다. */
export function skillSecretCastDamagePct(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  runtime: SkillSecretRuntime | undefined,
  def: V2SkillDefinition | undefined,
  critical: boolean,
  /** 적(상대)의 완료 행동 수. 영옥의 빙결 중 판정. */
  enemyActions: number,
): number {
  if (!effects || !def) return 0;
  let pct = 0;
  const yeongok = def.id === "v2c_frostsovereign_eternalprison" ? skillSecretValue(effects, "yeongok") : undefined;
  if (yeongok !== undefined && runtime?.frozenAtEnemyAction === enemyActions) pct += yeongok;
  const seongno = skillSecretValue(effects, "seongno");
  if (seongno !== undefined && !critical) pct += seongno;
  const heobo = skillSecretValue(effects, "heobo");
  if (heobo !== undefined && runtime?.heoboReady && isPhysicalDamageSkill(def)) pct += heobo;
  return pct;
}

/** 천양: 명궁의 안목이 적중도 초과분을 공격력으로 바꾸는 비율 45% → n%. 안목이 없으면(비율 0) 그대로. */
export function cheonyangAccuracyToAtkCoef(
  coef: number,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): number {
  const pct = skillSecretValue(effects, "cheonyang");
  if (pct === undefined || coef <= 0) return coef;
  return coef - (V2_SKILLS.v2c_marksman_insight.passive?.accuracyToAtkCoef ?? 0) + pct / 100;
}

/** 전투당 한 번 스킬을 두 번 쓰게 하는 종류. */
const SECOND_USE_KINDS: Partial<Record<V2SkillId, SkillSecretKindId>> = {
  v2c_lawguardian_inviolable: "jaerim",
};

/** 두 번째 사용 룬 수치(대상 스킬에 그 룬이 있을 때만). */
export function onceSkillSecondUseValue(
  skillId: V2SkillId,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): number | undefined {
  const kindId = SECOND_USE_KINDS[skillId];
  return kindId ? skillSecretValue(effects, kindId) : undefined;
}

export function onceSkillUses(runtime: SkillSecretRuntime | undefined, skillId: V2SkillId): number {
  return runtime?.onceUses?.[skillId] ?? 0;
}

type OnceCastAttacker = {
  skillSecrets?: readonly SkillSecretCombatEffect[];
  skillSecretRuntime?: SkillSecretRuntime;
};

/**
 * 첫 사용 뒤 두 번째를 쓸 수 있을 때의 재사용 대기. 첫 사용 효과가 끝난 뒤에 열린다.
 *   두 번째 사용이 없으면 undefined(원래 전투당 한 번 대기).
 */
export function skillSecretOnceCooldown(
  def: V2SkillDefinition,
  attacker: OnceCastAttacker,
): number | undefined {
  if (onceSkillSecondUseValue(def.id, attacker.skillSecrets) === undefined) return undefined;
  if (onceSkillUses(attacker.skillSecretRuntime, def.id) > 0) return undefined;
  const turns = def.effects.map((effect) => ("turns" in effect ? Number(effect.turns) || 0 : 0));
  return Math.max(1, ...turns) + 1;
}

/** 두 번째 사용 룬이 있으면 이번 사용을 센 다음 상태를 돌려준다. */
export function skillSecretCastRuntime(
  def: V2SkillDefinition,
  attacker: OnceCastAttacker,
): { skillSecretRuntime?: SkillSecretRuntime } {
  let runtime = attacker.skillSecretRuntime;
  if (def.oncePerBattle && onceSkillSecondUseValue(def.id, attacker.skillSecrets) !== undefined) {
    runtime = {
      ...runtime,
      onceUses: { ...runtime?.onceUses, [def.id]: onceSkillUses(runtime, def.id) + 1 },
    };
  }
  if (runtime?.heoboReady && isPhysicalDamageSkill(def)) runtime = { ...runtime, heoboReady: false };
  if (def.id === "v2c_shadow_shadowstep" && skillSecretValue(attacker.skillSecrets, "bunyeong") !== undefined) {
    runtime = { ...runtime, bunyeongReady: true };
  }
  return runtime === attacker.skillSecretRuntime ? {} : { skillSecretRuntime: runtime };
}

/** 흉음: 마법 취약 중첩마다 중독·화상·출혈 피해 +n%. 마법 피해가 아니라 10중첩까지만 센다. */
export function omenDotDamage(
  damage: number,
  effects: readonly SkillSecretCombatEffect[] | undefined,
  magicVulnStacks: number,
): number {
  const pct = skillSecretValue(effects, "heungeum");
  if (pct === undefined || damage <= 0 || magicVulnStacks <= 0) return damage;
  return Math.floor(damage * (1 + (countedMagicVulnStacks(magicVulnStacks, false) * pct) / 100));
}

/** 회피 지점(PvE 적 공격 회피·PvP 회피)에서 부른다. 바뀐 게 없으면 같은 객체. */
export function withSkillSecretDodge<T extends { stacks: { skillSecretRuntime?: SkillSecretRuntime; windCurrent?: number } }>(
  holder: T,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): T {
  const runtime = skillSecretRuntimeAfterDodge(holder.stacks.skillSecretRuntime, effects);
  const windCurrent = windCurrentAfterDodge(holder.stacks.windCurrent, effects);
  const stacks = {
    ...(runtime !== holder.stacks.skillSecretRuntime ? { skillSecretRuntime: runtime } : {}),
    ...(windCurrent !== holder.stacks.windCurrent ? { windCurrent } : {}),
  };
  return Object.keys(stacks).length === 0 ? holder : { ...holder, stacks: { ...holder.stacks, ...stacks } };
}

/** 피해 효과별 damagePct를 모은다. 타별 분배 값은 바로 고치고, 시전 총피해는 패턴 보정 뒤 scale로 맞춘다. */
export function skillSecretHitWeights() {
  let raw = 0;
  let weighted = 0;
  return {
    weigh(hitDamages: number[], damagePct: number | undefined): void {
      const last = hitDamages.length - 1;
      const hit = hitDamages[last] ?? 0;
      const scaled = (hit * (damagePct ?? 100)) / 100;
      raw += hit;
      weighted += scaled;
      if (damagePct != null) hitDamages[last] = scaled;
    },
    scale(damage: number): number {
      return raw > 0 && weighted !== raw ? Math.round((damage * weighted) / raw) : damage;
    },
  };
}

/**
 * 일섬: 일검필살의 한 번 때리는 물리 스킬 피해 보너스가 직접 피해 효과가 정확히 둘인 물리 공격 스킬에도
 * 걸린다(그때는 n%). 일검필살 보너스가 없거나 조건이 안 맞으면 0.
 */
export function ilseomTwoHitPct(
  category: V2SkillDefinition["category"],
  directDamageEffects: readonly V2SkillEffect[],
  effects: readonly SkillSecretCombatEffect[] | undefined,
  singleHitPct: number | undefined,
): number {
  const pct = skillSecretValue(effects, "ilseom");
  if (pct === undefined || !((singleHitPct ?? 0) > 0) || category !== "attack" || directDamageEffects.length !== 2) return 0;
  return directDamageEffects.every(
    (effect) => effect.kind === "damage" && effect.scaling !== "magic" && effect.scaling !== "spi",
  ) ? pct : 0;
}
