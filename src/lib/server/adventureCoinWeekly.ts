import "server-only";

import { and, eq, gt, like } from "drizzle-orm";
import {
  EMPTY_WEEKLY_COIN_PROGRESS,
  WEEKLY_COIN_CONTENTS,
  pendingWeeklyParticipation,
  weeklyCoinEarnRows,
  weeklyParticipationCoins,
  weeklyRankBonus,
  type WeeklyCoinEarnView,
  type WeeklyCoinProgress,
} from "@/adventure/data/v2/adventureCoinWeekly";
import {
  MASTERY_TOWER_SAVE_KEY,
} from "@/adventure/data/v2/masteryTower";
import { periodStartMs } from "@/adventure/data/v2/v2RepeatQuests";
import { db } from "@/db";
import {
  adventureCoinLedger,
  adventureCoinWeeks,
  guildRaidEvents,
  guildRaidGuildScores,
  guildRaidParticipants,
  lifeFestivalScores,
  masteryTowerWeeklyBests,
  pvpRatings,
  users,
} from "@/db/schema";
import { kstWeekMondayKey } from "@/lib/kst";
import {
  adventureCoinsEarnedBetween,
  creditAdventureCoins,
} from "./adventureCoinAccount";
import {
  buildWeeklyCoinStandings,
  nextMasteryTowerWeeklyBest,
  type WeeklyCoinSources,
} from "./adventureCoinWeeklyStandings";
import { seasonIdFor, weekStartUtcFor } from "./pvp/season";
import { readSave, type DbExecutor } from "./savesKv";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** 주차(월요일의 한국 날짜)의 네 콘텐츠 기록을 읽는다. */
export async function loadWeeklyCoinSources(
  executor: DbExecutor,
  weekId: string,
): Promise<WeeklyCoinSources> {
  const arenaSeasonId = seasonIdFor(
    weekStartUtcFor(new Date(periodStartMs(weekId))),
  );
  const [raidScores, raidParticipants, arena, tower, festival] =
    await Promise.all([
      executor
        .select({
          guildId: guildRaidGuildScores.guildId,
          damage: guildRaidGuildScores.damage,
          bossKind: guildRaidGuildScores.bossKind,
          finalRank: guildRaidGuildScores.finalRank,
        })
        .from(guildRaidGuildScores)
        .innerJoin(
          guildRaidEvents,
          eq(guildRaidEvents.id, guildRaidGuildScores.eventId),
        )
        .where(eq(guildRaidEvents.weekKey, weekId)),
      executor
        .select({
          userId: guildRaidParticipants.userId,
          guildId: guildRaidParticipants.guildId,
          attackCount: guildRaidParticipants.attackCount,
          bannedUntil: users.bannedUntil,
        })
        .from(guildRaidParticipants)
        .innerJoin(
          guildRaidEvents,
          eq(guildRaidEvents.id, guildRaidParticipants.eventId),
        )
        .innerJoin(users, eq(users.id, guildRaidParticipants.userId))
        .where(
          and(
            eq(guildRaidEvents.weekKey, weekId),
            gt(guildRaidParticipants.attackCount, 0),
          ),
        ),
      executor
        .select({
          userId: pvpRatings.userId,
          rating: pvpRatings.rating,
          wins: pvpRatings.wins,
          losses: pvpRatings.losses,
          draws: pvpRatings.draws,
          updatedAt: pvpRatings.updatedAt,
          bannedUntil: users.bannedUntil,
        })
        .from(pvpRatings)
        .innerJoin(users, eq(users.id, pvpRatings.userId))
        .where(eq(pvpRatings.seasonId, arenaSeasonId)),
      executor
        .select({
          userId: masteryTowerWeeklyBests.userId,
          bestFloor: masteryTowerWeeklyBests.bestFloor,
          bestFloorTicks: masteryTowerWeeklyBests.bestFloorTicks,
          reachedAt: masteryTowerWeeklyBests.reachedAt,
          bannedUntil: users.bannedUntil,
        })
        .from(masteryTowerWeeklyBests)
        .innerJoin(users, eq(users.id, masteryTowerWeeklyBests.userId))
        .where(eq(masteryTowerWeeklyBests.weekId, weekId)),
      executor
        .select({
          userId: lifeFestivalScores.userId,
          score: lifeFestivalScores.score,
          deliveries: lifeFestivalScores.deliveries,
          updatedAt: lifeFestivalScores.updatedAt,
          bannedUntil: users.bannedUntil,
        })
        .from(lifeFestivalScores)
        .innerJoin(users, eq(users.id, lifeFestivalScores.userId))
        .where(eq(lifeFestivalScores.weekId, weekId)),
    ]);
  return {
    raid: { scores: raidScores, participants: raidParticipants },
    arena,
    tower,
    festival,
  };
}

