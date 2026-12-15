// 크리스마스 빙고 이벤트 — 서버 서비스. 설계: docs/superpowers/specs/2026-11-29-christmas-bingo-design.md
//
// 잠금 순서: christmas-bingo.v1 을 가장 먼저 잠그고, 그 뒤 지급 대상 세이브를 요청당 하나만 잠근다.
// christmas-bingo.v1 은 이 파일만 잠그므로 다른 경로와 순환하지 않는다.
// 집계 값(다른 콘텐츠의 세이브와 기록)은 잠그기 전에 읽는다. 반영은 잠근 상태 기준으로 다시 계산하며,
// 기록은 번호로, 아레나는 시각으로 걸러 같은 것을 두 번 세지 않는다.

import { db } from "@/db";
import { savesKv } from "@/db/schema";
import { MASTERY_CERTIFICATE_KEY } from "@/adventure/data/v2/masteryTower";
import { addMuseunCashItem } from "@/adventure/data/v2/museunCashItems";
import {
  BINGO_BOARD_IDS,
  CHRISTMAS_BINGO_SAVE_KEY,
  activeBingoBoard,
  bingoBoardComplete,
  bingoOpenMetrics,
  bingoPhase,
  buildBingoView,
  buyBingoShopItem,
  claimBingoBoard,
  claimBingoLines,
  claimBingoMilestone,
  parseChristmasBingoState,
  syncBingoBoard,
  BINGO_MARKET_METRICS,
  BINGO_TOTAL_METRICS,
  type BingoBoardId,
  type BingoMetric,
  type BingoPhase,
  type BingoReward,
  type BingoSyncInput,
  type ChristmasBingoState,
  type ChristmasBingoView,
} from "@/adventure/data/v2/christmasBingo";
import {
  grantStaminaPotions,
  STAMINA_POTIONS_KEY,
} from "@/adventure/v2/staminaPotions";
import { kstDayKey } from "@/lib/kst";
import { readBingoSignals, type BingoSignalPlan } from "@/lib/server/christmasBingoSignals";
import { recordEconomyEventSoon } from "@/lib/server/economyLog";
import { grantTitleIfMissingInTx } from "@/lib/server/grantTitle";
import { hasCompletedOnboarding } from "@/lib/server/profile";
import {
  lockSaveForUpdate,
  readSave,
  upsertSave,
  type DbExecutor,
} from "@/lib/server/savesKv";

export type { ChristmasBingoView };

export type ChristmasBingoFailure = { ok: false; error: string; status: number };

function failure(error: string, status: number): ChristmasBingoFailure {
  return { ok: false, error, status };
}

function record(value: unknown): Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

function isBoardId(value: string): value is BingoBoardId {
  return (BINGO_BOARD_IDS as readonly string[]).includes(value);
}

/** 참여 가능 여부. 통과하면 현재 단계를 돌려준다. */
async function gate(
  userId: string,
  now: Date,
): Promise<ChristmasBingoFailure | Exclude<BingoPhase, "ended">> {
  const phase = bingoPhase(now.getTime());
  if (phase === "ended") return failure("event_ended", 410);
  if (!(await hasCompletedOnboarding(userId))) return failure("no_character", 409);
  return phase;
}

/**
 * 행이 없으면 FOR UPDATE 가 잠글 대상이 없어 첫 요청 둘이 동시에 판을 시작할 수 있다.
 * 빈 행을 멱등 선삽입한 뒤 잠근다.
 */
async function lockBingoState(tx: DbExecutor, userId: string): Promise<ChristmasBingoState> {
  await tx
    .insert(savesKv)
    .values({ userId, key: CHRISTMAS_BINGO_SAVE_KEY, value: {} })
    .onConflictDoNothing();
  return parseChristmasBingoState(
    await lockSaveForUpdate<unknown>(tx, userId, CHRISTMAS_BINGO_SAVE_KEY, {}),
  );
}

