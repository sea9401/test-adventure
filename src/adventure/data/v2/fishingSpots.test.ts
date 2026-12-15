import { describe, expect, it } from "vitest";
import { FISH, pickFishId, type FishId, type FishTier } from "./fish";
import {
  DEFAULT_FISHING_SPOT_ID,
  FISHING_SPOTS,
  FISHING_SPOT_IDS,
  getFishingSpot,
  fishIdsByTierForSpot,
  isFishingSpotId,
  multtaeGuestForSpot,
  tierCountsForSpot,
} from "./fishingSpots";
import { MULTTAE_CONDITIONS } from "./multtae";

describe("낚시터 카탈로그", () => {
  it("기본 6개 낚시터와 기본 낚시터를 제공한다", () => {
    expect(FISHING_SPOT_IDS).toHaveLength(6);
    expect(DEFAULT_FISHING_SPOT_ID).toBe("village_pier");
    expect(getFishingSpot("unknown").id).toBe(DEFAULT_FISHING_SPOT_ID);
  });

  it("모든 낚시터는 유효한 어종 풀과 대표 어종을 가진다", () => {
    for (const spot of Object.values(FISHING_SPOTS)) {
      expect(isFishingSpotId(spot.id)).toBe(true);
      expect(spot.fishIds.length).toBeGreaterThanOrEqual(10);
      expect(spot.featuredFishIds.length).toBeGreaterThan(0);
      for (const fishId of spot.fishIds) {
        expect(FISH[fishId], `${spot.id}:${fishId}`).toBeTruthy();
      }
      for (const fishId of spot.featuredFishIds) {
        expect(spot.fishIds).toContain(fishId);
      }
    }
  });

  it("도감의 모든 어종은 적어도 한 낚시터에서 출현한다", () => {
    const assignedFishIds = new Set(
      Object.values(FISHING_SPOTS).flatMap((spot) => spot.fishIds),
    );

    for (const fishId of Object.keys(FISH) as FishId[]) {
      expect(assignedFishIds.has(fishId), `${fishId} 출현 낚시터`).toBe(true);
    }
  });

  it("용비늘잉어를 급류 계곡의 전설 대표 어종으로 안내한다", () => {
    const spot = FISHING_SPOTS.rapid_gorge;

    expect(spot.fishIds).toContain("dragonscale_fish");
    expect(spot.featuredFishIds).toContain("dragonscale_fish");
  });

  it("난이도별 역할이 나뉘고 어려운 낚시터에는 희귀 이상 어종이 있다", () => {
    expect(FISHING_SPOTS.village_pier.difficulty).toBe("easy");
    expect(FISHING_SPOTS.reed_wetlands.difficulty).toBe("normal");
    expect(FISHING_SPOTS.rocky_coast.difficulty).toBe("normal");

    const highTiers: readonly FishTier[] = ["rare", "epic", "legendary"];
    for (const id of ["mist_lake", "black_tideflat", "rapid_gorge"] as const) {
      const spot = FISHING_SPOTS[id];
      expect(spot.difficulty).toBe("hard");
      const counts = tierCountsForSpot(spot);
      expect(
        highTiers.reduce((sum, tier) => sum + (counts[tier] ?? 0), 0),
      ).toBeGreaterThan(0);
    }
  });

  it("낚시터 전체 어종을 등급별로 빠짐없이 묶는다", () => {
    const spot = FISHING_SPOTS.rocky_coast;
    const groups = fishIdsByTierForSpot(spot);
    expect(groups.flatMap((group) => group.fishIds)).toHaveLength(
      spot.fishIds.length,
    );
    expect(
      groups.find((group) => group.tier === "epic")?.fishIds,
    ).toContain("sunfish");
  });
});

describe("낚시터별 물때 손님", () => {
  it("지금 물때의 손님이 그 낚시터에 나오면 그 어종을 돌려준다", () => {
    expect(multtaeGuestForSpot(FISHING_SPOTS.black_tideflat, "ebb")).toBe("ghost_eel");
    expect(multtaeGuestForSpot(FISHING_SPOTS.reed_wetlands, "ebb")).toBe("ghost_eel");
  });

  it("손님이 그 낚시터에 나오지 않거나 손님 없는 물때면 null이다", () => {
    expect(multtaeGuestForSpot(FISHING_SPOTS.village_pier, "ebb")).toBeNull();
    for (const spot of Object.values(FISHING_SPOTS)) {
      expect(multtaeGuestForSpot(spot, "still"), spot.id).toBeNull();
    }
  });

  it("안내한 손님은 실제 입질 추첨에서 나오는 물때 어종과 같다", () => {
    for (const spot of Object.values(FISHING_SPOTS)) {
      for (const { id: conditionId } of MULTTAE_CONDITIONS) {
        const drawn = new Set<FishId>();
        for (let tierStep = 0; tierStep < 200; tierStep += 1) {
          for (let speciesStep = 0; speciesStep < 20; speciesStep += 1) {
            const rolls = [(tierStep + 0.5) / 200, (speciesStep + 0.5) / 20];
            const fishId = pickFishId(() => rolls.shift() ?? 0, conditionId, {
              allowedFishIds: spot.fishIds,
            });
            if (FISH[fishId].condition) drawn.add(fishId);
          }
        }
        const guest = multtaeGuestForSpot(spot, conditionId);
        expect([...drawn], `${spot.id}:${conditionId}`).toEqual(guest ? [guest] : []);
      }
    }
  });
});
