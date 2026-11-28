import { describe, expect, it } from "vitest";
import { FISH } from "@/adventure/data/v2/fish";
import { FISHING_SPOT_IDS } from "@/adventure/data/v2/fishingSpots";
import {
  FISHING_TRAP_CAPACITY,
  FISHING_TRAP_DURATION_MS,
  FISHING_TRAP_MS_PER_FISH,
  fishingTrapCaughtCount,
  fishingTrapFishPool,
  fishingTrapFullAt,
  parseFishingTrapState,
  rollFishingTrapHaul,
} from "./fishingTrap";

function sequenceRng(values: number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length];
}

describe("통발", () => {
  it("8시간에 90마리가 담긴다", () => {
    expect(FISHING_TRAP_DURATION_MS).toBe(8 * 60 * 60 * 1_000);
    expect(FISHING_TRAP_CAPACITY).toBe(90);
    expect(FISHING_TRAP_MS_PER_FISH * FISHING_TRAP_CAPACITY).toBe(FISHING_TRAP_DURATION_MS);
    expect(fishingTrapFullAt(1_000)).toBe(1_000 + FISHING_TRAP_DURATION_MS);
  });

  it("담긴 수는 320초에 한 마리씩 늘고 90에서 멈춘다", () => {
    expect(fishingTrapCaughtCount(0, 319_999)).toBe(0);
    expect(fishingTrapCaughtCount(0, 320_000)).toBe(1);
    expect(fishingTrapCaughtCount(0, FISHING_TRAP_DURATION_MS)).toBe(90);
    expect(fishingTrapCaughtCount(0, FISHING_TRAP_DURATION_MS * 3)).toBe(90);
  });

  it("놓은 시각이 지금보다 뒤면 0마리다", () => {
    expect(fishingTrapCaughtCount(1_000, 0)).toBe(0);
  });

  it("여섯 낚시터 모두 흔함과 보통 등급 어종이 있고 물때 한정 어종은 없다", () => {
    expect(FISHING_SPOT_IDS).toHaveLength(6);
    for (const spotId of FISHING_SPOT_IDS) {
      const pool = fishingTrapFishPool(spotId);
      expect(pool.some((id) => FISH[id].tier === "common")).toBe(true);
      expect(pool.some((id) => FISH[id].tier === "uncommon")).toBe(true);
      expect(
        pool.every(
          (id) => ["common", "uncommon"].includes(FISH[id].tier) && !FISH[id].condition,
        ),
      ).toBe(true);
    }
  });

  it("굴린 어획은 요청한 수만큼이고 모두 그 낚시터의 통발 어종이다", () => {
    const pool = new Set(fishingTrapFishPool("rocky_coast"));
    const haul = rollFishingTrapHaul("rocky_coast", 90, sequenceRng([0.05, 0.4, 0.7, 0.95, 0.3]));
    expect(haul).toHaveLength(90);
    for (const caught of haul) {
      expect(pool.has(caught.fishId)).toBe(true);
      expect(caught.size).toBeGreaterThanOrEqual(FISH[caught.fishId].minSize);
      expect(caught.size).toBeLessThanOrEqual(FISH[caught.fishId].maxSize);
    }
  });

  it("0마리 이하를 굴리면 빈 목록이다", () => {
    expect(rollFishingTrapHaul("village_pier", 0, () => 0.5)).toEqual([]);
    expect(rollFishingTrapHaul("village_pier", -3, () => 0.5)).toEqual([]);
  });

  it("놓인 통발을 읽는다", () => {
    expect(
      parseFishingTrapState({ trap: { spotId: "mist_lake", placedAt: 1_234 } }),
    ).toEqual({ trap: { spotId: "mist_lake", placedAt: 1_234 } });
  });

  it("틀린 세이브는 통발 없음으로 읽는다", () => {
    expect(parseFishingTrapState({ trap: { spotId: "nowhere", placedAt: 1 } }).trap).toBeNull();
    expect(
      parseFishingTrapState({ trap: { spotId: "village_pier", placedAt: "x" } }).trap,
    ).toBeNull();
    expect(parseFishingTrapState({ trap: null }).trap).toBeNull();
    expect(parseFishingTrapState(null).trap).toBeNull();
  });
});
