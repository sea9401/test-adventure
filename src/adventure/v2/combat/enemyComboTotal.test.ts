import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/adventure/data/v2/coreLoopConfig")
    >();
  return { ...actual, V2_CORE_LOOP_V2: true };
});

import type { Monster } from "@/adventure/data/monsters";
import {
  resolveBattle,
  type BattleResolution,
  type PlayerCombat,
} from "./engine";

// 건의 #904: 연속 공격은 줄마다 피해가 따로 찍혀 한 행동에 들어온 합계를 알기 어려웠다.
const TOTAL_PREFIX = "연속 공격 총피해 ";

const basePlayer: PlayerCombat = {
  hp: 1_000_000,
  maxHp: 1_000_000,
  atk: 1,
  def: 0,
  spd: 25,
  evasionPct: 0,
  attackCount: 1,
  accuracyPct: 100,
};

function comboMonster(bonusAttackChancePct: number): Monster {
  return {
    name: "연타 시험체",
    tags: ["golem"],
    hp: 1_000_000,
    atk: 100,
    def: 100,
    spd: 40,
    directActionSpd: true,
    accuracy: 100,
    evasionPct: 0,
    exp: 0,
    bonusAttackChancePct,
  };
}

afterEach(() => vi.restoreAllMocks());

function run(player: PlayerCombat, enemy: Monster): BattleResolution {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  return resolveBattle(player, enemy, "시험 모험가", {
    pickAction: () => ({ kind: "attack" }),
    potions: {},
    maxTurns: 2,
  });
}

function enemyHits(result: BattleResolution): number[] {
  return result.finalState.log
    .filter((entry) => entry.kind === "enemy_attack")
    .map((entry) =>
      entry.kind === "enemy_attack" ? (entry.enemyHpDamage ?? 0) : 0,
    );
}

function totalLines(result: BattleResolution) {
  return result.finalState.log.filter((entry) =>
    entry.text.startsWith(TOTAL_PREFIX),
  );
}

describe("적 연속 공격 총피해 기록", () => {
  it("한 행동에 여러 번 맞으면 줄마다 찍힌 피해의 합계를 한 줄로 남긴다", () => {
    const result = run(basePlayer, comboMonster(200));
    const hits = enemyHits(result);
    const log = result.finalState.log;

    expect(hits).toHaveLength(3);
    expect(hits.every((damage) => damage > 0)).toBe(true);
    const lines = totalLines(result);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe(
      `${TOTAL_PREFIX}${hits.reduce((sum, damage) => sum + damage, 0)}`,
    );
    // 합계 줄은 마지막 타격 뒤, 같은 적 행동 묶음 안에 놓인다.
    const lastHitIndex = log.findLastIndex(
      (entry) => entry.kind === "enemy_attack",
    );
    const totalIndex = log.indexOf(lines[0]);
    expect(totalIndex).toBeGreaterThan(lastHitIndex);
    expect(lines[0]).toMatchObject({
      kind: "info",
      turn: "enemy",
      t: log[lastHitIndex].t,
    });
  });

  it("한 번만 공격하는 적에게는 합계 줄을 남기지 않는다", () => {
    const result = run(basePlayer, comboMonster(0));

    expect(enemyHits(result)).toHaveLength(1);
    expect(totalLines(result)).toHaveLength(0);
  });

  it("연속 공격 도중 쓰러지면 쓰러질 때까지 찍힌 줄만 합산한다", () => {
    const [perHit] = enemyHits(run(basePlayer, comboMonster(200)));
    vi.restoreAllMocks();
    const fragileHp = Math.floor(perHit * 1.5);
    const result = run(
      { ...basePlayer, hp: fragileHp, maxHp: fragileHp },
      comboMonster(200),
    );

    expect(result.outcome).toBe("lose");
    // 세 번째 타격은 나오지 않는다. 합계는 남은 HP가 아니라 기록에 찍힌 두 줄의 합과 같다.
    expect(enemyHits(result)).toEqual([perHit, perHit]);
    const lines = totalLines(result);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe(`${TOTAL_PREFIX}${perHit * 2}`);
  });

  it("보호막이 전부 막아 HP 피해가 없으면 합계 줄을 남기지 않는다", () => {
    const result = run(
      { ...basePlayer, bulwarkShield: 100_000_000 },
      comboMonster(200),
    );

    expect(enemyHits(result)).toEqual([0, 0, 0]);
    expect(totalLines(result)).toHaveLength(0);
  });
});
