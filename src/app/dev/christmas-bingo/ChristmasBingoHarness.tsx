"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BINGO_BOARDS,
  BINGO_NEWYEAR_STARTS_AT,
  BINGO_TASKS,
  BINGO_TASKS_END_AT,
  BINGO_TOTAL_METRICS,
  buildBingoView,
  buyBingoShopItem,
  claimBingoBoard,
  claimBingoLines,
  claimBingoMilestone,
  parseChristmasBingoState,
  syncBingoBoard,
  type BingoBoardId,
  type BingoMetric,
  type BingoTask,
  type BingoTotalMetric,
  type ChristmasBingoState,
} from "@/adventure/data/v2/christmasBingo";
import { ChristmasBingoContent } from "@/adventure/v2/V2ChristmasBingoView";
import { PageShell } from "@/components/ui/PageShell";

const START = Date.parse("2026-11-30T12:00:00+09:00");
const ZERO = Object.fromEntries(BINGO_TOTAL_METRICS.map((m) => [m, 0])) as Record<
  BingoTotalMetric,
  number
>;

/** 판을 시작한 뒤, 세는 값별 진행도를 넣고 끝난 칸을 다시 계산한다. */
function boardWith(
  state: ChristmasBingoState,
  boardId: BingoBoardId,
  nowMs: number,
  progress: Partial<Record<BingoMetric, number>>,
): ChristmasBingoState {
  const started = syncBingoBoard(state, boardId, {
    nowMs,
    dayKey: "2026-11-30",
    totals: ZERO,
    startEventCursor: 0,
  }).state;
  const board = started.boards[boardId];
  const merged = { ...board.progress, ...progress };
  const done = BINGO_BOARDS[boardId].flatMap((cell, index) =>
    cell === "free" || merged[(BINGO_TASKS[cell] as BingoTask).metric] >= (BINGO_TASKS[cell] as BingoTask).goal
      ? [index]
      : [],
  );
  return {
    ...started,
    boards: { ...started.boards, [boardId]: { ...board, progress: merged, done } },
  };
}

const FULL: Record<BingoMetric, number> = {
  battles: 100_000, fish: 2_000, enhance: 30, farm: 600, woodcutting: 3_000, mining: 3_000,
  craft: 20, cooking: 100, lifeRequests: 15, marketList: 15, marketBid: 15, marketSold: 10,
  marketBought: 5, trap: 20, coop: 30, towerDays: 12, questDays: 15, arenaMatches: 40,
  arenaWins: 10, loginDays: 15,
};

type Scenario = { nowMs: number; state: ChristmasBingoState };

const EMPTY = parseChristmasBingoState(undefined);

const SCENARIOS: Record<string, () => Scenario> = {
  // 열흘째의 고참: 대각선 한 줄 완성, 한 칸 남은 줄이 있다.
  mid: () => ({
    nowMs: START + 10 * 86_400_000,
    state: {
      ...boardWith(EMPTY, "christmas", START, {
        battles: 61_000, questDays: 15, towerDays: 12, loginDays: 15, fish: 820, enhance: 30,
        cooking: 30, marketList: 15, woodcutting: 1_150, mining: 400, coop: 30, farm: 240,
        arenaMatches: 20, arenaWins: 4, trap: 6, marketBid: 9, marketSold: 3, craft: 20,
      }),
      coins: 9_300,
    },
  }),
  // 첫날: 무료 칸만 끝났다.
  first: () => ({ nowMs: START + 60_000, state: boardWith(EMPTY, "christmas", START, {}) }),
  full: () => ({
    nowMs: START + 20 * 86_400_000,
    state: { ...boardWith(EMPTY, "christmas", START, FULL), coins: 1_250 },
  }),
  // 새해 판이 열린 뒤: 크리스마스 판은 굳고 새해 판을 센다.
  newyear: () => ({
    nowMs: BINGO_NEWYEAR_STARTS_AT + 3 * 86_400_000,
    state: boardWith(
      boardWith(EMPTY, "christmas", START, FULL),
      "newyear",
      BINGO_NEWYEAR_STARTS_AT + 1,
      { battles: 18_000, loginDays: 3, cooking: 30 },
    ),
  }),
  shop: () => ({
    nowMs: BINGO_TASKS_END_AT + 86_400_000,
    state: { ...boardWith(EMPTY, "christmas", START, FULL), coins: 3_000 },
  }),
};

// /dev/christmas-bingo — 로그인·DB 없이 빙고 화면을 mock 상태로 확인한다. ?s=mid|first|full|newyear|shop
function Harness() {
  const params = useSearchParams();
  const [scenario] = useState(() => (SCENARIOS[params.get("s") ?? "mid"] ?? SCENARIOS.mid!)());
  const [state, setState] = useState(scenario.state);
  const apply = (
    result: { state: ChristmasBingoState } | { error: string },
  ) => {
    if ("state" in result) setState(result.state);
  };

  return (
    <PageShell>
      <ChristmasBingoContent
        view={buildBingoView(state, scenario.nowMs)}
        busy={null}
        onClaimLines={(board) => apply(claimBingoLines(state, board))}
        onClaimBoard={(board) => apply(claimBingoBoard(state, board))}
        onClaimMilestone={(lines) => apply(claimBingoMilestone(state, lines))}
        onBuy={(itemId, quantity) => apply(buyBingoShopItem(state, itemId, quantity))}
      />
    </PageShell>
  );
}

export function ChristmasBingoHarness() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
