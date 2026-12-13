import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/adventure/data/v2/coreLoopConfig")
    >();
  return { ...actual, V2_CORE_LOOP_V2: true };
});

import { resolveBattlePvP, type PvPBattleResolution } from "./engine-pvp";
import { PVP_ATB_TICK_CAP } from "./engine.pvp-atb";
import type { PlayerCombat } from "./engine";
import { actionInterval } from "./combatTimeline";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

afterEach(() => vi.restoreAllMocks());

const basePlayer: PlayerCombat = {
  hp: 300,
  maxHp: 300,
  atk: 24,
  def: 8,
  spd: 60,
  evasionPct: 0,
  attackCount: 1,
  accuracyPct: 100,
};

function run(
  p1: PlayerCombat,
  p2: PlayerCombat,
  seed = 1,
  initiativeRoll?: number,
): PvPBattleResolution {
  vi.spyOn(Math, "random").mockImplementation(mulberry32(seed));
  const result = resolveBattlePvP(p1, p2, "P1", "P2", {
    pickAction: () => ({ kind: "attack" }),
    potions: { p1: {}, p2: {} },
    initiativeRoll,
  });
  vi.restoreAllMocks();
  return result;
}

function actionCounts(result: PvPBattleResolution): { p1: number; p2: number } {
  return {
    p1: result.finalState.log.filter(
      (entry) =>
        entry.kind === "player_attack" &&
        entry.side === "p1" &&
        entry.text.includes("공격!"),
    ).length,
    p2: result.finalState.log.filter(
      (entry) =>
        entry.kind === "player_attack" &&
        entry.side === "p2" &&
        entry.text.includes("공격!"),
    ).length,
  };
}