/**
 * 한 계정의 이번 주 진행과 지금 순위. 길드가 없거나 기록이 없는 콘텐츠는 0이다.
 * 탑은 주간 기록 표에 아직 없는 층(배포 전에 오른 층)을 탑 저장에서 보탠다.
 */
export async function readWeeklyCoinProgress(
  executor: DbExecutor,
  userId: string,
  now: Date,
): Promise<WeeklyCoinProgress> {
  const weekId = kstWeekMondayKey(now);
  const [sources, tower] = await Promise.all([
    loadWeeklyCoinSources(executor, weekId),
    readSave<{ weekStartedAt?: unknown; weekBestFloor?: unknown } | null>(
      executor,
      userId,
      MASTERY_TOWER_SAVE_KEY,
      null,
    ),
  ]);
  const progress = structuredClone(
    buildWeeklyCoinStandings(sources, now).get(userId) ??
      EMPTY_WEEKLY_COIN_PROGRESS,
  );
  const savedFloor =
    tower?.weekStartedAt === weekId
      ? Math.floor(Number(tower.weekBestFloor) || 0)
      : 0;
  if (savedFloor > progress.tower.value) {
    progress.tower = { value: savedFloor, rank: progress.tower.rank };
  }
  return progress;
}

function weeklyEventKey(weekId: string, suffix: string): string {
  return `weekly:${weekId}:${suffix}`;
}

/** 그 주에 이미 받은 참여 보상 단계("raid:p1" 꼴). */
async function grantedParticipationKeys(
  executor: DbExecutor,
  userId: string,
  weekId: string,
): Promise<Set<string>> {
  const prefix = `${userId}:${weeklyEventKey(weekId, "")}`;
  const rows = await executor
    .select({ eventKey: adventureCoinLedger.eventKey })
    .from(adventureCoinLedger)
    .where(
      and(
        eq(adventureCoinLedger.userId, userId),
        eq(adventureCoinLedger.kind, "weekly_participation"),
        like(adventureCoinLedger.eventKey, `${prefix.replace(/[\\%_]/g, "\\$&")}%`),
      ),
    );
  return new Set(rows.map((row) => row.eventKey.slice(prefix.length)));
}

export type WeeklyCoinCredit = {
  /** 계정 안에서 겹치지 않는 사건 키. */
  eventKey: string;
  coins: number;
  kind: "weekly_participation" | "weekly_rank";
  detail: Record<string, unknown>;
};

/** 주간 주화 지급이 쓰는 저장소. 시험에서는 메모리 저장소를 끼운다. */
export type AdventureCoinWeekStore = {
  isSettled(weekId: string): Promise<boolean>;
  loadSources(weekId: string): Promise<WeeklyCoinSources>;
  /** 그 주에 이미 받은 참여 보상 단계("raid:p1" 꼴). */
  grantedParticipationKeys(userId: string, weekId: string): Promise<Set<string>>;
  /** 한 계정에 여러 건을 한 트랜잭션으로 넣고, 새로 들어간 주화의 합을 돌려준다. */
  credit(userId: string, weekId: string, credits: WeeklyCoinCredit[]): Promise<number>;
  markSettled(
    weekId: string,
    now: Date,
    participants: number,
    totalCoins: number,
  ): Promise<void>;
};

export type AdventureCoinWeekResult =
  | { kind: "ok"; weekId: string; participants: number; totalCoins: number }
  | { kind: "already"; weekId: string };

