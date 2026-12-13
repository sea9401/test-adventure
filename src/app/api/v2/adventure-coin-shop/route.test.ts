import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADVENTURE_COIN_SHOP_SAVE_KEY,
  type AdventureCoinShopState,
} from "@/adventure/data/v2/adventureCoinShop";

const mocks = vi.hoisted(() => ({
  balance: vi.fn(),
  spend: vi.fn(),
  grant: vi.fn(),
  earn: vi.fn(),
  pass: vi.fn(),
  economy: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u1"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/adventureCoinAccount", () => ({
  getAdventureCoinBalance: mocks.balance,
  spendAdventureCoins: mocks.spend,
}));
vi.mock("@/lib/server/adventureRewardGrants", () => ({
  grantAdventureRewardsInTx: mocks.grant,
}));
vi.mock("@/lib/server/adventureCoinWeekly", () => ({
  syncAndReadWeeklyCoinEarn: mocks.earn,
}));
vi.mock("@/lib/server/seasonPass", () => ({
  syncSeasonPass: mocks.pass,
}));
vi.mock("@/lib/server/economyLog", () => ({
  recordEconomyEventSoon: mocks.economy,
}));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(),
  readSave: vi.fn(),
  upsertSave: vi.fn(),
}));

import { ensureUser } from "@/lib/server/ensureUser";
import { lockSaveForUpdate, readSave, upsertSave } from "@/lib/server/savesKv";
import { GET, POST } from "./route";

const saves = new Map<string, unknown>();
const spent = new Set<string>();
let coins = 0;

const DAY = "2027-01-05";
const RANDOM = [
  "mat:v2_unexplored_boss_core",
  "mat:v2_boss_summon_scroll",
  "mat:v2_unexplored_iron_legion_material",
];

function shopState(patch: Partial<AdventureCoinShopState> = {}): AdventureCoinShopState {
  return {
    day: DAY,
    refreshes: 0,
    bought: {},
    random: RANDOM,
    owned: {},
    requests: [],
    ...patch,
  };
}

function stored(): AdventureCoinShopState {
  return saves.get(ADVENTURE_COIN_SHOP_SAVE_KEY) as AdventureCoinShopState;
}

