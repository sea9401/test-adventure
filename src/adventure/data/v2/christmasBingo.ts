// 크리스마스 빙고 이벤트 — 순수 규칙 엔진. 설계: docs/superpowers/specs/2026-11-29-christmas-bingo-design.md
//
// DB와 시계에 의존하지 않는다. 서버 서비스(lib/server/christmasBingo.ts)가 세이브를 잠근 뒤
// 이 함수들로 다음 상태를 계산하고 보상을 지급한다.

import { maxShopQuantity } from "@/adventure/v2/shopQuantity";

export const CHRISTMAS_BINGO_SAVE_KEY = "christmas-bingo.v1";

/** 새해 판이 열리는 시각(2026-12-25 00:00 KST). 크리스마스 판은 이 직전까지다. */
export const BINGO_NEWYEAR_STARTS_AT = Date.parse("2026-12-25T00:00:00+09:00");
/** 과제 종료(2027-01-14 23:59 KST 다음 순간). 이 뒤로는 교환소만 열린다. */
export const BINGO_TASKS_END_AT = Date.parse("2027-01-15T00:00:00+09:00");
/** 교환소와 보상 수령 종료(2027-01-18 23:59 KST 다음 순간). */
export const BINGO_SHOP_ENDS_AT = Date.parse("2027-01-19T00:00:00+09:00");

export const BINGO_COIN_NAME = "트리 장식";
export const BINGO_CELL_COINS = 50;
export const BINGO_LINE_COINS = 200;
export const BINGO_BOARD_COINS = 1000;
export const BINGO_BOARD_EMBLEM_BOXES = 5;
export const BINGO_FREE_CELL = 12;

export const BINGO_TITLE_WAITING_ID = "xmas_waiting";
export const BINGO_TITLE_TREE_ID = "xmas_tree_decorator";
export const BINGO_TITLE_GIFT_ID = "xmas_gift_wrapper";

export type BingoBoardId = "christmas" | "newyear";
export const BINGO_BOARD_IDS: readonly BingoBoardId[] = ["christmas", "newyear"];
export const BINGO_BOARD_NAMES: Record<BingoBoardId, string> = {
  christmas: "크리스마스 판",
  newyear: "새해 판",
};

export type BingoPhase = "christmas" | "newyear" | "shop_only" | "ended";

export function bingoPhase(nowMs: number): BingoPhase {
  if (nowMs < BINGO_NEWYEAR_STARTS_AT) return "christmas";
  if (nowMs < BINGO_TASKS_END_AT) return "newyear";
  if (nowMs < BINGO_SHOP_ENDS_AT) return "shop_only";
  return "ended";
}

/** 지금 과제를 세는 판. 교환소만 열린 기간과 종료 뒤에는 없다. */
export function activeBingoBoard(nowMs: number): BingoBoardId | null {
  const phase = bingoPhase(nowMs);
  return phase === "christmas" || phase === "newyear" ? phase : null;
}

// ── 세는 값 ───────────────────────────────────────────────────────────────

/** 다른 콘텐츠가 쌓아 두는 누적 값. 판을 시작할 때의 값과의 차이로 센다. */
export const BINGO_TOTAL_METRICS = [
  "battles",
  "fish",
  "enhance",
  "farm",
  "woodcutting",
  "mining",
  "craft",
  "cooking",
  "lifeRequests",
] as const;
export type BingoTotalMetric = (typeof BINGO_TOTAL_METRICS)[number];

/** 거래소 행 수. 판을 시작한 시각 뒤의 것만 센 값을 받는다. */
export const BINGO_MARKET_METRICS = [
  "marketList",
  "marketBid",
  "marketSold",
  "marketBought",
] as const;
export type BingoMarketMetric = (typeof BINGO_MARKET_METRICS)[number];

/** 이어서 세는 값. 기록 번호나 시각으로 본 데까지를 적어 두고 그 뒤만 더한다. */
export const BINGO_COUNTED_METRICS = [
  "trap",
  "coop",
  "towerDays",
  "questDays",
  "arenaMatches",
  "arenaWins",
  "loginDays",
] as const;
export type BingoCountedMetric = (typeof BINGO_COUNTED_METRICS)[number];

export type BingoMetric = BingoTotalMetric | BingoMarketMetric | BingoCountedMetric;
const ALL_METRICS: readonly BingoMetric[] = [
  ...BINGO_TOTAL_METRICS,
  ...BINGO_MARKET_METRICS,
  ...BINGO_COUNTED_METRICS,
];

