import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MUSEUN_COIN_WALLET_KEY } from "@/adventure/data/v2/museunCashItems";
import { GROWTH_LEAP_SAVE_KEY } from "@/adventure/data/v2/growthLeap";
import { STAMINA_POTIONS_KEY } from "@/adventure/v2/staminaPotions";
import {
  PROFILE_BADGE_STAND_ITEM_ID,
  PROFILE_BADGE_STAND_PRICE,
} from "@/adventure/profile/profileShowcase";

const coinMocks = vi.hoisted(() => ({
  getBalance: vi.fn(),
  spend: vi.fn(),
  pendingGifts: vi.fn(),
  adventureBalance: vi.fn(),
  adventureCredit: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) =>
      callback({}),
    ),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u-buyer"),
}));
vi.mock("@/lib/server/museunCoinShopAccess", () => ({
  canAccessMuseunCoinShop: vi.fn(async () => true),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/museunCoinAccount", () => ({
  getMuseunCoinBalance: coinMocks.getBalance,
  spendMuseunCoins: coinMocks.spend,
}));
vi.mock("@/lib/server/adventureCoinAccount", () => ({
  getAdventureCoinBalance: coinMocks.adventureBalance,
  creditAdventureCoins: coinMocks.adventureCredit,
}));
vi.mock("@/lib/server/museunShopGiftStore", () => ({
  findPendingShopGiftItemIds: coinMocks.pendingGifts,
}));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(),
  readSave: vi.fn(),
  upsertSave: vi.fn(async () => undefined),
}));

import {
  lockSaveForUpdate,
  readSave,
  upsertSave,
} from "@/lib/server/savesKv";
import { canAccessMuseunCoinShop } from "@/lib/server/museunCoinShopAccess";
import { GET, POST } from "./route";

const saves = new Map<string, unknown>();
let adventureCoins = 0;

