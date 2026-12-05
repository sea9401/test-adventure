"use client";

import { lifeRequestError } from "./sharedNetworkLimit";
import { FISHING_TRAP_ACTIVE_ERROR } from "./fishingCastBlock";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  countClaimableFishingTasks,
  type FishingProgressNotice,
} from "./fishingChallengeProgress";
import { useSingleFlightGuard } from "@/lib/useSingleFlight";
import type { FishingProgressionView } from "./fishingProgression";
import type { FishingSpotId } from "@/adventure/data/v2/fishingSpots";
import type { FishingPressSample } from "./fishingPressSample";
import type {
  CastOutcome,
  FishingDailyCatchCoins,
  FishingHandlers,
  ReelOutcome,
} from "./FishingView";
import { useActivityVerification } from "./useActivityVerification";
import type { AutoGatheringActivity } from "./autoGathering";
import { useFishingCodexContext } from "./GameStateProvider";
import { useSystemToast } from "./RewardToastProvider";
import { LIFE_LEVEL_MIGRATION_NOTICE } from "./lifeLevelProgression";
import { parseDiningXpBonus } from "./diningXpBonus";
import { parseMasterProductGain } from "./masterProductGain";
import {
  parseFishingCatchItemDailyProgress,
  replaceFishingCatchItemDailyProgress,
  type FishingCatchItemDailyProgress,
} from "./fishingStock";

function parseAutoActivity(value: unknown): AutoGatheringActivity | null {
  return value === "woodcutting" || value === "mining" ? value : null;
}

function parseDailyCatchCoins(value: unknown): FishingDailyCatchCoins | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as { earned?: unknown; cap?: unknown };
  const earned = Number(v.earned ?? 0);
  const cap = Number(v.cap ?? 0);
  if (!Number.isFinite(earned) || !Number.isFinite(cap) || cap <= 0) {
    return undefined;
  }
  return {
    earned: Math.max(0, Math.floor(earned)),
    cap: Math.max(0, Math.floor(cap)),
  };
}

function parseNextActionAt(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}

