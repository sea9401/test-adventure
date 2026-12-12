import { describe, expect, it, vi } from "vitest";
import {
  createGooglePlayBillingOperations,
  planGooglePlayVoid,
  type GooglePlayBillingRepository,
  type GooglePlayOrderRecord,
} from "./googlePlayBilling";
import {
  GooglePlayApiError,
  type GooglePlayProductPurchase,
} from "./googlePlayPublisher";

const NOW = Date.parse("2026-12-13T03:00:00Z");
const HOUR = 3_600_000;

function purchase(overrides: Partial<GooglePlayProductPurchase> = {}): GooglePlayProductPurchase {
  return {
    purchaseState: 0,
    consumptionState: 0,
    orderId: "GPA.1111-2222-3333-44444",
    purchaseType: null,
    productId: "coin_1000",
    quantity: 1,
    purchaseTimeMillis: NOW - 5_000,
    ...overrides,
  };
}

function ambiguous() {
  return new GooglePlayApiError({ code: "HTTP_503", message: "busy", status: 503, ambiguous: true });
}

function rejected() {
  return new GooglePlayApiError({ code: "INVALID_ARGUMENT", message: "bad", status: 400 });
}

function setup(mode: "test" | "live" = "live") {
  const orders = new Map<string, GooglePlayOrderRecord>();
  const grants: string[] = [];
  let checkpoint: number | null = null;
  const voidOutcomes = new Map<string, "unknown" | "already" | "canceled" | "review_required">();
  const repo: GooglePlayBillingRepository = {
    async getOrderByPurchaseToken(token) {
      return [...orders.values()].find((row) => row.purchaseToken === token) ?? null;
    },
    async grant(input) {
      const existing = [...orders.values()].find(
        (row) => row.purchaseToken === input.purchaseToken,
      );
      if (existing) return { order: existing, created: false };
      const row: GooglePlayOrderRecord = {
        orderId: input.orderId,
        userId: input.userId,
        packageId: input.sku,
        coinAmount: input.coins,
        amountKrw: input.amountKrw,
        status: "paid",
        paymentKey: null,
        method: "Google Play",
        failureCode: null,
        failureMessage: null,
        requestedAt: input.approvedAt,
        approvedAt: input.approvedAt,
        canceledAt: null,
        updatedAt: input.approvedAt,
        refundableCoins: input.coins,
        refundStatus: null,
        provider: "google_play",
        purchaseToken: input.purchaseToken,
        providerOrderId: input.providerOrderId,
        consumedAt: null,
      };
      orders.set(row.orderId, row);
      grants.push(row.orderId);
      return { order: row, created: true };
    },
    async markConsumed(orderId, at) {
      const row = orders.get(orderId)!;
      orders.set(orderId, { ...row, consumedAt: at });
    },
    async listUnconsumed() {
      return [...orders.values()].filter(
        (row) => row.status === "paid" && row.consumedAt === null,
      );
    },
    async getVoidedCheckpoint() {
      return checkpoint;
    },
    async setVoidedCheckpoint(value) {
      checkpoint = value;
    },
    async applyVoid(token) {
      return voidOutcomes.get(token) ?? "unknown";
    },
  };
  const play = {
    getProductPurchase: vi.fn(async (sku: string, _token: string) =>
      purchase({ productId: sku }),
    ),
    consumeProductPurchase: vi.fn(async (_sku: string, _token: string) => undefined),
    listVoidedPurchases: vi.fn(
      async (_input: { startTimeMillis: number; pageToken?: string | null }) => ({
        purchases: [] as Array<{ purchaseToken: string; orderId: string | null; voidedTimeMillis: number | null }>,
        nextPageToken: null as string | null,
      }),
    ),
  };
  let sequence = 0;
  const ops = createGooglePlayBillingOperations({
    repo,
    play,
    mode,
    createOrderId: () => `gp_order${++sequence}`,
    now: () => NOW,
  });
  return {
    ops,
    repo,
    play,
    orders,
    grants,
    voidOutcomes,
    checkpoint: () => checkpoint,
    setCheckpoint: (value: number | null) => {
      checkpoint = value;
    },
  };
}

