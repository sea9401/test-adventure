"use client";

import { formatFishSize, type FishTier } from "@/adventure/data/v2/fish";
import {
  FISHING_SPOT_DIFFICULTY_LABEL,
  type FishingSpot,
} from "@/adventure/data/v2/fishingSpots";
import { FishingCatchItemIcon } from "./FishingCatchItemIcon";
import type { FishingProgressNotice } from "./fishingChallengeProgress";
import {
  fishingSizeBonusLabels,
  formatFishingBonusPercent,
  type FishingProgressionView,
} from "./fishingProgression";
import { fishingRewardSummaryLabels } from "./fishingRewardSummary";
import {
  fishingCatchItemChancePct,
  isFishingCatchItemId,
} from "./fishingStock";
import { MulttaeBadge } from "./MulttaeBadge";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import {
  type FishingDailyCatchCoins,
  type CaughtReelOutcome,
} from "./fishingViewTypes";

export const MISS_MESSAGE: Record<string, string> = {
  too_early: "너무 일찍 챘다. 물고기가 달아났다.",
  missed_window: "입질을 놓쳤다. 한 발 늦었다.",
  expired: "타이밍을 놓쳐 줄을 놓쳤다.",
  no_session: "낚싯줄이 풀렸다. 다시 던져 보자.",
  stale: "다른 캐스팅이 진행 중이었다. 다시 던져 보자.",
};

export function missMessage(reason: string): string {
  return MISS_MESSAGE[reason] ?? "물고기를 놓쳤다.";
}

export function FishingStatusStrip({
  dailyCatchCoins,
  dailyCoinPct,
  dailyCoinRemaining,
  sessionCount,
  sessionBest,
  streak,
  fishingSpot,
}: {
  dailyCatchCoins?: FishingDailyCatchCoins | null;
  dailyCoinPct: number;
  dailyCoinRemaining: number | null;
  sessionCount: number;
  sessionBest: number;
  streak: number;
  fishingSpot?: FishingSpot;
}) {
  return (
    <details className={`${SURFACE_INSET} group text-xs text-zinc-700 dark:text-zinc-200`}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-2.5 py-2 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">낚시 정보</span>
        <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
          <span className="group-open:hidden">펼치기</span>
          <span className="hidden group-open:inline">접기</span>
        </span>
      </summary>
      <div className="border-t border-zinc-200 px-2.5 py-2 dark:border-zinc-700">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <MulttaeBadge compact spot={fishingSpot} />
          </div>
          {fishingSpot && (
            <span className="shrink-0 rounded border border-sky-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-800 dark:bg-sky-900 dark:text-sky-200">
              {FISHING_SPOT_DIFFICULTY_LABEL[fishingSpot.difficulty]}
            </span>
          )}
          {dailyCatchCoins && (
            <span className="shrink-0 font-medium tabular-nums text-amber-700 dark:text-amber-300">
              코인 {dailyCatchCoins.earned.toLocaleString()}/
              {dailyCatchCoins.cap.toLocaleString()}
            </span>
          )}
          {sessionCount > 0 && (
            <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
              이번 판{" "}
              <b className="text-zinc-700 dark:text-zinc-200">{sessionCount}</b>
              마리
              {sessionBest > 0 && (
                <>
                  {" "}
                  · 최대{" "}
                  <b className="text-zinc-700 dark:text-zinc-200">
                    {formatFishSize(sessionBest)}
                  </b>
                </>
              )}
              {streak > 1 && (
                <b className="ml-1 text-amber-600 dark:text-amber-400">
                  연속 {streak}
                </b>
              )}
            </span>
          )}
        </div>
        {fishingSpot && (
          <div className="mt-0.5 truncate text-[10px] text-sky-700 dark:text-sky-300">
            {fishingSpot.description}
          </div>
        )}
        {dailyCatchCoins && (
          <>
            <div className="mt-1 flex items-center justify-between gap-3 text-[10px] text-amber-800/80 dark:text-amber-100/80">
              <span>
                {dailyCoinRemaining === 0
                  ? "일일 획득 제한 도달"
                  : dailyCoinRemaining == null
                    ? "일일 획득 제한 확인 중"
                    : `남은 ${dailyCoinRemaining.toLocaleString()} 코인`}
              </span>
              <span className="hidden sm:inline">제한 초과분 미지급</span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-amber-200/60 dark:bg-amber-950">
              <div
                className="h-full rounded-full bg-amber-500 transition-[width]"
                style={{ width: `${dailyCoinPct}%` }}
              />
            </div>
          </>
        )}
      </div>
    </details>
  );
}

