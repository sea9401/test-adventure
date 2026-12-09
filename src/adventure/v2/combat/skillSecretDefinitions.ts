// 정의를 바꾸는 비결. 공용 시전 판정(resolveV2SkillCast)이 고른 스킬 정의에 한 번 적용한다.
//   해당 비결이 없으면 원래 정의 객체를 그대로 돌려줘 결과가 지금과 같다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillDefinition } from "@/adventure/data/v2/v2Skills";
import { skillSecretValue } from "./skillSecretEffects";

/** 철옹: 막는 직접 공격 횟수. */
export const CHEOLONG_IRON_WALL_CHARGES = 4;

export function skillSecretDefinition(
  def: V2SkillDefinition,
  secrets: readonly SkillSecretCombatEffect[] | undefined,
): V2SkillDefinition {
  if (!secrets || secrets.length === 0) return def;
  switch (def.id) {
    case "v2c_ironknight_guard": {
      const pct = skillSecretValue(secrets, "cheolong");
      if (pct === undefined || !def.ironWallReflect) return def;
      return {
        ...def,
        ironWallReflect: {
          ...def.ironWallReflect,
          charges: CHEOLONG_IRON_WALL_CHARGES,
          damageReductionPct: pct,
        },
      };
    }
    default:
      return def;
  }
}
