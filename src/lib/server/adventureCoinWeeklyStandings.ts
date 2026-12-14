// 주간 주화 순위표 — DB 없이 도는 계산. 주화 얻는 곳 화면과 월요일 정산이 같은 규칙을 쓴다.

import {
  EMPTY_WEEKLY_COIN_PROGRESS,
  type WeeklyCoinProgress,
} from "@/adventure/data/v2/adventureCoinWeekly";
import {
  rankGuildRaidScoresByBoss,
} from "@/adventure/data/v2/guildRaid";
import type { GuildRaidBossId } from "@/adventure/data/v2/guildRaidBosses";
import { rankLifeFestivalRows } from "@/lib/server/lifeFestival/ranking";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";

type Banned = { bannedUntil: Date | string | null };

export type WeeklyCoinSources = {
  raid: {
    scores: {
      guildId: number;
      damage: number;
      bossKind: string;
      /** 정산이 끝났으면 확정 순위. */
      finalRank: number | null;
    }[];
    participants: ({ userId: string; guildId: number; attackCount: number } & Banned)[];
  };
  arena: ({
    userId: string;
    rating: number;
    wins: number;
    losses: number;
    draws: number;
    updatedAt: Date | string;
  } & Banned)[];
  tower: ({
    userId: string;
    bestFloor: number;
    /** 그 주 최고층을 깬 가장 짧은 전투 시간(틱). 시간을 남기기 전의 기록은 null. */
    bestFloorTicks: number | null;
    reachedAt: Date | string;
  } & Banned)[];
  festival: ({
    userId: string;
    score: number;
    deliveries: number;
    updatedAt: Date | string;
  } & Banned)[];
};

const time = (value: Date | string) => new Date(value).getTime();

/**
 * 그 주에 한 번이라도 참여한 계정의 진행과 순위. 정지 중인 계정은 표에서 빠지고(주화를 받지
 * 않는다) 뒤 순위가 당겨진다. 표에 없는 계정은 모든 값이 0이다.
 */
export function buildWeeklyCoinStandings(
  sources: WeeklyCoinSources,
  now: Date,
): Map<string, WeeklyCoinProgress> {
  const standings = new Map<string, WeeklyCoinProgress>();
  const entry = (userId: string): WeeklyCoinProgress => {
    let progress = standings.get(userId);
    if (!progress) {
      progress = structuredClone(EMPTY_WEEKLY_COIN_PROGRESS);
      standings.set(userId, progress);
    }
    return progress;
  };

  // 길드 토벌전: 길드 순위는 고른 보스 안에서 피해가 있는 길드끼리 매긴다(토벌전 정산과 같다).
  const guildRank = new Map<number, number>();
  const live = rankGuildRaidScoresByBoss(
    sources.raid.scores
      .filter((score) => score.damage > 0)
      .map((score) => ({ ...score, bossKind: score.bossKind as GuildRaidBossId })),
  );
  for (const score of live) {
    guildRank.set(score.guildId, score.finalRank ?? score.rank);
  }
  for (const row of filterRankingEligibleRows(sources.raid.participants, now)) {
    if (row.attackCount <= 0) continue;
    entry(row.userId).raid = {
      value: row.attackCount,
      rank: guildRank.get(row.guildId) ?? null,
    };
  }

  // 아레나: 순위표와 같은 순서(레이팅, 승수, 먼저 도달한 쪽).
  filterRankingEligibleRows(sources.arena, now)
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        b.wins - a.wins ||
        time(a.updatedAt) - time(b.updatedAt) ||
        a.userId.localeCompare(b.userId),
    )
    .forEach((row, index) => {
      entry(row.userId).arena = {
        value: row.wins + row.losses + row.draws,
        rank: index + 1,
      };
    });

  // 숙련의 탑: 그 주 최고층, 같은 층이면 그 층을 짧은 전투 시간에 깬 쪽(시간 없는 기록은 뒤),
  // 시간까지 같으면 먼저 남긴 쪽.
  const ticksOrLast = (ticks: number | null) => ticks ?? Number.POSITIVE_INFINITY;
  filterRankingEligibleRows(sources.tower, now)
    .filter((row) => row.bestFloor > 0)
    .sort(
      (a, b) =>
        b.bestFloor - a.bestFloor ||
        ticksOrLast(a.bestFloorTicks) - ticksOrLast(b.bestFloorTicks) ||
        time(a.reachedAt) - time(b.reachedAt) ||
        a.userId.localeCompare(b.userId),
    )
    .forEach((row, index) => {
      entry(row.userId).tower = {
        value: row.bestFloor,
        rank: index + 1,
        ticks: row.bestFloorTicks,
      };
    });

  // 생활 축제: 순위는 축제 순위표와 같은 함수로, 참여는 납품 횟수로.
  const festivalRank = new Map(
    rankLifeFestivalRows(sources.festival, now).map((row) => [row.userId, row.rank]),
  );
  for (const row of filterRankingEligibleRows(sources.festival, now)) {
    if (row.deliveries <= 0 && !festivalRank.has(row.userId)) continue;
    entry(row.userId).festival = {
      value: Math.max(0, row.deliveries),
      rank: festivalRank.get(row.userId) ?? null,
    };
  }

  return standings;
}

export type MasteryTowerWeeklyBest = { bestFloor: number; bestFloorTicks: number | null };

/**
 * 숙련의 탑에서 층을 깬 뒤 그 주 기록을 바꿀지 정한다. 바꿀 것이 없으면 null.
 * 더 높은 층이면 그 층의 전투 시간과 함께 바꾸고, 같은 층이면 전투 시간이 더 짧을 때만 바꾼다.
 * ticks 는 방금 깬 층이 floor 와 같을 때만 넘긴다(아래층을 깬 전투 시간은 순위에 쓰지 않는다).
 */
export function nextMasteryTowerWeeklyBest(
  current: MasteryTowerWeeklyBest | null,
  candidate: { floor: number; ticks?: number },
): MasteryTowerWeeklyBest | null {
  const ticks =
    candidate.ticks !== undefined && Number.isFinite(candidate.ticks) && candidate.ticks >= 0
      ? Math.floor(candidate.ticks)
      : null;
  const next = { bestFloor: candidate.floor, bestFloorTicks: ticks };
  if (!current || candidate.floor > current.bestFloor) return next;
  if (candidate.floor < current.bestFloor || ticks === null) return null;
  return current.bestFloorTicks === null || ticks < current.bestFloorTicks ? next : null;
}
