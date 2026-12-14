// 정의를 바꾸는 룬. 공용 시전 판정(resolveV2SkillCast)이 고른 스킬 정의에 한 번 적용한다.
//   해당 룬이 없으면 원래 정의 객체를 그대로 돌려줘 결과가 지금과 같다.
import { resonanceSoloSkillId } from "@/adventure/data/v2/elementalResonance";
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_DOT_PRESETS } from "@/adventure/data/v2/statusEffects";
import type { V2SkillDefinition, V2SkillEffect } from "@/adventure/data/v2/v2Skills";
import {
  onceSkillSecondUseValue,
  onceSkillUses,
  skillSecretValue,
  type SkillSecretRuntime,
} from "./skillSecretEffects";
import { beastSecretDefinition } from "./skillSecretCustom/bloodstained_dead";
import { surgeSecretDefinition } from "./skillSecretCustom/crystal_artillery";
import { ambushSecretDefinition } from "./skillSecretCustom/precision_hunters";
import { rewriteSecretSkillDefinition } from "./skillSecretFrameDefinitions";

/** 오행: 개벽 변형의 장착 요구 주문 수. */
export const OHAENG_SPELL_COUNT = 5;
/** 빙쇄: 빙하진 한기 중첩. */
export const BINSWAE_CHILL_GAIN = 3;
/** 영옥: 영겁빙옥 한기 중첩. */
export const YEONGOK_CHILL_GAIN = 2;
/** 탐식: 원시 포식 사냥 효과 출혈 조건. */
export const TAMSIK_BLEED_MIN_STACKS = 8;
/** 결박: 속박 사격 취약 행동 수. */
export const GYEOLBAK_VULN_TURNS = 5;
/** 겁염: 홍련술 연소 최대 중첩. */
export const GEOBYEOM_BURN_MAX_STACKS = 2;
/** 화흔: 홍염의 낙인 지속 피해 취약 행동 수. */
export const HWAHEUN_DOT_VULN_TURNS = 5;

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

/** 직접 피해 효과의 최종 피해를 그 효과 몫의 pct%로(패턴 보정 뒤 반영). */
function withDamagePct(effect: V2SkillEffect, pct: number): V2SkillEffect {
  return effect.kind === "damage" ? { ...effect, damagePct: pct } : effect;
}

/**
 * 귀원·오행: 회로에 원소 주문 다섯을 끼면 따로 쓰는 하나(장착 순서가 가장 앞선 것)를 개벽 요구에서 빼고
 *   개벽 피해를 pct%로. 어느 주문을 따로 쓰는지는 공명 판정(resonanceSoloSkillId)과 같은 규칙이다.
 *   equipped는 장착 순서를 지닌 Set이어야 한다(삽입 순서 = 장착 순서).
 */
function soloGenesisDefinition(
  def: V2SkillDefinition,
  kindId: "gwiwon" | "ohaeng",
  pct: number,
  equipped: ReadonlySet<string>,
): V2SkillDefinition {
  const solo = resonanceSoloSkillId(equipped, [{ kindId }]);
  const variants = def.castVariants;
  if (!solo || !variants?.length) return def;
  return {
    ...def,
    castVariants: variants.map((variant) => {
      const required = variant.requiredEquippedSkillIds ?? [];
      if (required.length < OHAENG_SPELL_COUNT || !required.includes(solo)) return variant;
      return {
        ...variant,
        requiredEquippedSkillIds: required.filter((id) => id !== solo),
        effects: variant.effects.map((effect) => withDamagePct(effect, pct)),
      };
    }),
  };
}

/** 전용 변환을 먼저, 틀 연산을 그 뒤에 적용한다. 대상마다 룬은 하나만 끼므로 둘이 겹치지 않는다. */
export function skillSecretDefinition(
  def: V2SkillDefinition,
  secrets: readonly SkillSecretCombatEffect[] | undefined,
  runtime?: SkillSecretRuntime,
  /** 장착 스킬. 공용 시전 판정만 넘긴다(잔불의 겁화의 심장 확인). */
  equipped?: ReadonlySet<string>,
): V2SkillDefinition {
  if (!secrets || secrets.length === 0) return def;
  return rewriteSecretSkillDefinition(customSkillSecretDefinition(def, secrets, runtime, equipped), secrets);
}