describe("Google Play purchase verification", () => {
  it("grants coins once at the app price and consumes the purchase", async () => {
    const { ops, play, orders, grants } = setup();
    const result = await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });

    expect(result.status).toBe("granted");
    expect(result.order).toMatchObject({
      orderId: "gp_order1",
      packageId: "coin_1000",
      coinAmount: 1_000,
      amountKrw: 11_000,
      status: "paid",
      provider: "google_play",
      method: "Google Play",
    });
    expect(grants).toEqual(["gp_order1"]);
    expect(play.getProductPurchase).toHaveBeenCalledWith("coin_1000", "token-1");
    expect(play.consumeProductPurchase).toHaveBeenCalledWith("coin_1000", "token-1");
    const stored = orders.get("gp_order1")!;
    expect(stored.providerOrderId).toBe("GPA.1111-2222-3333-44444");
    expect(stored.approvedAt).toEqual(new Date(NOW - 5_000));
    expect(stored.consumedAt).toEqual(new Date(NOW));
  });

  it("returns the existing order when the same token is sent again, without asking Google", async () => {
    const { ops, play, grants } = setup();
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    play.getProductPurchase.mockClear();
    play.consumeProductPurchase.mockClear();

    const again = await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });

    expect(again.status).toBe("already_granted");
    expect(again.order?.orderId).toBe("gp_order1");
    expect(grants).toHaveLength(1);
    expect(play.getProductPurchase).not.toHaveBeenCalled();
    expect(play.consumeProductPurchase).not.toHaveBeenCalled();
  });

  it("refuses a token that another account already used", async () => {
    const { ops, grants } = setup();
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    await expect(
      ops.verifyPurchase("user-2", { sku: "coin_1000", purchaseToken: "token-1" }),
    ).rejects.toMatchObject({ code: "purchase_token_owned_by_other", status: 409 });
    expect(grants).toHaveLength(1);
  });

  it("grants once when the same token races", async () => {
    const { ops, grants } = setup();
    const results = await Promise.all([
      ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" }),
      ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" }),
    ]);
    expect(grants).toHaveLength(1);
    expect(results.map((result) => result.status).sort()).toEqual(["already_granted", "granted"]);
    expect(new Set(results.map((result) => result.order?.orderId))).toEqual(new Set(["gp_order1"]));
  });

  it("refuses a racing token from another account", async () => {
    const { ops, repo, grants } = setup();
    const original = repo.getOrderByPurchaseToken;
    // 두 요청 모두 "아직 주문 없음"을 본 뒤 지급 단계에서 만나는 경우.
    repo.getOrderByPurchaseToken = async () => null;
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    await expect(
      ops.verifyPurchase("user-2", { sku: "coin_1000", purchaseToken: "token-1" }),
    ).rejects.toMatchObject({ code: "purchase_token_owned_by_other" });
    repo.getOrderByPurchaseToken = original;
    expect(grants).toHaveLength(1);
  });

  it("rejects a product id that is not sold in the app", async () => {
    const { ops, play } = setup();
    await expect(
      ops.verifyPurchase("user-1", { sku: "coin_custom", purchaseToken: "token-1" }),
    ).rejects.toMatchObject({ code: "invalid_product", status: 400 });
    expect(play.getProductPurchase).not.toHaveBeenCalled();
  });

  it("does not grant a pending purchase and reports it as pending", async () => {
    const { ops, play, grants } = setup();
    play.getProductPurchase.mockResolvedValueOnce(purchase({ purchaseState: 2 }));
    expect(
      await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" }),
    ).toEqual({ status: "pending", order: null });
    expect(grants).toHaveLength(0);
    expect(play.consumeProductPurchase).not.toHaveBeenCalled();
  });

  it.each([
    ["a canceled purchase", purchase({ purchaseState: 1 }), "not_purchased", 409],
    ["a different product", purchase({ productId: "coin_5000" }), "invalid_purchase", 400],
    ["a multi-quantity purchase", purchase({ quantity: 2 }), "unsupported_quantity", 409],
    ["a token consumed elsewhere", purchase({ consumptionState: 1 }), "purchase_already_consumed", 409],
  ])("rejects %s", async (_label, google, code, status) => {
    const { ops, play, grants } = setup();
    play.getProductPurchase.mockResolvedValueOnce(google);
    await expect(
      ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" }),
    ).rejects.toMatchObject({ code, status });
    expect(grants).toHaveLength(0);
  });

  it("rejects a license tester purchase in live mode and accepts it in test mode", async () => {
    const live = setup("live");
    live.play.getProductPurchase.mockResolvedValueOnce(purchase({ purchaseType: 0 }));
    await expect(
      live.ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" }),
    ).rejects.toMatchObject({ code: "test_purchase_not_allowed", status: 403 });
    expect(live.grants).toHaveLength(0);

    const test = setup("test");
    test.play.getProductPurchase.mockResolvedValueOnce(purchase({ purchaseType: 0 }));
    expect(
      (await test.ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" })).status,
    ).toBe("granted");
  });

  it("does not grant when Google cannot be reached, so the purchase can be recovered later", async () => {
    const { ops, play, grants } = setup();
    play.getProductPurchase.mockRejectedValueOnce(ambiguous());
    await expect(
      ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" }),
    ).rejects.toMatchObject({ code: "purchase_check_failed", status: 503 });
    expect(grants).toHaveLength(0);
  });

  it("rejects a token Google does not know", async () => {
    const { ops, play } = setup();
    play.getProductPurchase.mockRejectedValueOnce(rejected());
    await expect(
      ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "forged" }),
    ).rejects.toMatchObject({ code: "invalid_purchase", status: 400 });
  });

  it("uses the current time when Google omits the purchase time or order id", async () => {
    const { ops, play, orders } = setup();
    play.getProductPurchase.mockResolvedValueOnce(
      purchase({ purchaseTimeMillis: null, orderId: null }),
    );
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    expect(orders.get("gp_order1")).toMatchObject({
      approvedAt: new Date(NOW),
      providerOrderId: null,
    });
  });
});