export function createAdventureCoinWeekService(store: AdventureCoinWeekStore) {
  function participationCredits(
    weekId: string,
    progress: WeeklyCoinProgress,
    granted: ReadonlySet<string>,
    settled: boolean,
  ): WeeklyCoinCredit[] {
    return pendingWeeklyParticipation(progress, granted).map((grant) => ({
      eventKey: weeklyEventKey(weekId, `${grant.content}:p${grant.tier}`),
      coins: grant.coins,
      kind: "weekly_participation",
      detail: {
        content: grant.content,
        tier: grant.tier,
        ...(settled ? { settled: true } : {}),
      },
    }));
  }

  return {
    /**
     * 채운 참여 단계 가운데 아직 받지 않은 것을 장부에 넣는다. 넣은 주화를 돌려준다.
     * 같은 단계는 사건 키로 한 번만 들어간다.
     */
    async syncParticipation(
      userId: string,
      weekId: string,
      progress: WeeklyCoinProgress,
    ): Promise<number> {
      const granted = await store.grantedParticipationKeys(userId, weekId);
      const credits = participationCredits(weekId, progress, granted, false);
      if (credits.length === 0) return 0;
      return store.credit(userId, weekId, credits);
    },

    /**
     * 끝난 주의 주화를 정산한다. 화면을 열지 않아 못 받은 참여 보상과 순위 보너스를 넣는다.
     * 계정마다 작은 트랜잭션으로 넣고 사건 키로 중복을 막으므로, 중간에 끊겨 다시 돌려도
     * 두 번 들어가지 않는다. 다 넣은 뒤 주차 표식을 남긴다.
     */
    async settleWeek(weekId: string, now: Date): Promise<AdventureCoinWeekResult> {
      if (await store.isSettled(weekId)) return { kind: "already", weekId };
      const standings = buildWeeklyCoinStandings(
        await store.loadSources(weekId),
        now,
      );
      let participants = 0;
      let totalCoins = 0;
      const userIds = [...standings.keys()].sort((a, b) => a.localeCompare(b));
      for (const userId of userIds) {
        const progress = standings.get(userId)!;
        const granted = await store.grantedParticipationKeys(userId, weekId);
        const credits = participationCredits(weekId, progress, granted, true);
        for (const content of WEEKLY_COIN_CONTENTS) {
          const rank = progress[content].rank;
          const coins = weeklyRankBonus(content, rank);
          if (coins <= 0) continue;
          credits.push({
            eventKey: weeklyEventKey(weekId, `${content}:rank`),
            coins,
            kind: "weekly_rank",
            detail: { content, rank },
          });
        }
        if (credits.length === 0) continue;
        const paid = await store.credit(userId, weekId, credits);
        if (paid > 0) {
          participants += 1;
          totalCoins += paid;
        }
      }
      await store.markSettled(weekId, now, participants, totalCoins);
      return { kind: "ok", weekId, participants, totalCoins };
    },
  };
}

const drizzleAdventureCoinWeekStore: AdventureCoinWeekStore = {
  async isSettled(weekId) {
    const rows = await db
      .select({ id: adventureCoinWeeks.id })
      .from(adventureCoinWeeks)
      .where(eq(adventureCoinWeeks.id, weekId))
      .limit(1);
    return rows.length > 0;
  },
  loadSources: (weekId) => loadWeeklyCoinSources(db, weekId),
  grantedParticipationKeys: (userId, weekId) =>
    grantedParticipationKeys(db, userId, weekId),
  credit(userId, weekId, credits) {
    return db.transaction(async (tx) => {
      let total = 0;
      for (const credit of credits) {
        const result = await creditAdventureCoins(tx, {
          userId,
          coins: credit.coins,
          eventKey: credit.eventKey,
          kind: credit.kind,
          sourceId: weekId,
          detail: credit.detail,
        });
        if (!result.duplicate) total += credit.coins;
      }
      return total;
    });
  },
  async markSettled(weekId, now, participants, totalCoins) {
    await db
      .insert(adventureCoinWeeks)
      .values({ id: weekId, settledAt: now, participants, totalCoins })
      .onConflictDoNothing();
  },
};

