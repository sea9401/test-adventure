import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BingoSignals } from "./christmasBingoSignals";

const mocks = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  locked: [] as string[],
  onboarded: true,
  signals: {} as unknown,
  plans: [] as unknown[],
  grantTitleIfMissingInTx: vi.fn(async () => true),
  recordEconomyEventSoon: vi.fn(),
}));

vi.mock("@/db", () => {
  const tx = {
    insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }),
  };
  return {
    db: { transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)) },
  };
});
vi.mock("@/db/schema", () => ({ savesKv: {} }));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(async (_tx, _uid, key: string, fallback: unknown) => {
    mocks.locked.push(key);
    return mocks.store.has(key) ? structuredClone(mocks.store.get(key)) : fallback;
  }),
  readSave: vi.fn(async (_tx, _uid, key: string, fallback: unknown) =>
    mocks.store.has(key) ? structuredClone(mocks.store.get(key)) : fallback,
  ),
  upsertSave: vi.fn(async (_tx, _uid, key: string, value: unknown) => {
    mocks.store.set(key, structuredClone(value));
  }),
}));
vi.mock("@/lib/server/profile", () => ({
  hasCompletedOnboarding: vi.fn(async () => mocks.onboarded),
}));
vi.mock("@/lib/server/christmasBingoSignals", () => ({
  readBingoSignals: vi.fn(async (_uid: string, _now: Date, plan: unknown) => {
    mocks.plans.push(plan);
    return mocks.signals;
  }),
}));
vi.mock("@/lib/server/grantTitle", () => ({
  grantTitleIfMissingInTx: mocks.grantTitleIfMissingInTx,
}));
vi.mock("@/lib/server/economyLog", () => ({
  recordEconomyEventSoon: mocks.recordEconomyEventSoon,
}));

import {
  BINGO_BOARDS,
  BINGO_CELL_COINS,
  BINGO_LINE_COINS,
  BINGO_BOARD_COINS,
  BINGO_NEWYEAR_STARTS_AT,
  BINGO_SHOP_ENDS_AT,
  BINGO_TASKS_END_AT,
  BINGO_TITLE_TREE_ID,
  BINGO_TOTAL_METRICS,
  CHRISTMAS_BINGO_SAVE_KEY,
  parseChristmasBingoState,
  type BingoTotalMetric,
  type ChristmasBingoState,
} from "@/adventure/data/v2/christmasBingo";
import { MASTERY_CERTIFICATE_KEY } from "@/adventure/data/v2/masteryTower";
import { STAMINA_POTIONS_KEY } from "@/adventure/v2/staminaPotions";
import {
  buyChristmasBingoItem,
  claimChristmasBingoBoard,
  claimChristmasBingoLines,
  claimChristmasBingoMilestone,
  readChristmasBingo,
} from "./christmasBingo";

const USER = "u-bingo";
const DAY1 = new Date("2026-11-30T12:00:00+09:00");
const DAY2 = new Date("2026-12-01T12:00:00+09:00");
const NEWYEAR = new Date(BINGO_NEWYEAR_STARTS_AT + 60_000);
const SHOP_ONLY = new Date(BINGO_TASKS_END_AT + 60_000);
const ENDED = new Date(BINGO_SHOP_ENDS_AT + 60_000);

const totals = (over: Partial<Record<BingoTotalMetric, number>> = {}) => ({
  ...(Object.fromEntries(BINGO_TOTAL_METRICS.map((m) => [m, 0])) as Record<BingoTotalMetric, number>),
  ...over,
});

function setSignals(signals: BingoSignals) {
  mocks.signals = signals;
}

function saved(): ChristmasBingoState {
  return parseChristmasBingoState(mocks.store.get(CHRISTMAS_BINGO_SAVE_KEY));
}

function seed(patch: (state: ChristmasBingoState) => ChristmasBingoState) {
  mocks.store.set(CHRISTMAS_BINGO_SAVE_KEY, patch(saved()));
}

/** 크리스마스 판을 시작해 두고, 끝낸 칸을 정한다. */
function seedStarted(done: number[] = [12], coins = 0) {
  seed((state) => ({
    ...state,
    coins,
    boards: {
      ...state.boards,
      christmas: {
        ...state.boards.christmas,
        startedAt: DAY1.getTime(),
        arenaCursor: DAY1.getTime(),
        eventCursor: 100,
        loginDays: ["2026-11-30"],
        progress: { ...state.boards.christmas.progress, loginDays: 1 },
        done,
      },
    },
  }));
}

const ALL_CELLS = Array.from({ length: 25 }, (_, index) => index);

function ok<T extends { ok: boolean }>(value: T): Extract<T, { ok: true }> {
  if (!value.ok) throw new Error(JSON.stringify(value));
  return value as Extract<T, { ok: true }>;
}

beforeEach(() => {
  mocks.onboarded = true;
  mocks.signals = {};
});

afterEach(() => {
  mocks.store.clear();
  mocks.locked.length = 0;
  mocks.plans.length = 0;
  mocks.grantTitleIfMissingInTx.mockClear();
  mocks.recordEconomyEventSoon.mockClear();
});

