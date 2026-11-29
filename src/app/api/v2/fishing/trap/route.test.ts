import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FISHING_CODEX_KEY } from "@/adventure/v2/fishingCodex";
import { FISHING_PROGRESS_KEY } from "@/adventure/v2/fishingProgression";
import { FISHING_STOCK_KEY } from "@/adventure/v2/fishingStock";
import {
  FISHING_TRAP_DURATION_MS,
  FISHING_TRAP_KEY,
  FISHING_TRAP_MS_PER_FISH,
} from "@/adventure/v2/fishingTrap";
import { FISHING_WALLET_KEY } from "@/lib/server/fishing/coins";

const mocks = vi.hoisted(() => ({
  economy: vi.fn(),
  mastery: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "angler-1"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(),
  lockSaveForUpdate: vi.fn(),
  lockSavesForUpdate: vi.fn(),
  upsertSave: vi.fn(),
  upsertSaves: vi.fn(),
}));
vi.mock("@/lib/server/economyLog", () => ({
  recordEconomyEventSoon: mocks.economy,
}));
vi.mock("@/lib/server/codexMasteryGameplay", () => ({
  recordCodexMasteryGameplayBatch: mocks.mastery,
}));

import { ensureUser } from "@/lib/server/ensureUser";
import {
  lockSaveForUpdate,
  lockSavesForUpdate,
  readSave,
  upsertSave,
  upsertSaves,
} from "@/lib/server/savesKv";
import { GET, POST } from "./route";

