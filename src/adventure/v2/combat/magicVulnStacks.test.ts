// 흉조의 마법취약은 12중첩까지 쌓이고, 10을 넘긴 중첩은 마법 피해에만 적용한다.
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillId, V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { resolveV2SkillCast, type V2SkillCastInput } from "./combatShared";
import { magicVulnDamageMultiplier } from "./magicVulnStacks";
import { omenDotDamage } from "./skillSecretEffects";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 1_000_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const omen: PlayerCombat = {
  hp: 1_000_000_000, maxHp: 1_000_000_000, atk: 50_000, magicAtk: 50_000, strStat: 3_000, intStat: 3_000, lukStat: 3_000, def: 0,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 100_000, maxMp: 100_000,
  enemyMagicVulnPctPerStack: 10, enemyMagicVulnApplyChancePct: 100,
};
/** 그 스킬 하나만 끼고 조건 없이 쓰게 한다. */
const only = (id: string): V2SkillsState => ({
  learned: [id], equipped: [id],
  pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: id } }] },
} as V2SkillsState);
const pve = (id: string, stacks: number) => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const state = initialBattleState(omen, dummy, "가", only(id));
  const before = { ...state, stacks: { ...state.stacks, enemyMagicVulnStacks: stacks } };
  const after = applyPlayerV2SkillCast(before, omen, { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} }).state;
  vi.restoreAllMocks();
  return { damage: before.enemyHp - after.enemyHp, stacks: after.stacks.enemyMagicVulnStacks, log: after.log.map((entry) => entry.text).join("\n") };
};
const pvp = (id: string, stacks: number) => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const target: PlayerCombat = { ...omen, atk: 0, magicAtk: 0, spd: 1, enemyMagicVulnPctPerStack: 0 };
  const state = initialBattleStatePvP(omen, target, "가", "나", only(id));
  const before = { ...state, p2: { ...state.p2, stacks: { ...state.p2.stacks, magicVulnStacks: stacks } } };
  const after = castV2SkillOnAttackerTurnPvP(before, "p1").state;
  vi.restoreAllMocks();
  return { damage: before.p2.hp - after.p2.hp, stacks: after.p2.stacks.magicVulnStacks, log: after.log.map((entry) => entry.text).join("\n") };
};

describe.each([["PvE", pve], ["PvP", pvp]] as const)("마법취약 12중첩 — %s", (_mode, cast) => {
  it("12중첩까지 쌓이고 로그에 12를 최대로 적는다", () => {
    const eleven = cast("v2c_mage_boltcast", 10);
    expect(eleven.stacks).toBe(11);
    expect(eleven.log).toContain("마법취약 +1 (11/12)");
    const full = cast("v2c_mage_boltcast", 12);
    expect(full.stacks).toBe(12);
    expect(full.log).not.toContain("[흉조]");
  });

  it("마법 스킬은 12중첩까지 피해가 늘어난다", () => {
    const base = cast("v2c_mage_boltcast", 0).damage;
    expect(base).toBeGreaterThan(0);
    expect(cast("v2c_mage_boltcast", 10).damage / base).toBeCloseTo(2, 2);
    expect(cast("v2c_mage_boltcast", 12).damage / base).toBeCloseTo(2.2, 2);
  });

  it("물리 스킬은 10중첩을 넘겨도 피해가 그대로다", () => {
    const ten = cast("v2c_ruinblade_limitstrike", 10).damage;
    expect(ten).toBeGreaterThan(cast("v2c_ruinblade_limitstrike", 0).damage);
    expect(cast("v2c_ruinblade_limitstrike", 12).damage).toBe(ten);
  });

  it("물리와 마법이 섞인 스킬은 마법 몫만 더 늘어난다", () => {
    const [base, ten, twelve] = [0, 10, 12].map((stacks) => cast("v2c_thunderblade_flash", stacks).damage);
    expect(twelve / base).toBeGreaterThan(ten / base);
    expect(twelve / base).toBeLessThan(2.19);
  });
});

describe("마법취약 중첩을 세는 다른 효과", () => {
  it("배율 계산: 10까지는 전체, 넘긴 중첩은 마법 몫에만 곱한다", () => {
    const at = (stacks: number, magicDamage: number) =>
      magicVulnDamageMultiplier({ stacks, pctPerStack: 12, totalDamage: 1_000, magicDamage });
    expect(at(0, 1_000)).toBe(1);
    expect(at(10, 0)).toBeCloseTo(2.2);
    expect(at(12, 0)).toBeCloseTo(2.2);
    expect(at(12, 500)).toBeCloseTo(2.32);
    expect(at(12, 1_000)).toBeCloseTo(2.44);
    expect(magicVulnDamageMultiplier({ stacks: 12, pctPerStack: 12, totalDamage: 0, magicDamage: 0 })).toBeCloseTo(2.2);
  });

  it("중첩 추가 피해는 마법 스킬만 12중첩까지 센다", () => {
    const damage = (skill: string, magicVulnStacks: number) => resolveV2SkillCast({
      skills: only(skill), cooldowns: {}, procRoll: 0, applyProcInPattern: true,
      combatPattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: skill as V2SkillId } }] },
      attacker: { atk: 100, magicAtk: 100, str: 60, int: 60, luk: 60, def: 0, spi: 60, currentHp: 1000, maxHp: 1000, mp: 10000, maxMp: 10000, selfBuffs: {}, selfDebuffs: {} },
      target: { def: 0, magicDef: 0, currentHp: 1000, maxHp: 1000, magicVulnStacks, selfBuffs: {}, selfDebuffs: {} },
    } as V2SkillCastInput).enemyDamage;
    expect(damage("v2c_doomprophet_sentence", 12)).toBeGreaterThan(damage("v2c_doomprophet_sentence", 10));
    expect(damage("v2c_abaddon_abyss", 10)).toBeGreaterThan(damage("v2c_abaddon_abyss", 9));
    expect(damage("v2c_abaddon_abyss", 12)).toBe(damage("v2c_abaddon_abyss", 10));
  });

  it("흉음 룬의 지속 피해는 10중첩까지만 센다", () => {
    const effects = [skillSecretCombatEffect("heungeum", 5)];
    expect(omenDotDamage(1_000, effects, 10)).toBe(1_500);
    expect(omenDotDamage(1_000, effects, 12)).toBe(1_500);
  });
});