// 실게임용 cast/reel — /api/v2/fishing/* 권위 라우트 래퍼. FishingView 에 주입한다.
export function useFishing(spotId?: FishingSpotId): FishingHandlers {
  const { verification, verifyHuman, readJson } = useActivityVerification("fishing");
  const { notifySystem } = useSystemToast();
  const fishingCodex = useFishingCodexContext();
  const [dailyCatchCoins, setDailyCatchCoins] =
    useState<FishingDailyCatchCoins | null>(null);
  const [dailyCatchItems, setDailyCatchItems] =
    useState<FishingCatchItemDailyProgress[] | null>(null);
  const [progression, setProgression] =
    useState<FishingProgressionView | null>(null);
  const [progressionLoading, setProgressionLoading] = useState(true);
  const [challengeBadgeCount, setChallengeBadgeCount] = useState(0);
  const [activeAutoActivity, setActiveAutoActivity] =
    useState<AutoGatheringActivity | null>(null);
  const mounted = useRef(true);
  const beginCast = useSingleFlightGuard();
  const beginReel = useSingleFlightGuard();

  useEffect(() => {
    mounted.current = true;
    fetch("/api/v2/fishing/challenges")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!mounted.current || !j?.ok) return;
        if (j.progression && typeof j.progression === "object") {
          setProgression(j.progression as FishingProgressionView);
        }
        setChallengeBadgeCount(
          countClaimableFishingTasks([
            Array.isArray(j.contracts) ? j.contracts : [],
            Array.isArray(j.challenges) ? j.challenges : [],
            Array.isArray(j.goals) ? j.goals : [],
          ]),
        );
        const next = parseDailyCatchCoins(j.dailyCatchCoins);
        if (next) setDailyCatchCoins(next);
        const nextItems = parseFishingCatchItemDailyProgress(j.dailyCatchItems);
        if (nextItems.length > 0) setDailyCatchItems(nextItems);
        setActiveAutoActivity(parseAutoActivity(j.activeAutoActivity));
      })
      .catch(() => {
        // 표시용 overview라 실패해도 낚시 자체는 막지 않는다.
      })
      .finally(() => {
        if (mounted.current) setProgressionLoading(false);
      });
    return () => {
      mounted.current = false;
    };
  }, []);

  const cast = useCallback(async (): Promise<CastOutcome> => {
    const release = beginCast();
    if (!release) throw new Error("cast_in_progress");
    try {
      const res = await fetch("/api/v2/fishing/cast", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ spotId }),
      });
      const j = await readJson(res);
      if (!res.ok) {
        const active = parseAutoActivity(j?.activeAutoActivity);
        if (active) setActiveAutoActivity(active);
        throw lifeRequestError(
          j,
          j?.error === "auto_active" || j?.error === FISHING_TRAP_ACTIVE_ERROR ? j.error : "cast_failed",
        );
      }
      if (
        !j?.ok ||
        typeof j.castId !== "string" ||
        typeof j.biteDelayMs !== "number"
      ) {
        throw new Error("cast_failed");
      }
      if (j.progression && typeof j.progression === "object") {
        setProgression(j.progression as FishingProgressionView);
      }
      const nextDailyCatchCoins = parseDailyCatchCoins(j.dailyCatchCoins);
      if (nextDailyCatchCoins) setDailyCatchCoins(nextDailyCatchCoins);
      return {
        castId: j.castId,
        biteDelayMs: j.biteDelayMs,
        dailyCatchCoins: nextDailyCatchCoins,
      };
    } finally {
      release();
    }
  }, [beginCast, readJson, spotId]);

  const reel = useCallback(
    async (
      castId: string,
      reactionMs: number,
      press?: FishingPressSample,
    ): Promise<ReelOutcome> => {
      const release = beginReel();
      if (!release) throw new Error("reel_in_progress");
      try {
        const res = await fetch("/api/v2/fishing/reel", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ castId, reactionMs, press }),
        });
        const j = await readJson(res);
        if (!res.ok) {
          const active = parseAutoActivity(j?.activeAutoActivity);
          if (active) setActiveAutoActivity(active);
          throw lifeRequestError(j, j?.error === "auto_active" ? "auto_active" : "reel_failed");
        }
        if (!j?.ok) throw new Error("reel_failed");
        if (j.levelCurveMigrated) {
          notifySystem(LIFE_LEVEL_MIGRATION_NOTICE, "info");
        }
        const nextDailyCatchCoins = parseDailyCatchCoins(j.dailyCatchCoins);
        if (nextDailyCatchCoins) setDailyCatchCoins(nextDailyCatchCoins);
        if (j.caught) {
          const [catchItemDaily] = parseFishingCatchItemDailyProgress([
            j.catchItemDaily,
          ]);
          if (catchItemDaily) {
            setDailyCatchItems((current) =>
              current
                ? replaceFishingCatchItemDailyProgress(current, catchItemDaily)
                : current,
            );
          }
          fishingCodex?.markDiscovered(String(j.fishId));
          if (j.progression && typeof j.progression === "object") {
            setProgression(j.progression as FishingProgressionView);
          }
          if (typeof j.challengeClaimableCount === "number") {
            setChallengeBadgeCount(
              Math.max(0, Math.floor(j.challengeClaimableCount)),
            );
          }
          return {
            caught: true,
            fishId: String(j.fishId),
            name: String(j.name),
            tier: j.tier,
            size: Number(j.size),
            isNewSpecies: Boolean(j.isNewSpecies),
            isPersonalBest: Boolean(j.isPersonalBest),
            prevBest: Number(j.prevBest ?? 0),
            codexCount: Number(j.codexCount ?? 0),
            catchItem:
              j.catchItem && typeof j.catchItem === "object"
                ? {
                    id: String(j.catchItem.id),
                    name: String(j.catchItem.name),
                    icon: String(j.catchItem.icon),
                    quantity: Math.max(0, Math.floor(Number(j.catchItem.quantity) || 0)),
                    balance: Math.max(0, Math.floor(Number(j.catchItem.balance) || 0)),
                    dailyAwarded: Math.max(
                      0,
                      Math.floor(Number(j.catchItem.dailyAwarded) || 0),
                    ),
                    dailyCap: Math.max(
                      0,
                      Math.floor(Number(j.catchItem.dailyCap) || 0),
                    ),
                  }
                : undefined,
            catchItemStatus:
              j.catchItemStatus === "awarded" ||
              j.catchItemStatus === "roll_miss" ||
              j.catchItemStatus === "daily_cap"
                ? j.catchItemStatus
                : undefined,
            catchItemDaily,
            coinsGained: Number(j.coinsGained ?? 0),
            dailyCatchCoins: nextDailyCatchCoins,
            levelRewardCoins: Number(j.levelRewardCoins ?? 0),
            masterProduct: parseMasterProductGain(j),
            diningXpBonus: parseDiningXpBonus(j),
            special:
              j.special && typeof j.special === "object"
                ? {
                    id: String(j.special.id),
                    label: String(j.special.label),
                    emoji: String(j.special.emoji),
                  }
                : null,
            streak:
              j.streak && typeof j.streak === "object"
                ? {
                    current: Number(j.streak.current ?? 0),
                    best: Number(j.streak.best ?? 0),
                    buffTier: Number(j.streak.buffTier ?? 0),
                    coinBonus: Number(j.streak.coinBonus ?? 0),
                  }
                : undefined,
            hotTime:
              j.hotTime && typeof j.hotTime === "object"
                ? {
                    title: String(j.hotTime.title ?? ""),
                    fishingCoinPct: Number(j.hotTime.fishingCoinPct ?? 0),
                    catchBonus: Number(j.hotTime.catchBonus ?? 0),
                    levelBonus: Number(j.hotTime.levelBonus ?? 0),
                  }
                : null,
            coopBoss:
              j.coopBoss && typeof j.coopBoss === "object"
                ? {
                    sessionId: String(j.coopBoss.sessionId),
                    kind: String(j.coopBoss.kind),
                    name: String(j.coopBoss.name),
                    expiresAt: Number(j.coopBoss.expiresAt ?? 0),
                  }
                : null,
            fishingXpGained: Number(j.fishingXpGained ?? 0),
            fishingLevel:
              typeof j.fishingLevel === "number" ? j.fishingLevel : undefined,
            fishingLevelUp: Boolean(j.fishingLevelUp),
            fishingCatches:
              typeof j.fishingCatches === "number" ? j.fishingCatches : undefined,
            masteryGained: Math.max(
              0,
              Math.floor(Number(j.masteryGained) || 0),
            ),
            masteryAfter:
              typeof j.masteryAfter === "number"
                ? Math.max(0, Math.floor(j.masteryAfter))
                : null,
            challengeProgress: parseFishingProgressNotices(j.challengeProgress),
            nextActionAt: parseNextActionAt(j.nextActionAt),
          };
        }
        return {
          caught: false,
          reason: typeof j.reason === "string" ? j.reason : "unknown",
          nextActionAt: parseNextActionAt(j.nextActionAt),
        };
      } finally {
        release();
      }
    },
    [beginReel, fishingCodex, notifySystem, readJson],
  );

  return {
    cast,
    reel,
    dailyCatchCoins,
    dailyCatchItems,
    progression,
    progressionLoading,
    challengeBadgeCount,
    activeAutoActivity,
    verification,
    verifyHuman,
  };
}

function parseFishingProgressNotices(raw: unknown): FishingProgressNotice[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): FishingProgressNotice[] => {
    if (!item || typeof item !== "object") return [];
    const r = item as Record<string, unknown>;
    const kind = r.kind;
    if (kind !== "contract" && kind !== "daily" && kind !== "goal") return [];
    if (typeof r.id !== "string" || typeof r.title !== "string") return [];
    const progress = Number(r.progress);
    const goal = Number(r.goal);
    const delta = Number(r.delta);
    if (
      !Number.isFinite(progress) ||
      !Number.isFinite(goal) ||
      !Number.isFinite(delta)
    ) {
      return [];
    }
    return [
      {
        kind,
        id: r.id,
        title: r.title,
        progress: Math.max(0, Math.floor(progress)),
        goal: Math.max(1, Math.floor(goal)),
        delta: Math.max(0, Math.floor(delta)),
        justCompleted: Boolean(r.justCompleted),
        claimable: Boolean(r.claimable),
      },
    ];
  });
}