/** 보상 종류에 맞는 세이브 하나를 잠가 지급한다. */
async function grantReward(
  tx: DbExecutor,
  userId: string,
  reward: BingoReward,
  nowMs: number,
): Promise<void> {
  switch (reward.kind) {
    case "stamina_potion": {
      const raw = await lockSaveForUpdate<unknown>(tx, userId, STAMINA_POTIONS_KEY, {});
      await upsertSave(
        tx,
        userId,
        STAMINA_POTIONS_KEY,
        grantStaminaPotions(raw, reward.count, { bound: true }),
      );
      return;
    }
    case "mastery_certificate": {
      const inventory = record(await lockSaveForUpdate(tx, userId, "inventory.v2", {}));
      await upsertSave(tx, userId, "inventory.v2", {
        ...inventory,
        [MASTERY_CERTIFICATE_KEY]: count(inventory[MASTERY_CERTIFICATE_KEY]) + reward.count,
      });
      return;
    }
    case "cash_item": {
      const character = record(await lockSaveForUpdate(tx, userId, "character.v2", {}));
      await upsertSave(tx, userId, "character.v2", {
        ...character,
        cashItems: addMuseunCashItem(character.cashItems, reward.itemId, reward.count),
      });
      return;
    }
    case "title":
      await grantTitleIfMissingInTx(tx, userId, reward.titleId, nowMs);
      return;
  }
}

function rewardLog(reward: BingoReward): { itemKind: string; itemId: string; quantity: number } {
  switch (reward.kind) {
    case "stamina_potion":
      return { itemKind: "stamina_potion", itemId: "stamina_potion", quantity: reward.count };
    case "mastery_certificate":
      return { itemKind: "mastery_certificate", itemId: MASTERY_CERTIFICATE_KEY, quantity: reward.count };
    case "cash_item":
      return { itemKind: "cash_item", itemId: reward.itemId, quantity: reward.count };
    case "title":
      return { itemKind: "title", itemId: reward.titleId, quantity: 1 };
  }
}

const COIN_LOG = { itemKind: "event_coin", itemId: "christmas_bingo_coin" } as const;

function signalPlan(state: ChristmasBingoState, boardId: BingoBoardId): BingoSignalPlan {
  const board = state.boards[boardId];
  const open = bingoOpenMetrics(state, boardId);
  const any = (metrics: readonly BingoMetric[]) => metrics.some((metric) => open.has(metric));
  return {
    startedAt: board.startedAt,
    eventCursor: board.eventCursor,
    need: {
      totals: any(BINGO_TOTAL_METRICS),
      market: any(BINGO_MARKET_METRICS),
      events: any(["trap", "coop", "towerDays", "questDays"]),
      arena: any(["arenaMatches", "arenaWins"]),
    },
  };
}

export async function readChristmasBingo(
  userId: string,
  now: Date,
): Promise<ChristmasBingoView | ChristmasBingoFailure> {
  const phase = await gate(userId, now);
  if (typeof phase !== "string") return phase;
  let state = parseChristmasBingoState(
    await readSave<unknown>(db, userId, CHRISTMAS_BINGO_SAVE_KEY, {}),
  );
  const boardId = activeBingoBoard(now.getTime());
  if (boardId && !bingoBoardComplete(state.boards[boardId])) {
    const signals = await readBingoSignals(userId, now, signalPlan(state, boardId));
    const input: BingoSyncInput = { ...signals, nowMs: now.getTime(), dayKey: kstDayKey(now) };
    if (syncBingoBoard(state, boardId, input).state !== state) {
      const outcome = await db.transaction(async (tx) => {
        const locked = await lockBingoState(tx, userId);
        const synced = syncBingoBoard(locked, boardId, input);
        if (synced.state !== locked) {
          await upsertSave(tx, userId, CHRISTMAS_BINGO_SAVE_KEY, synced.state);
        }
        return synced;
      });
      state = outcome.state;
      if (outcome.coins > 0) {
        recordEconomyEventSoon({
          userId,
          eventType: "reward.christmas_bingo.cell",
          ...COIN_LOG,
          quantity: outcome.coins,
          detail: { board: boardId, cells: outcome.newlyDone },
        });
      }
    }
  }
  return buildBingoView(state, now.getTime());
}

