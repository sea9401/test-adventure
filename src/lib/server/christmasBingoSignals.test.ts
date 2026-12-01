import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ store: new Map<string, unknown>() }));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(async (_tx, _uid, key: string, fallback: unknown) =>
    mocks.store.has(key) ? structuredClone(mocks.store.get(key)) : fallback,
  ),
  readSavesByName: vi.fn(
    async (_tx, _uid, keyByName: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(keyByName).map(([name, key]) => [
          name,
          mocks.store.has(key) ? structuredClone(mocks.store.get(key)) : {},
        ]),
      ),
  ),
}));

import { FISH_IDS } from "@/adventure/data/v2/fish";
import { ARENA_HISTORY_KEY } from "@/lib/storage-keys";
import {
  BINGO_EVENT_SETTLE_MS,
  readBingoSignals,
  type BingoSignalQueries,
} from "./christmasBingoSignals";

const NOW = new Date("2026-12-02T12:00:00+09:00");
const STARTED_AT = Date.parse("2026-11-30T12:00:00+09:00");
const ALL = { totals: true, market: true, events: true, arena: true };

function queries(over: Partial<BingoSignalQueries> = {}): BingoSignalQueries {
  return {
    latestEventId: vi.fn(async () => 5000),
    marketCounts: vi.fn(async () => ({ marketList: 3, marketBid: 2, marketSold: 1, marketBought: 4 })),
    eventRows: vi.fn(async () => ({ rows: [], cursor: 0 })),
    ...over,
  };
}

afterEach(() => mocks.store.clear());

describe("빙고 집계 값 읽기", () => {
  it("다른 콘텐츠의 세이브에서 누적 값을 읽는다", async () => {
    mocks.store.set("adventure-log.v2", {
      monsters: { slime: { kills: 40 }, wolf: { kills: 9 } },
      battleLosses: 1,
      enhanceAttempts: 7,
    });
    mocks.store.set("fishing-codex.v1", {
      fish: {
        [FISH_IDS[0]!]: { caughtEver: true, totalCaught: 12 },
        [FISH_IDS[1]!]: { caughtEver: true, totalCaught: 30 },
      },
    });
    mocks.store.set("cooking.v2", { stats: { dishesCooked: 21 } });
    mocks.store.set("life-workshop.v1", { crafting: { totalCrafts: 8 } });
    mocks.store.set("life-requests.v1", { stats: { totalDeliveries: 5 } });

    const signals = await readBingoSignals(
      "u",
      NOW,
      { startedAt: STARTED_AT, eventCursor: 100, need: { ...ALL, market: false, events: false, arena: false } },
      queries(),
    );

    expect(signals.totals).toMatchObject({
      battles: 50,
      enhance: 7,
      fish: 42,
      cooking: 21,
      craft: 8,
      lifeRequests: 5,
      farm: 0,
      woodcutting: 0,
      mining: 0,
    });
    expect(signals.market).toBeUndefined();
    expect(signals.events).toBeUndefined();
    expect(signals.arena).toBeUndefined();
  });

  it("판을 시작할 때는 누적 값과 가장 큰 기록 번호만 읽는다", async () => {
    const q = queries();
    const signals = await readBingoSignals(
      "u",
      NOW,
      { startedAt: 0, eventCursor: 0, need: ALL },
      q,
    );
    expect(signals.totals).toBeDefined();
    expect(signals.startEventCursor).toBe(5000);
    expect(q.marketCounts).not.toHaveBeenCalled();
    expect(q.eventRows).not.toHaveBeenCalled();
    expect(signals.arena).toBeUndefined();
  });

  it("거래소 행은 판을 시작한 시각 뒤로, 기록은 마지막으로 본 번호 뒤로 센다", async () => {
    const q = queries({
      eventRows: vi.fn(async () => ({
        cursor: 240,
        rows: [{ id: 210, kind: "tower" as const, dayKey: "2026-12-01" }],
      })),
    });
    const signals = await readBingoSignals(
      "u",
      NOW,
      { startedAt: STARTED_AT, eventCursor: 200, need: ALL },
      q,
    );
    expect(q.marketCounts).toHaveBeenCalledWith("u", new Date(STARTED_AT));
    // 기록은 조금 늦게 적히므로 방금 것은 다음 집계로 미룬다.
    expect(q.eventRows).toHaveBeenCalledWith(
      "u",
      200,
      new Date(NOW.getTime() - BINGO_EVENT_SETTLE_MS),
    );
    expect(signals.market).toEqual({ marketList: 3, marketBid: 2, marketSold: 1, marketBought: 4 });
    expect(signals.events).toEqual({
      cursor: 240,
      rows: [{ id: 210, kind: "tower", dayKey: "2026-12-01" }],
    });
    expect(signals.startEventCursor).toBeUndefined();
    expect(q.latestEventId).not.toHaveBeenCalled();
  });

  it("아레나는 내가 도전한 판만 돌려준다", async () => {
    const entry = (role: string, outcome: string, at: string) => ({
      id: at,
      at,
      role,
      outcome,
      opponent: { name: "상대", level: 1 },
      replay: { log: [], replayId: "r" },
    });
    mocks.store.set(ARENA_HISTORY_KEY, [
      entry("attacker", "win", "2026-12-02T01:00:00.000Z"),
      entry("defender", "win", "2026-12-02T00:30:00.000Z"),
      entry("attacker", "loss", "2026-12-02T00:00:00.000Z"),
    ]);
    const signals = await readBingoSignals(
      "u",
      NOW,
      { startedAt: STARTED_AT, eventCursor: 0, need: { ...ALL, totals: false, market: false, events: false } },
      queries(),
    );
    expect(signals.arena).toEqual([
      { at: Date.parse("2026-12-02T01:00:00.000Z"), win: true },
      { at: Date.parse("2026-12-02T00:00:00.000Z"), win: false },
    ]);
    expect(signals.totals).toBeUndefined();
  });
});
