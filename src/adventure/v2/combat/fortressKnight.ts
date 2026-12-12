import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";
import type { V2SkillDefinition } from "@/adventure/data/v2/v2Skills";
import { combatRandom } from "./combatRandom";
import { skillSecretValue } from "./skillSecretEffects";

export const FORTRESS_IMPACT_MAX = 3;
export const IRON_WALL_DAMAGE_REDUCTION_PCT = 30;
export const IRON_WALL_REFLECT_DEF_PCT = 180;

/** 혈벽: 직접 공격을 받을 때 확률로 얻는 보호막(최대 체력 %). */
export const HYEOLBYEOK_SHIELD_MAX_HP_PCT = 2;

/** 철벽 반사가 남아 있으면 받는 피해 감소. 비결 반극은 이 감소를 없앤다. */
export function ironWallDamageReductionPct(
  charges: number,
  secrets?: readonly SkillSecretCombatEffect[],
): number {
  if (charges <= 0 || skillSecretValue(secrets, "bangeuk") !== undefined) return 0;
  return IRON_WALL_DAMAGE_REDUCTION_PCT;
}

/**
 * 철옹: 철벽 태세를 걸 때 n% 확률로 한 번 더 막는다. 시전 해석에서 한 번만 부른다.
 *   비결이 없으면 난수를 굴리지 않고 같은 객체를 돌려준다.
 */
export function cheolongIronWall(
  wall: V2SkillDefinition["ironWallReflect"],
  secrets: readonly SkillSecretCombatEffect[] | undefined,
): V2SkillDefinition["ironWallReflect"] {
  const chance = skillSecretValue(secrets, "cheolong");
  if (!wall || chance === undefined || combatRandom() * 100 >= chance) return wall;
  return { ...wall, charges: wall.charges + 1 };
}

export type FortressReactionInput = {
  landed: boolean;
  defenderDef: number;
  impact: number;
  impactOnHit: boolean;
  ironWallReflectCharges: number;
  /** 맞는 쪽이 낀 비결(반극·완충·축격·혈벽). */
  secrets?: readonly SkillSecretCombatEffect[];
  /** 맞는 쪽의 최대 체력. 비결 보호막의 기준이다. */
  maxHp?: number;
};

export type FortressReactionResult = {
  impact: number;
  ironWallReflectCharges: number;
  ironWallReflected: boolean;
  rawReflectDamage: number;
  /** 비결(완충·혈벽)이 이번 피격으로 준 보호막. */
  secretShieldGain: number;
};

export function resolveFortressReaction(
  input: FortressReactionInput,
): FortressReactionResult {
  const impact = Math.max(0, Math.min(FORTRESS_IMPACT_MAX, input.impact));
  const charges = Math.max(0, Math.floor(input.ironWallReflectCharges));
  if (!input.landed) {
    return {
      impact,
      ironWallReflectCharges: charges,
      ironWallReflected: false,
      rawReflectDamage: 0,
      secretShieldGain: 0,
    };
  }

  const secretValue = (kindId: SkillSecretKindId) => skillSecretValue(input.secrets, kindId);
  const rolls = (chancePct: number | undefined) => chancePct !== undefined && combatRandom() * 100 < chancePct;
  const maxHp = Math.max(0, input.maxHp ?? 0);
  const ironWallReflected = charges > 0;
  // 축격: 충격을 얻는 피격에서 확률로 하나 더. 충격 방벽이 없으면 굴리지 않는다.
  const impactGain = input.impactOnHit ? 1 + (rolls(secretValue("chukgyeok")) ? 1 : 0) : 0;
  const nextImpact = Math.min(FORTRESS_IMPACT_MAX, impact + impactGain);
  // 완충: 실제로 쌓인 충격 하나마다 보호막. 혈벽: 직접 공격을 받을 때 확률로 보호막.
  const wanchung = secretValue("wanchung");
  const impactShield = wanchung !== undefined ? Math.floor((maxHp * wanchung * (nextImpact - impact)) / 100) : 0;
  const hitShield = rolls(secretValue("hyeolbyeok")) ? Math.floor((maxHp * HYEOLBYEOK_SHIELD_MAX_HP_PCT) / 100) : 0;
  return {
    impact: nextImpact,
    ironWallReflectCharges: ironWallReflected ? charges - 1 : charges,
    ironWallReflected,
    rawReflectDamage: ironWallReflected
      ? Math.floor(
          (Math.max(0, input.defenderDef) * (secretValue("bangeuk") ?? IRON_WALL_REFLECT_DEF_PCT)) / 100,
        )
      : 0,
    secretShieldGain: impactShield + hitShield,
  };
}

export type ReactiveDefenseCharges = {
  evasion: number;
  damageReduction: number;
  reflect: number;
};

export function consumeReactiveDefenseCharges(
  charges: ReactiveDefenseCharges,
  event: {
    evasionUsed: boolean;
    landed: boolean;
    reflectEligible: boolean;
  },
): ReactiveDefenseCharges {
  const consume = (value: number, used: boolean) =>
    used ? Math.max(0, value - 1) : Math.max(0, value);
  return {
    evasion: consume(charges.evasion, event.evasionUsed),
    damageReduction: consume(charges.damageReduction, event.landed),
    reflect: consume(
      charges.reflect,
      event.landed && event.reflectEligible,
    ),
  };
}