export async function claimChristmasBingoLines(
  userId: string,
  boardId: string,
  now: Date,
): Promise<(ChristmasBingoView & { lines: number; gained: number }) | ChristmasBingoFailure> {
  if (!isBoardId(boardId)) return failure("unknown_board", 400);
  const phase = await gate(userId, now);
  if (typeof phase !== "string") return phase;

  const outcome = await db.transaction(async (tx) => {
    const locked = await lockBingoState(tx, userId);
    const claimed = claimBingoLines(locked, boardId);
    if ("error" in claimed) return { error: claimed.error };
    await upsertSave(tx, userId, CHRISTMAS_BINGO_SAVE_KEY, claimed.state);
    return claimed;
  });

  if ("error" in outcome) return failure(outcome.error, 409);
  recordEconomyEventSoon({
    userId,
    eventType: "reward.christmas_bingo.lines",
    ...COIN_LOG,
    quantity: outcome.coins,
    detail: { board: boardId, lines: outcome.lines },
  });
  return {
    ...buildBingoView(outcome.state, now.getTime()),
    lines: outcome.lines,
    gained: outcome.coins,
  };
}

export async function claimChristmasBingoBoard(
  userId: string,
  boardId: string,
  now: Date,
): Promise<(ChristmasBingoView & { gained: number; reward: BingoReward }) | ChristmasBingoFailure> {
  if (!isBoardId(boardId)) return failure("unknown_board", 400);
  const phase = await gate(userId, now);
  if (typeof phase !== "string") return phase;

  const outcome = await db.transaction(async (tx) => {
    const locked = await lockBingoState(tx, userId);
    const claimed = claimBingoBoard(locked, boardId);
    if ("error" in claimed) return { error: claimed.error };
    await upsertSave(tx, userId, CHRISTMAS_BINGO_SAVE_KEY, claimed.state);
    await grantReward(tx, userId, claimed.reward, now.getTime());
    return claimed;
  });

  if ("error" in outcome) return failure(outcome.error, 409);
  recordEconomyEventSoon({
    userId,
    eventType: "reward.christmas_bingo.board",
    ...rewardLog(outcome.reward),
    detail: { board: boardId, coins: outcome.coins },
  });
  return {
    ...buildBingoView(outcome.state, now.getTime()),
    gained: outcome.coins,
    reward: outcome.reward,
  };
}

export async function claimChristmasBingoMilestone(
  userId: string,
  lines: number,
  now: Date,
): Promise<(ChristmasBingoView & { reward: BingoReward }) | ChristmasBingoFailure> {
  const phase = await gate(userId, now);
  if (typeof phase !== "string") return phase;

  const outcome = await db.transaction(async (tx) => {
    const locked = await lockBingoState(tx, userId);
    const claimed = claimBingoMilestone(locked, lines);
    if ("error" in claimed) return { error: claimed.error };
    await upsertSave(tx, userId, CHRISTMAS_BINGO_SAVE_KEY, claimed.state);
    await grantReward(tx, userId, claimed.reward, now.getTime());
    return claimed;
  });

  if ("error" in outcome) {
    return failure(outcome.error, outcome.error === "unknown_milestone" ? 400 : 409);
  }
  recordEconomyEventSoon({
    userId,
    eventType: "reward.christmas_bingo.milestone",
    ...rewardLog(outcome.reward),
    detail: { lines },
  });
  return { ...buildBingoView(outcome.state, now.getTime()), reward: outcome.reward };
}

export async function buyChristmasBingoItem(
  userId: string,
  itemId: string,
  now: Date,
  quantity = 1,
): Promise<
  | (ChristmasBingoView & { item: { id: string; name: string }; quantity: number })
  | ChristmasBingoFailure
> {
  const phase = await gate(userId, now);
  if (typeof phase !== "string") return phase;

  const outcome = await db.transaction(async (tx) => {
    const locked = await lockBingoState(tx, userId);
    const bought = buyBingoShopItem(locked, itemId, quantity);
    if ("error" in bought) return { error: bought.error };
    await upsertSave(tx, userId, CHRISTMAS_BINGO_SAVE_KEY, bought.state);
    await grantReward(tx, userId, bought.reward, now.getTime());
    return bought;
  });

  if ("error" in outcome) {
    return failure(outcome.error, outcome.error === "unknown_item" ? 400 : 409);
  }
  recordEconomyEventSoon({
    userId,
    eventType: "reward.christmas_bingo.shop",
    ...rewardLog(outcome.reward),
    itemId: outcome.item.id,
    detail: { cost: outcome.item.cost * outcome.quantity, count: outcome.quantity },
  });
  return {
    ...buildBingoView(outcome.state, now.getTime()),
    item: { id: outcome.item.id, name: outcome.item.name },
    quantity: outcome.quantity,
  };
}
