import { describe, expect, it } from "vitest";
import { parseFishingTrapResult, parseFishingTrapView } from "./useFishingTrap";

describe("통발 응답 읽기", () => {
  it("서버 시각 기준 값을 기기 시각 기준으로 옮긴다", () => {
    const view = parseFishingTrapView(
      {
        serverNow: 1_000_000,
        trap: { spotId: "mist_lake", spotName: "안개 호수", placedAt: 900_000, fullAt: 29_700_000 },
      },
      1_005_000,
    );
    expect(view).toEqual({
      spotId: "mist_lake",
      spotName: "안개 호수",
      placedAt: 905_000,
      fullAt: 29_705_000,
    });
  });

  it("통발이 없거나 값이 틀리면 null이다", () => {
    expect(parseFishingTrapView({ serverNow: 1, trap: null }, 1)).toBeNull();
    expect(parseFishingTrapView({ serverNow: 1, trap: { spotId: "nowhere", placedAt: 1, fullAt: 2 } }, 1)).toBeNull();
    expect(parseFishingTrapView({ serverNow: 1, trap: { spotId: "mist_lake", placedAt: "x", fullAt: 2 } }, 1)).toBeNull();
    expect(parseFishingTrapView(null, 1)).toBeNull();
  });

  it("걷은 결과를 읽고 틀린 줄은 버린다", () => {
    const result = parseFishingTrapResult({
      spotId: "village_pier",
      spotName: "마을 선착장",
      fishCount: 3,
      species: [
        { fishId: "carp", name: "잉어", count: 2, bestSize: 40.5, isNewSpecies: true },
        { fishId: "dragon", name: "용", count: 1, bestSize: 1, isNewSpecies: false },
      ],
      coinsGained: 6,
      coinsLostToCap: 0,
      xpGained: 7,
      levelBefore: 1,
      levelAfter: 2,
      levelRewardCoins: 40,
      catchItems: [
        { id: "catch_fresh", name: "신선한 어획물", quantity: 1 },
        { id: "gold", name: "금", quantity: 9 },
      ],
    });
    expect(result).toEqual({
      spotId: "village_pier",
      spotName: "마을 선착장",
      fishCount: 3,
      species: [{ fishId: "carp", name: "잉어", count: 2, bestSize: 40.5, isNewSpecies: true }],
      coinsGained: 6,
      coinsLostToCap: 0,
      xpGained: 7,
      levelBefore: 1,
      levelAfter: 2,
      levelRewardCoins: 40,
      catchItems: [{ id: "catch_fresh", name: "신선한 어획물", quantity: 1 }],
    });
  });

  it("결과가 없으면 null이다", () => {
    expect(parseFishingTrapResult(undefined)).toBeNull();
    expect(parseFishingTrapResult({ spotId: "nowhere" })).toBeNull();
  });
});