// ── 과제와 판 ─────────────────────────────────────────────────────────────

export type BingoTask = {
  /** 칸에 적는 짧은 이름. */
  label: string;
  /** 고른 칸에 보이는 과제 문장. */
  task: string;
  metric: BingoMetric;
  goal: number;
  unit: string;
  /** 그 콘텐츠로 가는 버튼. 갈 곳이 없으면 null. */
  go: { label: string; href: string } | null;
};

const HUNT = { label: "사냥터로 가기", href: "/battle" };
const FISHING = { label: "낚시터로 가기", href: "/town/fishing" };
const LOGGING = { label: "벌목지로 가기", href: "/town/logging" };
const MINING = { label: "채광지로 가기", href: "/town/mining" };
const KITCHEN = { label: "주방으로 가기", href: "/town/kitchen" };
const ARENA = { label: "아레나로 가기", href: "/battle/arena" };
const MARKET = { label: "거래소로 가기", href: "/plaza/market" };

export const BINGO_TASKS = {
  hunt: { label: "사냥", task: "사냥 50,000회", metric: "battles", goal: 50_000, unit: "회", go: HUNT },
  big_hunt: { label: "큰 사냥", task: "사냥 100,000회", metric: "battles", goal: 100_000, unit: "회", go: HUNT },
  fishing: { label: "낚시", task: "물고기 2,000마리 낚기(통발 포함)", metric: "fish", goal: 2_000, unit: "마리", go: FISHING },
  fish_trap: { label: "통발", task: "통발 20회 걷기", metric: "trap", goal: 20, unit: "회", go: FISHING },
  enhance: { label: "강화", task: "장비 강화 30회", metric: "enhance", goal: 30, unit: "회", go: { label: "대장간으로 가기", href: "/town/smithy" } },
  farm: { label: "농장", task: "농작물 300회 수확", metric: "farm", goal: 300, unit: "회", go: { label: "농장으로 가기", href: "/town/farm" } },
  woodcutting: { label: "벌목", task: "벌목 1,200회", metric: "woodcutting", goal: 1_200, unit: "회", go: LOGGING },
  log_pile: { label: "큰 벌목", task: "벌목 3,000회", metric: "woodcutting", goal: 3_000, unit: "회", go: LOGGING },
  mining: { label: "채광", task: "채광 1,200회", metric: "mining", goal: 1_200, unit: "회", go: MINING },
  ore_cart: { label: "큰 채광", task: "채광 3,000회", metric: "mining", goal: 3_000, unit: "회", go: MINING },
  crafting: { label: "제작", task: "조합 작업장에서 생활 제작 20회", metric: "craft", goal: 20, unit: "회", go: { label: "조합 작업장으로 가기", href: "/town/life-workshop/craft" } },
  cooking: { label: "요리", task: "요리 30회", metric: "cooking", goal: 30, unit: "회", go: KITCHEN },
  feast: { label: "큰 요리", task: "요리 100회", metric: "cooking", goal: 100, unit: "회", go: KITCHEN },
  arena: { label: "아레나", task: "아레나에서 20판 도전", metric: "arenaMatches", goal: 20, unit: "판", go: ARENA },
  trophy: { label: "큰 아레나", task: "아레나에서 40판 도전", metric: "arenaMatches", goal: 40, unit: "판", go: ARENA },
  coop: { label: "협동 보스", task: "협동 보스 보상 30회 받기", metric: "coop", goal: 30, unit: "회", go: { label: "협동 보스로 가기", href: "/battle/coop" } },
  tower: { label: "숙련의 탑", task: "숙련의 탑 보상 12일 받기", metric: "towerDays", goal: 12, unit: "일", go: { label: "숙련의 탑으로 가기", href: "/battle/mastery-tower" } },
  market_list: { label: "매물 등록", task: "거래소에 15건 올리기", metric: "marketList", goal: 15, unit: "건", go: MARKET },
  market_bid: { label: "경매 입찰", task: "거래소에서 15회 입찰", metric: "marketBid", goal: 15, unit: "회", go: MARKET },
  coin_purse: { label: "거래 성사", task: "거래소에서 10건 팔기", metric: "marketSold", goal: 10, unit: "건", go: MARKET },
  market_win: { label: "낙찰", task: "거래소에서 5번 낙찰받기", metric: "marketBought", goal: 5, unit: "번", go: MARKET },
  life_request: { label: "생활 의뢰", task: "생활 의뢰 15건 납품", metric: "lifeRequests", goal: 15, unit: "건", go: { label: "조합 작업장으로 가기", href: "/town/life-workshop" } },
  daily_quest: { label: "퀘스트", task: "일일 퀘스트 묶음 보상 15일 받기", metric: "questDays", goal: 15, unit: "일", go: { label: "퀘스트로 가기", href: "/quests" } },
  advent: { label: "접속", task: "15일 접속하기", metric: "loginDays", goal: 15, unit: "일", go: null },
} as const satisfies Record<string, BingoTask>;