// 반응속도 → 등급 라벨. 연출용일 뿐 보상·판정엔 영향 없음(공정성 유지).
export function reactionGrade(ms: number): { label: string; cls: string } {
  if (ms < 250)
    return { label: "완벽!", cls: "text-emerald-600 dark:text-emerald-400" };
  if (ms < 450)
    return { label: "좋음", cls: "text-sky-600 dark:text-sky-400" };
  if (ms < 700)
    return { label: "무난", cls: "text-zinc-500 dark:text-zinc-400" };
  return { label: "아슬아슬", cls: "text-amber-600 dark:text-amber-400" };
}

// 티어별 "잡는 순간" 강조 — 희귀·대물일수록 크게 등장 + 발광.
export const TIER_REVEAL: Record<FishTier, { iconCls: string; glow: boolean }> = {
  common: { iconCls: "h-14 w-14", glow: false },
  uncommon: { iconCls: "h-16 w-16", glow: false },
  rare: { iconCls: "h-[4.5rem] w-[4.5rem]", glow: true },
  epic: { iconCls: "h-20 w-20", glow: true },
  legendary: { iconCls: "h-24 w-24", glow: true },
};

export function levelBonusLabels(progression: FishingProgressionView): string[] {
  const bonuses = progression.levelBonuses;
  const labels = fishingSizeBonusLabels(bonuses);
  labels.push(
    `특별 손님 +${formatFishingBonusPercent(bonuses.specialWeightPct)}%`,
    `어획물 획득 ${fishingCatchItemChancePct(progression.level)}%`,
  );
  return labels;
}

export function challengeProgressSummary(
  items: readonly FishingProgressNotice[] | undefined,
): string | null {
  if (!items || items.length === 0) return null;
  const completed = items.filter((item) => item.justCompleted).length;
  const claimable = items.filter((item) => item.claimable).length;
  return [
    `의뢰/목표 ${items.length}개 진행`,
    completed > 0 ? `${completed}개 완료` : null,
    claimable > 0 ? `${claimable}개 수령 가능` : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

export function CatchRewardSummary({ result }: { result: CaughtReelOutcome }) {
  const labels = fishingRewardSummaryLabels(result);
  const catchItem =
    result.catchItem &&
    result.catchItem.quantity > 0 &&
    isFishingCatchItemId(result.catchItem.id)
      ? result.catchItem
      : null;
  const catchItemId =
    catchItem && isFishingCatchItemId(catchItem.id) ? catchItem.id : null;
  if (!catchItem && labels.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
      {catchItem && catchItemId && (
        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          <FishingCatchItemIcon itemId={catchItemId} size={14} />
          {catchItem.name} +{catchItem.quantity} · 보유 {catchItem.balance} · 오늘{" "}
          {catchItem.dailyAwarded}/{catchItem.dailyCap}
        </span>
      )}
      {labels.map((label) => (
        <span
          key={label}
          className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
        >
          {label}
        </span>
      ))}
    </div>
  );
}

export function ChallengeProgressSummary({
  items,
}: {
  items: readonly FishingProgressNotice[] | undefined;
}) {
  const summary = challengeProgressSummary(items);
  if (!summary) return null;
  return (
    <div className="mx-auto mt-2 max-w-sm rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-center text-[11px] font-medium text-amber-800 dark:border-amber-900/60 dark:bg-zinc-950 dark:text-amber-200">
      {summary}
    </div>
  );
}