function customSkillSecretDefinition(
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
      return {
        ...def,
        effects: def.effects
          .map((effect, index) => (index === lastHit ? withDamagePct(effect, 100 + pct) : effect))
          .filter((effect) => effect.kind !== "enemyDelay"),
      };
    }
    case "v2c_ranger_ambush":
      return ambushSecretDefinition(def, secrets);
    case "v2c_beastwarrior_reopen":
    case "v2c_beastkin_clawflurry":
      return beastSecretDefinition(def, secrets);
    case "v2c_elementallord_surge": {
      const pct = skillSecretValue(secrets, "ohaeng");
      return surgeSecretDefinition(pct === undefined || !equipped ? def : soloGenesisDefinition(def, "ohaeng", pct, equipped), secrets, equipped);
    }
    case "v2c_primordialmage_return": {
      // 원점: 주문식 변형을 쓰지 않고 기본 효과의 피해 +n%. 귀원: 오행처럼 원소 주문 하나를 따로 쓰고 개벽 n%.
      const wonjeom = skillSecretValue(secrets, "wonjeom");
      if (wonjeom !== undefined) {
        return { ...def, castVariants: undefined, effects: def.effects.map((effect) => withDamagePct(effect, 100 + wonjeom)) };
      }
      const gwiwon = skillSecretValue(secrets, "gwiwon");
      return gwiwon === undefined || !equipped ? def : soloGenesisDefinition(def, "gwiwon", gwiwon, equipped);
    }
    case "v2c_mage_boltcast": {
      const pct = skillSecretValue(secrets, "ssangtan");
      if (pct === undefined) return def;
      // 피해 효과가 둘이 되면 엔진이 한 발 피해를 두 효과에 나눈다. 효과 몫(반 발) 대비 2n%면 한 발 대비 n%.
      const shots = def.effects.map((effect) => withDamagePct(effect, pct * 2));
      return { ...def, effects: [...shots, ...shots] };
    }
    case "v2c_stormbringer_burst": {
      const pct = skillSecretValue(secrets, "eungchuk");
      if (pct === undefined || def.windCurrent?.kind !== "release") return def;
      return { ...def, windCurrent: { ...def.windCurrent, damagePctPerStack: pct, hastePctPerStack: 0 } };
    }
    case "v2c_archer_volley": {
      const pct = skillSecretValue(secrets, "gyeolbak");
      if (pct === undefined) return def;
      return {
        ...def,
        effects: def.effects.map((effect) =>
          effect.kind === "enemyVuln" ? { ...effect, pct, turns: GYEOLBAK_VULN_TURNS } : effect,
        ),
      };
    }
    case "v2c_primalpredator_primalfeast": {
      const pct = skillSecretValue(secrets, "tamsik");
      const hunt = def.bleedHunt;
      if (pct === undefined || !hunt) return def;
      const scale = (value: number | undefined, capPct = Infinity) =>
        value == null ? undefined : (value * Math.min(pct, capPct)) / 100;
      // 가속·회복은 100%에서 멈춘다. 행동 속도·회복량을 올리는 효과는 두지 않는다(설계 3.1).
      return {
        ...def,
        bleedHunt: {
          ...hunt,
          minStacks: TAMSIK_BLEED_MIN_STACKS,
          skillPenetrationPct: scale(hunt.skillPenetrationPct),
          skillActualDamageHealPct: scale(hunt.skillActualDamageHealPct, 100),
          castHastePct: scale(hunt.castHastePct, 100),
        },
      };
    }
    case "v2c_frostmage_glacier": {
      const pct = skillSecretValue(secrets, "binswae");
      if (pct === undefined) return def;
      return {
        ...def,
        frostChillGain: BINSWAE_CHILL_GAIN,
        effects: def.effects.map((effect) => withDamagePct(effect, pct)),
      };
    }
    case "v2c_earthmage_tectonic": {
      // 암벽: 적 행동 지연을 걸지 않고 보호막 최대 HP 6% → n%.
      const pct = skillSecretValue(secrets, "ambyeok");
      if (pct === undefined) return def;
      return {
        ...def,
        effects: def.effects
          .filter((effect) => effect.kind !== "enemyDelay")
          .map((effect) => (effect.kind === "shield" ? { ...effect, pctMaxHp: pct } : effect)),
      };
    }
    case "v2c_frostsovereign_eternalprison": {
      // 영옥·빙관: 한기 4중첩 → 2중첩. 영옥의 빙결 중인 적 피해 보너스는 엔진 판정(skillSecretCastDamagePct),
      //   빙관의 피해 n%는 틀 연산이 넣는다.
      if (skillSecretValue(secrets, "yeongok") === undefined && skillSecretValue(secrets, "bingwan") === undefined) return def;
      return { ...def, frostChillGain: YEONGOK_CHILL_GAIN };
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
    default:
      return def;
  }
}
