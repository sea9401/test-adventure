// 우편함 수령(POST /api/marketplace/inbox/claim) — 상점 선물(shop_gift)이 상품별로
// 올바르게 적용되는지 검증. inboxClaimSeasonReward.test.ts 와 같은 방식으로 @/db 를 흉내 낸다.

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  savesStore,
  inboxRows,
  saveSelectRows,
  lockTradeParticipantStatuses,
  TradeSuspendedError,
  tradeState,
} = vi.hoisted(() => {
  class TradeSuspendedError extends Error {}
  const tradeState = { restricted: false };
  return {
    TradeSuspendedError,
    tradeState,
    savesStore: new Map<string, unknown>(),
    inboxRows: [] as Record<string, unknown>[],
    saveSelectRows: [] as Record<string, unknown>[],
    lockTradeParticipantStatuses: vi.fn(async () =>
      new Map([
        [
          "u1",
          tradeState.restricted
            ? {
                source: "trade" as const,
                reason: "test",
                expiresAt: new Date("2099-01-01T00:00:00.000Z"),
                permanent: false,
              }
            : null,
        ],
      ]),
    ),
  };
});

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u1"),
}));
vi.mock("@/lib/server/checkSession", () => ({
  requireActiveDeviceSession: vi.fn(async () => null),
}));
vi.mock("@/lib/server/tradeSuspension", () => ({
  TradeSuspendedError,
  lockTradeParticipantStatuses,
  tradeSuspendedResponse: () =>
    Response.json({ ok: false, error: "trade_suspended" }, { status: 403 }),
}));
vi.mock("@/lib/server/savesKv", () => ({
  upsertSave: vi.fn(async (_tx: unknown, u: string, key: string, v: unknown) => {
    savesStore.set(`${u}::${key}`, v);
  }),
  lockSaveForUpdate: vi.fn(
    async (_tx: unknown, u: string, key: string, fallback: unknown) =>
      savesStore.get(`${u}::${key}`) ?? fallback,
  ),
}));
vi.mock("@/lib/server/museunCoinAccount", () => ({
  grantFreeMuseunCoins: vi.fn(),
}));
vi.mock("@/db", async () => {
  const { marketplaceInbox, savesKv } = await import("@/db/schema");
  const chain = (rows: unknown[]) => {
    const c: Record<string, unknown> = {
      where: () => c,
      for: () => c,
      then: (res: (v: unknown[]) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve(rows).then(res, rej),
    };
    return c;
  };
  const tx = {
    select: () => ({
      from: (tbl: unknown) =>
        chain(
          tbl === marketplaceInbox
            ? inboxRows
            : tbl === savesKv
              ? saveSelectRows
              : [],
        ),
    }),
    update: () => ({
      set: () => ({ where: async () => undefined }),
    }),
  };
  return {
    db: { transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(tx)) },
  };
});

import { POST } from "@/app/api/marketplace/inbox/claim/route";