const NOW = new Date("2026-11-29T12:00:00+09:00").getTime();
const saves = new Map<string, unknown>();

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/v2/fishing/trap", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function placeTrapAgo(ms: number, spotId = "village_pier") {
  saves.set(FISHING_TRAP_KEY, { trap: { spotId, placedAt: NOW - ms } });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  saves.clear();
  const read = async (_tx: unknown, _userId: string, key: string, fallback: unknown) =>
    saves.get(key) ?? fallback;
  vi.mocked(readSave).mockImplementation(read);
  vi.mocked(lockSaveForUpdate).mockImplementation(read);
  vi.mocked(lockSavesForUpdate).mockImplementation(async (_tx, _userId, fallbacks) =>
    Object.fromEntries(
      Object.entries(fallbacks).map(([key, fallback]) => [key, saves.get(key) ?? fallback]),
    ) as typeof fallbacks,
  );
  vi.mocked(upsertSave).mockImplementation(async (_tx, _userId, key, value) => {
    saves.set(key, value);
  });
  vi.mocked(upsertSaves).mockImplementation(async (_tx, _userId, entries) => {
    for (const [key, value] of Object.entries(entries)) saves.set(key, value);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("통발 상태", () => {
  it("통발이 없으면 null을 준다", async () => {
    const json = await (await GET()).json();
    expect(json).toEqual({ ok: true, serverNow: NOW, trap: null });
  });

  it("놓인 통발의 담긴 수와 가득 차는 시각을 준다", async () => {
    placeTrapAgo(40 * FISHING_TRAP_MS_PER_FISH, "mist_lake");
    const json = await (await GET()).json();
    expect(json.trap).toEqual({
      spotId: "mist_lake",
      spotName: "안개 호수",
      placedAt: NOW - 40 * FISHING_TRAP_MS_PER_FISH,
      fullAt: NOW - 40 * FISHING_TRAP_MS_PER_FISH + FISHING_TRAP_DURATION_MS,
      caught: 40,
      capacity: 90,
    });
  });

  it("로그인하지 않았으면 401이다", async () => {
    vi.mocked(ensureUser).mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(401);
    vi.mocked(ensureUser).mockResolvedValueOnce(null);
    expect((await post({ action: "place", spotId: "village_pier" })).status).toBe(401);
  });
});

describe("통발 놓기", () => {
  it("고른 낚시터에 지금 시각으로 놓는다", async () => {
    const response = await post({ action: "place", spotId: "rocky_coast" });
    expect(response.status).toBe(200);
    expect((await response.json()).trap).toMatchObject({
      spotId: "rocky_coast",
      placedAt: NOW,
      caught: 0,
    });
    expect(saves.get(FISHING_TRAP_KEY)).toEqual({
      trap: { spotId: "rocky_coast", placedAt: NOW },
    });
  });

  it("이미 놓여 있으면 거부한다", async () => {
    placeTrapAgo(1_000);
    const response = await post({ action: "place", spotId: "rocky_coast" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("already_placed");
    expect(saves.get(FISHING_TRAP_KEY)).toEqual({
      trap: { spotId: "village_pier", placedAt: NOW - 1_000 },
    });
  });

  it("모르는 낚시터는 거부한다", async () => {
    const response = await post({ action: "place", spotId: "nowhere" });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("bad_spot");
  });

  it("모르는 동작은 거부한다", async () => {
    expect((await post({ action: "dance" })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
  });
});

describe("통발 걷기", () => {
  it("통발이 없으면 거부한다", async () => {
    const response = await post({ action: "collect" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("no_trap");
  });

  it("아직 한 마리도 없어도 걷을 수 있고, 받는 것 없이 통발만 사라진다", async () => {
    // Break caught: 잘못 놓은 통발을 첫 물고기가 담길 때까지(5분 20초) 치울 수 없고 손낚시도 막힌다.
    placeTrapAgo(FISHING_TRAP_MS_PER_FISH - 1);
    const response = await post({ action: "collect" });
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ ok: true, serverNow: NOW, trap: null, result: null });
    expect(saves.get(FISHING_TRAP_KEY)).toEqual({ trap: null });
    // 어획물·진행도·어보·지갑은 건드리지 않고 기록도 남기지 않는다.
    expect(upsertSaves).not.toHaveBeenCalled();
    expect(saves.has(FISHING_WALLET_KEY)).toBe(false);
    expect(mocks.economy).not.toHaveBeenCalled();
    expect(mocks.mastery).not.toHaveBeenCalled();
  });

  it("중간에 걷으면 담긴 만큼 받고 통발이 사라진다", async () => {
    placeTrapAgo(40 * FISHING_TRAP_MS_PER_FISH + 5_000);
    const response = await post({ action: "collect" });
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.trap).toBeNull();
    expect(json.result).toMatchObject({
      spotId: "village_pier",
      spotName: "마을 선착장",
      fishCount: 40,
      coinsGained: 80,
      coinsLostToCap: 0,
    });
    expect(json.result.species.reduce((sum: number, row: { count: number }) => sum + row.count, 0)).toBe(40);
    expect(json.result.species[0]).toHaveProperty("name");
    // 새 계정이라 통발 경험치로 레벨이 올라 레벨 보상이 같이 들어온다. 하루 한도에는 세지 않는다.
    expect(json.result.levelRewardCoins).toBeGreaterThan(0);
    expect(json.coins).toBe(80 + json.result.levelRewardCoins);
    expect(json.dailyCatchCoins).toEqual({ earned: 80, cap: 3_000 });
    expect(saves.get(FISHING_TRAP_KEY)).toEqual({ trap: null });
    expect(saves.get(FISHING_WALLET_KEY)).toMatchObject({ coins: json.coins });
    expect(saves.has(FISHING_PROGRESS_KEY)).toBe(true);
    expect(saves.has(FISHING_CODEX_KEY)).toBe(true);
  });

  it("가득 찬 통발은 90마리를 주고 통발이 사라진다", async () => {
    placeTrapAgo(FISHING_TRAP_DURATION_MS * 2, "reed_wetlands");
    const json = await (await post({ action: "collect" })).json();
    expect(json.result.fishCount).toBe(90);
    expect(json.trap).toBeNull();
    expect(saves.get(FISHING_TRAP_KEY)).toEqual({ trap: null });
  });

  it("걷으면서 다시 놓는 요청은 더 받지 않고 걷기만 한다", async () => {
    // Break caught: 배포 전에 열어 둔 화면이 보낸 다시 놓기 요청으로 통발이 몰래 다시 놓인다.
    placeTrapAgo(3 * FISHING_TRAP_MS_PER_FISH, "reed_wetlands");
    const json = await (await post({ action: "collect", replace: true })).json();
    expect(json.result.fishCount).toBe(3);
    expect(json.trap).toBeNull();
    expect(saves.get(FISHING_TRAP_KEY)).toEqual({ trap: null });
  });

  it("코인 한도에 닿은 날은 남은 만큼만 준다", async () => {
    placeTrapAgo(FISHING_TRAP_DURATION_MS);
    saves.set(FISHING_WALLET_KEY, {
      coins: 500,
      catchDay: { date: "2026-11-29", earned: 2_990 },
    });
    const json = await (await post({ action: "collect" })).json();
    expect(json.result.coinsGained).toBe(10);
    expect(json.result.coinsLostToCap).toBe(170);
    expect(json.dailyCatchCoins).toEqual({ earned: 3_000, cap: 3_000 });
  });

  it("어획물이 나오면 재고에 더한다", async () => {
    vi.mocked(Math.random).mockReturnValue(0.01);
    placeTrapAgo(3 * FISHING_TRAP_MS_PER_FISH);
    const json = await (await post({ action: "collect" })).json();
    const total = json.result.catchItems.reduce(
      (sum: number, row: { quantity: number }) => sum + row.quantity,
      0,
    );
    expect(total).toBe(3);
    const stock = saves.get(FISHING_STOCK_KEY) as { items: Record<string, number> };
    expect(Object.values(stock.items).reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("걷은 마릿수와 코인을 경제 기록에 남기고 어보 숙련에 어종별로 올린다", async () => {
    placeTrapAgo(10 * FISHING_TRAP_MS_PER_FISH);
    await post({ action: "collect" });
    expect(mocks.economy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "angler-1",
        eventType: "life.fishing.trap",
        itemId: "village_pier",
        quantity: 10,
      }),
    );
    expect(mocks.economy).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "currency.fishing.trap",
        itemKind: "fishing_coin",
        quantity: 20,
      }),
    );
    const events = mocks.mastery.mock.calls[0]?.[2] as unknown as Array<{
      amount: number;
      source: string;
    }>;
    expect(events.reduce((sum, event) => sum + event.amount, 0)).toBe(10);
    expect(events.every((event) => event.source === "fishing.catch")).toBe(true);
  });
});