export type BingoTaskId = keyof typeof BINGO_TASKS;
export type BingoCellId = BingoTaskId | "free";

// 가로 줄 순서(위에서 아래로, 왼쪽에서 오른쪽으로). 오래 걸리는 과제(큰 사냥, 큰 벌목, 큰 채광,
// 큰 요리, 큰 아레나)는 줄마다 하나씩만 놓고, 같은 일을 두 번 세는 짝은 한 줄에 같이 두지 않는다.
export const BINGO_BOARDS: Record<BingoBoardId, readonly BingoCellId[]> = {
  christmas: [
    "daily_quest", "log_pile", "market_list", "enhance", "cooking",
    "market_bid", "hunt", "farm", "trophy", "life_request",
    "ore_cart", "arena", "free", "fish_trap", "market_win",
    "woodcutting", "coin_purse", "mining", "tower", "big_hunt",
    "fishing", "coop", "feast", "crafting", "advent",
  ],
  newyear: [
    "mining", "coop", "advent", "big_hunt", "market_bid",
    "feast", "market_win", "woodcutting", "arena", "enhance",
    "life_request", "tower", "free", "market_list", "log_pile",
    "hunt", "fishing", "trophy", "cooking", "coin_purse",
    "crafting", "ore_cart", "daily_quest", "farm", "fish_trap",
  ],
};

const FIVE = [0, 1, 2, 3, 4] as const;
/** 가로 5줄, 세로 5줄, 대각선 2줄. */
export const BINGO_LINES: readonly (readonly number[])[] = [
  ...FIVE.map((row) => FIVE.map((col) => row * 5 + col)),
  ...FIVE.map((col) => FIVE.map((row) => row * 5 + col)),
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];
const CELL_COUNT = 25;

// ── 보상 ──────────────────────────────────────────────────────────────────

export type BingoReward =
  | { kind: "stamina_potion"; count: number }
  | { kind: "mastery_certificate"; count: number }
  | { kind: "cash_item"; itemId: "enchant_scroll" | "emblem_box"; count: number }
  | { kind: "title"; titleId: string };

export type BingoMilestone = { lines: number; label: string; reward: BingoReward };

/** 두 판에서 완성한 줄의 합으로 여는 보상. */
export const BINGO_MILESTONES: readonly BingoMilestone[] = [
  { lines: 3, label: "스태미나 회복약 10개", reward: { kind: "stamina_potion", count: 10 } },
  { lines: 6, label: "숙련 증서 150개", reward: { kind: "mastery_certificate", count: 150 } },
  { lines: 10, label: "마법부여서 5장", reward: { kind: "cash_item", itemId: "enchant_scroll", count: 5 } },
  { lines: 15, label: "문장 상자 5개", reward: { kind: "cash_item", itemId: "emblem_box", count: 5 } },
  { lines: 20, label: "스태미나 회복약 30개", reward: { kind: "stamina_potion", count: 30 } },
  { lines: 24, label: "칭호 ‘크리스마스를 기다리는 모험가’", reward: { kind: "title", titleId: BINGO_TITLE_WAITING_ID } },
];

export type BingoShopItem = {
  id: string;
  name: string;
  cost: number;
  /** 이벤트 전체 기간의 구매 한도. null이면 한도가 없다. */
  limit: number | null;
  reward: BingoReward;
};

