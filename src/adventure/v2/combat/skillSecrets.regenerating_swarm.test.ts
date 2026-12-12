import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import type { V2Dot } from "./combatDots";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 1_000, magicAtk: 5_000, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const withSecret = (kindId: string, value: number): PlayerCombat => ({
  ...base,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (id: string): V2SkillsState => ({ learned: [id as never], equipped: [id as never] });
const burnOf = (dots: readonly V2Dot[]) => dots.find((dot) => dot.tag === "burn");

function pve(player: PlayerCombat, skills: V2SkillsState, casts: number) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  let state = initialBattleState(player, dummy, "화염", skills);
  for (let i = 0; i < casts; i += 1) state = applyPlayerV2SkillCast(state, player, buffs).state;
  return state;
}

function pvp(player: PlayerCombat, skills: V2SkillsState, casts: number) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  let state = initialBattleStatePvP(player, base, "가", "나", skills, { learned: [], equipped: [] });
  for (let i = 0; i < casts; i += 1) state = castV2SkillOnAttackerTurnPvP(state, "p1").state;
  return state;
}

describe("겁염 비결(홍련술)", () => {
  const skills = only("v2c_firemage_inferno");

  it("PvE: 연소가 2중첩까지 쌓이고 중첩당 피해가 비결 수치가 된다", () => {
    const plain = burnOf(pve(base, skills, 2).enemyV2Dots)!;
    const secret = burnOf(pve(withSecret("geobyeom", 110), skills, 2).enemyV2Dots)!;
    expect(plain.stacks).toBe(1);
    expect(secret.stacks).toBe(2);
    expect(secret.flatPerStack).toBeCloseTo(plain.flatPerStack * 1.1, 6);
  });

  it("PvP: 연소가 2중첩까지 쌓이고 중첩당 피해가 비결 수치가 된다", () => {
    const plain = burnOf(pvp(base, skills, 2).p2.v2Dots)!;
    const secret = burnOf(pvp(withSecret("geobyeom", 110), skills, 2).p2.v2Dots)!;
    expect(plain.stacks).toBe(1);
    expect(secret.stacks).toBe(2);
    expect(secret.flatPerStack).toBeCloseTo(plain.flatPerStack * 1.1, 6);
  });
});

describe("화흔 비결(홍염의 낙인)", () => {
  const skills = only("v2c_pyromancer_brand");

  it("PvE: 지속 피해 취약이 5행동이 되고 수치가 비결 값이 된다", () => {
    const plain = pve(base, skills, 1).stacks;
    const secret = pve(withSecret("hwaheun", 26), skills, 1).stacks;
    expect(plain.enemyDotVulnPct).toBe(25);
    expect(secret.enemyDotVulnPct).toBe(26);
    expect(secret.enemyDotVulnTurns - plain.enemyDotVulnTurns).toBe(2);
  });

  it("PvP: 지속 피해 취약이 5행동이 되고 수치가 비결 값이 된다", () => {
    const plain = pvp(base, skills, 1).p2.stacks;
    const secret = pvp(withSecret("hwaheun", 26), skills, 1).p2.stacks;
    expect(plain.dotVulnPct).toBe(25);
    expect(secret.dotVulnPct).toBe(26);
    expect(secret.dotVulnTurns - plain.dotVulnTurns).toBe(2);
  });
});

describe("잔불 비결(겁화 붕괴)", () => {
  const skills = only("v2c_infernomancer_collapse");

  it("PvE: 겁화의 심장 없이도 연소를 걸고 피해가 비결 수치를 따른다", () => {
    expect(burnOf(pve(base, skills, 1).enemyV2Dots)).toBeUndefined();
    const half = burnOf(pve(withSecret("janbul", 50), skills, 1).enemyV2Dots)!;
    const full = burnOf(pve(withSecret("janbul", 100), skills, 1).enemyV2Dots)!;
    expect(half.flatPerStack).toBeCloseTo(full.flatPerStack * 0.5, 6);
  });

  it("PvP: 겁화의 심장 없이도 연소를 걸고 피해가 비결 수치를 따른다", () => {
    expect(burnOf(pvp(base, skills, 1).p2.v2Dots)).toBeUndefined();
    const half = burnOf(pvp(withSecret("janbul", 50), skills, 1).p2.v2Dots)!;
    const full = burnOf(pvp(withSecret("janbul", 100), skills, 1).p2.v2Dots)!;
    expect(half.flatPerStack).toBeCloseTo(full.flatPerStack * 0.5, 6);
  });
});
