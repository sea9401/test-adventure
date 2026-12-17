import {
  SPORE_MAGIC_ATK_PCT,
  SPORE_SPI_PCT,
  SYMBIONT_ATK_PCT,
  SYMBIONT_DEF_SHARE_PCT,
  SYMBIONT_LUK_PCT,
} from "@/adventure/data/v2/mutantLines";
import { CRIT_PCT_CAP } from "@/adventure/data/stats";
import {
  applyEvasionDamageReduction,
  PVP_CRIT_RESIST_MAX_FRACTION,
  SKILL_CRIT_MULT,
} from "@/adventure/data/v2/v2CombatConstants";
import { combatRandom } from "./combatRandom";
import { v2DamageAmount, type V2BuffMap } from "./combatShared";
import {
  computeCritOverflowBonus,
  computeDirectSkillDamage,
  resolveCriticalChanceAfterResistance,
} from "./engine.damageHelpers";
import { type PlayerCombat } from "./engineState";
import { type MutantLineState } from "./mutantLineCombat";

// 만개와 공생체 공격의 피해식. PvE·PvP 가 같은 식을 쓰고, 대상 방어·취약만 다르게 넘긴다.

type Buffs = { self: V2BuffMap; selfDebuffs: V2BuffMap; target: V2BuffMap; targetDebuffs: V2BuffMap };

function rollCrit(player: PlayerCombat, critResistPct: number): { crit: boolean; multiplier: number } {
  const raw = Math.max(0, player.critChancePct ?? 0);
  const chance = resolveCriticalChanceAfterResistance(
    raw, critResistPct, CRIT_PCT_CAP, PVP_CRIT_RESIST_MAX_FRACTION,
  );
  const crit = chance.effectiveCritPct > 0 && combatRandom() * 100 < chance.effectiveCritPct;
  return {
    crit,
    multiplier: crit
      ? SKILL_CRIT_MULT +
        Math.max(0, player.skillCritDmgPct ?? 0) / 100 +
        (player.skillCritOverflow ? computeCritOverflowBonus(chance.resistedCritPct) : 0)
      : 1,
  };
}

export type MutantLineHit = {
  player: PlayerCombat;
  buffs: Buffs;
  targetDef: number;
  targetMagicDef: number;
  /** 대상의 취약 등 모든 피해에 붙는 배율. */
  damageMultiplier: number;
  critResistPct: number;
};

/** 만개: 홀씨 위력을 모두 더한 뒤 마법 방어력을 한 번만 뺀다. */
export function sporeBloomDamage(input: MutantLineHit & {
  count: number;
  damagePct: number;
  magicDefPiercePct: number;
  /** 대상의 마법 취약(%). */
  magicVulnerabilityPct: number;
}): { damage: number; crit: boolean } {
  const { player, buffs } = input;
  const base = v2DamageAmount({
    attackerAtk: player.atk,
    attackerMagicAtk: player.magicAtk ?? player.atk,
    attackerMagicMinDamage: player.magicMinDamage,
    scaling: "magic",
    targetDef: input.targetDef,
    targetMagicDef: Math.floor(input.targetMagicDef * (1 - input.magicDefPiercePct / 100)),
    statCoef: (input.count * SPORE_MAGIC_ATK_PCT) / 100,
    baseFlat: Math.floor((Math.max(0, player.spiStat ?? 0) * input.count * SPORE_SPI_PCT) / 100),
    attackerSelfBuffs: buffs.self,
    attackerSelfDebuffs: buffs.selfDebuffs,
    targetSelfBuffs: buffs.target,
    targetSelfDebuffs: buffs.targetDebuffs,
  });
  const amplified = Math.floor(
    base * (1 + (Math.max(0, player.magicSkillDamagePct ?? 0) + input.magicVulnerabilityPct) / 100),
  );
  const { crit, multiplier } = rollCrit(player, input.critResistPct);
  return {
    crit,
    damage: computeDirectSkillDamage({
      totalDamage: amplified,
      magicDamage: amplified,
      preCriticalMultiplier: input.damageMultiplier * (1 + input.damagePct / 100),
      criticalMultiplier: multiplier,
      equipmentMagicCritBonus: Math.max(0, player.equipmentMagicSkillCritDmgPct ?? 0) / 100,
      critical: crit,
    }),
  };
}

/** 공생체 공격 한 번. 대상 방어력은 일부만 적용한다. */
export function symbiontStrikeDamage(
  input: MutantLineHit & { powerPct: number },
): { damage: number; crit: boolean } {
  const { player, buffs } = input;
  const base = v2DamageAmount({
    attackerAtk: player.atk,
    targetDef: Math.floor((input.targetDef * SYMBIONT_DEF_SHARE_PCT) / 100),
    statCoef: SYMBIONT_ATK_PCT / 100,
    baseFlat: Math.floor((Math.max(0, player.lukStat ?? 0) * SYMBIONT_LUK_PCT) / 100),
    attackerSelfBuffs: buffs.self,
    attackerSelfDebuffs: buffs.selfDebuffs,
    targetSelfBuffs: buffs.target,
    targetSelfDebuffs: buffs.targetDebuffs,
  });
  const { crit, multiplier } = rollCrit(player, input.critResistPct);
  return {
    crit,
    damage: Math.max(
      1, Math.floor(base * input.damageMultiplier * (input.powerPct / 100) * multiplier),
    ),
  };
}

export const afterEvasion = applyEvasionDamageReduction;

// ── 로그 문구(PvE·PvP 공용) ──
export const crited = (crit: boolean): string => (crit ? " [치명타]" : "");

export function sporeLog(planted: number, state: MutantLineState, cap: number): string {
  const spores = state.spores;
  return `[홀씨] +${planted} (${spores?.count ?? 0}/${cap}) · 만개까지 ${spores?.actionsLeft ?? 0}행동`;
}

export function moltLog(state: MutantLineState): string {
  return `[탈피] 허물 ${state.husk?.layers ?? 0}겹 남음 · 탈피 ${state.husk?.molts ?? 0}/3`;
}

export function regrowLog(state: MutantLineState): string {
  return `[되살아나는 허물] 허물 ${state.husk?.layers ?? 0}겹`;
}