function req(ids: number[]): Request {
  return new Request("http://t/api/marketplace/inbox/claim", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

function gift(id: number, itemId: string, quantity = 1) {
  return {
    id,
    kind: "shop_gift",
    payload: { item_id: itemId, quantity },
    fromUserId: "u-sender",
    fromName: "보내는이",
    claimedAt: null,
  };
}

/** 캐릭터 저장은 수령 요청이 tx.select 로도, lockSaveForUpdate 로도 읽는다. 둘을 같이 채운다. */
function setCharacter(value: Record<string, unknown>) {
  savesStore.set("u1::character.v2", value);
  saveSelectRows.length = 0;
  saveSelectRows.push({ value });
}

beforeEach(() => {
  savesStore.clear();
  inboxRows.length = 0;
  saveSelectRows.length = 0;
  tradeState.restricted = false;
  vi.clearAllMocks();
  setCharacter({ cashItems: { rename_permit: 1 } });
});

describe("inbox claim — 상점 선물", () => {
  it("가방 상품 선물은 수량만큼 가방에 들어간다", async () => {
    inboxRows.push(gift(1, "rename_permit", 3));

    const res = await POST(req([1]));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.claimed).toEqual([1]);
    expect(json.cashItemsAdded).toEqual([{ itemId: "rename_permit", count: 3 }]);
    expect(savesStore.get("u1::character.v2")).toMatchObject({
      cashItems: { rename_permit: 4 },
    });
  });

  it("회복약 세트 선물은 귀속 회복약 20개를 준다", async () => {
    inboxRows.push(gift(1, "monthly_stamina_potion_bundle"));

    const json = await (await POST(req([1]))).json();

    expect(json.claimed).toEqual([1]);
    expect(json.staminaPotionsAdded).toBe(20);
    expect(savesStore.get("u1::stamina-potions.v1")).toMatchObject({
      boundCount: 20,
    });
    // 이번 달 구매 횟수는 보낼 때 이미 올렸다 — 수령은 건드리지 않는다.
    expect(savesStore.has("u1::growth-leap.v1")).toBe(false);
  });

  it("성장 도약 선물은 수령한 시각부터 의뢰를 시작하고 구성품을 준다", async () => {
    inboxRows.push(gift(1, "growth_leap_package"));
    const before = Date.now();

    const json = await (await POST(req([1]))).json();

    expect(json.claimed).toEqual([1]);
    expect(json.growthLeapActivated).toBe(true);
    expect(json.badgeStandGranted).toBe(false);
    expect(json.staminaPotionsAdded).toBe(60);
    const growthLeap = savesStore.get("u1::growth-leap.v1") as {
      mission?: { purchasedAt: number; potionsGranted?: number };
    };
    expect(growthLeap.mission?.purchasedAt).toBeGreaterThanOrEqual(before);
    expect(growthLeap.mission?.potionsGranted).toBe(60);
    expect(savesStore.get("u1::character.v2")).toMatchObject({
      cashItems: { chroma_name_box: 1, profile_border_box: 1 },
    });
  });

  it("전시대 선물은 보유 처리한다", async () => {
    inboxRows.push(gift(1, "profile_badge_display_stand"));

    const json = await (await POST(req([1]))).json();

    expect(json.claimed).toEqual([1]);
    expect(json.badgeStandGranted).toBe(true);
    expect(json.growthLeapActivated).toBe(false);
    expect(savesStore.get("u1::character.v2")).toMatchObject({
      profileBadgeStandOwned: true,
    });
  });

  it("이미 가진 한 번짜리 선물은 우편함에 남기고 나머지는 수령한다", async () => {
    setCharacter({ profileBadgeStandOwned: true, cashItems: {} });
    savesStore.set("u1::growth-leap.v1", {
      mission: {
        purchasedAt: 1,
        progressUntil: 2,
        claimUntil: 3,
        staminaSpent: 0,
        claimedMilestoneIds: [],
      },
    });
    inboxRows.push(
      gift(1, "growth_leap_package"),
      gift(2, "profile_badge_display_stand"),
      gift(3, "rename_permit", 2),
      { id: 4, kind: "admin_gift", payload: { gold: 100 }, claimedAt: null },
    );
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    const json = await (await POST(req([1, 2, 3, 4]))).json();

    expect(json.claimed).toEqual([3, 4]);
    expect(json.skippedIds).toEqual([1, 2]);
    expect(json.staminaPotionsAdded).toBe(0);
    expect(json.cashItemsAdded).toEqual([{ itemId: "rename_permit", count: 2 }]);
    expect(json.bankedGoldAdded).toBe(100);
    expect(
      (savesStore.get("u1::growth-leap.v1") as { mission: { purchasedAt: number } })
        .mission.purchasedAt,
    ).toBe(1);
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it("거래 정지 중에는 선물을 수령할 수 없다", async () => {
    tradeState.restricted = true;
    inboxRows.push(gift(1, "rename_permit"));

    const res = await POST(req([1]));

    expect(res.status).toBe(403);
    expect(savesStore.get("u1::character.v2")).toMatchObject({
      cashItems: { rename_permit: 1 },
    });
  });
});
