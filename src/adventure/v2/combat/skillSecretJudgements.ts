// 판정형 비결(연뢰·방전·과전) — 엔진이 시전 피해를 정하는 지점에서 부른다.
//   비결이 없으면 0·{}를 돌려주고 난수도 굴리지 않는다(기존 난수 흐름 보존).
import { SECRET_STREAK_MAX, type SecretStreak } from "@/adventure/data/v2/skillSecretFrames";
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillDefinition, type V2SkillId } from "@/adventure/data/v2/v2Skills";
import type { BleedChangeIntent, V2Dot } from "./combatDots";
import { combatRandom } from "./combatRandom";
import { skillSecretValue, type SkillSecretRuntime } from "./skillSecretEffects";
import { nanjoClawDamage, NANJO_LOG_TEXT } from "./skillSecretCustom/bloodstained_dead";
import { sasiArrowDamage, SASI_LOG_TEXT } from "./skillSecretCustom/precision_hunters";
import { secretFlagsAfterCast, secretStreaksWatched, secretsWatchHeal } from "./skillSecretModifiers";

/** 연뢰: 낙뢰 피해(한 번 시전 피해 대비 %). */
export const YEONROE_BOLT_PCT = 30;
/** 방전: 전류 최대치. */
export const BANGJEON_MAX_CHARGE = 3;
/** 과전: 보너스가 켜지는 MP 비율(%). */
export const GWAJEON_MP_THRESHOLD_PCT = 50;

export const YEONROE_LOG_TEXT = "[연뢰 비결] 낙뢰가 한 번 더 떨어졌다.";

/** 연뢰: 천뢰격이 맞으면 n% 확률로 한 번 시전 피해의 30% 낙뢰. 실패·비결 없음이면 0. */
export function yeonroeBoltDamage(
  castSkillId: V2SkillId | null | undefined,
  effects: readonly SkillSecretCombatEffect[] | undefined,
  singleSkillDamage: number,
): number {
  if (castSkillId !== "v2c_lightningmage_thunderbolt" || singleSkillDamage <= 0) return 0;
  const chance = skillSecretValue(effects, "yeonroe");
  if (chance === undefined || combatRandom() * 100 >= chance) return 0;
  return Math.max(1, Math.round((singleSkillDamage * YEONROE_BOLT_PCT) / 100));
}

/** 시전 피해에 한 번 더 붙는 비결 타격(연뢰의 낙뢰·사시의 네 번째 화살·난조의 네 번째 할퀴기). 없으면 damage 0. */
export function secretExtraHit(
  castSkillId: V2SkillId | null | undefined,
  effects: readonly SkillSecretCombatEffect[] | undefined,
  singleSkillDamage: number,
): { damage: number; text: string } {
  const bolt = yeonroeBoltDamage(castSkillId, effects, singleSkillDamage);
  if (bolt > 0) return { damage: bolt, text: YEONROE_LOG_TEXT };
  const arrow = sasiArrowDamage(castSkillId, effects, singleSkillDamage);
  if (arrow > 0) return { damage: arrow, text: SASI_LOG_TEXT };
  return { damage: nanjoClawDamage(castSkillId, effects, singleSkillDamage), text: NANJO_LOG_TEXT };
}

/** 이번 스킬 치명타에 더할 치명타 피해 %. 방전(전류 × n) + 월영(회피 뒤 대기면 n). */
export function skillSecretCritDmgPct(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  runtime: SkillSecretRuntime | undefined,
): number {
  const bangjeon = skillSecretValue(effects, "bangjeon");
  const wolyeong = skillSecretValue(effects, "wolyeong");
  return (
    (bangjeon === undefined ? 0 : (runtime?.bangjeonCharge ?? 0) * bangjeon) +
    (wolyeong !== undefined && runtime?.wolyeongReady ? wolyeong : 0)
  );
}

/** 잠영: 회피 중첩만큼 적(상대) 적중도에서 뺄 값. */
export function jamyeongAccuracyPenalty(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  runtime: SkillSecretRuntime | undefined,
): number {
  const value = skillSecretValue(effects, "jamyeong");
  return value === undefined ? 0 : (runtime?.jamyeongStacks ?? 0) * value;
}