describe("크리스마스 빙고 조회", () => {
  it("처음 조회하면 판을 시작하고 무료 칸 보상을 준다", async () => {
    setSignals({ totals: totals({ battles: 1234 }), startEventCursor: 900 });
    const view = ok(await readChristmasBingo(USER, DAY1));

    expect(mocks.plans).toEqual([
      { startedAt: 0, eventCursor: 0, need: { totals: true, market: true, events: true, arena: true } },
    ]);
    expect(view.phase).toBe("christmas");
    expect(view.coins).toBe(BINGO_CELL_COINS);
    expect(view.boards[0]!.doneCount).toBe(1);
    const board = saved().boards.christmas;
    expect(board.startedAt).toBe(DAY1.getTime());
    expect(board.baseline.battles).toBe(1234);
    expect(board.eventCursor).toBe(900);
    expect(mocks.locked).toEqual([CHRISTMAS_BINGO_SAVE_KEY]);
  });

  it("끝난 칸의 보상을 적립하고 기록을 남긴다", async () => {
    seedStarted();
    setSignals({ totals: totals({ battles: 50_000 }) });
    const view = ok(await readChristmasBingo(USER, DAY1));

    expect(view.coins).toBe(BINGO_CELL_COINS);
    expect(view.boards[0]!.cells[BINGO_BOARDS.christmas.indexOf("hunt")]!.done).toBe(true);
    expect(mocks.recordEconomyEventSoon).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER,
        eventType: "reward.christmas_bingo.cell",
        quantity: BINGO_CELL_COINS,
      }),
    );
  });

  it("집계는 마지막으로 본 기록 번호와 아직 끝나지 않은 칸의 값만 묻는다", async () => {
    // 거래소 칸 넷만 남겨 둔다.
    const market = ["market_list", "market_bid", "coin_purse", "market_win"] as const;
    const open = market.map((id) => BINGO_BOARDS.christmas.indexOf(id));
    seedStarted(ALL_CELLS.filter((index) => !open.includes(index)));
    await readChristmasBingo(USER, DAY1);

    expect(mocks.plans).toEqual([
      {
        startedAt: DAY1.getTime(),
        eventCursor: 100,
        need: { totals: false, market: true, events: false, arena: false },
      },
    ]);
  });

  it("바뀐 것이 없으면 세이브를 잠그지 않는다", async () => {
    seedStarted();
    setSignals({ totals: totals() });
    ok(await readChristmasBingo(USER, DAY1));
    expect(mocks.locked).toEqual([]);
  });

  it("다음 날 조회하면 접속한 날짜가 하나 는다", async () => {
    seedStarted();
    ok(await readChristmasBingo(USER, DAY2));
    expect(saved().boards.christmas.progress.loginDays).toBe(2);
  });

  it("스물다섯 칸을 끝낸 판은 다시 집계하지 않는다", async () => {
    seedStarted(ALL_CELLS);
    ok(await readChristmasBingo(USER, DAY2));
    expect(mocks.plans).toEqual([]);
    expect(mocks.locked).toEqual([]);
  });

  it("12월 25일부터는 새해 판을 집계하고 크리스마스 판은 그대로 둔다", async () => {
    seedStarted([12, 3]);
    setSignals({ totals: totals({ battles: 7 }), startEventCursor: 5000 });
    const view = ok(await readChristmasBingo(USER, NEWYEAR));

    expect(view.activeBoard).toBe("newyear");
    expect(saved().boards.newyear.startedAt).toBe(NEWYEAR.getTime());
    expect(saved().boards.christmas.done).toEqual([3, 12]);
    expect(view.boards[1]).toMatchObject({ id: "newyear", open: true, active: true, doneCount: 1 });
  });

  it("교환소만 열린 기간에는 집계하지 않는다", async () => {
    seedStarted();
    const view = ok(await readChristmasBingo(USER, SHOP_ONLY));
    expect(view.phase).toBe("shop_only");
    expect(mocks.plans).toEqual([]);
  });

  it("이벤트가 끝나면 410, 캐릭터가 없으면 409다", async () => {
    expect(await readChristmasBingo(USER, ENDED)).toEqual({
      ok: false,
      error: "event_ended",
      status: 410,
    });
    mocks.onboarded = false;
    expect(await readChristmasBingo(USER, DAY1)).toEqual({
      ok: false,
      error: "no_character",
      status: 409,
    });
  });
});

