import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { tickEnemyDotsOnAction } from "./engine.atb";
import { tickPvPSideDotsOnAction } from "./engine.pvpOperations";
import type { V2Dot } from "./combatDots";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, magicDef: 3_000, spd: 1, exp: 0 };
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

describe("붕락 비결(비전 붕괴)", () => {
  const skills: V2SkillsState = { learned: ["v2c_archmage_collapse"], equipped: ["v2c_archmage_collapse"] };

  it("PvE: 행동 지연을 걸지 않고 관통이 늘어 피해가 커진다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const cast = (player: PlayerCombat) => {
      const before = initialBattleState(player, dummy, "붕락", skills);
      const out = applyPlayerV2SkillCast(before, player, buffs);
      return { delay: out.enemyDelayPct, dealt: before.enemyHp - out.state.enemyHp };
    };
    const plain = cast(base);
    const secret = cast(withSecret("bungnak", 32));
    expect(plain.delay).toBe(35);
    expect(secret.delay).toBe(0);
    expect(secret.dealt).toBeGreaterThan(plain.dealt);
  });

  it("PvP: 행동 지연을 걸지 않고 관통이 늘어 피해가 커진다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const target = { ...base, magicDef: 3_000 };
    const cast = (player: PlayerCombat) => {
      const before = initialBattleStatePvP(player, target, "가", "나", skills, skills);
      const out = castV2SkillOnAttackerTurnPvP(before, "p1");
      return { delay: out.enemyDelayPct, dealt: before.p2.hp - out.state.p2.hp };
    };
    const plain = cast(base);
    const secret = cast(withSecret("bungnak", 32));
    expect(plain.delay).toBe(35);
    expect(secret.delay).toBe(0);
    expect(secret.dealt).toBeGreaterThan(plain.dealt);
  });
});

describe("재림 비결(만법불침)", () => {
  const hurt = (player: PlayerCombat): PlayerCombat => ({ ...player, hp: 300_000 });
  const skills: V2SkillsState = { learned: ["v2c_lawguardian_inviolable"], equipped: ["v2c_lawguardian_inviolable"] };
  const casts = (log: readonly { text: string }[]) => log.filter((entry) => entry.text.includes("만법불침")).length;

  it("PvE: 두 번째로 쓰고 두 번째 보호막은 비결 수치만큼", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const run = (player: PlayerCombat) => {
      let state = initialBattleState(player, dummy, "재림", skills);
      const shields: number[] = [];
      for (let action = 0; action < 12; action += 1) {
        const before = state.stacks.playerShield;
        const out = applyPlayerV2SkillCast(state, player, buffs);
        if (out.castFired) shields.push(out.state.stacks.playerShield - before);
        // 적에게 맞아 보호막이 깨진 상황. 기본 패턴은 보호막이 남아 있으면 다시 쓰지 않는다.
        state = { ...out.state, stacks: { ...out.state.stacks, playerShield: 0 } };
      }
      return { state, shields };
    };
    const plain = run(hurt(base));
    expect(plain.shields).toHaveLength(1);
    const secret = run(hurt(withSecret("jaerim", 70)));
    expect(secret.shields).toHaveLength(2);
    expect(secret.shields[1]).toBe(Math.floor(secret.shields[0] * 0.7));
    expect(casts(secret.state.log)).toBeGreaterThan(casts(plain.state.log));
  });

  it("PvP: 두 번째로 쓰고 상대 쪽 사용 횟수와 섞이지 않는다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    let state = initialBattleStatePvP(hurt(withSecret("jaerim", 70)), hurt(base), "가", "나", skills, skills);
    let p1Casts = 0;
    let p2Casts = 0;
    for (let action = 0; action < 12; action += 1) {
      const a = castV2SkillOnAttackerTurnPvP(state, "p1");
      if (a.castFired) p1Casts += 1;
      const b = castV2SkillOnAttackerTurnPvP(a.state, "p2");
      if (b.castFired) p2Casts += 1;
      state = {
        ...b.state,
        p1: { ...b.state.p1, stacks: { ...b.state.p1.stacks, playerShield: 0 } },
        p2: { ...b.state.p2, stacks: { ...b.state.p2.stacks, playerShield: 0 } },
      };
    }
    expect(p1Casts).toBe(2);
    expect(p2Casts).toBe(1);
  });
});

describe("흉음 비결(흉조)", () => {
  const poison: V2Dot = {
    tag: "poison", label: "중독", stacks: 1, maxStacks: 10, turns: 5,
    flatPerStack: 10_000, atkCoefPerStack: 0, pctMaxHpPerStack: 0, sourceAtk: 0,
  };

  it("PvE: 마법 취약 중첩마다 지속 피해가 비결 수치만큼 커진다", () => {
    const tick = (player: PlayerCombat) => {
      const state = initialBattleState(player, dummy, "흉음", { learned: [], equipped: [] });
      const prepared = {
        ...state,
        enemyV2Dots: [poison],
        stacks: { ...state.stacks, enemyMagicVulnStacks: 4 },
      };
      return prepared.enemyHp - tickEnemyDotsOnAction(prepared, player).enemyHp;
    };
    const plain = tick(base);
    expect(plain).toBeGreaterThan(0);
    expect(tick(withSecret("heungeum", 5))).toBe(Math.floor(plain * 1.2));
  });

  it("PvP: 마법 취약 중첩마다 지속 피해가 비결 수치만큼 커진다", () => {
    const tick = (player: PlayerCombat) => {
      const state = initialBattleStatePvP(player, base, "가", "나");
      const prepared = {
        ...state,
        p2: { ...state.p2, v2Dots: [poison], stacks: { ...state.p2.stacks, magicVulnStacks: 4 } },
      };
      return prepared.p2.hp - tickPvPSideDotsOnAction(prepared, "p2").p2.hp;
    };
    const plain = tick(base);
    expect(plain).toBeGreaterThan(0);
    expect(tick(withSecret("heungeum", 5))).toBe(Math.floor(plain * 1.2));
  });
});