/** 시전 뒤 비결 상태. 시전 정의가 바꾼 상태(재림·분영·허보)에 방전 전류·월영 소비를 더한다. 그대로면 {}. */
export function skillSecretRuntimeAfterCast(
  before: SkillSecretRuntime | undefined,
  castRuntime: SkillSecretRuntime | undefined,
  effects: readonly SkillSecretCombatEffect[] | undefined,
  damaged: boolean,
  critical: boolean,
  extra: {
    /** 이번 시전이 빙결을 일으켰으면 적(상대)의 완료 행동 수(영옥). */
    frozeAtEnemyAction?: number;
    /** 이번 시전이 끝났을 때 보호막(부동). */
    shieldAfter?: number;
    /** 이번에 쓴 스킬 정의. 틀 종류의 "다음 행동" 표시를 쓰고 남긴다. */
    cast?: V2SkillDefinition;
    /** 이번 시전 시점의 내 행동 수. 회복 스킬을 쓴 때를 적는다. */
    actions?: number;
  } = {},
): { skillSecretRuntime?: SkillSecretRuntime } {
  let runtime = castRuntime ?? before;
  if (extra.frozeAtEnemyAction !== undefined && skillSecretValue(effects, "yeongok") !== undefined) {
    runtime = { ...runtime, frozenAtEnemyAction: extra.frozeAtEnemyAction };
  }
  if (extra.frozeAtEnemyAction !== undefined && extra.actions !== undefined && secretsWatchHeal(effects, "freeze")) {
    runtime = { ...runtime, freezeAction: extra.actions };
  }
  if (extra.shieldAfter !== undefined && skillSecretValue(effects, "budong") !== undefined) {
    const shielded = extra.shieldAfter > 0;
    if (runtime?.budongShielded !== shielded) runtime = { ...runtime, budongShielded: shielded };
  }
  if (damaged && runtime?.wolyeongReady) runtime = { ...runtime, wolyeongReady: false };
  if (damaged && skillSecretValue(effects, "bangjeon") !== undefined) {
    const charge = runtime?.bangjeonCharge ?? 0;
    runtime = { ...runtime, bangjeonCharge: critical ? 0 : Math.min(BANGJEON_MAX_CHARGE, charge + 1) };
  }
  if (extra.cast) {
    const flags = secretFlagsAfterCast(runtime?.flags, effects, { def: extra.cast, damaged, critical });
    if (flags !== runtime?.flags) runtime = { ...runtime, flags };
    const watched = secretStreaksWatched(effects);
    if (watched.size > 0 && extra.cast.effects.some((effect) => effect.kind === "damage")) {
      const grown = (key: SecretStreak) => Math.min(SECRET_STREAK_MAX[key], (runtime?.[key] ?? 0) + 1);
      if (watched.has("hitStreak")) runtime = { ...runtime, hitStreak: damaged ? grown("hitStreak") : 0 };
      if (damaged && watched.has("critStreak")) runtime = { ...runtime, critStreak: critical ? grown("critStreak") : 0 };
      if (damaged && watched.has("critDrought")) runtime = { ...runtime, critDrought: critical ? 0 : grown("critDrought") };
    }
    if (extra.actions !== undefined && secretsWatchHeal(effects) && extra.cast.effects.some((effect) => effect.kind === "heal")) {
      runtime = { ...runtime, healAction: extra.actions };
    }
  }
  return runtime === before ? {} : { skillSecretRuntime: runtime };
}

/** 부동: 불동의 터 보호막 조건 피해(카탈로그 20%). */
export const BUDONG_BASE_PCT = V2_SKILLS.v2c_tectomancer_ground.passive?.shieldedMagicSkillDamagePct ?? 20;

/**
 * 부동: 불동의 터 보호막 조건 피해 20% → n%. 보호막이 없어도 지난 시전이 보호막을 둔 채 끝났으면
 * 이번 시전 한 번은 그 피해를 받는다(깨진 뒤 1행동). 다른 보호막 조건 스킬 보너스에는 걸지 않는다.
 */
export function budongMagicBonusInput(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  runtime: SkillSecretRuntime | undefined,
  input: { shield: number; basePct: number; passivePct?: number },
): { shield: number; basePct: number; passivePct?: number } {
  const pct = skillSecretValue(effects, "budong");
  if (pct === undefined || !((input.passivePct ?? 0) > 0)) return input;
  const passivePct = (input.passivePct ?? 0) - BUDONG_BASE_PCT + pct;
  if (input.shield > 0 || !runtime?.budongShielded) return { ...input, passivePct };
  return { ...input, basePct: input.basePct + passivePct, passivePct };
}

/** 과전: MP가 50% 이상일 때만 마법 스킬 피해 +n%(과충전의 +5%는 능력치 단계에서 뺐다). */
export function gwajeonMagicDamagePct(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  mp: number,
  maxMp: number,
): number {
  const pct = skillSecretValue(effects, "gwajeon");
  return pct !== undefined && maxMp > 0 && mp * 100 >= maxMp * GWAJEON_MP_THRESHOLD_PCT ? pct : 0;
}

/** 혈향: 기본 공격 출혈 보너스 상한(피 냄새 직접 물리 스킬 보너스와 같은 20%). */
export const HYEOLHYANG_MAX_PCT = 20;

/** 혈향: 대상 출혈 중첩당 기본 공격 피해 +n%(배율). 비결 없음·출혈 없음이면 1. */
export function hyeolhyangBasicAttackMult(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  targetDots: readonly V2Dot[],
): number {
  const pct = skillSecretValue(effects, "hyeolhyang");
  if (pct === undefined) return 1;
  const stacks = targetDots.find((dot) => dot.tag === "bleed" && dot.turns > 0)?.stacks ?? 0;
  return 1 + Math.min(HYEOLHYANG_MAX_PCT, stacks * pct) / 100;
}

export const YEOLSANG_LOG_TEXT = "[열상 비결] 출혈을 1중첩 더 덧냈다.";

/** 열상: 상처 덧내기가 출혈을 덧낼 때 n% 확률로 1중첩 더. 실패·비결 없음이면 그대로. */
export function yeolsangBleedChange(
  change: BleedChangeIntent | undefined,
  castSkillId: V2SkillId | null | undefined,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): { change: BleedChangeIntent | undefined; note?: string } {
  if (castSkillId !== "v2c_beastwarrior_reopen" || !change || change.reason !== "refresh" || change.stacksToAdd <= 0) {
    return { change };
  }
  const chance = skillSecretValue(effects, "yeolsang");
  if (chance === undefined || combatRandom() * 100 >= chance) return { change };
  return { change: { ...change, stacksToAdd: change.stacksToAdd + 1 }, note: YEOLSANG_LOG_TEXT };
}