describe("Google Play consume retries", () => {
  it("keeps the grant when consume fails", async () => {
    const { ops, play, orders, grants } = setup();
    play.consumeProductPurchase.mockRejectedValueOnce(ambiguous());
    const result = await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    expect(result.status).toBe("granted");
    expect(grants).toHaveLength(1);
    expect(orders.get("gp_order1")?.consumedAt).toBeNull();
  });

  it("retries unconsumed orders", async () => {
    const { ops, play, orders } = setup();
    play.consumeProductPurchase.mockRejectedValueOnce(ambiguous());
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });

    expect(await ops.retryPendingConsumes()).toEqual({
      consumed: 1,
      failed: 0,
      staleOrderIds: [],
    });
    expect(orders.get("gp_order1")?.consumedAt).toEqual(new Date(NOW));
    expect(play.consumeProductPurchase).toHaveBeenLastCalledWith("coin_1000", "token-1");
  });

  it("retries consume when the same token is verified again", async () => {
    const { ops, play, orders } = setup();
    play.consumeProductPurchase.mockRejectedValueOnce(ambiguous());
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    const again = await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    expect(again.status).toBe("already_granted");
    expect(orders.get("gp_order1")?.consumedAt).toEqual(new Date(NOW));
  });

  it("records the purchase as consumed when Google says it already is", async () => {
    const { ops, play, orders } = setup();
    play.consumeProductPurchase.mockRejectedValue(rejected());
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-1" });
    expect(orders.get("gp_order1")?.consumedAt).toBeNull();

    play.getProductPurchase.mockResolvedValueOnce(purchase({ consumptionState: 1 }));
    expect(await ops.retryPendingConsumes()).toMatchObject({ consumed: 1, failed: 0 });
    expect(orders.get("gp_order1")?.consumedAt).toEqual(new Date(NOW));
  });

  it("reports orders still unconsumed 48 hours after the grant", async () => {
    const { ops, play, orders } = setup();
    play.consumeProductPurchase.mockRejectedValue(ambiguous());
    await ops.verifyPurchase("user-1", { sku: "coin_1000", purchaseToken: "token-old" });
    await ops.verifyPurchase("user-1", { sku: "coin_2000", purchaseToken: "token-new" });
    orders.set("gp_order1", {
      ...orders.get("gp_order1")!,
      approvedAt: new Date(NOW - 49 * HOUR),
    });

    expect(await ops.retryPendingConsumes()).toEqual({
      consumed: 0,
      failed: 2,
      staleOrderIds: ["gp_order1"],
    });
  });
});

