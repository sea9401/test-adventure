"use client";

import {
  FishingTrapCard,
  type FishingTrapResultView,
} from "@/adventure/v2/FishingTrapCard";
import {
  FISHING_TRAP_DURATION_MS,
  FISHING_TRAP_MS_PER_FISH,
} from "@/adventure/v2/fishingTrap";

const noop = async () => {};

function trapPlacedAgo(ms: number) {
  const placedAt = Date.now() - ms;
  return {
    spotId: "village_pier" as const,
    spotName: "마을 선착장",
    placedAt,
    fullAt: placedAt + FISHING_TRAP_DURATION_MS,
  };
}

const RESULT: FishingTrapResultView = {
  spotId: "village_pier",
  spotName: "마을 선착장",
  fishCount: 90,
  species: [
    { fishId: "crucian_carp", name: "붕어", count: 14, bestSize: 31.5, isNewSpecies: false },
    { fishId: "minnow", name: "피라미", count: 11, bestSize: 12.2, isNewSpecies: false },
    { fishId: "killifish", name: "송사리", count: 9, bestSize: 4.1, isNewSpecies: false },
    { fishId: "river_shrimp", name: "줄새우", count: 8, bestSize: 6.3, isNewSpecies: false },
    { fishId: "bitterling", name: "납자루", count: 7, bestSize: 9.4, isNewSpecies: false },
    { fishId: "sand_gudgeon", name: "모래무지", count: 6, bestSize: 14.8, isNewSpecies: false },
    { fishId: "carp", name: "잉어", count: 13, bestSize: 71.4, isNewSpecies: false },
    { fishId: "chub", name: "갈겨니", count: 12, bestSize: 38.0, isNewSpecies: true },
    { fishId: "freshwater_eel", name: "민물장어", count: 10, bestSize: 66.2, isNewSpecies: false },
  ],
  coinsGained: 180,
  coinsLostToCap: 0,
  xpGained: 215,
  levelBefore: 34,
  levelAfter: 34,
  levelRewardCoins: 0,
  catchItems: [
    { id: "catch_common", name: "일반 어획물", quantity: 8 },
    { id: "catch_fresh", name: "신선한 어획물", quantity: 5 },
  ],
};

// 개발 전용 — 낚시터 화면의 통발 카드 상태를 로그인 없이 확인한다. 버튼은 동작하지 않는다.
export default function FishingTrapPreview() {
  const common = { loading: false, defaultSpotId: "village_pier" as const, onPlace: noop, onCollect: noop };
  return (
    <main className="mx-auto max-w-[720px] space-y-4 p-2 sm:p-4">
      <FishingTrapCard {...common} trap={null} result={null} />
      <FishingTrapCard
        {...common}
        trap={trapPlacedAgo(30 * FISHING_TRAP_MS_PER_FISH)}
        result={null}
      />
      <FishingTrapCard
        {...common}
        trap={trapPlacedAgo(FISHING_TRAP_DURATION_MS + 60_000)}
        result={null}
      />
      <FishingTrapCard {...common} trap={trapPlacedAgo(5_000)} result={RESULT} />
      <FishingTrapCard
        {...common}
        trap={null}
        result={{
          ...RESULT,
          coinsGained: 10,
          coinsLostToCap: 170,
          levelBefore: 3,
          levelAfter: 5,
          levelRewardCoins: 180,
        }}
      />
    </main>
  );
}
