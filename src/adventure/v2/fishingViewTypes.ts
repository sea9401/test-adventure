import { type FishTier } from "@/adventure/data/v2/fish";
import { type FishingSpot } from "@/adventure/data/v2/fishingSpots";
import type { AutoGatheringActivity } from "./autoGathering";
import type { FishingProgressNotice } from "./fishingChallengeProgress";
import { type FishingProgressionView } from "./fishingProgression";
import type { DiningXpBonus } from "./diningXpBonus";
import type { MasterProductGain } from "./masterProductGain";
import { type FishingCatchItemDailyProgress } from "./fishingStock";
import type { FishingPressSample } from "./fishingPressSample";
import {
  type ActivityVerificationChallenge,
  type ActivityVerificationSubmission,
} from "./useActivityVerification";

export type FishingDailyCatchCoins = {
  earned: number;
  cap: number;
};

export type CastOutcome = {
  castId: string;
  biteDelayMs: number;
  dailyCatchCoins?: FishingDailyCatchCoins;
};

export type ReelOutcome =
  | {
      caught: true;
      fishId: string;
      name: string;
      tier: FishTier;
      size: number;
      isNewSpecies: boolean;
      isPersonalBest: boolean;
      prevBest: number;
      codexCount: number;
      /** 이번 챔질로 받은 낚시 코인(티어 소량·일일 상한 도달 시 0). */
      coinsGained?: number;
      /** 어종과 별도로 공동 식재료 보관함에 적립된 티어별 어획물. */
      catchItem?: {
        id: string;
        name: string;
        icon: string;
        quantity: number;
        balance: number;
        dailyAwarded: number;
        dailyCap: number;
      };
      catchItemStatus?: "awarded" | "roll_miss" | "daily_cap";
      catchItemDaily?: FishingCatchItemDailyProgress;
      /** 오늘 챔질로 획득한 낚시 코인 진행도. */
      dailyCatchCoins?: FishingDailyCatchCoins;
      /** 낚시 레벨 상승으로 받은 별도 낚시 코인 보상. */
      levelRewardCoins?: number;
      /** 성공한 챔질로 얻은 낚시 콘텐츠 진행 경험치. */
      fishingXpGained?: number;
      fishingLevel?: number;
      fishingLevelUp?: boolean;
      fishingCatches?: number;
      /** 이번 챔질로 오른 실제 낚시 직업 숙련도와 증가 후 누적값. */
      masteryGained?: number;
      masteryAfter?: number | null;
      /** 낚시 전공으로 이번 챔질에 얻은 명장 어획. */
      masterProduct?: MasterProductGain | null;
      diningXpBonus?: DiningXpBonus | null;
      /** 물때 한정 특별 손님이면 그 물때 정보(없으면 일반 어종). */
      special?: { id: string; label: string; emoji: string } | null;
      /** 서버 권위 연속 성공 기록과 현재 버프. */
      streak?: {
        current: number;
        best: number;
        buffTier: number;
        coinBonus: number;
      };
      hotTime?: {
        title: string;
        fishingCoinPct: number;
        catchBonus: number;
        levelBonus: number;
      } | null;
      /** 낚시 성공 중 낮은 확률로 소환된 협동 보스. */
      coopBoss?: {
        sessionId: string;
        kind: string;
        name: string;
        expiresAt: number;
      } | null;
      /** 이번 어획으로 오른 오늘의 의뢰/일일 과제/누적 목표. */
      challengeProgress?: FishingProgressNotice[];
      nextActionAt?: number | null;
    }
  | { caught: false; reason: string; nextActionAt?: number | null };

export type CaughtReelOutcome = Extract<ReelOutcome, { caught: true }>;

export type FishingHandlers = {
  cast: () => Promise<CastOutcome>;
  reel: (
    castId: string,
    reactionMs: number,
    press?: FishingPressSample,
  ) => Promise<ReelOutcome>;
  dailyCatchCoins?: FishingDailyCatchCoins | null;
  dailyCatchItems?: FishingCatchItemDailyProgress[] | null;
  progression?: FishingProgressionView | null;
  progressionLoading?: boolean;
  challengeBadgeCount?: number;
  fishingSpot?: FishingSpot;
  activeAutoActivity?: AutoGatheringActivity | null;
  trapPlaced?: boolean;
  verification?: ActivityVerificationChallenge | null;
  verifyHuman?: (submission: ActivityVerificationSubmission) => Promise<boolean>;
};

export type FishingPhase =
  | "idle"
  | "casting"
  | "waiting"
  | "biting"
  | "resolving"
  | "result";

export function isFishingActivePhase(phase: FishingPhase): boolean {
  return (
    phase === "casting" ||
    phase === "waiting" ||
    phase === "biting" ||
    phase === "resolving"
  );
}

export function fishingTapAction(
  phase: FishingPhase,
): "cast" | "reel" | null {
  if (phase === "idle" || phase === "result") return "cast";
  if (phase === "waiting" || phase === "biting") return "reel";
  return null;
}
