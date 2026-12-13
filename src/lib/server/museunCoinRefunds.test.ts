import { describe, expect, it, vi } from "vitest";
import {
  createMuseunCoinRefundOperations,
  MuseunCoinRefundError,
  type MuseunCoinRefundContext,
  type MuseunCoinRefundRecord,
  type MuseunCoinRefundRepository,
} from "./museunCoinRefunds";

function setup(
  options: {
    available?: number;
    granted?: number;
    order?: Partial<MuseunCoinRefundContext["order"]>;
  } = {},
) {
  const context: MuseunCoinRefundContext = {
    order: {
      orderId: "mc_order",
      userId: "u1",
      coinAmount: 1_000,
      amountKrw: 10_000,
      status: "paid",
      paymentKey: "pay_key",
      ...options.order,
    },
    lot: {
      orderId: "mc_order",
      userId: "u1",
      grantedCoins: options.granted ?? 1_000,
      availableCoins: options.available ?? 1_000,
      heldCoins: 0,
    },
  };
  let refund: MuseunCoinRefundRecord | null = null;
  const repo: MuseunCoinRefundRepository = {
    getContext: vi.fn(async () => context),
    getRefundContext: vi.fn(async () => (refund ? { refund, ...context } : null)),
    getActiveRefund: vi.fn(async () => refund),
    begin: vi.fn(async (input) => {
      refund = {
        id: input.id,
        orderId: input.orderId,
        userId: input.userId,
        requestedCoins: input.coins,
        amountKrw: input.amountKrw,
        reason: input.reason,
        status: input.status,
        processedByEmail: null,
        tossTransactionKey: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        processedAt: null,
      };
      if (input.hold) {
        context.lot.availableCoins -= input.coins;
        context.lot.heldCoins += input.coins;
      }
      return refund;
    }),
    prepareApproval: vi.fn(async (refundId, coins, amountKrw, adminEmail) => {
      context.lot.availableCoins -= coins;
      context.lot.heldCoins += coins;
      refund = { ...refund!, id: refundId, requestedCoins: coins, amountKrw, status: "cancel_pending", processedByEmail: adminEmail };
      return refund;
    }),
    complete: vi.fn(async (_refundId, coins, transactionKey) => {
      context.lot.heldCoins -= coins;
      refund = { ...refund!, status: "completed", tossTransactionKey: transactionKey, processedAt: new Date() };
      return refund;
    }),
    failAndRelease: vi.fn(async (_refundId, coins) => {
      context.lot.heldCoins -= coins;
      context.lot.availableCoins += coins;
      refund = { ...refund!, status: "failed" };
      return refund;
    }),
    markReviewRequired: vi.fn(async () => {
      refund = { ...refund!, status: "review_required" };
      return refund;
    }),
    reject: vi.fn(async (_id, adminEmail) => {
      refund = { ...refund!, status: "rejected", processedByEmail: adminEmail };
      return refund;
    }),
  };
  const toss = {
    cancel: vi.fn(async () => ({
      status: "CANCELED" as const,
      cancels: [{ transactionKey: "cancel_tx", cancelAmount: 10_000, cancelReason: "test" }],
    })),
  };
  const googlePlay = { refundOrder: vi.fn(async (_providerOrderId: string) => undefined) };
  return {
    operations: createMuseunCoinRefundOperations({
      repo,
      toss,
      googlePlay,
      createRefundId: () => "mcr_1",
    }),
    repo,
    toss,
    googlePlay,
    context,
  };
}

const googleOrder = {
  provider: "google_play" as const,
  paymentKey: null,
  providerOrderId: "GPA.1111-2222-3333-44444",
  amountKrw: 11_000,
};