// 한도가 있는 품목을 먼저, 한도가 없는 품목을 뒤에 둔다.
export const BINGO_SHOP_ITEMS: readonly BingoShopItem[] = [
  { id: "stamina_potion", name: "스태미나 회복약 1개", cost: 20, limit: 40, reward: { kind: "stamina_potion", count: 1 } },
  { id: "enchant_scroll", name: "마법부여서 1장", cost: 60, limit: 15, reward: { kind: "cash_item", itemId: "enchant_scroll", count: 1 } },
  { id: "emblem_box", name: "문장 상자 1개", cost: 60, limit: 15, reward: { kind: "cash_item", itemId: "emblem_box", count: 1 } },
  { id: "mastery_certificate_bundle", name: "숙련 증서 100개", cost: 100, limit: 10, reward: { kind: "mastery_certificate", count: 100 } },
  { id: "title_tree", name: "칭호 ‘트리를 꾸미는 모험가’", cost: 300, limit: 1, reward: { kind: "title", titleId: BINGO_TITLE_TREE_ID } },
  { id: "title_gift", name: "칭호 ‘선물을 포장하는 모험가’", cost: 800, limit: 1, reward: { kind: "title", titleId: BINGO_TITLE_GIFT_ID } },
  { id: "mastery_certificate", name: "숙련 증서 10개", cost: 15, limit: null, reward: { kind: "mastery_certificate", count: 10 } },
  { id: "stamina_potion_extra", name: "스태미나 회복약 1개", cost: 60, limit: null, reward: { kind: "stamina_potion", count: 1 } },
];

const SHOP_ITEM_BY_ID = new Map(BINGO_SHOP_ITEMS.map((item) => [item.id, item]));
const MILESTONE_BY_LINES = new Map(BINGO_MILESTONES.map((m) => [m.lines, m]));

// ── 상태 ──────────────────────────────────────────────────────────────────

export type BingoBoardState = {
  /** 이 판에서 처음 집계한 시각(ms). 0이면 아직 시작하지 않았다. */
  startedAt: number;
  /** 시작할 때의 누적 값. */
  baseline: Record<BingoTotalMetric, number>;
  /** 마지막으로 본 경제 기록 번호. */
  eventCursor: number;
  /** 마지막으로 본 아레나 기록 시각(ms). */
  arenaCursor: number;
  towerDays: string[];
  questDays: string[];
  loginDays: string[];
  /** 세는 값별 진행도. 줄어들지 않는다. */
  progress: Record<BingoMetric, number>;
  /** 끝낸 칸 번호(작은 순). 다시 풀리지 않는다. */
  done: number[];
  /** 보상을 받은 줄 번호. */
  linesClaimed: number[];
  boardClaimed: boolean;
};

export type ChristmasBingoState = {
  version: 1;
  coins: number;
  coinsEarnedTotal: number;
  purchases: Record<string, number>;
  claimedMilestones: number[];
  boards: Record<BingoBoardId, BingoBoardState>;
};

function nonNegativeInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function numberRecord<K extends string>(keys: readonly K[], raw: unknown): Record<K, number> {
  const source = isRecord(raw) ? raw : {};
  return Object.fromEntries(keys.map((key) => [key, nonNegativeInt(source[key])])) as Record<K, number>;
}

function dayList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((day): day is string => typeof day === "string" && day.length > 0))].sort();
}

function indexList(raw: unknown, size: number): number[] {
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter(
    (value): value is number => Number.isInteger(value) && value >= 0 && value < size,
  );
  return [...new Set(valid)].sort((a, b) => a - b);
}

function parseBoard(raw: unknown): BingoBoardState {
  const r = isRecord(raw) ? raw : {};
  return {
    startedAt: nonNegativeInt(r.startedAt),
    baseline: numberRecord(BINGO_TOTAL_METRICS, r.baseline),
    eventCursor: nonNegativeInt(r.eventCursor),
    arenaCursor: nonNegativeInt(r.arenaCursor),
    towerDays: dayList(r.towerDays),
    questDays: dayList(r.questDays),
    loginDays: dayList(r.loginDays),
    progress: numberRecord(ALL_METRICS, r.progress),
    done: indexList(r.done, CELL_COUNT),
    linesClaimed: indexList(r.linesClaimed, BINGO_LINES.length),
    boardClaimed: r.boardClaimed === true,
  };
}