describe("Google Play voided purchases", () => {
  it("applies every voided token across pages and then advances the checkpoint", async () => {
    const { ops, play, voidOutcomes, checkpoint, setCheckpoint } = setup();
    setCheckpoint(NOW - 2 * HOUR);
    voidOutcomes.set("token-a", "canceled");
    voidOutcomes.set("token-b", "review_required");
    voidOutcomes.set("token-c", "already");
    play.listVoidedPurchases
      .mockResolvedValueOnce({
        purchases: [
          { purchaseToken: "token-a", orderId: "GPA.a", voidedTimeMillis: NOW - HOUR },
          { purchaseToken: "token-b", orderId: "GPA.b", voidedTimeMillis: NOW - HOUR },
        ],
        nextPageToken: "page-2",
      })
      .mockResolvedValueOnce({
        purchases: [
          { purchaseToken: "token-c", orderId: "GPA.c", voidedTimeMillis: NOW - HOUR },
          { purchaseToken: "token-other-app", orderId: null, voidedTimeMillis: null },
        ],
        nextPageToken: null,
      });

    expect(await ops.processVoidedPurchases()).toEqual({
      seen: 4,
      canceled: 1,
      reviewRequired: 1,
    });
    // 체크포인트에서 한 시간 겹쳐서 조회한다.
    expect(play.listVoidedPurchases.mock.calls.map(([input]) => input)).toEqual([
      { startTimeMillis: NOW - 3 * HOUR, pageToken: null },
      { startTimeMillis: NOW - 3 * HOUR, pageToken: "page-2" },
    ]);
    expect(checkpoint()).toBe(NOW);
  });

  it("starts 29 days back on the first run and never asks beyond that", async () => {
    const { ops, play, setCheckpoint } = setup();
    await ops.processVoidedPurchases();
    expect(play.listVoidedPurchases.mock.calls[0][0].startTimeMillis).toBe(NOW - 29 * 24 * HOUR);

    setCheckpoint(NOW - 90 * 24 * HOUR);
    await ops.processVoidedPurchases();
    expect(play.listVoidedPurchases.mock.calls[1][0].startTimeMillis).toBe(NOW - 29 * 24 * HOUR);
  });

  it("keeps the checkpoint when the listing or a revoke fails", async () => {
    const listing = setup();
    listing.setCheckpoint(NOW - 2 * HOUR);
    listing.play.listVoidedPurchases.mockRejectedValueOnce(ambiguous());
    await expect(listing.ops.processVoidedPurchases()).rejects.toBeInstanceOf(GooglePlayApiError);
    expect(listing.checkpoint()).toBe(NOW - 2 * HOUR);

    const revoke = setup();
    revoke.setCheckpoint(NOW - 2 * HOUR);
    revoke.play.listVoidedPurchases.mockResolvedValueOnce({
      purchases: [{ purchaseToken: "token-a", orderId: null, voidedTimeMillis: null }],
      nextPageToken: null,
    });
    revoke.repo.applyVoid = async () => {
      throw new Error("deadlock");
    };
    await expect(revoke.ops.processVoidedPurchases()).rejects.toThrow("deadlock");
    expect(revoke.checkpoint()).toBe(NOW - 2 * HOUR);
  });
});

describe("planGooglePlayVoid", () => {
  const paid = { status: "paid" as const, failureCode: null };

  it("revokes every coin of an untouched order and cancels it", () => {
    expect(
      planGooglePlayVoid({
        order: paid,
        lot: { grantedCoins: 1_000, availableCoins: 1_000, heldCoins: 0 },
      }),
    ).toEqual({ kind: "revoke", holdCoins: 1_000, revokeCoins: 1_000, outcome: "canceled" });
  });

  it("marks review when coins were spent", () => {
    expect(
      planGooglePlayVoid({
        order: paid,
        lot: { grantedCoins: 1_000, availableCoins: 300, heldCoins: 0 },
      }),
    ).toEqual({ kind: "revoke", holdCoins: 300, revokeCoins: 300, outcome: "review_required" });
    expect(
      planGooglePlayVoid({
        order: paid,
        lot: { grantedCoins: 1_000, availableCoins: 0, heldCoins: 0 },
      }),
    ).toEqual({ kind: "revoke", holdCoins: 0, revokeCoins: 0, outcome: "review_required" });
  });

  it("revokes held coins and closes the open refund", () => {
    // 환불 요청으로 1,000코인이 보류된 사이 Google이 먼저 환불한 경우.
    expect(
      planGooglePlayVoid({
        order: paid,
        lot: { grantedCoins: 1_000, availableCoins: 0, heldCoins: 1_000 },
      }),
    ).toEqual({ kind: "revoke", holdCoins: 0, revokeCoins: 1_000, outcome: "canceled" });
    expect(
      planGooglePlayVoid({
        order: paid,
        lot: { grantedCoins: 1_000, availableCoins: 200, heldCoins: 500 },
      }),
    ).toEqual({ kind: "revoke", holdCoins: 200, revokeCoins: 700, outcome: "review_required" });
  });

  it("skips orders that were already canceled or already handled as voided", () => {
    const lot = { grantedCoins: 1_000, availableCoins: 0, heldCoins: 0 };
    expect(planGooglePlayVoid({ order: { status: "canceled", failureCode: null }, lot })).toEqual({
      kind: "skip",
    });
    expect(
      planGooglePlayVoid({
        order: { status: "review_required", failureCode: "google_play_voided" },
        lot,
      }),
    ).toEqual({ kind: "skip" });
    expect(planGooglePlayVoid({ order: paid, lot: null })).toEqual({ kind: "skip" });
  });
});
