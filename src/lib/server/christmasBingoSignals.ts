// 크리스마스 빙고 집계 — 다른 콘텐츠의 세이브와 기록에서 과제 진행에 쓸 값을 읽는다.
//
// 읽기만 한다. 다른 콘텐츠의 세이브와 표는 건드리지 않는다.
// 한 사람의 경제 기록은 3주에 수십만 건까지 쌓이므로, 기록은 마지막으로 본 번호 뒤만 읽는다.

import { and, asc, eq, gt, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  economyEvents,
  marketplaceBidsV2,
  marketplaceListingsV2,
} from "@/db/schema";
import type {
  BingoEventKind,
  BingoMarketMetric,
  BingoSyncInput,
  BingoTotalMetric,
} from "@/adventure/data/v2/christmasBingo";
import { COOKING_SAVE_KEY, parseCookingState } from "@/adventure/v2/cooking/state";
import { FARM_SAVE_KEY } from "@/adventure/v2/farm";
import { parseFishCodex } from "@/adventure/v2/fishingCodex";
import { LIFE_REQUESTS_SAVE_KEY, parseLifeRequestsState } from "@/adventure/v2/lifeRequests";
import { LIFE_WORKSHOP_SAVE_KEY, parseLifeWorkshopState } from "@/adventure/v2/lifeWorkshop";
import { MINING_LOG_KEY } from "@/adventure/v2/miningSession";
import { WOODCUTTING_LOG_KEY } from "@/adventure/v2/woodcuttingSession";
import { kstDayKey } from "@/lib/kst";
import { parseArenaHistory } from "@/lib/server/arena";
import { readSave } from "@/lib/server/savesKv";
import { buildRepeatSignals } from "@/lib/server/v2QuestContext";
import { ARENA_HISTORY_KEY } from "@/lib/storage-keys";

/** 경제 기록은 본 처리 뒤에 묶어서 적힌다. 이만큼 지난 기록만 읽고 나머지는 다음 집계로 미룬다. */
export const BINGO_EVENT_SETTLE_MS = 10_000;
/** 한 번의 집계에서 읽는 기록 수. 넘치면 다음 집계가 이어서 읽는다. */
const EVENT_ROWS_MAX = 500;

const EVENT_KIND_BY_TYPE: Record<string, BingoEventKind> = {
  "life.fishing.trap": "trap",
  "reward.coop.claim": "coop",
  "reward.mastery_tower.certificate": "tower",
  "reward.quest_bundle.stamina_potion": "quest",
};

type BingoEventRows = NonNullable<BingoSyncInput["events"]>;

export type BingoSignalQueries = {
  /** 지금 가장 큰 경제 기록 번호. 판을 시작할 때 이 번호 뒤부터 센다. */
  latestEventId(): Promise<number>;
  /** 그 시각 뒤에 올린 매물, 넣은 입찰, 판 매물, 낙찰받은 매물의 수. */
  marketCounts(userId: string, since: Date): Promise<Record<BingoMarketMetric, number>>;
  /** 번호가 afterId보다 크고 before 이전에 적힌 과제 기록과, 이번에 본 마지막 번호. */
  eventRows(userId: string, afterId: number, before: Date): Promise<BingoEventRows>;
};

const count = sql<number>`count(*)::int`;

const dbQueries: BingoSignalQueries = {
  async latestEventId() {
    const rows = await db
      .select({ id: sql<number>`coalesce(max(${economyEvents.id}), 0)::int` })
      .from(economyEvents);
    return Number(rows[0]?.id ?? 0);
  },

  async marketCounts(userId, since) {
    const listed = await db
      .select({ total: count })
      .from(marketplaceListingsV2)
      .where(
        and(
          eq(marketplaceListingsV2.sellerId, userId),
          gte(marketplaceListingsV2.createdAt, since),
        ),
      );
    // 판을 시작하기 전에 올려 둔 매물이 그 뒤에 팔린 것도 센다(종료 시각 기준).
    const sold = await db
      .select({ total: count })
      .from(marketplaceListingsV2)
      .where(
        and(
          eq(marketplaceListingsV2.sellerId, userId),
          eq(marketplaceListingsV2.status, "sold"),
          gte(marketplaceListingsV2.closedAt, since),
        ),
      );
    const bids = await db
      .select({ total: count })
      .from(marketplaceBidsV2)
      .where(
        and(eq(marketplaceBidsV2.bidderId, userId), gte(marketplaceBidsV2.createdAt, since)),
      );
    const bought = await db
      .select({ total: count })
      .from(marketplaceListingsV2)
      .where(
        and(
          eq(marketplaceListingsV2.status, "sold"),
          gte(marketplaceListingsV2.closedAt, since),
          eq(marketplaceListingsV2.buyerId, userId),
        ),
      );
    return {
      marketList: Number(listed[0]?.total ?? 0),
      marketBid: Number(bids[0]?.total ?? 0),
      marketSold: Number(sold[0]?.total ?? 0),
      marketBought: Number(bought[0]?.total ?? 0),
    };
  },

  async eventRows(userId, afterId, before) {
    const window = and(
      eq(economyEvents.userId, userId),
      gt(economyEvents.id, afterId),
      lte(economyEvents.createdAt, before),
    );
    const matched = await db
      .select({
        id: economyEvents.id,
        eventType: economyEvents.eventType,
        quantity: economyEvents.quantity,
        scope: sql<string | null>`${economyEvents.detail}->>'scope'`,
        createdAt: economyEvents.createdAt,
      })
      .from(economyEvents)
      .where(and(window, inArray(economyEvents.eventType, Object.keys(EVENT_KIND_BY_TYPE))))
      .orderBy(asc(economyEvents.id))
      .limit(EVENT_ROWS_MAX);
    const rows = matched.flatMap((row) => {
      const kind = EVENT_KIND_BY_TYPE[row.eventType];
      if (!kind) return [];
      // 묶음 보상은 일일 것만, 통발은 한 마리라도 걷은 것만 센다.
      if (kind === "quest" && row.scope !== "daily") return [];
      if (kind === "trap" && !(Number(row.quantity) > 0)) return [];
      return [{ id: row.id, kind, dayKey: kstDayKey(row.createdAt) }];
    });
    // 읽을 것이 더 남았으면 읽은 데까지만, 다 읽었으면 그 사람의 마지막 기록까지 본 것으로 적는다.
    if (matched.length >= EVENT_ROWS_MAX) {
      return { rows, cursor: matched[matched.length - 1]!.id };
    }
    const latest = await db
      .select({ id: sql<number>`coalesce(max(${economyEvents.id}), 0)::int` })
      .from(economyEvents)
      .where(window);
    return { rows, cursor: Math.max(afterId, Number(latest[0]?.id ?? 0)) };
  },
};