describe("Museun Coin refund operations", () => {
  it("fully cancels an untouched paid lot after holding its coins", async () => {
    const { operations, repo, toss, context } = setup();
    await expect(operations.request("u1", "mc_order", "단순 변심")).resolves.toMatchObject({ status: "completed" });
    expect(repo.begin).toHaveBeenCalledWith(expect.objectContaining({ hold: true, coins: 1_000, amountKrw: 10_000 }));
    expect(toss.cancel).toHaveBeenCalledWith(expect.objectContaining({ paymentKey: "pay_key", idempotencyKey: "refund:mcr_1" }));
    expect(context.lot.heldCoins).toBe(0);
  });

  it("sends a partially used lot to review without calling Toss", async () => {
    const { operations, toss } = setup({ available: 600 });
    await expect(operations.request("u1", "mc_order", "부분 사용")).resolves.toMatchObject({ status: "review_required", requestedCoins: 600 });
    expect(toss.cancel).not.toHaveBeenCalled();
  });

  it("keeps held coins when a cancel result is ambiguous", async () => {
    const { operations, toss, context } = setup();
    toss.cancel.mockRejectedValueOnce(Object.assign(new Error("timeout"), { ambiguous: true }));
    await expect(operations.request("u1", "mc_order", "네트워크 확인")).resolves.toMatchObject({ status: "review_required" });
    expect(context.lot.heldCoins).toBe(1_000);
  });

  it("releases held coins when Toss definitively rejects cancellation", async () => {
    const { operations, toss, context } = setup();
    toss.cancel.mockRejectedValueOnce(Object.assign(new Error("reject"), { ambiguous: false }));
    await expect(operations.request("u1", "mc_order", "취소 거절")).resolves.toMatchObject({ status: "failed" });
    expect(context.lot.availableCoins).toBe(1_000);
  });

  it("rejects access by a different owner", async () => {
    const { operations } = setup();
    await expect(operations.request("u2", "mc_order", "다른 사용자")).rejects.toMatchObject({ code: "order_not_found" } satisfies Partial<MuseunCoinRefundError>);
  });

  it("refunds an untouched Google Play order through Google, not Toss", async () => {
    const { operations, repo, toss, googlePlay, context } = setup({ order: googleOrder });
    await expect(operations.request("u1", "mc_order", "단순 변심")).resolves.toMatchObject({
      status: "completed",
      amountKrw: 11_000,
    });
    expect(googlePlay.refundOrder).toHaveBeenCalledWith("GPA.1111-2222-3333-44444");
    expect(toss.cancel).not.toHaveBeenCalled();
    expect(repo.complete).toHaveBeenCalledWith("mcr_1", 1_000, null, true);
    expect(context.lot.heldCoins).toBe(0);
  });

  it("keeps held coins when the Google refund result is unknown and releases them when refused", async () => {
    const unknown = setup({ order: googleOrder });
    unknown.googlePlay.refundOrder.mockRejectedValueOnce(
      Object.assign(new Error("timeout"), { ambiguous: true }),
    );
    await expect(unknown.operations.request("u1", "mc_order", "확인")).resolves.toMatchObject({
      status: "review_required",
    });
    expect(unknown.context.lot.heldCoins).toBe(1_000);

    const refused = setup({ order: googleOrder });
    refused.googlePlay.refundOrder.mockRejectedValueOnce(
      Object.assign(new Error("refused"), { ambiguous: false }),
    );
    await expect(refused.operations.request("u1", "mc_order", "거절")).resolves.toMatchObject({
      status: "failed",
    });
    expect(refused.context.lot.availableCoins).toBe(1_000);
  });

  it("sends a Google Play order without a Google order id to review instead of failing", async () => {
    const { operations, repo, googlePlay } = setup({
      order: { ...googleOrder, providerOrderId: null },
    });
    await expect(operations.request("u1", "mc_order", "주문번호 없음")).resolves.toMatchObject({
      status: "review_required",
    });
    expect(repo.begin).toHaveBeenCalledWith(expect.objectContaining({ hold: false }));
    expect(googlePlay.refundOrder).not.toHaveBeenCalled();
  });

  it("deducts only the approved coins of a partly used Google Play order, with no external call", async () => {
    // 운영자가 Play Console에서 부분 환불을 마친 뒤 관리자 화면에서 승인하는 경우.
    const { operations, repo, toss, googlePlay, context } = setup({
      order: googleOrder,
      available: 600,
    });
    await operations.request("u1", "mc_order", "부분 사용");
    await expect(
      operations.approve("mcr_1", 600, "Play Console 부분 환불 완료", "owner@example.com"),
    ).resolves.toMatchObject({ status: "completed", requestedCoins: 600, amountKrw: 6_600 });
    expect(googlePlay.refundOrder).not.toHaveBeenCalled();
    expect(toss.cancel).not.toHaveBeenCalled();
    expect(repo.complete).toHaveBeenCalledWith("mcr_1", 600, null, false);
    expect(context.lot).toMatchObject({ availableCoins: 0, heldCoins: 0 });
  });
});