describe("줄 보상과 판 완성 보상", () => {
  it("완성한 줄의 트리 장식을 받는다", async () => {
    seedStarted([0, 6, 12, 18, 24], 100);
    const result = ok(await claimChristmasBingoLines(USER, "christmas", DAY1));

    expect(result.lines).toBe(1);
    expect(result.coins).toBe(100 + BINGO_LINE_COINS);
    expect(saved().boards.christmas.linesClaimed).toEqual([10]);
    expect(mocks.locked).toEqual([CHRISTMAS_BINGO_SAVE_KEY]);
    expect(await claimChristmasBingoLines(USER, "christmas", DAY1)).toMatchObject({
      ok: false,
      error: "nothing_to_claim",
      status: 409,
    });
  });

  it("판을 다 채우면 트리 장식과 문장 상자를 받는다", async () => {
    seedStarted(ALL_CELLS);
    const result = ok(await claimChristmasBingoBoard(USER, "christmas", DAY1));

    expect(result.coins).toBe(BINGO_BOARD_COINS);
    expect(saved().boards.christmas.boardClaimed).toBe(true);
    expect(mocks.store.get("character.v2")).toMatchObject({ cashItems: { emblem_box: 5 } });
    expect(mocks.locked).toEqual([CHRISTMAS_BINGO_SAVE_KEY, "character.v2"]);
    expect(await claimChristmasBingoBoard(USER, "christmas", DAY1)).toMatchObject({
      ok: false,
      error: "already_claimed",
      status: 409,
    });
  });

  it("지난 판의 보상은 교환소 기간에도 받을 수 있고, 종료 뒤에는 410이다", async () => {
    seedStarted([0, 6, 12, 18, 24]);
    ok(await claimChristmasBingoLines(USER, "christmas", SHOP_ONLY));
    expect(await claimChristmasBingoLines(USER, "christmas", ENDED)).toMatchObject({ status: 410 });
  });

  it("없는 판은 400이다", async () => {
    expect(await claimChristmasBingoLines(USER, "spring", DAY1)).toMatchObject({ status: 400 });
    expect(await claimChristmasBingoBoard(USER, "spring", DAY1)).toMatchObject({ status: 400 });
  });
});

describe("누적 빙고 보상", () => {
  it("줄 수가 차면 귀속 회복약을 받는다", async () => {
    seedStarted(ALL_CELLS);
    const result = ok(await claimChristmasBingoMilestone(USER, 3, DAY1));

    expect(result.reward).toEqual({ kind: "stamina_potion", count: 10 });
    expect(mocks.store.get(STAMINA_POTIONS_KEY)).toEqual({ count: 10, boundCount: 10 });
    expect(saved().claimedMilestones).toEqual([3]);
    expect(mocks.recordEconomyEventSoon).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "reward.christmas_bingo.milestone", quantity: 10 }),
    );
  });

  it("줄 수가 모자라면 409, 없는 단계는 400이다", async () => {
    seedStarted();
    expect(await claimChristmasBingoMilestone(USER, 3, DAY1)).toMatchObject({ status: 409 });
    expect(await claimChristmasBingoMilestone(USER, 4, DAY1)).toMatchObject({ status: 400 });
    expect(mocks.store.has(STAMINA_POTIONS_KEY)).toBe(false);
  });
});

describe("교환소", () => {
  it("트리 장식을 쓰고 숙련 증서를 받는다", async () => {
    seedStarted([12], 500);
    const result = ok(await buyChristmasBingoItem(USER, "mastery_certificate_bundle", DAY1));

    expect(result.coins).toBe(400);
    expect(result.item).toEqual({ id: "mastery_certificate_bundle", name: "숙련 증서 100개" });
    expect(mocks.store.get("inventory.v2")).toMatchObject({ [MASTERY_CERTIFICATE_KEY]: 100 });
    expect(mocks.recordEconomyEventSoon).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "reward.christmas_bingo.shop",
        itemId: "mastery_certificate_bundle",
        detail: { cost: 100, count: 1 },
      }),
    );
  });

  it("여러 개를 한 번에 교환하면 보상과 기록도 수량만큼이다", async () => {
    seedStarted([12], 500);
    const result = ok(await buyChristmasBingoItem(USER, "mastery_certificate_bundle", DAY1, 3));

    expect(result.coins).toBe(200);
    expect(result.quantity).toBe(3);
    expect(mocks.store.get("inventory.v2")).toMatchObject({ [MASTERY_CERTIFICATE_KEY]: 300 });
    expect(mocks.recordEconomyEventSoon).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "reward.christmas_bingo.shop",
        itemId: "mastery_certificate_bundle",
        quantity: 300,
        detail: { cost: 300, count: 3 },
      }),
    );
  });

  it("칭호는 칭호 지급으로 준다", async () => {
    seedStarted([12], 300);
    ok(await buyChristmasBingoItem(USER, "title_tree", SHOP_ONLY));
    expect(mocks.grantTitleIfMissingInTx).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      BINGO_TITLE_TREE_ID,
      SHOP_ONLY.getTime(),
    );
  });

  it("트리 장식이 모자라면 아무것도 주지 않는다", async () => {
    seedStarted([12], 10);
    expect(await buyChristmasBingoItem(USER, "enchant_scroll", DAY1)).toMatchObject({
      ok: false,
      error: "not_enough_coins",
      status: 409,
    });
    expect(mocks.store.has("character.v2")).toBe(false);
    expect(await buyChristmasBingoItem(USER, "nope", DAY1)).toMatchObject({ status: 400 });
  });
});
