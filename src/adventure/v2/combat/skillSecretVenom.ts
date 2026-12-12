// 독 군락 비결(삼침·발독·독류)과 열조 — 엔진이 시전 지속 피해를 대상에게 붙이는 지점에서 부른다.
//   비결이 없으면 입력을 그대로 돌려주고 난수도 굴리지 않는다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_DOT_PRESETS } from "@/adventure/data/v2/statusEffects";
import { V2_SKILLS, type V2SkillId } from "@/adventure/data/v2/v2Skills";
import { dotTickDamage, v2DotPerStackDamage, type V2Dot } from "./combatDots";
import { combatRandom } from "./combatRandom";
import { statusDamageAfterReduction } from "./combatShared";
import { omenDotDamage, skillSecretValue } from "./skillSecretEffects";

export const SAMCHIM_LOG_TEXT = "[삼침 비결] 중독을 1중첩 더 걸었다.";
export const YEOLJO_LOG_TEXT = "[열조 비결] 출혈을 1중첩 더 걸었다.";
export const dokryuLogText = (stacks: number) => `[독류 비결] 터뜨린 뒤 중독을 ${stacks}중첩 더했다.`;
/** 발독(만독개화)과 급독(중독을 거는 스킬) 가운데 이번에 터진 쪽의 이름을 붙인다. */
export function baldokLogText(
  damage: number,
  effects?: readonly SkillSecretCombatEffect[],
  castSkillId?: V2SkillId | null,
): string {
  const names = [
    castSkillId !== "v2c_myriadvenom_mutation" || skillSecretValue(effects, "baldok") === undefined ? null : "발독",
    skillSecretValue(effects, "geupdok") === undefined ? null : "급독",
  ].filter((name) => name !== null);
  return `[${names.length > 0 ? names.join("·") : "발독"} 비결] 중독 1회분이 바로 터져 ${damage} 피해를 입혔다.`;
}

/** 삼침(독침 중독 +1중첩 확률)·열조(연속 할퀴기 출혈 +1중첩 확률)·독류(무저갱 개방 뒤 중독 n중첩)를 시전 지속 피해 목록에 반영한다. */
export function venomSecretDots(
  dots: readonly V2Dot[],
  castSkillId: V2SkillId | null | undefined,
  effects: readonly SkillSecretCombatEffect[] | undefined,
  landed: boolean,
  sourceAtk: number,
): { dots: readonly V2Dot[]; notes: string[] } {
  if (!effects || !landed) return { dots, notes: [] };
  const samchim = castSkillId === "v2c_rogue_poison" ? skillSecretValue(effects, "samchim") : undefined;
  if (samchim !== undefined && dots.some((dot) => dot.tag === "poison") && combatRandom() * 100 < samchim) {
    return {
      dots: dots.map((dot) => (dot.tag === "poison" ? { ...dot, stacks: dot.stacks + 1 } : dot)),
      notes: [SAMCHIM_LOG_TEXT],
    };
  }
  const yeoljo = castSkillId === "v2c_beastkin_clawflurry" ? skillSecretValue(effects, "yeoljo") : undefined;
  if (yeoljo !== undefined && dots.some((dot) => dot.tag === "bleed") && combatRandom() * 100 < yeoljo) {
    return {
      dots: dots.map((dot) => (dot.tag === "bleed" ? { ...dot, stacks: dot.stacks + 1 } : dot)),
      notes: [YEOLJO_LOG_TEXT],
    };
  }
  const dokryu = castSkillId === "v2c_abaddon_abyss" ? skillSecretValue(effects, "dokryu") : undefined;
  if (dokryu !== undefined && dokryu > 0) {
    // 기존 중독과 합칠 때 중첩당 피해는 더 강한 쪽을 쓴다(applyV2DotsToTarget).
    const added: V2Dot = { ...V2_DOT_PRESETS.중독, stacks: dokryu, sourceAtk };
    return { dots: [...dots, added], notes: [dokryuLogText(dokryu)] };
  }
  return { dots, notes: [] };
}

/**
 * 발독: 만독개화가 맞으면 대상 중독의 1회 틱 피해 × n%를 바로 준다(주기 틱 전용 증폭은 제외).
 * 급독: 중독을 거는 스킬이 맞으면 같은 방식으로 n%를 바로 준다.
 */
export function baldokBurstDamage(args: {
  castSkillId: V2SkillId | null | undefined;
  effects: readonly SkillSecretCombatEffect[] | undefined;
  landed: boolean;
  targetDots: readonly V2Dot[];
  targetMaxHp: number;
  maxHpDamageMult?: number;
  dotVulnPct: number;
  magicVulnStacks: number | undefined;
  statusDamageReductionPct: number | undefined;
}): number {
  if (!args.castSkillId || !args.landed) return 0;
  const baldok = args.castSkillId === "v2c_myriadvenom_mutation" ? skillSecretValue(args.effects, "baldok") : undefined;
  // 급독: 중독을 거는 스킬이면 어느 것이든 터진다.
  const geupdok = V2_SKILLS[args.castSkillId]?.effects.some((effect) => effect.kind === "dot" && effect.tag === "poison")
    ? skillSecretValue(args.effects, "geupdok")
    : undefined;
  const pct = baldok === undefined && geupdok === undefined ? undefined : (baldok ?? 0) + (geupdok ?? 0);
  const poison = args.targetDots.find((dot) => dot.tag === "poison" && dot.turns > 0 && dot.stacks > 0);
  if (pct === undefined || !poison) return 0;
  const tick = dotTickDamage(poison.stacks, v2DotPerStackDamage(poison, args.targetMaxHp, args.maxHpDamageMult ?? 1));
  const vulnerable = args.dotVulnPct > 0 ? Math.floor(tick * (1 + args.dotVulnPct / 100)) : tick;
  const raw = Math.floor((omenDotDamage(vulnerable, args.effects, args.magicVulnStacks ?? 0) * pct) / 100);
  return statusDamageAfterReduction(raw, args.statusDamageReductionPct);
}