function post(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/v2/adventure-coin-shop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const buy = (goodId: string, requestId: string, displayKey = `${DAY}:0`) =>
  post({ action: "buy", goodId, requestId, displayKey });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-05T12:00:00+09:00"));
  vi.clearAllMocks();
  saves.clear();
  spent.clear();
  coins = 3450;
  saves.set(ADVENTURE_COIN_SHOP_SAVE_KEY, shopState());
  vi.mocked(ensureUser).mockResolvedValue("u1");
  vi.mocked(lockSaveForUpdate).mockImplementation(
    async (_tx, _userId, key, fallback) => (saves.get(key) ?? fallback) as never,
  );
  vi.mocked(readSave).mockImplementation(
    async (_tx, _userId, key, fallback) => (saves.get(key) ?? fallback) as never,
  );
  vi.mocked(upsertSave).mockImplementation(async (_tx, _userId, key, value) => {
    saves.set(key, value);
  });
  mocks.balance.mockImplementation(async () => coins);
  mocks.spend.mockImplementation(
    async (_tx, input: { coins: number; eventKey: string }) => {
      if (spent.has(input.eventKey)) {
        return { ok: true, balance: coins, duplicate: true };
      }
      if (coins < input.coins) {
        return { ok: false, error: "insufficient_coins", balance: coins };
      }
      spent.add(input.eventKey);
      coins -= input.coins;
      return { ok: true, balance: coins, duplicate: false };
    },
  );
  mocks.grant.mockResolvedValue(undefined);
  mocks.earn.mockResolvedValue({ weekId: "2027-01-04", earnedThisWeek: 550, rows: [] });
  mocks.pass.mockResolvedValue({
    seasons: [
      {
        seasonId: "s1",
        xp: 1260,
        premium: false,
        newbie: false,
        claimed: { basic: 10, premium: 0, newbie: 0 },
        credited: {},
      },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("주화 상점 조회", () => {
  it("로그인하지 않으면 401", async () => {
    vi.mocked(ensureUser).mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
  });

  it("보유 주화, 진열, 이번 주 수입을 돌려준다", async () => {
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      coins: 3450,
      displayKey: `${DAY}:0`,
      refreshCost: 0,
      earn: { earnedThisWeek: 550 },
    });
    // 고정 11종 + 시즌 1 칭호
    expect(body.fixed).toHaveLength(12);
    expect(body.fixed.at(-1)).toMatchObject({ id: "title:s1", price: 1000 });
    expect(body.random.map((good: { id: string }) => good.id)).toEqual(RANDOM);
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("시즌 패스 단계와 다음 단계까지 남은 경험치를 싣는다", async () => {
    const body = await (await GET()).json();

    expect(mocks.pass).toHaveBeenCalledWith("u1", Date.now());
    expect(body.pass).toEqual({ level: 12, xpToNext: 40, claimable: 2 });
  });

  it("시즌 패스를 읽지 못해도 상점은 연다", async () => {
    mocks.pass.mockRejectedValue(new Error("boom"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await GET();

    expect(res.status).toBe(200);
    expect((await res.json()).pass).toBeNull();
    error.mockRestore();
  });

  it("시즌이 시작되지 않은 계정은 패스 요약이 없다", async () => {
    mocks.pass.mockResolvedValue({ seasons: [] });

    expect((await (await GET()).json()).pass).toBeNull();
  });

  it("날짜가 바뀌었으면 진열을 새로 채워 저장한다", async () => {
    saves.set(
      ADVENTURE_COIN_SHOP_SAVE_KEY,
      shopState({ day: "2027-01-04", refreshes: 3, bought: { scroll: 2 }, owned: { "title:s1": 1 } }),
    );

    const body = await (await GET()).json();

    expect(body.displayKey).toBe(`${DAY}:0`);
    expect(body.fixed.find((good: { id: string }) => good.id === "scroll").left).toBe(2);
    expect(stored()).toMatchObject({ day: DAY, refreshes: 0, bought: {}, owned: { "title:s1": 1 } });
  });

  it("저장이 없는 계정도 진열을 만든다", async () => {
    saves.clear();

    const body = await (await GET()).json();

    expect(body.random).toHaveLength(3);
    expect(stored().day).toBe(DAY);
  });

  it("시즌 전에는 칭호 칸이 없다", async () => {
    vi.setSystemTime(new Date("2026-12-13T12:00:00+09:00"));
    saves.set(ADVENTURE_COIN_SHOP_SAVE_KEY, shopState({ day: "2026-12-20" }));

    const body = await (await GET()).json();

    expect(body.fixed).toHaveLength(11);
  });
});

describe("구매", () => {
  it("마법부여서를 사면 200주화를 쓰고 보상을 지급한다", async () => {
    const res = await buy("scroll", "req-00000001");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      coins: 3250,
      granted: { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
    });
    expect(body.fixed.find((good: { id: string }) => good.id === "scroll").left).toBe(1);
    expect(mocks.spend).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "u1",
        coins: 200,
        eventKey: "shop:req-00000001",
        kind: "shop_purchase",
        sourceId: "scroll",
      }),
    );
    expect(mocks.grant).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      [{ kind: "cash_item", itemId: "enchant_scroll", count: 1 }],
      Date.now(),
    );
    expect(stored()).toMatchObject({ bought: { scroll: 1 }, requests: ["req-00000001"] });
    expect(mocks.economy).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", eventType: "shop.adventure_coin.buy", itemId: "scroll" }),
    );
  });

  it("회복약 10개는 귀속 회복약으로 준다", async () => {
    const body = await (await buy("potion10", "req-00000002")).json();

    expect(body.coins).toBe(2950);
    expect(mocks.grant.mock.calls[0][2]).toEqual([{ kind: "bound_stamina_potion", count: 10 }]);
  });

  it("오늘의 상품은 일반 재료로 준다", async () => {
    const body = await (await buy("mat:v2_unexplored_boss_core", "req-00000003")).json();

    expect(body.coins).toBe(3350);
    expect(mocks.grant.mock.calls[0][2]).toEqual([
      { kind: "material", materialId: "v2_unexplored_boss_core", count: 10 },
    ]);
  });

  it("보고 있던 진열이 바뀌었으면 주화를 쓰지 않고 새 진열을 돌려준다", async () => {
    const res = await buy("scroll", "req-00000004", "2027-01-04:2");
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toMatchObject({ ok: false, error: "display_changed", displayKey: `${DAY}:0` });
    expect(body.fixed).toHaveLength(12);
    expect(mocks.spend).not.toHaveBeenCalled();
    expect(mocks.grant).not.toHaveBeenCalled();
  });

  it("같은 요청이 다시 오면 한 번만 처리한다(새로고침 뒤에도)", async () => {
    await buy("scroll", "req-00000005");
    await post({ action: "refresh", requestId: "req-00000006", displayKey: `${DAY}:0` });

    const res = await buy("scroll", "req-00000005");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, duplicate: true, coins: 3250 });
    expect(mocks.grant).toHaveBeenCalledTimes(1);
    expect(stored().bought).toEqual({});
  });

  it("장부가 이미 처리한 요청이면 재고와 가방을 건드리지 않는다", async () => {
    spent.add("shop:req-00000007");

    const body = await (await buy("scroll", "req-00000007")).json();

    expect(body).toMatchObject({ ok: true, duplicate: true });
    expect(mocks.grant).not.toHaveBeenCalled();
    expect(stored().bought).toEqual({});
  });

  it("주화가 모자라면 재고를 줄이지 않는다", async () => {
    coins = 150;

    const res = await buy("scroll", "req-00000008");

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      ok: false,
      error: "insufficient_coins",
      coins: 150,
      requiredCoins: 200,
    });
    expect(stored().bought).toEqual({});
    expect(mocks.grant).not.toHaveBeenCalled();
  });

  it("다 팔린 상품은 살 수 없다", async () => {
    saves.set(ADVENTURE_COIN_SHOP_SAVE_KEY, shopState({ bought: { scroll: 2 } }));

    const res = await buy("scroll", "req-00000009");

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, error: "sold_out" });
    expect(mocks.spend).not.toHaveBeenCalled();
  });

  it("칭호는 한 번만 살 수 있다", async () => {
    const first = await (await buy("title:s1", "req-00000010")).json();
    expect(first.granted).toEqual({ kind: "title", titleId: "season_pass_1" });
    expect(first.coins).toBe(2450);

    const res = await buy("title:s1", "req-00000011");

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, error: "already_owned" });
    expect(stored().owned).toEqual({ "title:s1": 1 });
  });

  it("진열에 없는 상품과 모르는 상품은 거절한다", async () => {
    const hidden = await buy("mat:v2_unexplored_venom_colony_material", "req-00000012");
    expect(hidden.status).toBe(409);
    expect(await hidden.json()).toMatchObject({ error: "not_on_display" });

    const unknown = await buy("nope", "req-00000013");
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toMatchObject({ error: "unknown_good" });
    expect(mocks.spend).not.toHaveBeenCalled();
  });

  it("요청 형식이 틀리면 거절한다", async () => {
    expect((await post({ action: "buy", goodId: "scroll", displayKey: `${DAY}:0` })).status).toBe(400);
    expect((await buy("scroll", "short")).status).toBe(400);
    expect((await post({ action: "gift", requestId: "req-00000014", displayKey: `${DAY}:0` })).status).toBe(400);
    const res = await POST(
      new Request("http://localhost/api/v2/adventure-coin-shop", { method: "POST", body: "{" }),
    );
    expect(await res.json()).toMatchObject({ error: "invalid_json" });
  });
});