function request(body: Record<string, unknown>) {
  return new Request("http://localhost/api/v2/museun-coin-shop", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-20T12:00:00+09:00"));
  vi.stubEnv("NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN", "true");
  vi.clearAllMocks();
  saves.clear();
  saves.set(MUSEUN_COIN_WALLET_KEY, { coins: 3_000 });
  saves.set("character.v2", { cashItems: { chroma_name_box: 2 } });
  saves.set(GROWTH_LEAP_SAVE_KEY, {});
  saves.set(STAMINA_POTIONS_KEY, { count: 0, boundCount: 0 });
  coinMocks.pendingGifts.mockResolvedValue([]);
  adventureCoins = 120;
  coinMocks.adventureBalance.mockImplementation(async () => adventureCoins);
  coinMocks.adventureCredit.mockImplementation(
    async (_tx, input: { coins: number }) => {
      adventureCoins += input.coins;
      return { balance: adventureCoins, duplicate: false };
    },
  );
  coinMocks.getBalance.mockImplementation(async () => {
    const raw = saves.get(MUSEUN_COIN_WALLET_KEY) as { coins?: number };
    const coins = raw?.coins ?? 0;
    return { coins, freeCoins: coins, paidCoins: 0 };
  });
  coinMocks.spend.mockImplementation(async (_tx, input: { coins: number }) => {
    const raw = saves.get(MUSEUN_COIN_WALLET_KEY) as { coins?: number };
    const coins = raw?.coins ?? 0;
    if (coins < input.coins) {
      return {
        ok: false as const,
        error: "insufficient_coins" as const,
        coins,
        spendableCoins: coins,
        requiredCoins: input.coins,
      };
    }
    const next = coins - input.coins;
    saves.set(MUSEUN_COIN_WALLET_KEY, { coins: next });
    return {
      ok: true as const,
      coins: next,
      freeCoins: next,
      paidCoins: 0,
      ledgerId: 1,
      duplicate: false as const,
    };
  });
  vi.mocked(readSave).mockImplementation(
    async (_db, _userId, key, fallback) => saves.get(key) ?? fallback,
  );
  vi.mocked(lockSaveForUpdate).mockImplementation(
    async (_tx, _userId, key, fallback) => saves.get(key) ?? fallback,
  );
  vi.mocked(upsertSave).mockImplementation(
    async (_tx, _userId, key, value) => {
      saves.set(key, value);
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("무슨 코인 상점 일괄 구매", () => {
  it("공개 플래그가 꺼지면 조회와 구매를 모두 숨긴다", async () => {
    vi.stubEnv("NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN", "false");
    vi.mocked(canAccessMuseunCoinShop).mockResolvedValue(false);

    expect((await GET()).status).toBe(404);
    expect((await POST(request({ itemId: "rename_permit" }))).status).toBe(404);
    expect(lockSaveForUpdate).not.toHaveBeenCalled();
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("공개 플래그가 꺼져도 허용된 심의 계정은 조회와 구매가 가능하다", async () => {
    vi.stubEnv("NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN", "false");
    vi.mocked(canAccessMuseunCoinShop).mockResolvedValue(true);

    expect((await GET()).status).toBe(200);
    expect((await POST(request({ itemId: "rename_permit" }))).status).toBe(200);
  });

  it("선택한 수량의 총액을 한 번에 차감하고 가방 수량을 늘린다", async () => {
    const response = await POST(
      request({ itemId: "chroma_name_box", quantity: 5 }),
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      itemId: "chroma_name_box",
      quantity: 5,
      totalPrice: 1_500,
      coins: 1_500,
      cashItems: { chroma_name_box: 7 },
    });
    expect(coinMocks.spend).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "u-buyer",
        coins: 1_500,
        kind: "shop_purchase",
        sourceId: "chroma_name_box",
      }),
    );
  });

  it("클라이언트 구매 ID를 코인 원장 멱등 키로 사용한다", async () => {
    const response = await POST(
      request({
        itemId: "rename_permit",
        quantity: 1,
        purchaseId: "purchase_12345678",
      }),
    );

    expect(response.status).toBe(200);
    expect(coinMocks.spend).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventKey: "shop:purchase_12345678" }),
    );
  });

  it("수량을 보내지 않은 기존 요청은 1개 구매로 처리한다", async () => {
    const response = await POST(request({ itemId: "rename_permit" }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ quantity: 1, totalPrice: 400, coins: 2_600 });
  });

  it("대표 배지 전시대를 구매하면 3칸 전시 기능을 영구 해금한다", async () => {
    const response = await POST(request({ itemId: PROFILE_BADGE_STAND_ITEM_ID }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      itemId: PROFILE_BADGE_STAND_ITEM_ID,
      quantity: 1,
      totalPrice: PROFILE_BADGE_STAND_PRICE,
      coins: 3_000 - PROFILE_BADGE_STAND_PRICE,
      delivery: "permanent",
      profileBadgeStandOwned: true,
    });
    expect(upsertSave).toHaveBeenCalledWith(
      expect.anything(),
      "u-buyer",
      "character.v2",
      expect.objectContaining({ profileBadgeStandOwned: true }),
    );
  });

  it("이미 보유한 전시대는 재구매할 수 없다", async () => {
    saves.set("character.v2", {
      profileBadgeStandOwned: true,
      cashItems: {},
    });

    const response = await POST(request({ itemId: PROFILE_BADGE_STAND_ITEM_ID }));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("already_owned");
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("영구 전시대는 여러 개를 한 번에 살 수 없다", async () => {
    const response = await POST(
      request({ itemId: PROFILE_BADGE_STAND_ITEM_ID, quantity: 2 }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("invalid_quantity");
    expect(lockSaveForUpdate).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, 100, "broken"])(
    "허용 범위를 벗어난 수량 %s은 저장 전에 거부한다",
    async (quantity) => {
      const response = await POST(
        request({ itemId: "chroma_name_box", quantity }),
      );

      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe("invalid_quantity");
      expect(lockSaveForUpdate).not.toHaveBeenCalled();
      expect(upsertSave).not.toHaveBeenCalled();
    },
  );

  it("여러 개의 총 결제액이 보유 코인을 넘으면 아무것도 저장하지 않는다", async () => {
    const response = await POST(
      request({ itemId: "adventure_support_30d", quantity: 5 }),
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toMatchObject({
      error: "insufficient_coins",
      coins: 3_000,
      requiredCoins: 3_500,
    });
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("월간 회복약 세트를 구매하면 귀속 회복약 20개와 남은 횟수를 함께 저장한다", async () => {
    const response = await POST(
      request({ itemId: "monthly_stamina_potion_bundle" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      itemId: "monthly_stamina_potion_bundle",
      totalPrice: 300,
      coins: 2_700,
      delivery: "bundle",
      monthlyStaminaBundle: { purchases: 1, remaining: 2, limit: 3 },
      staminaPotions: 20,
    });
    expect(saves.get(STAMINA_POTIONS_KEY)).toEqual({
      count: 20,
      boundCount: 20,
    });
    expect(saves.get(GROWTH_LEAP_SAVE_KEY)).toMatchObject({
      monthlyPeriod: "2026-08",
      monthlyPurchases: 1,
    });
  });

  it("월간 세트는 세 번째까지만 결제하고 네 번째 요청에는 코인을 차감하지 않는다", async () => {
    for (let index = 0; index < 3; index += 1) {
      expect(
        (await POST(request({ itemId: "monthly_stamina_potion_bundle" }))).status,
      ).toBe(200);
    }
    const before = saves.get(MUSEUN_COIN_WALLET_KEY);
    const fourth = await POST(
      request({ itemId: "monthly_stamina_potion_bundle" }),
    );

    expect(fourth.status).toBe(409);
    expect(await fourth.json()).toMatchObject({ error: "monthly_limit" });
    expect(saves.get(MUSEUN_COIN_WALLET_KEY)).toEqual(before);
    expect(saves.get(STAMINA_POTIONS_KEY)).toEqual({
      count: 60,
      boundCount: 60,
    });
  });

  it("성장 도약 패키지는 회복약 60개와 꾸미기 상자 두 종류를 지급하고 평생 재구매를 막는다", async () => {
    const first = await POST(request({ itemId: "growth_leap_package" }));

    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      itemId: "growth_leap_package",
      totalPrice: 800,
      coins: 2_200,
      delivery: "bundle",
      growthLeapPackage: { owned: true },
      cashItems: { chroma_name_box: 3, profile_border_box: 1 },
      staminaPotions: 60,
    });
    expect(saves.get(STAMINA_POTIONS_KEY)).toEqual({
      count: 60,
      boundCount: 60,
    });
    expect(saves.get(GROWTH_LEAP_SAVE_KEY)).toMatchObject({
      mission: { potionsGranted: 60 },
    });

    const second = await POST(request({ itemId: "growth_leap_package" }));
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ error: "already_owned" });
    expect(saves.get(MUSEUN_COIN_WALLET_KEY)).toEqual({ coins: 2_200 });
  });

  it("번들 상품은 구매 수량을 한 개로 고정한다", async () => {
    const response = await POST(
      request({ itemId: "growth_leap_package", quantity: 2 }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_quantity" });
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("상점 조회는 월간 남은 횟수와 성장 도약 보유 여부를 반환한다", async () => {
    saves.set(GROWTH_LEAP_SAVE_KEY, {
      monthlyPeriod: "2026-08",
      monthlyPurchases: 2,
      mission: {
        purchasedAt: Date.now(),
        progressUntil: Date.now() + 30 * 86_400_000,
        claimUntil: Date.now() + 37 * 86_400_000,
        staminaSpent: 0,
        claimedMilestoneIds: [],
      },
    });

    expect(await (await GET()).json()).toMatchObject({
      monthlyStaminaBundle: { purchases: 2, remaining: 1, limit: 3 },
      growthLeapPackage: { owned: true },
    });
  });
});

describe("미수령 선물이 있는 한 번짜리 상품", () => {
  it("성장 도약 선물이 우편함에 있으면 본인 구매를 막고 코인을 차감하지 않는다", async () => {
    coinMocks.pendingGifts.mockResolvedValue(["growth_leap_package"]);

    const response = await POST(request({ itemId: "growth_leap_package" }));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: "gift_pending" });
    expect(coinMocks.spend).not.toHaveBeenCalled();
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("전시대 선물이 우편함에 있으면 본인 구매를 막는다", async () => {
    coinMocks.pendingGifts.mockResolvedValue([PROFILE_BADGE_STAND_ITEM_ID]);

    const response = await POST(
      request({ itemId: PROFILE_BADGE_STAND_ITEM_ID }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: "gift_pending" });
    expect(coinMocks.spend).not.toHaveBeenCalled();
  });

  it("다른 상품 구매는 미수령 선물과 상관없이 된다", async () => {
    coinMocks.pendingGifts.mockResolvedValue([
      "growth_leap_package",
      PROFILE_BADGE_STAND_ITEM_ID,
    ]);

    expect(
      (await POST(request({ itemId: "monthly_stamina_potion_bundle" }))).status,
    ).toBe(200);
    expect((await POST(request({ itemId: "rename_permit" }))).status).toBe(200);
  });

  it("상점 조회가 미수령 선물이 있는 상품을 알려 준다", async () => {
    coinMocks.pendingGifts.mockResolvedValue(["growth_leap_package"]);

    const json = await (await GET()).json();

    expect(json.pendingGiftItemIds).toEqual(["growth_leap_package"]);
    expect(coinMocks.pendingGifts).toHaveBeenCalledWith(
      expect.anything(),
      "u-buyer",
    );
  });
});

describe("모험 주화 상품", () => {
  it("코인을 쓰고 같은 수의 모험 주화를 바로 넣는다", async () => {
    const response = await POST(
      request({ itemId: "adventure_coin_1000", purchaseId: "purchase-0001" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      itemId: "adventure_coin_1000",
      totalPrice: 1_000,
      coins: 2_000,
      adventureCoins: 1_120,
      delivery: "adventure_coin",
    });
    expect(coinMocks.spend).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ coins: 1_000, eventKey: "shop:purchase-0001" }),
    );
    expect(coinMocks.adventureCredit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "u-buyer",
        coins: 1_000,
        eventKey: "coin-purchase:purchase-0001",
        kind: "coin_purchase",
        sourceId: "adventure_coin_1000",
      }),
    );
    // 가방에는 아무것도 들어가지 않는다.
    expect(saves.get("character.v2")).toEqual({ cashItems: { chroma_name_box: 2 } });
  });

  it("네 가지 모두 1코인에 1주화다", async () => {
    saves.set(MUSEUN_COIN_WALLET_KEY, { coins: 20_000 });
    for (const [itemId, amount] of [
      ["adventure_coin_500", 500],
      ["adventure_coin_1000", 1_000],
      ["adventure_coin_3000", 3_000],
      ["adventure_coin_5000", 5_000],
    ] as const) {
      const before = adventureCoins;
      const json = await (await POST(request({ itemId }))).json();
      expect(json.totalPrice).toBe(amount);
      expect(adventureCoins - before).toBe(amount);
    }
  });

  it("한 번에 하나만 살 수 있다", async () => {
    const response = await POST(
      request({ itemId: "adventure_coin_500", quantity: 3 }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_quantity" });
    expect(coinMocks.spend).not.toHaveBeenCalled();
  });

  it("코인이 모자라면 주화를 넣지 않는다", async () => {
    saves.set(MUSEUN_COIN_WALLET_KEY, { coins: 400 });

    const response = await POST(request({ itemId: "adventure_coin_500" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "insufficient_coins" });
    expect(coinMocks.adventureCredit).not.toHaveBeenCalled();
  });

  it("같은 구매 요청이 다시 오면 주화를 다시 넣지 않는다", async () => {
    coinMocks.spend.mockResolvedValueOnce({
      ok: true as const,
      coins: 2_000,
      freeCoins: 2_000,
      paidCoins: 0,
      ledgerId: 1,
      duplicate: true as const,
    });

    const response = await POST(
      request({ itemId: "adventure_coin_1000", purchaseId: "purchase-0001" }),
    );

    expect(await response.json()).toMatchObject({
      ok: true,
      duplicate: true,
      adventureCoins: 120,
    });
    expect(coinMocks.adventureCredit).not.toHaveBeenCalled();
  });

  it("상점 조회가 보유 모험 주화를 알려 준다", async () => {
    expect(await (await GET()).json()).toMatchObject({ adventureCoins: 120 });
  });
});

describe("시즌 패스 프리미엄", () => {
  const SEASON_DAY = new Date("2027-01-10T12:00:00+09:00");
  const passSave = () =>
    saves.get("season-pass.v1") as {
      seasons: { seasonId: string; premium: boolean; newbie: boolean; xp: number }[];
    };

  it("시즌 중에 사면 이번 시즌의 프리미엄 줄이 열린다", async () => {
    vi.setSystemTime(SEASON_DAY);
    saves.set("season-pass.v1", {
      seasons: [
        {
          seasonId: "s1",
          xp: 700,
          premium: false,
          newbie: false,
          claimed: { basic: 7, premium: 0, newbie: 0 },
          credited: { daily: null, weekly: null },
        },
      ],
    });

    const response = await POST(request({ itemId: "season_pass_premium" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      itemId: "season_pass_premium",
      totalPrice: 2_500,
      coins: 500,
      delivery: "season_pass",
      seasonPass: { active: true, premium: true },
    });
    expect(passSave().seasons[0]).toMatchObject({ premium: true, xp: 700 });
  });

  it("패스를 아직 열어 보지 않은 계정은 시즌을 시작시키고 켠다", async () => {
    vi.setSystemTime(SEASON_DAY);
    saves.set("proficiency.v2", { jobHistory: ["warrior"] });

    const response = await POST(request({ itemId: "season_pass_premium" }));

    expect(response.status).toBe(200);
    expect(passSave().seasons).toEqual([
      expect.objectContaining({ seasonId: "s1", premium: true, newbie: true, xp: 0 }),
    ]);
  });

  it("이미 켠 시즌에는 다시 살 수 없고 코인을 쓰지 않는다", async () => {
    vi.setSystemTime(SEASON_DAY);
    await POST(request({ itemId: "season_pass_premium" }));
    saves.set(MUSEUN_COIN_WALLET_KEY, { coins: 3_000 });

    const response = await POST(request({ itemId: "season_pass_premium" }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "already_owned" });
    expect(saves.get(MUSEUN_COIN_WALLET_KEY)).toEqual({ coins: 3_000 });
  });

  it("첫 시즌 전에는 살 수 없다", async () => {
    const response = await POST(request({ itemId: "season_pass_premium" }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "no_season" });
    expect(coinMocks.spend).not.toHaveBeenCalled();
    expect(saves.has("season-pass.v1")).toBe(false);
  });

  it("코인이 모자라면 프리미엄을 켜지 않는다", async () => {
    vi.setSystemTime(SEASON_DAY);
    saves.set(MUSEUN_COIN_WALLET_KEY, { coins: 2_499 });

    const response = await POST(request({ itemId: "season_pass_premium" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "insufficient_coins",
      requiredCoins: 2_500,
    });
    expect(saves.has("season-pass.v1")).toBe(false);
  });

  it("한 번에 하나만 살 수 있다", async () => {
    vi.setSystemTime(SEASON_DAY);
    const response = await POST(
      request({ itemId: "season_pass_premium", quantity: 2 }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_quantity" });
  });

  it("상점 조회가 시즌이 열렸는지와 프리미엄 보유를 알려 준다", async () => {
    expect(await (await GET()).json()).toMatchObject({
      seasonPass: { active: false, premium: false },
      growthLeapClosed: false,
    });

    vi.setSystemTime(SEASON_DAY);
    await POST(request({ itemId: "season_pass_premium" }));

    expect(await (await GET()).json()).toMatchObject({
      seasonPass: { active: true, premium: true },
      growthLeapClosed: true,
    });
  });
});

describe("성장 도약 패키지 판매 종료", () => {
  it("2027년 1월 4일부터는 살 수 없고 코인을 쓰지 않는다", async () => {
    vi.setSystemTime(new Date("2027-01-04T00:00:00+09:00"));

    const response = await POST(request({ itemId: "growth_leap_package" }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "closed" });
    expect(coinMocks.spend).not.toHaveBeenCalled();
    expect(saves.get(GROWTH_LEAP_SAVE_KEY)).toEqual({});
  });

  it("2027년 1월 4일 직전까지는 지금처럼 산다", async () => {
    vi.setSystemTime(new Date("2027-01-03T23:59:00+09:00"));

    const response = await POST(request({ itemId: "growth_leap_package" }));

    expect(response.status).toBe(200);
  });

  it("첫 시즌이 열려 있어도 1월 4일 전에는 판매 중으로 알린다", async () => {
    vi.setSystemTime(new Date("2026-12-20T12:00:00+09:00"));

    expect(await (await GET()).json()).toMatchObject({
      seasonPass: { active: true },
      growthLeapClosed: false,
    });
    expect((await POST(request({ itemId: "growth_leap_package" }))).status).toBe(200);
  });

  it("월간 회복약 세트는 시즌이 시작한 뒤에도 그대로 판다", async () => {
    vi.setSystemTime(new Date("2027-01-10T12:00:00+09:00"));

    const response = await POST(request({ itemId: "monthly_stamina_potion_bundle" }));

    expect(response.status).toBe(200);
  });
});
