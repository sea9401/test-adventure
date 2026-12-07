"use client";

import { WeeklyChainSection, type LifeRequestView } from "@/adventure/v2/LifeRequestBoard";
import { lifeRequestItemName, lifeRequestsForPeriod } from "@/adventure/v2/lifeRequests";

const TRUST = { carpenter: 476, blacksmith: 655, farm_steward: 128, innkeeper: 99, fishing_master: 102 };

// startedBundleId 묶음을 completedStages 단계까지 납품한 상태의 연계 의뢰 15단계.
function chainViews(startedBundleId: string | null, completedStages: number): LifeRequestView[] {
  return lifeRequestsForPeriod("2026-12-07", "2026-12-07").chain.map((request) => {
    const started = request.chainBundleId === startedBundleId;
    const stage = request.chainStage ?? 1;
    const balance = stage === 1 ? request.quantity : Math.floor(request.quantity / 2);
    return {
      ...request,
      itemName: lifeRequestItemName(request),
      balance,
      shortage: request.quantity - balance,
      completed: started && stage <= completedStages,
      unlocked: true,
      requesterUnlocked: true,
      chainClosed: startedBundleId !== null && !started,
      chainLocked: stage > 1 && !(started && stage <= completedStages + 1),
      trustGain: 2,
      source: stage === 1
        ? { label: request.lane === "mining" ? "광산에서 획득" : "벌목터에서 획득", href: "/dev/life-request-chain" }
        : { label: stage === 2 ? "재료 가공에서 제작" : "생활 제작에서 제작" },
    };
  });
}

// 개발 전용 — 생활 의뢰 주간 탭의 연계 의뢰 구역을 로그인 없이 확인한다. 납품 버튼은 동작하지 않는다.
export default function LifeRequestChainPreview() {
  const common = { trust: TRUST, nextResetAt: Date.UTC(2026, 11, 13, 15), busy: null, onDeliver: () => {} };
  return (
    <main className="mx-auto max-w-[960px] space-y-4 p-2 sm:p-4">
      <WeeklyChainSection {...common} chain={chainViews(null, 0)} />
      <WeeklyChainSection {...common} chain={chainViews("chain_voyage", 1)} />
    </main>
  );
}