export function parseChristmasBingoState(raw: unknown): ChristmasBingoState {
  const r = isRecord(raw) ? raw : {};
  const purchases: Record<string, number> = {};
  if (isRecord(r.purchases)) {
    for (const item of BINGO_SHOP_ITEMS) {
      const count = Math.min(
        item.limit ?? Number.MAX_SAFE_INTEGER,
        nonNegativeInt(r.purchases[item.id]),
      );
      if (count > 0) purchases[item.id] = count;
    }
  }
  const claimedMilestones = Array.isArray(r.claimedMilestones)
    ? BINGO_MILESTONES.map((m) => m.lines).filter((lines) =>
        (r.claimedMilestones as unknown[]).includes(lines),
      )
    : [];
  const boards = isRecord(r.boards) ? r.boards : {};
  return {
    version: 1,
    coins: nonNegativeInt(r.coins),
    coinsEarnedTotal: nonNegativeInt(r.coinsEarnedTotal),
    purchases,
    claimedMilestones,
    boards: {
      christmas: parseBoard(boards.christmas),
      newyear: parseBoard(boards.newyear),
    },
  };
}

// ── 집계 ──────────────────────────────────────────────────────────────────

export type BingoEventKind = "trap" | "coop" | "tower" | "quest";

export type BingoSyncInput = {
  nowMs: number;
  /** 집계하는 날의 KST 날짜. 접속 칸이 센다. */
  dayKey: string;
  /** 누적 값. 판을 시작하려면 꼭 있어야 한다. */
  totals?: Record<BingoTotalMetric, number>;
  /** 판을 시작할 때의 가장 큰 경제 기록 번호. 이 번호 뒤의 기록부터 센다. */
  startEventCursor?: number;
  /** 판을 시작한 시각 뒤의 거래소 행 수. */
  market?: Record<BingoMarketMetric, number>;
  /** 번호순 경제 기록과, 이번에 어디까지 봤는지. */
  events?: { rows: { id: number; kind: BingoEventKind; dayKey: string }[]; cursor: number };
  /** 내가 도전한 아레나 기록. */
  arena?: { at: number; win: boolean }[];
};

function isCellDone(board: BingoBoardState, boardId: BingoBoardId, index: number): boolean {
  const cell = BINGO_BOARDS[boardId][index]!;
  if (cell === "free") return true;
  const task: BingoTask = BINGO_TASKS[cell];
  return board.progress[task.metric] >= task.goal;
}

function addDay(days: string[], day: string): string[] {
  return days.includes(day) ? days : [...days, day].sort();
}

/**
 * 집계를 한 판에 반영한다. 진행도는 줄지 않고, 끝난 칸은 다시 풀리지 않으며, 새로 끝난 칸마다
 * 칸 보상을 한 번 적립한다. 바뀐 것이 없으면 같은 객체를 돌려준다.
 */