export type BingoSignalPlan = {
  /** 판을 시작한 시각(ms). 0이면 이번 집계가 판을 시작한다. */
  startedAt: number;
  eventCursor: number;
  /** 아직 끝나지 않은 칸이 쓰는 값만 읽는다. */
  need: { totals: boolean; market: boolean; events: boolean; arena: boolean };
};

export type BingoSignals = Omit<BingoSyncInput, "nowMs" | "dayKey">;

async function readTotals(userId: string, now: Date): Promise<Record<BingoTotalMetric, number>> {
  const advLogRaw = await readSave<unknown>(db, userId, "adventure-log.v2", {});
  const farmRaw = await readSave<unknown>(db, userId, FARM_SAVE_KEY, {});
  const woodcuttingRaw = await readSave<unknown>(db, userId, WOODCUTTING_LOG_KEY, {});
  const miningRaw = await readSave<unknown>(db, userId, MINING_LOG_KEY, {});
  const fishRaw = await readSave<unknown>(db, userId, "fishing-codex.v1", {});
  const cookingRaw = await readSave<unknown>(db, userId, COOKING_SAVE_KEY, {});
  const workshopRaw = await readSave<unknown>(db, userId, LIFE_WORKSHOP_SAVE_KEY, {});
  const requestsRaw = await readSave<unknown>(db, userId, LIFE_REQUESTS_SAVE_KEY, {});

  const fishCaught = Object.values(parseFishCodex(fishRaw).fish).reduce(
    (sum, entry) => sum + Math.max(0, entry.totalCaught ?? 0),
    0,
  );
  // 사냥, 강화, 농장, 벌목, 채광은 일일 퀘스트와 같은 값을 쓴다.
  const repeat = buildRepeatSignals(
    advLogRaw,
    { fishCaught, arenaTimes: [] },
    { farmRaw, woodcuttingRaw, miningRaw },
  );
  return {
    battles: repeat.battleCount,
    fish: repeat.fishCaught,
    enhance: repeat.enhanceAttempts,
    farm: repeat.farmHarvests,
    woodcutting: repeat.woodcuttingCuts,
    mining: repeat.miningSuccesses,
    craft: parseLifeWorkshopState(workshopRaw).crafting.totalCrafts,
    cooking: parseCookingState(cookingRaw, now.getTime()).stats.dishesCooked,
    lifeRequests: parseLifeRequestsState(requestsRaw, "", "").stats.totalDeliveries,
  };
}

async function readArena(userId: string): Promise<NonNullable<BingoSyncInput["arena"]>> {
  const history = parseArenaHistory(await readSave<unknown>(db, userId, ARENA_HISTORY_KEY, []));
  return history.flatMap((entry) => {
    const at = new Date(entry.at).getTime();
    return entry.role === "attacker" && Number.isFinite(at)
      ? [{ at, win: entry.outcome === "win" }]
      : [];
  });
}

export async function readBingoSignals(
  userId: string,
  now: Date,
  plan: BingoSignalPlan,
  queries: BingoSignalQueries = dbQueries,
): Promise<BingoSignals> {
  if (plan.startedAt === 0) {
    return {
      totals: await readTotals(userId, now),
      startEventCursor: await queries.latestEventId(),
    };
  }
  const signals: BingoSignals = {};
  if (plan.need.totals) signals.totals = await readTotals(userId, now);
  if (plan.need.market) {
    signals.market = await queries.marketCounts(userId, new Date(plan.startedAt));
  }
  if (plan.need.events) {
    signals.events = await queries.eventRows(
      userId,
      plan.eventCursor,
      new Date(now.getTime() - BINGO_EVENT_SETTLE_MS),
    );
  }
  if (plan.need.arena) signals.arena = await readArena(userId);
  return signals;
}
