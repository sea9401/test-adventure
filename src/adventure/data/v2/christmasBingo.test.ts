import { describe, expect, it } from "vitest";
import { TITLES } from "@/adventure/data/titles";
import {
  BINGO_BOARD_COINS,
  BINGO_BOARD_IDS,
  BINGO_BOARDS,
  BINGO_CELL_COINS,
  BINGO_LINE_COINS,
  BINGO_LINES,
  BINGO_MILESTONES,
  BINGO_NEWYEAR_STARTS_AT,
  BINGO_SHOP_ENDS_AT,
  BINGO_SHOP_ITEMS,
  BINGO_TASKS,
  BINGO_TASKS_END_AT,
  BINGO_TOTAL_METRICS,
  activeBingoBoard,
  bingoPendingCount,
  bingoPhase,
  buildBingoView,
  buyBingoShopItem,
  maxBingoShopQuantity,
  claimBingoBoard,
  claimBingoLines,
  claimBingoMilestone,
  parseChristmasBingoState,
  syncBingoBoard,
  type BingoSyncInput,
  type BingoTaskId,
  type BingoTotalMetric,
  type ChristmasBingoState,
} from "./christmasBingo";

const EMPTY = parseChristmasBingoState(undefined);
const START = Date.parse("2026-11-30T12:00:00+09:00");

const totals = (
  over: Partial<Record<BingoTotalMetric, number>> = {},
): Record<BingoTotalMetric, number> => ({
  ...(Object.fromEntries(BINGO_TOTAL_METRICS.map((m) => [m, 0])) as Record<
    BingoTotalMetric,
    number
  >),
  ...over,
});

function started(base: Partial<Record<BingoTotalMetric, number>> = {}) {
  return syncBingoBoard(EMPTY, "christmas", {
    nowMs: START,
    dayKey: "2026-11-30",
    totals: totals(base),
    startEventCursor: 1000,
  }).state;
}

const sync = (state: ChristmasBingoState, input: Partial<BingoSyncInput>) =>
  syncBingoBoard(state, "christmas", {
    nowMs: START + 60_000,
    dayKey: "2026-11-30",
    ...input,
  });

/** 과제 이름으로 그 판의 칸 번호를 찾는다. */
const cellOf = (taskId: BingoTaskId) => BINGO_BOARDS.christmas.indexOf(taskId);

/** 판의 모든 칸을 끝낸 상태. */
function completed(): ChristmasBingoState {
  const state = started();
  const board = state.boards.christmas;
  return {
    ...state,
    boards: {
      ...state.boards,
      christmas: { ...board, done: Array.from({ length: 25 }, (_, i) => i) },
    },
  };
}

