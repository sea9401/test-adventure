import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import type { V2Dot } from "./combatDots";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 5_000, strStat: 300, lukStat: 3_000, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const withSecret = (kindId: string, value: number): PlayerCombat => ({
  ...base,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });
const hasLog = (log: readonly { text: string }[], text: string) => log.some((entry) => entry.text.includes(text));
const poisonOf = (dots: readonly V2Dot[]) => dots.find((dot) => dot.tag === "poison");
const poison = (stacks: number): V2Dot => ({
  tag: "poison", label: "중독", stacks, maxStacks: 10, turns: 5,
  flatPerStack: 500, atkCoefPerStack: 0, pctMaxHpPerStack: 0, sourceAtk: 0,
});

type PveState = ReturnType<typeof initialBattleState>;
type PvpState = ReturnType<typeof initialBattleStatePvP>;

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PveState) => s, roll = 0) {
  vi.spyOn(Math, "random").mockReturnValue(roll);
  const before = prepare(initialBattleState(player, dummy, "독", skills));
  const out = applyPlayerV2SkillCast(before, player, buffs);
  vi.restoreAllMocks();
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PvpState) => s, roll = 0) {
  vi.spyOn(Math, "random").mockReturnValue(roll);
  const before = prepare(initialBattleStatePvP(player, base, "가", "나", skills, { learned: [], equipped: [] }));
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  vi.restoreAllMocks();
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

describe("삼침 비결(독침)", () => {
  const skills = only("v2c_rogue_poison");

  it("PvE: 맞으면 확률로 중독을 1중첩 더 건다", () => {
    expect(poisonOf(castPve(base, skills).out.state.enemyV2Dots)?.stacks).toBe(2);
    const hit = castPve(withSecret("samchim", 90), skills);
    expect(poisonOf(hit.out.state.enemyV2Dots)?.stacks).toBe(3);
    expect(hasLog(hit.out.state.log, "[삼침 비결]")).toBe(true);
    expect(poisonOf(castPve(withSecret("samchim", 90), skills, (s) => s, 0.95).out.state.enemyV2Dots)?.stacks).toBe(2);
  });

  it("PvP: 맞으면 확률로 중독을 1중첩 더 건다", () => {
    expect(poisonOf(castPvp(base, skills).out.state.p2.v2Dots)?.stacks).toBe(2);
    const hit = castPvp(withSecret("samchim", 90), skills);
    expect(poisonOf(hit.out.state.p2.v2Dots)?.stacks).toBe(3);
    expect(hasLog(hit.out.state.log, "[삼침 비결]")).toBe(true);
  });
});

describe("발독 비결(만독개화)", () => {
  const skills = only("v2c_myriadvenom_mutation");

  it("PvE: 맞으면 대상의 중독 피해 1회분을 바로 준다", () => {
    const plain = castPve(base, skills);
    const secret = castPve(withSecret("baldok", 135), skills);
    expect(secret.dealt).toBeGreaterThan(plain.dealt);
    expect(hasLog(secret.out.state.log, "[발독 비결]")).toBe(true);
  });

  it("PvP: 맞으면 대상의 중독 피해 1회분을 바로 준다", () => {
    const plain = castPvp(base, skills);
    const secret = castPvp(withSecret("baldok", 135), skills);
    expect(secret.dealt).toBeGreaterThan(plain.dealt);
    expect(hasLog(secret.out.state.log, "[발독 비결]")).toBe(true);
  });
});

describe("독류 비결(무저갱 개방)", () => {
  const skills = only("v2c_abaddon_abyss");
  const poisonedPve = (s: PveState) => ({ ...s, enemyV2Dots: [poison(8)] });
  const poisonedPvp = (s: PvpState) => ({ ...s, p2: { ...s.p2, v2Dots: [poison(8)] } });

  it("PvE: 터뜨린 뒤 중독을 n중첩 더하고 터뜨린 피해는 그대로다", () => {
    const plain = castPve(base, skills, poisonedPve);
    const secret = castPve(withSecret("dokryu", 1), skills, poisonedPve);
    expect(poisonOf(plain.out.state.enemyV2Dots)?.stacks).toBe(8);
    expect(poisonOf(secret.out.state.enemyV2Dots)?.stacks).toBe(9);
    expect(secret.dealt).toBe(plain.dealt);
    expect(hasLog(secret.out.state.log, "[독류 비결]")).toBe(true);
  });

  it("PvP: 터뜨린 뒤 중독을 n중첩 더하고 터뜨린 피해는 그대로다", () => {
    const plain = castPvp(base, skills, poisonedPvp);
    const secret = castPvp(withSecret("dokryu", 1), skills, poisonedPvp);
    expect(poisonOf(secret.out.state.p2.v2Dots)?.stacks).toBe((poisonOf(plain.out.state.p2.v2Dots)?.stacks ?? 0) + 1);
    expect(secret.dealt).toBe(plain.dealt);
  });
});