const weekService = createAdventureCoinWeekService(drizzleAdventureCoinWeekStore);

export const syncWeeklyParticipationCoins = weekService.syncParticipation;

/**
 * 주화 얻는 곳 화면의 자료. 읽는 김에 이번 주에 채운 참여 보상을 장부에 넣는다
 * (조건을 채운 뒤 주화 상점을 열면 바로 들어온다).
 */
export async function syncAndReadWeeklyCoinEarn(
  userId: string,
  now: Date,
): Promise<WeeklyCoinEarnView> {
  const weekId = kstWeekMondayKey(now);
  const progress = await readWeeklyCoinProgress(db, userId, now);
  await syncWeeklyParticipationCoins(userId, weekId, progress);
  const from = new Date(periodStartMs(weekId));
  const to = new Date(from.getTime() + WEEK_MS);
  const [earnedThisWeek, passCoinsThisWeek, lastWeekRankBonus] =
    await Promise.all([
      adventureCoinsEarnedBetween(db, userId, from, to),
      adventureCoinsEarnedBetween(db, userId, from, to, ["pass_level"]),
      adventureCoinsEarnedBetween(db, userId, from, to, ["weekly_rank"]),
    ]);
  return {
    weekId,
    earnedThisWeek,
    participation: WEEKLY_COIN_CONTENTS.reduce(
      (sum, content) =>
        sum + weeklyParticipationCoins(content, progress[content].value),
      0,
    ),
    passCoinsThisWeek,
    lastWeekRankBonus,
    rows: weeklyCoinEarnRows(progress),
  };
}

export function settleAdventureCoinWeek(
  weekId: string,
  now: Date = new Date(),
): Promise<AdventureCoinWeekResult> {
  return weekService.settleWeek(weekId, now);
}

/** 월요일 정산 cron 이 부른다. 방금 끝난 주만 정산한다(기능이 나가기 전의 주는 건드리지 않는다). */
export function settlePreviousAdventureCoinWeek(
  now: Date = new Date(),
): Promise<AdventureCoinWeekResult> {
  const previousWeekId = kstWeekMondayKey(new Date(now.getTime() - WEEK_MS));
  return settleAdventureCoinWeek(previousWeekId, now);
}

/**
 * 숙련의 탑에서 층을 깼을 때 그 주 기록을 남긴다. 더 높은 층이거나, 같은 층을 더 짧은 전투
 * 시간에 깼을 때만 바꾸고 그때 시각도 고친다. ticks 는 방금 깬 층이 floor 일 때만 넘긴다.
 * 탑 라우트가 character.v2 를 잠근 트랜잭션에서 부르므로 같은 계정의 기록은 한 번에 하나만 바뀐다.
 */
export async function recordMasteryTowerWeeklyBest(
  tx: DbExecutor,
  input: { userId: string; weekId: string; floor: number; ticks?: number; now: Date },
): Promise<void> {
  const floor = Math.floor(input.floor);
  if (!Number.isFinite(floor) || floor <= 0) return;
  const [current] = await tx
    .select({
      bestFloor: masteryTowerWeeklyBests.bestFloor,
      bestFloorTicks: masteryTowerWeeklyBests.bestFloorTicks,
    })
    .from(masteryTowerWeeklyBests)
    .where(
      and(
        eq(masteryTowerWeeklyBests.weekId, input.weekId),
        eq(masteryTowerWeeklyBests.userId, input.userId),
      ),
    )
    .for("update");
  const next = nextMasteryTowerWeeklyBest(current ?? null, {
    floor,
    ticks: input.ticks,
  });
  if (!next) return;
  await tx
    .insert(masteryTowerWeeklyBests)
    .values({
      weekId: input.weekId,
      userId: input.userId,
      ...next,
      reachedAt: input.now,
    })
    .onConflictDoUpdate({
      target: [masteryTowerWeeklyBests.weekId, masteryTowerWeeklyBests.userId],
      set: { ...next, reachedAt: input.now },
    });
}
