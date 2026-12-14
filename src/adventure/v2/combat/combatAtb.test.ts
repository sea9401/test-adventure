import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/adventure/data/v2/coreLoopConfig")
    >();
  return { ...actual, V2_CORE_LOOP_V2: true };
});

import type { Monster } from "@/adventure/data/monsters";
import { COOP_ATTACK_TURNS } from "@/adventure/data/v2/coopBosses";
import {
  resolveBattle,
  type BattleResolution,
  type PlayerCombat,
} from "@/adventure/v2/combat/engine";
import {
  actionInterval,
  effectiveMonsterSpd,
} from "@/adventure/v2/combat/combatTimeline";
import { ATB_TICK_CAP } from "@/adventure/v2/combat/engine.atb";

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
  hp: 120,
  maxHp: 120,
  atk: 18,
  def: 6,
  spd: 30,
  evasionPct: 0,
  attackCount: 1,
  accuracyPct: 100,
};

const baseEnemy: Monster = {
  name: "ATB 허수아비",
  tags: [],
  hp: 100,
  atk: 8,
  def: 3,
  spd: 6,
  exp: 0,
  evasionPct: 0,
};

function run(
  player: PlayerCombat,
  enemy: Monster,
  seed = 1,
  maxTurns?: number,
): BattleResolution {
  vi.spyOn(Math, "random").mockImplementation(mulberry32(seed));
  const result = resolveBattle(player, enemy, "테스터", {
    pickAction: () => ({ kind: "attack" }),
    potions: {},
    ...(maxTurns === undefined ? {} : { maxTurns }),
  });
  vi.restoreAllMocks();
  return result;
}

function actionCounts(result: BattleResolution): { player: number; enemy: number } {
  const player = result.finalState.log.filter(
    (entry) => entry.kind === "player_attack" && entry.text.includes("공격!"),
  ).length;
  const enemy = result.finalState.log.filter(
    (entry) => entry.kind === "enemy_attack",
  ).length;
  return { player, enemy };
}