describe("판 정의", () => {
  it("판마다 과제 24개와 가운데 무료 칸으로 스물다섯 칸이다", () => {
    for (const id of BINGO_BOARD_IDS) {
      const cells = BINGO_BOARDS[id];
      expect(cells).toHaveLength(25);
      expect(cells[12]).toBe("free");
      expect(new Set(cells).size).toBe(25);
      expect([...cells].filter((c) => c !== "free").sort()).toEqual(
        Object.keys(BINGO_TASKS).sort(),
      );
    }
  });

  it("줄은 가로 5, 세로 5, 대각선 2로 열두 줄이다", () => {
    expect(BINGO_LINES).toHaveLength(12);
    for (const line of BINGO_LINES) expect(new Set(line).size).toBe(5);
    expect(BINGO_LINES.filter((line) => line.includes(12))).toHaveLength(4);
  });

  it("같은 일을 두 번 세는 과제 짝은 한 줄에 같이 놓이지 않는다", () => {
    const pairs: [BingoTaskId, BingoTaskId][] = [
      ["hunt", "big_hunt"],
      ["woodcutting", "log_pile"],
      ["mining", "ore_cart"],
      ["cooking", "feast"],
      ["arena", "trophy"],
    ];
    for (const id of BINGO_BOARD_IDS) {
      for (const [a, b] of pairs) {
        const ia = BINGO_BOARDS[id].indexOf(a);
        const ib = BINGO_BOARDS[id].indexOf(b);
        expect(
          BINGO_LINES.some((line) => line.includes(ia) && line.includes(ib)),
          `${id}: ${a}, ${b}`,
        ).toBe(false);
      }
    }
  });

  it("두 판의 줄 구성이 서로 다르다", () => {
    const key = (id: "christmas" | "newyear") =>
      BINGO_LINES.map((line) => line.map((i) => BINGO_BOARDS[id][i]).sort().join(","));
    const first = new Set(key("christmas"));
    expect(key("newyear").filter((line) => first.has(line))).toEqual([]);
  });

  it("한 판을 다 채우면 4,650개를 번다", () => {
    expect(25 * BINGO_CELL_COINS + 12 * BINGO_LINE_COINS + BINGO_BOARD_COINS).toBe(4650);
  });

  it("칭호 보상은 칭호 목록에 등록돼 있다", () => {
    const rewards = [
      ...BINGO_MILESTONES.map((m) => m.reward),
      ...BINGO_SHOP_ITEMS.map((item) => item.reward),
    ];
    const titleIds = rewards.flatMap((r) => (r.kind === "title" ? [r.titleId] : []));
    expect(titleIds).toHaveLength(3);
    for (const id of titleIds) expect(TITLES[id]).toBeDefined();
  });
});

describe("기간", () => {
  it("12월 24일까지는 크리스마스 판, 25일부터 새해 판이다", () => {
    expect(bingoPhase(START)).toBe("christmas");
    expect(activeBingoBoard(BINGO_NEWYEAR_STARTS_AT - 1)).toBe("christmas");
    expect(bingoPhase(BINGO_NEWYEAR_STARTS_AT)).toBe("newyear");
    expect(activeBingoBoard(BINGO_NEWYEAR_STARTS_AT)).toBe("newyear");
  });

  it("1월 15일부터는 교환소만 열리고 19일에 끝난다", () => {
    expect(bingoPhase(BINGO_TASKS_END_AT - 1)).toBe("newyear");
    expect(bingoPhase(BINGO_TASKS_END_AT)).toBe("shop_only");
    expect(activeBingoBoard(BINGO_TASKS_END_AT)).toBeNull();
    expect(bingoPhase(BINGO_SHOP_ENDS_AT - 1)).toBe("shop_only");
    expect(bingoPhase(BINGO_SHOP_ENDS_AT)).toBe("ended");
  });
});

