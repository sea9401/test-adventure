// 통발 — 낚시터에 놓아 두면 시간에 따라 물고기가 담기는 방치 수확의 순수 로직.
//
// 설계: docs/superpowers/specs/2026-11-29-fishing-trap-design.md
// 담긴 수는 서버 시각으로만 세고, 어종과 크기는 걷을 때 한꺼번에 굴린다.
// 화면은 상수와 담긴 수 계산만 가져다 쓴다.

import {
  FISH,
  pickFishId,
  rollFishSize,
  type FishId,
} from "@/adventure/data/v2/fish";
import {
  FISHING_SPOTS,
  isFishingSpotId,
  type FishingSpotId,
} from "@/adventure/data/v2/fishingSpots";

export const FISHING_TRAP_KEY = "fishing-trap.v1";

export const FISHING_TRAP_DURATION_MS = 8 * 60 * 60 * 1_000;
export const FISHING_TRAP_CAPACITY = 90;
export const FISHING_TRAP_MS_PER_FISH = FISHING_TRAP_DURATION_MS / FISHING_TRAP_CAPACITY;

/** 통발 물고기 한 마리의 낚시 코인. 하루 한도는 손낚시와 같이 쓴다. */
export const FISHING_TRAP_COIN_PER_FISH = 2;
/** 어종 기본 경험치에 곱하는 비율. 합산한 뒤 내린다. */
export const FISHING_TRAP_XP_EFFICIENCY = 0.7;
/** 한 마리가 어획물로 이어질 확률(%). 낚시 레벨과 무관하다. */
export const FISHING_TRAP_CATCH_ITEM_CHANCE_PCT = 15;

export type FishingTrapPlacement = {
  spotId: FishingSpotId;
  /** 놓은 시각(서버 시계, epoch ms). */
  placedAt: number;
};

export type FishingTrapState = {
  trap: FishingTrapPlacement | null;
};

export type FishingTrapCatch = {
  fishId: FishId;
  size: number;
};

export function emptyFishingTrapState(): FishingTrapState {
  return { trap: null };
}

// 손상된 값(모르는 낚시터, 숫자가 아닌 시각)은 통발이 없는 것으로 읽는다.
export function parseFishingTrapState(raw: unknown): FishingTrapState {
  if (!raw || typeof raw !== "object") return emptyFishingTrapState();
  const trap = (raw as { trap?: unknown }).trap;
  if (!trap || typeof trap !== "object") return emptyFishingTrapState();
  const { spotId, placedAt } = trap as { spotId?: unknown; placedAt?: unknown };
  if (typeof spotId !== "string" || !isFishingSpotId(spotId)) {
    return emptyFishingTrapState();
  }
  if (typeof placedAt !== "number" || !Number.isFinite(placedAt)) {
    return emptyFishingTrapState();
  }
  return { trap: { spotId, placedAt } };
}

export function fishingTrapFullAt(placedAt: number): number {
  return placedAt + FISHING_TRAP_DURATION_MS;
}

export function fishingTrapCaughtCount(placedAt: number, now: number): number {
  const elapsed = now - placedAt;
  if (!Number.isFinite(elapsed) || elapsed <= 0) return 0;
  return Math.min(FISHING_TRAP_CAPACITY, Math.floor(elapsed / FISHING_TRAP_MS_PER_FISH));
}

/** 통발에 담기는 어종 — 그 낚시터의 흔함·보통 등급이고 물때 한정이 아닌 것. */
export function fishingTrapFishPool(spotId: FishingSpotId): FishId[] {
  return FISHING_SPOTS[spotId].fishIds.filter((id) => {
    const fish = FISH[id];
    return (
      (fish.tier === "common" || fish.tier === "uncommon") &&
      fish.condition === undefined
    );
  });
}

// 등급 비중은 기본값 그대로이고 낚싯대·미끼·레벨·물때 보정은 넣지 않는다. rng() ∈ [0, 1).
export function rollFishingTrapHaul(
  spotId: FishingSpotId,
  count: number,
  rng: () => number,
): FishingTrapCatch[] {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  if (total === 0) return [];
  const pool = fishingTrapFishPool(spotId);
  const haul: FishingTrapCatch[] = [];
  for (let i = 0; i < total; i += 1) {
    const fishId = pickFishId(rng, undefined, { allowedFishIds: pool });
    haul.push({ fishId, size: rollFishSize(fishId, rng) });
  }
  return haul;
}