describe("resolveBattle ATB invariants", () => {
  it("deterministic: same inputs produce identical logs/outcome across seeded runs", () => {
    const runs = [run(basePlayer, baseEnemy, 123), run(basePlayer, baseEnemy, 123), run(basePlayer, baseEnemy, 123)];
    const fingerprints = runs.map((r) => ({
      outcome: r.outcome,
      playerHp: r.finalState.playerHp,
      enemyHp: r.finalState.enemyHp,
      log: r.finalState.log,
    }));
    expect(fingerprints[1]).toEqual(fingerprints[0]);
    expect(fingerprints[2]).toEqual(fingerprints[0]);
  });

  it("타임라인 틱 스탬프: 행동·hp_bar 엔트리에 t 가 찍히고 비감소(UI 윈도우 그룹화용)", () => {
    const result = run(basePlayer, baseEnemy, 123);
    const log = result.finalState.log;
    // 행동/hp_bar 엔트리는 t 를 가진다(오프닝 info 등 일부 t-less 는 허용).
    const stamped = log.filter(
      (e) =>
        e.kind === "player_attack" ||
        e.kind === "enemy_attack" ||
        e.kind === "hp_bar",
    );
    expect(stamped.length).toBeGreaterThan(0);
    expect(stamped.every((e) => typeof e.t === "number")).toBe(true);
    // 틱은 시간순(비감소).
    const ticks = stamped.map((e) => e.t as number);
    for (let i = 1; i < ticks.length; i += 1) {
      expect(ticks[i]).toBeGreaterThanOrEqual(ticks[i - 1]);
    }
    // 첫 틱 이후로는 t-less 엔트리가 없어야 한다(번들 DoT/사망 엔트리 t 누락 = 외톨이 박스 회귀).
    const firstTicked = log.findIndex((e) => e.t != null);
    expect(firstTicked).toBeGreaterThanOrEqual(0);
    for (let i = firstTicked; i < log.length; i += 1) {
      expect(typeof log[i].t, `entry ${i} (${log[i].kind})`).toBe("number");
    }
  });

  it("speed asymmetry: fast player gets more action bundles than slow enemy", () => {
    const player: PlayerCombat = {
      ...basePlayer,
      hp: 10_000,
      maxHp: 10_000,
      atk: 1,
      def: 0,
      spd: 100,
    };
    const enemy: Monster = {
      ...baseEnemy,
      hp: 10_000,
      atk: 1,
      def: 0,
      spd: 10,
    };
    const result = run(player, enemy, 7);
    const counts = actionCounts(result);
    const observed = counts.player / counts.enemy;
    const expected = actionInterval(effectiveMonsterSpd(enemy.spd)) / actionInterval(player.spd);
    expect(counts.player).toBeGreaterThan(counts.enemy);
    expect(observed).toBeGreaterThan(1.05);
    expect(observed).toBeCloseTo(expected, 0);
  });

  it("직접 속도 몬스터는 변환 없이 데이터 spd로 행동한다", () => {
    const player: PlayerCombat = {
      ...basePlayer,
      hp: 10_000,
      maxHp: 10_000,
      atk: 1,
      def: 100,
    };
    const enemy: Monster = {
      ...baseEnemy,
      hp: 10_000,
      atk: 1,
      def: 100,
      spd: 244,
      directActionSpd: true,
    };

    const result = run(player, enemy, 7, 2);
    const firstEnemyAction = result.finalState.log.find(
      (entry) => entry.kind === "enemy_attack",
    );

    expect(firstEnemyAction?.t).toBe(actionInterval(enemy.spd));
  });

  it("stalemate hits cap: nonlethal fixtures resolve as player loss", () => {
    const player: PlayerCombat = {
      ...basePlayer,
      hp: 1_000_000,
      maxHp: 1_000_000,
      atk: 1,
      def: 100,
      spd: 20,
    };
    const enemy: Monster = {
      ...baseEnemy,
      hp: 1_000_000,
      atk: 1,
      def: 100,
      spd: 6,
    };
    const result = run(player, enemy, 11);
    expect(result.outcome).toBe("lose");
    expect(result.endReason).toBe("timeout");
    expect(result.finalState.outcome).toBe("lose");
    // 2026-12-13 오너 결정: 전투 길이 상한 3,000 → 6,000틱.
    expect(ATB_TICK_CAP).toBe(6_000);
    expect(
      result.finalState.log.some(
        (entry) => typeof entry.t === "number" && entry.t > 5_000,
      ),
    ).toBe(true);
    expect(
      result.finalState.log.some((entry) =>
        entry.text.includes(`${ATB_TICK_CAP}틱 경과`),
      ),
    ).toBe(true);
  });

  it("시뮬 전용 tickCap은 측정 구간을 줄이기만 하고 공통 상한 위로는 늘리지 못한다", () => {
    const player: PlayerCombat = { ...basePlayer, hp: 1_000_000, maxHp: 1_000_000, atk: 1, def: 100, spd: 30 };
    const enemy: Monster = { ...baseEnemy, hp: 1_000_000, atk: 1, def: 100, spd: 6 };
    const lastTick = (tickCap?: number) => {
      vi.spyOn(Math, "random").mockImplementation(mulberry32(11));
      const result = resolveBattle(player, enemy, "시험", {
        pickAction: () => ({ kind: "attack" }),
        potions: {},
        tickCap,
      });
      vi.restoreAllMocks();
      expect(result.endReason).toBe("timeout");
      const ticks = result.finalState.log.flatMap((entry) => (typeof entry.t === "number" ? [entry.t] : []));
      return { last: Math.max(...ticks), text: result.finalState.log.find((entry) => entry.text.includes("틱 경과"))?.text };
    };
    const short = lastTick(3_000);
    expect(short.last).toBeLessThanOrEqual(3_000);
    expect(short.last).toBeGreaterThan(2_000);
    expect(short.text).toContain("3000틱 경과");
    for (const requested of [undefined, 0, -5, Number.NaN, 99_999]) {
      const full = lastTick(requested);
      expect(full.last).toBeGreaterThan(5_000);
      expect(full.last).toBeLessThanOrEqual(ATB_TICK_CAP);
      expect(full.text).toContain(`${ATB_TICK_CAP}틱 경과`);
    }
  });

  it("maxTurns caps player action bundles, not player+enemy phase pairs", () => {
    const player: PlayerCombat = {
      ...basePlayer,
      hp: 1_000_000,
      maxHp: 1_000_000,
      atk: 1,
      def: 100,
      spd: 30,
    };
    const enemy: Monster = {
      ...baseEnemy,
      hp: 1_000_000,
      atk: 1,
      def: 100,
      spd: 6,
    };

    const result = run(player, enemy, 17, 5);
    const counts = actionCounts(result);

    expect(result.outcome).toBe("lose");
    expect(result.turns).toBe(5);
    expect(counts.player).toBe(5);
  });

  it("턴 제한으로 끝난 전투는 틱 상한이 아니라 턴 수를 종료 사유로 적는다", () => {
    const result = run(
      { ...basePlayer, hp: 1_000_000, maxHp: 1_000_000, atk: 1, def: 100, spd: 30 },
      { ...baseEnemy, hp: 1_000_000, atk: 1, def: 100, spd: 6 },
      17,
      5,
    );
    const lastTick = Math.max(
      ...result.finalState.log.map((entry) => (typeof entry.t === "number" ? entry.t : 0)),
    );
    const infoTexts = result.finalState.log
      .filter((entry) => entry.kind === "info")
      .map((entry) => entry.text);

    expect(result.endReason).toBe("timeout");
    expect(lastTick).toBeLessThan(ATB_TICK_CAP);
    expect(infoTexts).toContain("5턴 경과, 적을 쓰러뜨리지 못했다.");
    expect(infoTexts.some((text) => text.includes("틱 경과"))).toBe(false);
  });

  it("협동 보스 공격은 20행동에서 끊지 않고 공통 6,000틱까지 진행한다", () => {
    const result = run(
      {
        ...basePlayer,
        hp: 1_000_000_000,
        maxHp: 1_000_000_000,
        atk: 1,
        def: 1_000_000,
        spd: 100,
      },
      {
        ...baseEnemy,
        hp: 1_000_000_000,
        atk: 1,
        def: 1_000_000,
      },
      1,
      COOP_ATTACK_TURNS,
    );

    expect(result.turns).toBeGreaterThan(20);
    expect(result.endReason).toBe("timeout");
    expect(
      result.finalState.log.some(
        (entry) =>
          entry.kind === "info" &&
          entry.text.includes(`${ATB_TICK_CAP}틱 경과`),
      ),
    ).toBe(true);
  });

  it("normal outcome: standard fixtures resolve to win or loss", () => {
    const result = run(basePlayer, baseEnemy, 5);
    expect(["win", "lose"]).toContain(result.outcome);
    expect(result.finalState.outcome).toBe(result.outcome);
  });

  // 건의 #961: 주간 숙련의 탑 순위는 같은 층이면 전투 시간이 짧은 쪽이 앞선다.
  it("이긴 전투는 끝난 틱을 전투 시간으로 돌려준다", () => {
    const result = run(basePlayer, baseEnemy, 123);
    expect(result.outcome).toBe("win");
    const lastStamp = [...result.finalState.log].reverse().find((e) => typeof e.t === "number");
    expect(result.elapsedTicks).toBeGreaterThan(0);
    expect(result.elapsedTicks).toBe(lastStamp?.t);
  });
});