describe("집계", () => {
  it("처음 집계하면 판이 시작되고 무료 칸이 끝나며 칸 보상을 받는다", () => {
    const result = syncBingoBoard(EMPTY, "christmas", {
      nowMs: START,
      dayKey: "2026-11-30",
      totals: totals({ battles: 123_456 }),
      startEventCursor: 777,
    });
    const board = result.state.boards.christmas;
    expect(board.startedAt).toBe(START);
    expect(board.baseline.battles).toBe(123_456);
    expect(board.eventCursor).toBe(777);
    expect(board.arenaCursor).toBe(START);
    expect(board.done).toEqual([12]);
    expect(board.loginDays).toEqual(["2026-11-30"]);
    expect(result.newlyDone).toEqual([12]);
    expect(result.state.coins).toBe(BINGO_CELL_COINS);
    expect(result.state.coinsEarnedTotal).toBe(BINGO_CELL_COINS);
  });

  it("누적 값이 없으면 판을 시작하지 않는다", () => {
    const result = syncBingoBoard(EMPTY, "christmas", { nowMs: START, dayKey: "2026-11-30" });
    expect(result.state).toBe(EMPTY);
  });

  it("시작 전에 쌓인 횟수는 세지 않는다", () => {
    const state = started({ battles: 900_000 });
    const next = sync(state, { totals: totals({ battles: 900_100 }) }).state;
    expect(next.boards.christmas.progress.battles).toBe(100);
  });

  it("목표에 닿은 칸은 끝나고 칸마다 보상을 한 번 받는다", () => {
    const state = started();
    const first = sync(state, { totals: totals({ battles: 50_000 }) });
    expect(first.newlyDone).toEqual([cellOf("hunt")]);
    expect(first.state.coins).toBe(2 * BINGO_CELL_COINS);
    const second = sync(first.state, { totals: totals({ battles: 100_000 }) });
    expect(second.newlyDone).toEqual([cellOf("big_hunt")]);
    expect(second.state.coins).toBe(3 * BINGO_CELL_COINS);
    const third = sync(second.state, { totals: totals({ battles: 200_000 }) });
    expect(third.newlyDone).toEqual([]);
    expect(third.state.coins).toBe(3 * BINGO_CELL_COINS);
  });

  it("농장 칸은 수확 300회로 끝난다", () => {
    const state = started({ farm: 40 });
    const before = sync(state, { totals: totals({ farm: 339 }) });
    expect(before.newlyDone).not.toContain(cellOf("farm"));
    const after = sync(before.state, { totals: totals({ farm: 340 }) });
    expect(after.newlyDone).toEqual([cellOf("farm")]);
  });

  it("목표가 낮아지면 이미 넘긴 진행도는 다음 집계에서 칸을 끝낸다", () => {
    // 600회 목표일 때 저장된 판: 진행도 450, 농장 칸은 아직 안 끝남.
    const saved = sync(started(), { totals: totals({ farm: 250 }) }).state;
    const board = saved.boards.christmas;
    const old: ChristmasBingoState = {
      ...saved,
      boards: { ...saved.boards, christmas: { ...board, progress: { ...board.progress, farm: 450 } } },
    };
    const result = sync(old, { totals: totals({ farm: 450 }) });
    expect(result.newlyDone).toEqual([cellOf("farm")]);
    expect(result.state.coins).toBe(old.coins + BINGO_CELL_COINS);
  });

  it("끝난 칸과 진행도는 값이 줄어도 되돌아가지 않는다", () => {
    const done = sync(started(), {
      totals: totals({ cooking: 30 }),
      market: { marketList: 9, marketBid: 0, marketSold: 0, marketBought: 0 },
    }).state;
    const next = sync(done, {
      totals: totals({ cooking: 0 }),
      market: { marketList: 2, marketBid: 0, marketSold: 0, marketBought: 0 },
    }).state;
    expect(next.boards.christmas.done).toContain(cellOf("cooking"));
    expect(next.boards.christmas.progress.cooking).toBe(30);
    expect(next.boards.christmas.progress.marketList).toBe(9);
  });

  it("기록은 마지막으로 본 번호 뒤의 것만 한 번씩 센다", () => {
    const state = started();
    const rows = [
      { id: 900, kind: "trap" as const, dayKey: "2026-11-30" },
      { id: 1001, kind: "trap" as const, dayKey: "2026-11-30" },
      { id: 1002, kind: "coop" as const, dayKey: "2026-11-30" },
    ];
    const first = sync(state, { events: { rows, cursor: 1500 } }).state;
    expect(first.boards.christmas.progress.trap).toBe(1);
    expect(first.boards.christmas.progress.coop).toBe(1);
    expect(first.boards.christmas.eventCursor).toBe(1500);
    const again = sync(first, { events: { rows, cursor: 1500 } }).state;
    expect(again.boards.christmas.progress.trap).toBe(1);
    expect(again.boards.christmas.progress.coop).toBe(1);
  });

  it("숙련의 탑과 일일 퀘스트는 받은 날짜 수로 센다", () => {
    const state = started();
    const next = sync(state, {
      events: {
        cursor: 1010,
        rows: [
          { id: 1001, kind: "tower", dayKey: "2026-11-30" },
          { id: 1002, kind: "tower", dayKey: "2026-11-30" },
          { id: 1003, kind: "tower", dayKey: "2026-12-01" },
          { id: 1004, kind: "quest", dayKey: "2026-12-01" },
        ],
      },
    }).state;
    expect(next.boards.christmas.progress.towerDays).toBe(2);
    expect(next.boards.christmas.progress.questDays).toBe(1);
  });

  it("아레나는 마지막으로 본 시각 뒤에 도전한 판만 센다", () => {
    const state = started();
    const arena = [
      { at: START - 1, win: true },
      { at: START + 10, win: true },
      { at: START + 20, win: false },
    ];
    const first = sync(state, { arena }).state;
    expect(first.boards.christmas.progress.arenaMatches).toBe(2);
    expect(first.boards.christmas.progress.arenaWins).toBe(1);
    expect(first.boards.christmas.arenaCursor).toBe(START + 20);
    const again = sync(first, { arena }).state;
    expect(again.boards.christmas.progress.arenaMatches).toBe(2);
  });

  it("큰 아레나 칸은 한 번도 못 이겨도 도전한 판수로 끝난다", () => {
    const goal = BINGO_TASKS.trophy.goal;
    const losses = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ at: START + 1 + i, win: false }));
    const cell = BINGO_BOARDS.christmas.indexOf("trophy");
    const short = sync(started(), { arena: losses(goal - 1) }).state;
    expect(short.boards.christmas.done).not.toContain(cell);
    const reached = sync(started(), { arena: losses(goal) }).state;
    expect(reached.boards.christmas.progress.arenaWins).toBe(0);
    expect(reached.boards.christmas.done).toContain(cell);
  });

  it("접속한 날짜를 하루에 한 번 센다", () => {
    const state = started();
    const same = sync(state, {}).state;
    expect(same).toBe(state);
    const next = sync(state, { dayKey: "2026-12-01" }).state;
    expect(next.boards.christmas.progress.loginDays).toBe(2);
  });

  it("바뀐 것이 없으면 같은 객체를 돌려준다", () => {
    const state = started({ battles: 10 });
    expect(sync(state, { totals: totals({ battles: 10 }) }).state).toBe(state);
  });

  it("판은 따로 센다", () => {
    const state = sync(started(), { totals: totals({ battles: 60_000 }) }).state;
    const next = syncBingoBoard(state, "newyear", {
      nowMs: BINGO_NEWYEAR_STARTS_AT + 1,
      dayKey: "2026-12-25",
      totals: totals({ battles: 60_000 }),
      startEventCursor: 5000,
    }).state;
    expect(next.boards.newyear.progress.battles).toBe(0);
    expect(next.boards.newyear.done).toEqual([12]);
    expect(next.boards.christmas.done).toContain(cellOf("hunt"));
  });
});