describe("새로고침", () => {
  const refresh = (requestId: string, displayKey: string) =>
    post({ action: "refresh", requestId, displayKey });

  it("첫 번째는 무료이고 재고를 다시 채운다", async () => {
    saves.set(ADVENTURE_COIN_SHOP_SAVE_KEY, shopState({ bought: { scroll: 2 } }));

    const body = await (await refresh("req-00000020", `${DAY}:0`)).json();

    expect(body).toMatchObject({ ok: true, coins: 3450, displayKey: `${DAY}:1`, refreshCost: 150 });
    expect(body.fixed.find((good: { id: string }) => good.id === "scroll").left).toBe(2);
    expect(mocks.spend).not.toHaveBeenCalled();
  });

  it("두 번째부터 150, 300, 600주화를 쓴다", async () => {
    await refresh("req-00000021", `${DAY}:0`);
    const second = await (await refresh("req-00000022", `${DAY}:1`)).json();
    const third = await (await refresh("req-00000023", `${DAY}:2`)).json();
    const fourth = await (await refresh("req-00000024", `${DAY}:3`)).json();
    const fifth = await (await refresh("req-00000025", `${DAY}:4`)).json();

    expect([second.coins, third.coins, fourth.coins, fifth.coins]).toEqual([3300, 3000, 2400, 1800]);
    expect(fifth.refreshCost).toBe(600);
    expect(mocks.spend).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventKey: "shop-refresh:req-00000022", kind: "shop_refresh", coins: 150 }),
    );
  });

  it("주화가 모자라면 새로고침하지 않는다", async () => {
    saves.set(ADVENTURE_COIN_SHOP_SAVE_KEY, shopState({ refreshes: 1, bought: { scroll: 2 } }));
    coins = 100;

    const res = await refresh("req-00000026", `${DAY}:1`);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "insufficient_coins", requiredCoins: 150 });
    expect(stored()).toMatchObject({ refreshes: 1, bought: { scroll: 2 } });
  });

  it("같은 새로고침 요청이 다시 오면 한 번만 처리한다", async () => {
    await refresh("req-00000027", `${DAY}:0`);

    const body = await (await refresh("req-00000027", `${DAY}:0`)).json();

    expect(body).toMatchObject({ ok: true, duplicate: true, displayKey: `${DAY}:1` });
    expect(stored().refreshes).toBe(1);
  });
});
