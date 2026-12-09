// 판정형 비결(연뢰·방전·과전) — 엔진이 시전 피해를 정하는 지점에서 부른다.
//   비결이 없으면 0·{}를 돌려주고 난수도 굴리지 않는다(기존 난수 흐름 보존).
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";
import { combatRandom } from "./combatRandom";
import { skillSecretValue, type SkillSecretRuntime } from "./skillSecretEffects";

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

/** 방전: 이번 스킬 치명타에 더할 치명타 피해 %(전류 × n). */
export function bangjeonCritDmgPct(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  runtime: SkillSecretRuntime | undefined,
): number {
  const pct = skillSecretValue(effects, "bangjeon");
  return pct === undefined ? 0 : (runtime?.bangjeonCharge ?? 0) * pct;
}

/** 시전 뒤 비결 상태. 시전 정의가 바꾼 상태(재림·분영·허보)에 방전 전류를 더한다. 그대로면 {}. */
export function skillSecretRuntimeAfterCast(
  before: SkillSecretRuntime | undefined,
  castRuntime: SkillSecretRuntime | undefined,
  effects: readonly SkillSecretCombatEffect[] | undefined,
  damaged: boolean,
  critical: boolean,
): { skillSecretRuntime?: SkillSecretRuntime } {
  let runtime = castRuntime ?? before;
  if (damaged && skillSecretValue(effects, "bangjeon") !== undefined) {
    const charge = runtime?.bangjeonCharge ?? 0;
    runtime = { ...runtime, bangjeonCharge: critical ? 0 : Math.min(BANGJEON_MAX_CHARGE, charge + 1) };
  }
  return runtime === before ? {} : { skillSecretRuntime: runtime };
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