describe("줄과 판 보상", () => {
  /** 가운데를 지나는 대각선(0, 6, 12, 18, 24)을 끝낸 상태. */
  function diagonal(): ChristmasBingoState {
    const state = started();
    return {
      ...state,
      boards: {
        ...state.boards,
        christmas: { ...state.boards.christmas, done: [0, 6, 12, 18, 24] },
      },
    };
  }

  it("완성한 줄의 보상을 한꺼번에 받는다", () => {
    const state = diagonal();
    const claimed = claimBingoLines(state, "christmas");
    if ("error" in claimed) throw new Error(claimed.error);
    expect(claimed.lines).toBe(1);
    expect(claimed.coins).toBe(BINGO_LINE_COINS);
    expect(claimed.state.coins).toBe(state.coins + BINGO_LINE_COINS);
    expect(claimBingoLines(claimed.state, "christmas")).toEqual({ error: "nothing_to_claim" });
  });

  it("스물다섯 칸을 끝내면 판 완성 보상을 한 번 받는다", () => {
    expect(claimBingoBoard(diagonal(), "christmas")).toEqual({ error: "board_incomplete" });
    const claimed = claimBingoBoard(completed(), "christmas");
    if ("error" in claimed) throw new Error(claimed.error);
    expect(claimed.coins).toBe(BINGO_BOARD_COINS);
    expect(claimed.reward).toEqual({ kind: "cash_item", itemId: "emblem_box", count: 5 });
    expect(claimBingoBoard(claimed.state, "christmas")).toEqual({ error: "already_claimed" });
  });

  it("누적 빙고 보상은 두 판에서 완성한 줄의 합으로 연다", () => {
    const state = diagonal();
    expect(claimBingoMilestone(state, 3)).toEqual({ error: "milestone_locked" });
    expect(claimBingoMilestone(state, 4)).toEqual({ error: "unknown_milestone" });
    const full = completed();
    const claimed = claimBingoMilestone(full, 10);
    if ("error" in claimed) throw new Error(claimed.error);
    expect(claimed.reward).toEqual({ kind: "cash_item", itemId: "enchant_scroll", count: 5 });
    expect(claimBingoMilestone(claimed.state, 10)).toEqual({ error: "already_claimed" });
    expect(claimBingoMilestone(full, 15)).toEqual({ error: "milestone_locked" });
  });

  it("받을 것의 수는 줄, 판 완성, 누적 보상을 합친다", () => {
    expect(bingoPendingCount(started())).toBe(0);
    // 줄 열두 개(한 번에 받으므로 1) + 판 완성 1 + 누적 보상 3단계(3, 6, 10줄).
    expect(bingoPendingCount(completed())).toBe(1 + 1 + 3);
  });
});

