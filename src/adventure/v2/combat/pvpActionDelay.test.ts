// 건의 #905 — 아레나에서 행동 지연이 같은 대기 행동에 한도 없이 쌓여 느린 캐릭터가 전투 내내 행동하지 못하던 문제.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/adventure/data/v2/coreLoopConfig")
    >();
  return { ...actual, V2_CORE_LOOP_V2: true, V2_ATB_SKILLS: true };
});

import { resolveBattlePvP, type PvPBattleResolution } from "./engine-pvp";
import type { PlayerCombat } from "./engine";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { actionInterval, ATB_TIMELINE_TICK_CAP } from "./combatTimeline";
import { applyPendingActionDelay } from "./pvpActionDelay";

afterEach(() => vi.restoreAllMocks());

describe("대기 행동 지연 한도", () => {
  it("누적이 행동 간격 아래면 요청한 만큼 그대로 민다", () => {
    expect(applyPendingActionDelay({ accumulated: 0, requested: 43.2, interval: 108 })).toEqual({
      applied: 43.2,
      accumulated: 43.2,
    });
    expect(applyPendingActionDelay({ accumulated: 43.2, requested: 43.2, interval: 108 })).toEqual({
      applied: 43.2,
      accumulated: 86.4,
    });
  });

  it("누적이 행동 간격에 닿으면 남은 만큼만 밀고 그 뒤로는 밀지 않는다", () => {
    const third = applyPendingActionDelay({ accumulated: 86.4, requested: 43.2, interval: 108 });
    expect(third.applied).toBeCloseTo(21.6);
    expect(third.accumulated).toBe(108);
    expect(applyPendingActionDelay({ accumulated: 108, requested: 43.2, interval: 108 })).toEqual({
      applied: 0,
      accumulated: 108,
    });
  });

  it("지연 요청이 없거나 음수면 아무것도 바꾸지 않는다", () => {
    expect(applyPendingActionDelay({ accumulated: 10, requested: 0, interval: 108 })).toEqual({
      applied: 0,
      accumulated: 10,
    });
    expect(applyPendingActionDelay({ accumulated: 10, requested: -5, interval: 108 })).toEqual({
      applied: 0,
      accumulated: 10,
    });
  });
});

const DELAY_SKILL = "v2c_celestialdragon_combo"; // 천룡난무 — 적 다음 행동 40% 지연
const delaySkills: V2SkillsState = {
  learned: [DELAY_SKILL],
  equipped: [DELAY_SKILL],
  pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: DELAY_SKILL } }] },
};

const fastCaster: PlayerCombat = {
  hp: 20_000, maxHp: 20_000, atk: 3_000, strStat: 500, def: 300, spd: 1_900,
  evasionPct: 0, attackCount: 1, accuracyPct: 100, maxMp: 1_000_000, mp: 1_000_000,
};
const SLOW_SPD = 86;

function duel(slow: PlayerCombat, slowSkills?: V2SkillsState): PvPBattleResolution {
  vi.spyOn(Math, "random").mockReturnValue(0.1); // 발동 확률 통과 — 빠른 쪽이 매 행동 천룡난무
  return resolveBattlePvP(fastCaster, slow, "빠른 쪽", "느린 쪽", {
    pickAction: () => ({ kind: "attack" }),
    potions: { p1: {}, p2: {} },
    v2Skills: { p1: delaySkills, ...(slowSkills ? { p2: slowSkills } : {}) },
  } as never);
}

function actionTicks(res: PvPBattleResolution, side: "p1" | "p2"): number[] {
  const ticks = new Set<number>();
  for (const entry of res.finalState.log) {
    if (entry.kind === "hp_bar" || entry.side !== side || entry.t == null) continue;
    if ("skillCast" in entry || /공격!/.test(entry.text)) ticks.add(entry.t);
  }
  return [...ticks].sort((a, b) => a - b);
}

describe("아레나 ATB 행동 지연", () => {
  it("지연 스킬을 연달아 맞아도 느린 쪽은 원래 간격의 두 배 안에 행동한다", () => {
    const slow: PlayerCombat = {
      hp: 50_000_000, maxHp: 50_000_000, atk: 1, strStat: 1, def: 0, spd: SLOW_SPD,
      evasionPct: 0, attackCount: 1, accuracyPct: 100,
    };
    const res = duel(slow);
    const interval = actionInterval(SLOW_SPD);
    const ticks = actionTicks(res, "p2");

    expect(ticks.length).toBeGreaterThanOrEqual(Math.floor(ATB_TIMELINE_TICK_CAP / (interval * 2)));
    // 틱은 소수(간격의 40%)로 더해지므로 부동소수점 오차만큼 여유를 둔다.
    expect(ticks[0]).toBeLessThanOrEqual(interval + 1e-6);
    for (let i = 1; i < ticks.length; i += 1) {
      expect(ticks[i] - ticks[i - 1]).toBeLessThanOrEqual(interval * 2 + 1e-6);
    }
  });

  it("사망 극복한 느린 패황이 행동해 보호가 풀리고 3000틱 판정까지 가지 않는다", () => {
    const slowHegemon: PlayerCombat = {
      hp: 18_427, maxHp: 18_427, atk: 2_510, strStat: 500, def: 300, spd: SLOW_SPD,
      evasionPct: 0, attackCount: 1, accuracyPct: 100, maxMp: 1_852, mp: 1_852,
      berserkerMadnessRank: 4,
    };
    const res = duel(slowHegemon, {
      learned: ["v2c_hegemon_annihilation"],
      equipped: ["v2c_hegemon_annihilation"],
    });
    const log = res.finalState.log;

    expect(log.some((entry) => entry.text.includes("[사망 극복]"))).toBe(true);
    expect(actionTicks(res, "p2").length).toBeGreaterThan(0);
    expect(log.some((entry) => entry.text.includes("틱 경과"))).toBe(false);
    expect(res.finalState.p2.berserker?.guardUntil).toBe("none");
    expect(res.outcome).toBe("p1_win");
    expect(res.finalState.p2.hp).toBe(0);
  });
});
