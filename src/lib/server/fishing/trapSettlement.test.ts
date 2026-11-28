import { describe, expect, it } from "vitest";
import type { FishingTrapCatch } from "@/adventure/v2/fishingTrap";
import {
  FISHING_LEVEL_CAP,
  emptyFishingProgression,
  fishingLevelForXp,
  fishingLevelRewardCoins,
  fishingLevelXpThreshold,
} from "@/adventure/v2/fishingProgression";
import { settleFishingTrap } from "./trapSettlement";

const DAY = "2026-11-29";
const NOW = 1_800_000_000_000;

function haulOf(entries: Array<[FishingTrapCatch["fishId"], number, number?]>): FishingTrapCatch[] {
  return entries.flatMap(([fishId, count, size = 20]) =>
    Array.from({ length: count }, () => ({ fishId, size })),
  );
}

function settle(
  haul: FishingTrapCatch[],
  overrides: Partial<Parameters<typeof settleFishingTrap>[0]> = {},
) {
  return settleFishingTrap({
    haul,
    stockRaw: {},
    progressRaw: emptyFishingProgression(),
    codexRaw: {},
    walletRaw: {},
    dayKey: DAY,
    now: NOW,
    // 기본은 어획물이 나오지 않는 굴림.
    rng: () => 0.99,
    ...overrides,
  });
}

describe("settleFishingTrap", () => {
  it("코인은 마리당 2, 경험치는 어종 기본값 합의 70%를 내린 값이다", () => {
    const r = settle(haulOf([["crucian_carp", 2], ["carp", 1]]));
    expect(r.fishCount).toBe(3);
    expect(r.coinsGained).toBe(6);
    expect(r.coinsLostToCap).toBe(0);
    expect(r.xpGained).toBe(Math.floor((3 + 3 + 4) * 0.7));
    expect(r.wallet.coins).toBe(6);
    expect(r.wallet.catchDay).toEqual({ date: DAY, earned: 6 });
  });

  it("코인 한도에 닿으면 남은 만큼만 주고 버린 몫을 알려 준다", () => {
    const r = settle(haulOf([["crucian_carp", 90]]), {
      walletRaw: { coins: 500, catchDay: { date: DAY, earned: 2_990 } },
    });
    expect(r.coinsGained).toBe(10);
    expect(r.coinsLostToCap).toBe(170);
    expect(r.wallet.catchDay).toEqual({ date: DAY, earned: 3_000 });
  });

  it("어제 한도를 채웠어도 오늘 걷으면 오늘 한도에서 센다", () => {
    const r = settle(haulOf([["crucian_carp", 90]]), {
      walletRaw: { coins: 500, catchDay: { date: "2026-11-28", earned: 3_000 } },
    });
    expect(r.coinsGained).toBe(180);
    expect(r.wallet.catchDay).toEqual({ date: DAY, earned: 180 });
  });

  it("어획물은 등급에 맞게 쌓이고 하루 한도를 넘지 않는다", () => {
    const r = settle(haulOf([["crucian_carp", 4], ["carp", 2]]), {
      stockRaw: {
        version: 1,
        items: { catch_common: 48 },
        daily: { date: DAY, awarded: { catch_common: 48 } },
      },
      rng: () => 0,
    });
    expect(r.catchItems).toEqual([
      { id: "catch_common", name: "일반 어획물", quantity: 2 },
      { id: "catch_fresh", name: "신선한 어획물", quantity: 2 },
    ]);
    expect(r.stock.items).toEqual({ catch_common: 50, catch_fresh: 2 });
    expect(r.stock.daily?.awarded).toEqual({ catch_common: 50, catch_fresh: 2 });
  });

  it("굴림이 확률 이상이면 어획물이 없다", () => {
    const r = settle(haulOf([["crucian_carp", 5]]), { rng: () => 0.15 });
    expect(r.catchItems).toEqual([]);
    expect(r.stock.items).toEqual({});
  });

  it("어보에 마릿수와 가장 큰 크기를 남기고 처음 잡은 어종을 알려 준다", () => {
    const r = settle(
      [
        { fishId: "crucian_carp", size: 12 },
        { fishId: "crucian_carp", size: 31.5 },
        { fishId: "carp", size: 40 },
      ],
      {
        codexRaw: {
          fish: {
            carp: {
              registered: true,
              caughtEver: true,
              bestSize: 55,
              totalCaught: 4,
              firstCaughtAt: 1,
              bestCaughtAt: 1,
            },
          },
        },
      },
    );
    expect(r.codex.fish.crucian_carp).toMatchObject({ totalCaught: 2, bestSize: 31.5 });
    expect(r.codex.fish.carp).toMatchObject({ totalCaught: 5, bestSize: 55 });
    expect(r.species).toEqual([
      { fishId: "crucian_carp", count: 2, bestSize: 31.5, isNewSpecies: true },
      { fishId: "carp", count: 1, bestSize: 40, isNewSpecies: false },
    ]);
  });

  it("진행도의 어획 수와 어종별 마릿수는 올리지 않는다", () => {
    const r = settle(haulOf([["crucian_carp", 10]]), {
      progressRaw: { ...emptyFishingProgression(), catches: 7, fishCounts: { carp: 3 } },
    });
    expect(r.progress.catches).toBe(7);
    expect(r.progress.fishCounts).toEqual({ carp: 3 });
    expect(r.progress.xp).toBe(r.xpGained);
  });

  it("레벨을 여러 단계 넘으면 넘어간 레벨마다 보상을 주고 하루 한도에는 세지 않는다", () => {
    const r = settle(haulOf([["carp", 90]]));
    const xp = Math.floor(90 * 4 * 0.7);
    expect(r.xpGained).toBe(xp);
    expect(r.levelBefore).toBe(1);
    expect(r.levelAfter).toBe(fishingLevelForXp(xp));
    expect(r.levelAfter).toBeGreaterThan(2);
    let expected = 0;
    for (let level = 2; level <= r.levelAfter; level += 1) {
      expected += fishingLevelRewardCoins(level);
    }
    expect(r.levelRewardCoins).toBe(expected);
    expect(r.wallet.coins).toBe(180 + expected);
    expect(r.wallet.catchDay).toEqual({ date: DAY, earned: 180 });
  });

  it("최고 레벨 계정도 걷을 수 있고 경험치와 레벨 보상은 없다", () => {
    const capXp = fishingLevelXpThreshold(FISHING_LEVEL_CAP);
    const r = settle(haulOf([["carp", 90]]), {
      progressRaw: { ...emptyFishingProgression(), xp: capXp },
    });
    expect(r.xpGained).toBe(0);
    expect(r.levelRewardCoins).toBe(0);
    expect(r.coinsGained).toBe(180);
  });

  it("빈 어획은 아무것도 바꾸지 않는다", () => {
    const r = settle([]);
    expect(r.fishCount).toBe(0);
    expect(r.coinsGained).toBe(0);
    expect(r.xpGained).toBe(0);
    expect(r.species).toEqual([]);
  });
});