describe("교환소", () => {
  const rich = { ...started(), coins: 10_000 };

  it("값을 치르고 산 수를 적는다", () => {
    const bought = buyBingoShopItem(rich, "stamina_potion");
    if ("error" in bought) throw new Error(bought.error);
    expect(bought.state.coins).toBe(10_000 - bought.item.cost);
    expect(bought.state.purchases.stamina_potion).toBe(1);
  });

  it("한도, 잔액, 없는 품목을 거절한다", () => {
    expect(buyBingoShopItem(rich, "nope")).toEqual({ error: "unknown_item" });
    expect(buyBingoShopItem(started(), "enchant_scroll")).toEqual({ error: "not_enough_coins" });
    const capped = { ...rich, purchases: { title_tree: 1 } };
    expect(buyBingoShopItem(capped, "title_tree")).toEqual({ error: "limit_reached" });
  });

  it("여러 개를 한 번에 사면 값과 산 수를 수량만큼 적는다", () => {
    const bought = buyBingoShopItem(rich, "stamina_potion", 12);
    if ("error" in bought) throw new Error(bought.error);
    expect(bought.quantity).toBe(12);
    expect(bought.reward).toEqual({ kind: "stamina_potion", count: 12 });
    expect(bought.state.coins).toBe(10_000 - 12 * bought.item.cost);
    expect(bought.state.purchases.stamina_potion).toBe(12);

    const bundle = buyBingoShopItem(rich, "mastery_certificate_bundle", 3);
    if ("error" in bundle) throw new Error(bundle.error);
    expect(bundle.reward).toEqual({ kind: "mastery_certificate", count: 300 });
  });

  it("남은 한도나 잔액을 넘는 수량은 일부만 사지 않고 거절한다", () => {
    const almost = { ...rich, purchases: { stamina_potion: 38 } };
    expect(buyBingoShopItem(almost, "stamina_potion", 3)).toEqual({ error: "limit_reached" });
    expect(buyBingoShopItem({ ...rich, coins: 100 }, "enchant_scroll", 2)).toEqual({
      error: "not_enough_coins",
    });
    expect(buyBingoShopItem(rich, "title_tree", 2)).toEqual({ error: "limit_reached" });
  });

  it("한 번에 살 수 있는 수는 남은 한도와 가진 트리 장식 중 작은 쪽이다", () => {
    const item = (id: string) => BINGO_SHOP_ITEMS.find((entry) => entry.id === id)!;
    expect(maxBingoShopQuantity({ ...item("stamina_potion"), purchased: 38 }, 10_000)).toBe(2);
    expect(maxBingoShopQuantity({ ...item("enchant_scroll"), purchased: 0 }, 130)).toBe(2);
    expect(maxBingoShopQuantity({ ...item("mastery_certificate"), purchased: 7 }, 100)).toBe(6);
    expect(maxBingoShopQuantity({ ...item("title_tree"), purchased: 1 }, 10_000)).toBe(0);
  });

  it("한도 품목을 모두 사면 4,700개가 든다", () => {
    const total = BINGO_SHOP_ITEMS.reduce(
      (sum, item) => sum + (item.limit === null ? 0 : item.cost * item.limit),
      0,
    );
    expect(total).toBe(4700);
  });
});