export function syncBingoBoard(
  state: ChristmasBingoState,
  boardId: BingoBoardId,
  input: BingoSyncInput,
): { state: ChristmasBingoState; newlyDone: number[]; coins: number } {
  const current = state.boards[boardId];
  let board: BingoBoardState;
  if (current.startedAt === 0) {
    if (!input.totals) return { state, newlyDone: [], coins: 0 };
    board = {
      ...current,
      startedAt: Math.max(1, Math.floor(input.nowMs)),
      baseline: numberRecord(BINGO_TOTAL_METRICS, input.totals),
      eventCursor: nonNegativeInt(input.startEventCursor),
      arenaCursor: Math.max(1, Math.floor(input.nowMs)),
    };
  } else {
    board = current;
  }

  const progress = { ...board.progress };
  const raise = (metric: BingoMetric, value: number) => {
    if (value > progress[metric]) progress[metric] = Math.floor(value);
  };

  if (input.totals) {
    for (const metric of BINGO_TOTAL_METRICS) {
      raise(metric, nonNegativeInt(input.totals[metric]) - board.baseline[metric]);
    }
  }
  if (input.market && current.startedAt !== 0) {
    for (const metric of BINGO_MARKET_METRICS) raise(metric, nonNegativeInt(input.market[metric]));
  }

  let { eventCursor, arenaCursor, towerDays, questDays } = board;
  if (input.events && current.startedAt !== 0) {
    for (const row of input.events.rows) {
      if (row.id <= board.eventCursor) continue;
      if (row.kind === "trap") progress.trap += 1;
      else if (row.kind === "coop") progress.coop += 1;
      else if (row.kind === "tower") towerDays = addDay(towerDays, row.dayKey);
      else questDays = addDay(questDays, row.dayKey);
      eventCursor = Math.max(eventCursor, row.id);
    }
    eventCursor = Math.max(eventCursor, nonNegativeInt(input.events.cursor));
  }
  if (input.arena) {
    for (const entry of input.arena) {
      if (!(entry.at > board.arenaCursor)) continue;
      progress.arenaMatches += 1;
      if (entry.win) progress.arenaWins += 1;
      arenaCursor = Math.max(arenaCursor, entry.at);
    }
  }
  const loginDays = addDay(board.loginDays, input.dayKey);
  raise("towerDays", towerDays.length);
  raise("questDays", questDays.length);
  raise("loginDays", loginDays.length);

  const next: BingoBoardState = {
    ...board,
    eventCursor,
    arenaCursor,
    towerDays,
    questDays,
    loginDays,
    progress,
  };
  const newlyDone: number[] = [];
  for (let index = 0; index < CELL_COUNT; index += 1) {
    if (!next.done.includes(index) && isCellDone(next, boardId, index)) newlyDone.push(index);
  }
  if (newlyDone.length > 0) next.done = [...next.done, ...newlyDone].sort((a, b) => a - b);

  const unchanged =
    board === current &&
    newlyDone.length === 0 &&
    eventCursor === current.eventCursor &&
    arenaCursor === current.arenaCursor &&
    towerDays === current.towerDays &&
    questDays === current.questDays &&
    loginDays === current.loginDays &&
    ALL_METRICS.every((metric) => progress[metric] === current.progress[metric]);
  if (unchanged) return { state, newlyDone: [], coins: 0 };

  const coins = newlyDone.length * BINGO_CELL_COINS;
  return {
    newlyDone,
    coins,
    state: {
      ...state,
      coins: state.coins + coins,
      coinsEarnedTotal: state.coinsEarnedTotal + coins,
      boards: { ...state.boards, [boardId]: next },
    },
  };
}

/** 판의 스물다섯 칸을 모두 끝냈는지. 다 끝낸 판은 다시 집계하지 않는다. */
export function bingoBoardComplete(board: BingoBoardState): boolean {
  return board.done.length >= CELL_COUNT;
}

/** 아직 끝나지 않은 칸이 쓰는 값들. 다 끝난 값은 다시 읽지 않아도 된다. */
export function bingoOpenMetrics(state: ChristmasBingoState, boardId: BingoBoardId): Set<BingoMetric> {
  const board = state.boards[boardId];
  const open = new Set<BingoMetric>();
  BINGO_BOARDS[boardId].forEach((cell, index) => {
    if (cell !== "free" && !board.done.includes(index)) open.add((BINGO_TASKS[cell] as BingoTask).metric);
  });
  return open;
}

// ── 수령과 교환 ───────────────────────────────────────────────────────────

function completeLineIndexes(board: BingoBoardState): number[] {
  const done = new Set(board.done);
  return BINGO_LINES.flatMap((line, index) => (line.every((cell) => done.has(cell)) ? [index] : []));
}

/** 두 판에서 완성한 줄의 합. */
export function bingoTotalLines(state: ChristmasBingoState): number {
  return BINGO_BOARD_IDS.reduce(
    (sum, id) => sum + completeLineIndexes(state.boards[id]).length,
    0,
  );
}

export function claimBingoLines(
  state: ChristmasBingoState,
  boardId: BingoBoardId,
): { state: ChristmasBingoState; lines: number; coins: number } | { error: "nothing_to_claim" } {
  const board = state.boards[boardId];
  const fresh = completeLineIndexes(board).filter((index) => !board.linesClaimed.includes(index));
  if (fresh.length === 0) return { error: "nothing_to_claim" };
  const coins = fresh.length * BINGO_LINE_COINS;
  return {
    lines: fresh.length,
    coins,
    state: {
      ...state,
      coins: state.coins + coins,
      coinsEarnedTotal: state.coinsEarnedTotal + coins,
      boards: {
        ...state.boards,
        [boardId]: {
          ...board,
          linesClaimed: [...board.linesClaimed, ...fresh].sort((a, b) => a - b),
        },
      },
    },
  };
}

