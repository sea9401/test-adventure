// 피에 물든 망자 무리의 전용 처리.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillDefinition, type V2SkillEffect } from "@/adventure/data/v2/v2Skills";
import { combatRandom } from "../combatRandom";
import { skillSecretValue } from "../skillSecretEffects";
import { secretBleedHunt } from "./precision_hunters";

type Secrets = readonly SkillSecretCombatEffect[] | undefined;
type BleedHunt = NonNullable<V2SkillDefinition["bleedHunt"]>;

export const NANJO_LOG_TEXT = "[난조 비결] 네 번째 할퀴기가 이어졌다.";
/** 혈취가 세는 출혈 중첩 수. */
export const HYEOLCHWI_STACKS = 5;
/** 추혈이 낮춘 혈흔 감식의 출혈 조건. */
export const CHUHYEOL_MIN_STACKS = 8;
/** 비결 없이 피 냄새가 올리는 피해의 상한(%). */
const BLOOD_SCENT_CAP_PCT = 20;

/** 이 패시브에 걸린 비결이 사냥 효과에서 바꾸는 값. 비결은 대상마다 하나만 낀다. */
function bloodHuntSecret(skillId: string, hunt: BleedHunt, secrets: Secrets): BleedHunt {
  const worn = (kindId: Parameters<typeof skillSecretValue>[1]) => skillSecretValue(secrets, kindId);
  switch (skillId) {
    case "v2c_bloodtracker_reading": {
      const hyeolgam = worn("hyeolgam");
      if (hyeolgam !== undefined) return { ...hunt, directPhysicalPenetrationPct: hyeolgam };
      const chuhyeol = worn("chuhyeol");
      return chuhyeol === undefined
        ? hunt
        : { ...hunt, minStacks: CHUHYEOL_MIN_STACKS, directPhysicalPenetrationPct: chuhyeol };
    }
    case "v2c_beastwarrior_keenscent":
      // 예후는 치명타 확률로, 탐지는 조건 없는 적중도로 바꿔 준다(수정자). 출혈 조건부 적중도는 거둔다.
      return worn("yehu") === undefined && worn("tamji") === undefined ? hunt : { ...hunt, directPhysicalAccuracyPct: 0 };
    case "v2c_behemoth_flesh": {
      const geohyeol = worn("geohyeol");
      return geohyeol === undefined ? hunt : { ...hunt, directPhysicalDamagePct: geohyeol };
    }
    case "v2c_primalpredator_apex": {
      const maengsu = worn("maengsu");
      if (maengsu !== undefined) return { minStacks: hunt.minStacks, directPhysicalDamagePct: maengsu };
      const janghyeol = worn("janghyeol");
      return janghyeol === undefined || !hunt.directPhysicalHitBleedExtend
        ? hunt
        : { ...hunt, directPhysicalHitBleedExtend: { ...hunt.directPhysicalHitBleedExtend, chancePct: janghyeol } };
    }
    case "v2c_predator_bloodnourishment":
      return worn("hyeolmak") === undefined ? hunt : { ...hunt, bleedTickHealMaxHpPct: 0 };
    default:
      return hunt;
  }
}

/** 장착한 패시브의 출혈 사냥 효과(비결 반영). 패시브가 아니거나 사냥 효과가 없으면 undefined. */
export function equippedBleedHunt(skillId: string, secrets: Secrets): BleedHunt | undefined {
  const def = V2_SKILLS[skillId as keyof typeof V2_SKILLS];
  if (!def?.passive || !def.bleedHunt) return undefined;
  if (!secrets || secrets.length === 0) return def.bleedHunt;
  return bloodHuntSecret(skillId, secretBleedHunt(skillId, def.bleedHunt, secrets), secrets);
}

/** 피 냄새가 올리는 물리 스킬 피해 %. 혈취는 다섯 중첩까지만 세고 상한을 받지 않는다. */
export function bloodScentBonusPct(stacks: number | undefined, perStack: number | undefined, secrets: Secrets): number {
  const counted = Math.max(0, Math.floor(stacks ?? 0));
  const rate = Math.max(0, perStack ?? 0);
  return skillSecretValue(secrets, "hyeolchwi") === undefined
    ? Math.min(BLOOD_SCENT_CAP_PCT, counted * rate)
    : Math.min(counted, HYEOLCHWI_STACKS) * rate;
}

/** 파상(상처 덧내기가 출혈을 덧내지 않는다)·열조(연속 할퀴기가 한 번만 할퀴고 출혈 n중첩). */
export function beastSecretDefinition(def: V2SkillDefinition, secrets: Secrets): V2SkillDefinition {
  if (def.id === "v2c_beastwarrior_reopen") {
    return skillSecretValue(secrets, "pasang") === undefined ? def : { ...def, bleedHunt: undefined };
  }
  const yeoljo = skillSecretValue(secrets, "yeoljo");
  if (yeoljo === undefined) return def;
  let clawed = false;
  return {
    ...def,
    effects: def.effects.flatMap((effect): V2SkillEffect[] => {
      if (effect.kind === "damage") {
        if (clawed) return [];
        clawed = true;
        return [effect];
      }
      return [effect.kind === "dot" && effect.tag === "bleed" ? { ...effect, stacks: yeoljo } : effect];
    }),
  };
}

/** 난조: 연속 할퀴기가 맞으면 n% 확률로 할퀴기 한 번만큼의 피해를 더 준다. */
export function nanjoClawDamage(castSkillId: string | null | undefined, secrets: Secrets, singleSkillDamage: number): number {
  if (castSkillId !== "v2c_beastkin_clawflurry" || singleSkillDamage <= 0) return 0;
  const chance = skillSecretValue(secrets, "nanjo");
  if (chance === undefined || combatRandom() * 100 >= chance) return 0;
  const claws = V2_SKILLS.v2c_beastkin_clawflurry.effects.filter((effect) => effect.kind === "damage").length;
  return Math.max(1, Math.round(singleSkillDamage / Math.max(1, claws)));
}