describe("저장 값 읽기", () => {
  it("깨진 값은 빈 상태로 읽는다", () => {
    expect(parseChristmasBingoState("x")).toEqual(EMPTY);
    expect(parseChristmasBingoState({ boards: { christmas: { done: [99, -1, "a", 3, 3] } } }).boards.christmas.done).toEqual([3]);
  });

  it("저장했다 읽어도 같다", () => {
    const state = sync(started({ battles: 5 }), {
      totals: totals({ battles: 50_005 }),
      events: { cursor: 1200, rows: [{ id: 1100, kind: "tower", dayKey: "2026-11-30" }] },
      arena: [{ at: START + 5, win: true }],
    }).state;
    expect(parseChristmasBingoState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });
});

describe("화면 값", () => {
  it("칸마다 과제 이름과 진행도, 줄마다 완성 여부를 준다", () => {
    const state = sync(started(), { totals: totals({ battles: 61_000 }) }).state;
    const view = buildBingoView(state, START + 60_000);
    expect(view.phase).toBe("christmas");
    expect(view.activeBoard).toBe("christmas");
    const board = view.boards[0]!;
    expect(board.id).toBe("christmas");
    expect(board.cells).toHaveLength(25);
    const hunt = board.cells[cellOf("hunt")]!;
    expect(hunt).toMatchObject({ taskId: "hunt", progress: 50_000, goal: 50_000, done: true });
    const big = board.cells[cellOf("big_hunt")]!;
    expect(big).toMatchObject({ progress: 61_000, goal: 100_000, done: false });
    expect(board.cells[12]).toMatchObject({ taskId: "free", done: true });
    expect(board.doneCount).toBe(2);
    expect(view.boards[1]).toMatchObject({ id: "newyear", open: false });
    expect(view.coins).toBe(2 * BINGO_CELL_COINS);
  });

  it("한 칸만 남은 줄의 남은 칸을 알려 준다", () => {
    const state = started();
    const almost = {
      ...state,
      boards: {
        ...state.boards,
        christmas: { ...state.boards.christmas, done: [0, 6, 12, 18] },
      },
    };
    const board = buildBingoView(almost, START).boards[0]!;
    expect(board.cells[24]!.oneLeft).toBe(true);
    expect(board.cells[1]!.oneLeft).toBe(false);
  });

  it("끝난 판의 줄 보상은 교환소 기간에도 받을 수 있다고 표시한다", () => {
    const view = buildBingoView(completed(), BINGO_TASKS_END_AT + 1);
    expect(view.phase).toBe("shop_only");
    expect(view.activeBoard).toBeNull();
    expect(view.boards[0]).toMatchObject({ claimableLines: 12, boardClaimable: true });
    expect(view.pending).toBe(5);
  });
});