export function claimBingoBoard(
  state: ChristmasBingoState,
  boardId: BingoBoardId,
):
  | { state: ChristmasBingoState; coins: number; reward: BingoReward }
  | { error: "board_incomplete" | "already_claimed" } {
  const board = state.boards[boardId];
  if (!bingoBoardComplete(board)) return { error: "board_incomplete" };
  if (board.boardClaimed) return { error: "already_claimed" };
  return {
    coins: BINGO_BOARD_COINS,
    reward: { kind: "cash_item", itemId: "emblem_box", count: BINGO_BOARD_EMBLEM_BOXES },
    state: {
      ...state,
      coins: state.coins + BINGO_BOARD_COINS,
      coinsEarnedTotal: state.coinsEarnedTotal + BINGO_BOARD_COINS,
      boards: { ...state.boards, [boardId]: { ...board, boardClaimed: true } },
    },
  };
}

export function claimBingoMilestone(
  state: ChristmasBingoState,
  lines: number,
):
  | { state: ChristmasBingoState; reward: BingoReward }
  | { error: "unknown_milestone" | "milestone_locked" | "already_claimed" } {
  const milestone = MILESTONE_BY_LINES.get(lines);
  if (!milestone) return { error: "unknown_milestone" };
  if (state.claimedMilestones.includes(lines)) return { error: "already_claimed" };
  if (bingoTotalLines(state) < lines) return { error: "milestone_locked" };
  return {
    reward: milestone.reward,
    state: {
      ...state,
      claimedMilestones: [...state.claimedMilestones, lines].sort((a, b) => a - b),
    },
  };
}

/** 지금 한 번에 교환할 수 있는 횟수. 남은 한도와 가진 트리 장식 중 작은 쪽이다. */
export function maxBingoShopQuantity(
  item: { cost: number; limit: number | null; purchased: number },
  coins: number,
): number {
  return maxShopQuantity(
    coins / item.cost,
    item.limit === null ? Infinity : item.limit - item.purchased,
  );
}

/** 같은 보상을 여러 번 받을 때의 합. 칭호는 한 번만 받는다. */
function multiplyReward(reward: BingoReward, quantity: number): BingoReward {
  return reward.kind === "title" ? reward : { ...reward, count: reward.count * quantity };
}

/** 수량만큼 교환한다. 한도나 잔액이 모자라면 일부만 사지 않고 거절한다. */
export function buyBingoShopItem(
  state: ChristmasBingoState,
  itemId: string,
  quantity = 1,
):
  | { state: ChristmasBingoState; item: BingoShopItem; quantity: number; reward: BingoReward }
  | { error: "unknown_item" | "limit_reached" | "not_enough_coins" } {
  const item = SHOP_ITEM_BY_ID.get(itemId);
  if (!item) return { error: "unknown_item" };
  const purchased = state.purchases[item.id] ?? 0;
  if (item.limit !== null && purchased + quantity > item.limit) return { error: "limit_reached" };
  const cost = item.cost * quantity;
  if (state.coins < cost) return { error: "not_enough_coins" };
  return {
    item,
    quantity,
    reward: multiplyReward(item.reward, quantity),
    state: {
      ...state,
      coins: state.coins - cost,
      purchases: { ...state.purchases, [item.id]: purchased + quantity },
    },
  };
}

function claimableLineCount(board: BingoBoardState): number {
  return completeLineIndexes(board).filter((index) => !board.linesClaimed.includes(index)).length;
}

/** 받을 것이 있는 버튼의 수(판마다 줄 보상과 판 완성 보상, 누적 빙고 보상 단계). 알림 표시에 쓴다. */
export function bingoPendingCount(state: ChristmasBingoState): number {
  const totalLines = bingoTotalLines(state);
  const milestones = BINGO_MILESTONES.filter(
    (m) => totalLines >= m.lines && !state.claimedMilestones.includes(m.lines),
  ).length;
  return BINGO_BOARD_IDS.reduce((sum, id) => {
    const board = state.boards[id];
    return (
      sum +
      (claimableLineCount(board) > 0 ? 1 : 0) +
      (bingoBoardComplete(board) && !board.boardClaimed ? 1 : 0)
    );
  }, milestones);
}

// ── 화면 값 ───────────────────────────────────────────────────────────────

export type BingoCellView = {
  index: number;
  taskId: BingoCellId;
  label: string;
  task: string;
  unit: string;
  /** 목표를 넘지 않게 자른 진행도. */
  progress: number;
  goal: number;
  done: boolean;
  /** 이 칸만 채우면 완성되는 줄이 있다. */
  oneLeft: boolean;
  go: { label: string; href: string } | null;
};

