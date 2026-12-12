import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { withCombatRandom } from "./combatRandom";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { resolveEnemyPhase } from "./engine.enemyPhase";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";

afterEach(() => vi.restoreAllMocks());

const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
const brute = { name: "거한", tags: [], hp: 100_000_000, atk: 50_000, def: 0, spd: 1, exp: 0, accuracy: 10_000 };
const skills: V2SkillsState = { learned: ["v2c_warrior_strike"], equipped: ["v2c_warrior_strike"] };

const player = (hp: number, secret?: [string, number]): PlayerCombat => ({
  hp, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 100_000, maxMp: 100_000,
  ...(secret ? { skillSecrets: [skillSecretCombatEffect(secret[0], secret[1])] } : {}),
});

describe("조건부 수정자 — 직접 피해(분기: 체력 절반 이상일 때 물리 직접 피해)", () => {
  const pveDamage = (who: PlayerCombat) => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const before = initialBattleState(who, dummy, "가", skills);
    const after = applyPlayerV2SkillCast(before, who, buffs).state;
    vi.restoreAllMocks();
    return before.enemyHp - after.enemyHp;
  };
  const pvpDamage = (who: PlayerCombat) => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const before = initialBattleStatePvP(who, player(1_000_000), "가", "나", skills, skills);
    const after = castV2SkillOnAttackerTurnPvP(before, "p1").state;
    vi.restoreAllMocks();
    return before.p2.hp - after.p2.hp;
  };

  it("PvE: 체력 60%에서는 걸리고 40%에서는 걸리지 않는다", () => {
    const plain = pveDamage(player(600_000));
    expect(plain).toBeGreaterThan(0);
    expect(pveDamage(player(600_000, ["bungi", 10])) / plain).toBeCloseTo(1.1, 2);
    expect(pveDamage(player(400_000, ["bungi", 10]))).toBe(pveDamage(player(400_000)));
  });

  it("PvP: 체력 60%에서는 걸리고 40%에서는 걸리지 않는다", () => {
    const plain = pvpDamage(player(600_000));
    expect(plain).toBeGreaterThan(0);
    expect(pvpDamage(player(600_000, ["bungi", 10])) / plain).toBeCloseTo(1.1, 2);
    expect(pvpDamage(player(400_000, ["bungi", 10]))).toBe(pvpDamage(player(400_000)));
  });

  it("한 전투 안에서 체력이 내려가면 꺼진다", () => {
    const who = player(600_000, ["bungi", 10]);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const start = initialBattleState(who, dummy, "가", skills);
    const first = applyPlayerV2SkillCast(start, who, buffs).state;
    const hurt = { ...first, playerHp: 400_000 };
    const second = applyPlayerV2SkillCast(hurt, who, buffs).state;
    vi.restoreAllMocks();
    const plain = pveDamage(player(400_000));
    expect(start.enemyHp - first.enemyHp).toBeGreaterThan(plain);
    expect(hurt.enemyHp - second.enemyHp).toBe(plain);
  });
});

describe("조건부 수정자 — 받는 피해(견수: 체력 절반 이상일 때 받는 피해 감소)", () => {
  const pveTaken = (who: PlayerCombat) => {
    const start = initialBattleState(who, brute, "가", skills);
    const state = { ...start, phase: "enemy" as const, turn: { ...start.turn, enemyAttacksLeft: 1 } };
    const after = withCombatRandom(() => 0.5, () => resolveEnemyPhase(state, who, "가", false));
    return start.playerHp - after.playerHp;
  };

  it("PvE: 체력 60%에서는 줄고 40%에서는 그대로다", () => {
    const plain = pveTaken(player(600_000));
    expect(plain).toBeGreaterThan(0);
    expect(pveTaken(player(600_000, ["gyeonsu", 10])) / plain).toBeCloseTo(0.9, 2);
    expect(pveTaken(player(400_000, ["gyeonsu", 10]))).toBe(pveTaken(player(400_000)));
  });

  it("PvP: 받는 쪽 체력으로 판정한다", () => {
    const state = (hp: number) =>
      initialBattleStatePvP(player(hp, ["gyeonsu", 10]), player(1_000_000), "가", "나", skills, skills);
    expect(pvpSideDamageTakenReductionPct(state(600_000).p1, state(600_000).p2)).toBe(10);
    expect(pvpSideDamageTakenReductionPct(state(400_000).p1, state(400_000).p2)).toBe(0);
    // 때리는 쪽이 낀 비결은 받는 피해를 줄이지 않는다.
    expect(pvpSideDamageTakenReductionPct(state(600_000).p2, state(600_000).p1)).toBe(0);
  });
});