describe("resolveBattlePvP ATB invariants", () => {
  it("동속 첫 행동은 추첨 승자부터 같은 틱에 차례로 실행한다", () => {
    const durable = {
      ...basePlayer,
      hp: 50_000,
      maxHp: 50_000,
      atk: 1,
      def: 0,
    };
    const result = run(durable, durable, 1, 0.75);
    const firstTwo = result.finalState.log
      .filter(
        (entry) =>
          entry.kind === "player_attack" && entry.text.includes("공격!"),
      )
      .slice(0, 2)
      .map((entry) => ({ side: entry.side, tick: entry.t }));

    expect(firstTwo).toEqual([
      { side: "p2", tick: 0 },
      { side: "p1", tick: 0 },
    ]);
  });

  it("이후 동속 행동 시각이 겹치면 직전과 반대쪽에 우선권을 준다", () => {
    const durable = {
      ...basePlayer,
      hp: 50_000,
      maxHp: 50_000,
      atk: 1,
      def: 0,
    };
    const result = run(durable, durable, 1, 0.75);
    const firstFour = result.finalState.log
      .filter(
        (entry) =>
          entry.kind === "player_attack" && entry.text.includes("공격!"),
      )
      .slice(0, 4)
      .map((entry) => ({ side: entry.side, tick: entry.t }));

    expect(firstFour).toEqual([
      { side: "p2", tick: 0 },
      { side: "p1", tick: 0 },
      { side: "p1", tick: actionInterval(durable.spd) },
      { side: "p2", tick: actionInterval(durable.spd) },
    ]);
  });

  it("더 느린 쪽도 추첨에 이기면 치명적인 첫 행동을 할 수 있다", () => {
    const p1 = { ...basePlayer, hp: 100, maxHp: 100, atk: 1_000, spd: 120 };
    const p2 = { ...p1, spd: 30 };
    const result = run(p1, p2, 1, 0.99);

    expect(result.outcome).toBe("p2_win");
    expect(
      result.finalState.log.find((entry) => entry.kind === "player_attack")
        ?.side,
    ).toBe("p2");
  });

  it("치명타 기본 공격도 행동명을 보존해 독립 로그로 식별된다", () => {
    const result = run(
      { ...basePlayer, critChancePct: 100 },
      { ...basePlayer, hp: 1_000, maxHp: 1_000, spd: 30 },
      29,
    );
    const criticalBasic = result.finalState.log.find(
      (entry) =>
        entry.side === "p1" &&
        entry.kind === "player_attack" &&
        entry.text.includes("치명타"),
    );

    expect(criticalBasic?.text).toMatch(/^\[치명타(?: \+ [^\]]+)*\] 공격! /);
  });

  it("deterministic: same seeded inputs produce identical outcome and log", () => {
    const runs = [
      run(basePlayer, { ...basePlayer, spd: 45 }, 123),
      run(basePlayer, { ...basePlayer, spd: 45 }, 123),
    ];
    expect({
      outcome: runs[1].outcome,
      p1Hp: runs[1].finalState.p1.hp,
      p2Hp: runs[1].finalState.p2.hp,
      log: runs[1].finalState.log,
    }).toEqual({
      outcome: runs[0].outcome,
      p1Hp: runs[0].finalState.p1.hp,
      p2Hp: runs[0].finalState.p2.hp,
      log: runs[0].finalState.log,
    });
  });

  it("speed asymmetry: fast side gets about twice as many action bundles", () => {
    const fast: PlayerCombat = {
      ...basePlayer,
      hp: 50_000,
      maxHp: 50_000,
      atk: 1,
      def: 0,
      spd: 292,
    };
    const slow: PlayerCombat = {
      ...basePlayer,
      hp: 50_000,
      maxHp: 50_000,
      atk: 1,
      def: 0,
      spd: 14,
    };
    const result = run(fast, slow, 7);
    const counts = actionCounts(result);
    const observed = counts.p1 / counts.p2;
    const expected = actionInterval(slow.spd) / actionInterval(fast.spd);
    expect(counts.p1).toBeGreaterThan(counts.p2);
    expect(observed).toBeGreaterThan(1.7);
    expect(observed).toBeCloseTo(expected, 0);
  });

  it("중독 피해는 중독시킨 상대가 아니라 대상 본인의 행동 tick에 발생한다", () => {
    const fastPoisoner: PlayerCombat = {
      ...basePlayer,
      hp: 50_000,
      maxHp: 50_000,
      atk: 1,
      def: 0,
      spd: 292,
      poisonOnHit: { pctMaxHpPerStack: 0.001 },
    };
    const slowTarget: PlayerCombat = {
      ...basePlayer,
      hp: 50_000,
      maxHp: 50_000,
      atk: 1,
      def: 0,
      spd: 14,
    };
    const result = run(fastPoisoner, slowTarget, 17);
    const firstPoisonTick = result.finalState.log.find(
      (entry) =>
        entry.kind === "info" &&
        entry.effect === "status_damage" &&
        entry.side === "p2" &&
        /중독(\(\d+\))?으로/.test(entry.text),
    );

    expect(firstPoisonTick).toBeDefined();
    expect(firstPoisonTick?.t).toBe(actionInterval(slowTarget.spd));
  });

  it("stalemate hits the tick cap and resolves by HP ratio", () => {
    const p1: PlayerCombat = {
      ...basePlayer,
      hp: 900,
      maxHp: 1_000,
      atk: 1,
      def: 100,
      spd: 30,
    };
    const p2: PlayerCombat = {
      ...basePlayer,
      hp: 400,
      maxHp: 500,
      atk: 1,
      def: 100,
      spd: 30,
    };
    const result = run(p1, p2, 11);
    expect(result.outcome).toBe("p1_win");
    expect(result.finalState.phase).toBe("ended");
    expect(PVP_ATB_TICK_CAP).toBe(6_000);
    expect(result.finalState.log.some((entry) => entry.text.includes("틱 경과"))).toBe(true);
  });

  it("시뮬 전용 tickCap은 PvP 측정 구간을 줄이기만 한다", () => {
    const p1: PlayerCombat = { ...basePlayer, hp: 900, maxHp: 1_000, atk: 1, def: 100, spd: 30 };
    const p2: PlayerCombat = { ...basePlayer, hp: 400, maxHp: 500, atk: 1, def: 100, spd: 30 };
    const timeoutText = (tickCap?: number) => {
      vi.spyOn(Math, "random").mockImplementation(mulberry32(11));
      const result = resolveBattlePvP(p1, p2, "P1", "P2", {
        pickAction: () => ({ kind: "attack" }),
        potions: { p1: {}, p2: {} },
        tickCap,
      });
      vi.restoreAllMocks();
      return result.finalState.log.find((entry) => entry.text.includes("틱 경과"))?.text;
    };
    expect(timeoutText(3_000)).toContain("3000틱 경과");
    expect(timeoutText()).toContain(`${PVP_ATB_TICK_CAP}틱 경과`);
    expect(timeoutText(99_999)).toContain(`${PVP_ATB_TICK_CAP}틱 경과`);
  });

  it("outcome is one of the PvP outcomes", () => {
    const result = run(basePlayer, { ...basePlayer, spd: 80 }, 5);
    expect(["p1_win", "p2_win", "draw"]).toContain(result.outcome);
    expect(result.finalState.outcome).toBe(result.outcome);
  });
});