export type BingoBoardView = {
  id: BingoBoardId;
  name: string;
  /** 판이 열렸는지(새해 판은 12월 25일부터). */
  open: boolean;
  /** 지금 과제를 세는 판인지. */
  active: boolean;
  cells: BingoCellView[];
  doneCount: number;
  /** 완성한 줄(칸 번호 다섯 개씩). */
  completeLines: number[][];
  claimableLines: number;
  complete: boolean;
  boardClaimed: boolean;
  boardClaimable: boolean;
};

/** API가 화면에 돌려주는 빙고 상태. */
export type ChristmasBingoView = {
  ok: true;
  phase: BingoPhase;
  activeBoard: BingoBoardId | null;
  serverNow: number;
  newyearStartsAt: number;
  tasksEndAt: number;
  shopEndsAt: number;
  coins: number;
  /** 두 판에서 완성한 줄의 합. */
  totalLines: number;
  boards: BingoBoardView[];
  milestones: { lines: number; label: string; claimed: boolean; claimable: boolean }[];
  /** limit이 null이면 한도가 없는 품목이다. */
  shop: { id: string; name: string; cost: number; limit: number | null; purchased: number }[];
  /** 받을 것이 있는 버튼의 수. */
  pending: number;
};

function boardView(
  state: ChristmasBingoState,
  id: BingoBoardId,
  nowMs: number,
): BingoBoardView {
  const board = state.boards[id];
  const done = new Set(board.done);
  const oneLeft = new Set(
    BINGO_LINES.flatMap((line) => {
      const missing = line.filter((cell) => !done.has(cell));
      return missing.length === 1 ? missing : [];
    }),
  );
  const cells = BINGO_BOARDS[id].map((cell, index): BingoCellView => {
    const isDone = done.has(index);
    if (cell === "free") {
      return {
        index,
        taskId: "free",
        label: "무료 칸",
        task: "접속하면 끝나는 무료 칸",
        unit: "회",
        progress: isDone ? 1 : 0,
        goal: 1,
        done: isDone,
        oneLeft: !isDone && oneLeft.has(index),
        go: null,
      };
    }
    const task: BingoTask = BINGO_TASKS[cell];
    return {
      index,
      taskId: cell,
      label: task.label,
      task: task.task,
      unit: task.unit,
      progress: isDone ? task.goal : Math.min(task.goal, board.progress[task.metric]),
      goal: task.goal,
      done: isDone,
      oneLeft: !isDone && oneLeft.has(index),
      go: task.go,
    };
  });
  const complete = bingoBoardComplete(board);
  return {
    id,
    name: BINGO_BOARD_NAMES[id],
    open: id === "christmas" || nowMs >= BINGO_NEWYEAR_STARTS_AT,
    active: activeBingoBoard(nowMs) === id,
    cells,
    doneCount: board.done.length,
    completeLines: completeLineIndexes(board).map((index) => [...BINGO_LINES[index]!]),
    claimableLines: claimableLineCount(board),
    complete,
    boardClaimed: board.boardClaimed,
    boardClaimable: complete && !board.boardClaimed,
  };
}

export function buildBingoView(state: ChristmasBingoState, nowMs: number): ChristmasBingoView {
  const totalLines = bingoTotalLines(state);
  return {
    ok: true,
    phase: bingoPhase(nowMs),
    activeBoard: activeBingoBoard(nowMs),
    serverNow: nowMs,
    newyearStartsAt: BINGO_NEWYEAR_STARTS_AT,
    tasksEndAt: BINGO_TASKS_END_AT,
    shopEndsAt: BINGO_SHOP_ENDS_AT,
    coins: state.coins,
    totalLines,
    boards: BINGO_BOARD_IDS.map((id) => boardView(state, id, nowMs)),
    milestones: BINGO_MILESTONES.map((milestone) => {
      const claimed = state.claimedMilestones.includes(milestone.lines);
      return {
        lines: milestone.lines,
        label: milestone.label,
        claimed,
        claimable: !claimed && totalLines >= milestone.lines,
      };
    }),
    shop: BINGO_SHOP_ITEMS.map((item) => ({
      id: item.id,
      name: item.name,
      cost: item.cost,
      limit: item.limit,
      purchased: state.purchases[item.id] ?? 0,
    })),
    pending: bingoPendingCount(state),
  };
}
