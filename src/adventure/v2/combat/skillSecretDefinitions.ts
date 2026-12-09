// 정의를 바꾸는 비결. 공용 시전 판정(resolveV2SkillCast)이 고른 스킬 정의에 한 번 적용한다.
//   해당 비결이 없으면 원래 정의 객체를 그대로 돌려줘 결과가 지금과 같다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_DOT_PRESETS } from "@/adventure/data/v2/statusEffects";
import type { V2SkillDefinition, V2SkillEffect } from "@/adventure/data/v2/v2Skills";
import {
  onceSkillSecondUseValue,
  onceSkillUses,
  skillSecretValue,
  type SkillSecretRuntime,
} from "./skillSecretEffects";

/** 겁염: 홍련술 연소 최대 중첩. */
export const GEOBYEOM_BURN_MAX_STACKS = 2;
/** 화흔: 홍염의 낙인 지속 피해 취약 행동 수. */
export const HWAHEUN_DOT_VULN_TURNS = 5;
/** 철옹: 막는 직접 공격 횟수. */
export const CHEOLONG_IRON_WALL_CHARGES = 4;

/** 지속 피해 효과의 중첩당 피해를 pct%로. */
function scaleDot(effect: V2SkillEffect, pct: number): V2SkillEffect {
  if (effect.kind !== "dot") return effect;
  return {
    ...effect,
    flatPerStack: (effect.flatPerStack * pct) / 100,
    atkCoefPerStack: (effect.atkCoefPerStack * pct) / 100,
    pctMaxHpPerStack: (effect.pctMaxHpPerStack * pct) / 100,
  };
}

export function skillSecretDefinition(
  def: V2SkillDefinition,
  secrets: readonly SkillSecretCombatEffect[] | undefined,
  runtime?: SkillSecretRuntime,
  /** 장착 스킬. 공용 시전 판정만 넘긴다(잔불의 겁화의 심장 확인). */
  equipped?: ReadonlySet<string>,
): V2SkillDefinition {
  if (!secrets || secrets.length === 0) return def;
  switch (def.id) {
    case "v2c_archmage_collapse": {
      const pierce = skillSecretValue(secrets, "bungnak");
      if (pierce === undefined) return def;
      return {
        ...def,
        effects: def.effects
          .filter((effect) => effect.kind !== "enemyDelay")
          .map((effect) => (effect.kind === "damage" ? { ...effect, pierceDamagePct: pierce } : effect)),
      };
    }
    case "v2c_firemage_inferno": {
      const pct = skillSecretValue(secrets, "geobyeom");
      if (pct === undefined) return def;
      return {
        ...def,
        effects: def.effects.map((effect) =>
          effect.kind === "dot" && effect.tag === "burn"
            ? { ...scaleDot(effect, pct), maxStacks: GEOBYEOM_BURN_MAX_STACKS }
            : effect,
        ),
      };
    }
    case "v2c_pyromancer_brand": {
      const pct = skillSecretValue(secrets, "hwaheun");
      if (pct === undefined) return def;
      return {
        ...def,
        effects: def.effects.map((effect) =>
          effect.kind === "enemyDotVuln" ? { ...effect, pct, turns: HWAHEUN_DOT_VULN_TURNS } : effect,
        ),
      };
    }
    case "v2c_infernomancer_collapse": {
      const pct = skillSecretValue(secrets, "janbul");
      if (pct === undefined || !equipped || equipped.has("v2c_infernomancer_heart")) return def;
      return { ...def, effects: [...def.effects, scaleDot({ kind: "dot", ...V2_DOT_PRESETS.연소 }, pct)] };
    }
    case "v2c_celestialdragon_combo": {
      const pct = skillSecretValue(secrets, "yeongnin");
      if (pct === undefined) return def;
      const lastHit = def.effects.map((effect) => effect.kind).lastIndexOf("damage");
      const mult = 1 + pct / 100;
      return {
        ...def,
        effects: def.effects
          .map((effect, index) =>
            index === lastHit && effect.kind === "damage"
              ? {
                  ...effect,
                  statCoef: effect.statCoef * mult,
                  ...(effect.baseFlat != null ? { baseFlat: effect.baseFlat * mult } : {}),
                  ...(effect.attackCoef != null ? { attackCoef: effect.attackCoef * mult } : {}),
                  ...(effect.primaryStatCoef != null ? { primaryStatCoef: effect.primaryStatCoef * mult } : {}),
                }
              : effect,
          )
          .filter((effect) => effect.kind !== "enemyDelay"),
      };
    }
    case "v2c_lawguardian_inviolable": {
      const pct = onceSkillSecondUseValue(def.id, secrets);
      if (pct === undefined || onceSkillUses(runtime, def.id) !== 1) return def;
      return {
        ...def,
        effects: def.effects.map((effect) =>
          effect.kind === "shield"
            ? { ...effect, pctMaxHp: ((effect.pctMaxHp ?? 0) * pct) / 100 }
            : effect.kind === "selfBuffPct"
              ? { ...effect, pct: (effect.pct * pct) / 100 }
              : effect,
        ),
      };
    }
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
