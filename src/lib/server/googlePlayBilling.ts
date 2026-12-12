import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  museunCoinAccounts,
  museunCoinPaidLots,
  museunCoinPaymentOrders,
  museunCoinRefundRequests,
  opsSettings,
  type MuseunCoinPaymentOrderStatus,
} from "@/db/schema";
import { findGooglePlayCoinProduct } from "@/lib/googlePlayCoinProducts";
import { getGooglePlayPublisher } from "./googlePlayClient";
import type { GooglePlayBillingConfig } from "./googlePlayConfig";
import {
  GooglePlayApiError,
  type GooglePlayProductPurchase,
  type GooglePlayPublisherClient,
} from "./googlePlayPublisher";
import {
  finalizePaidLotRefund,
  grantPaidMuseunCoins,
  holdPaidLotForRefund,
} from "./museunCoinAccount";
import {
  hydratePaymentOrder,
  MuseunCoinPaymentError,
  toMuseunCoinPaymentOrderDto,
  type MuseunCoinPaymentOrderDto,
  type MuseunCoinPaymentOrderRecord,
} from "./museunCoinPayments";

const HOUR_MS = 3_600_000;
/** 지급 뒤 이 시간이 지나도 소비되지 않으면 운영 알림 대상이다. Google은 3일째에 자동 환불한다. */
const STALE_CONSUME_MS = 48 * HOUR_MS;
/** 무효 구매 조회는 30일보다 오래된 시작 시각을 받지 않는다. 하루 여유를 둔다. */
const VOIDED_LOOKBACK_MS = 29 * 24 * HOUR_MS;
/** Google이 무효로 인식한 시각 기준이라 조회 구간을 한 시간 겹친다. 회수는 멱등이다. */
const VOIDED_OVERLAP_MS = HOUR_MS;
const VOIDED_MAX_PAGES = 50;
const CONSUME_RETRY_BATCH = 50;
const VOIDED_CHECKPOINT_KEY = "google-play-voided-checkpoint.v1";
export const GOOGLE_PLAY_VOIDED_FAILURE_CODE = "google_play_voided";
const GOOGLE_PLAY_METHOD = "Google Play";

export type GooglePlayOrderRecord = MuseunCoinPaymentOrderRecord & {
  purchaseToken: string | null;
  providerOrderId: string | null;
  consumedAt: Date | null;
};

export type GooglePlayVoidOutcome = "unknown" | "already" | "canceled" | "review_required";

export type GooglePlayBillingRepository = {
  getOrderByPurchaseToken(purchaseToken: string): Promise<GooglePlayOrderRecord | null>;
  /** 주문·유료 로트·지급 원장을 한 번에 기록한다. 같은 토큰의 주문이 있으면 그것을 돌려준다. */
  grant(input: {
    orderId: string;
    userId: string;
    sku: string;
    coins: number;
    amountKrw: number;
    purchaseToken: string;
    providerOrderId: string | null;
    approvedAt: Date;
  }): Promise<{ order: GooglePlayOrderRecord; created: boolean }>;
  markConsumed(orderId: string, at: Date): Promise<void>;
  listUnconsumed(limit: number): Promise<GooglePlayOrderRecord[]>;
  getVoidedCheckpoint(): Promise<number | null>;
  setVoidedCheckpoint(startTimeMillis: number): Promise<void>;
  applyVoid(purchaseToken: string): Promise<GooglePlayVoidOutcome>;
};

type PlayClient = Pick<
  GooglePlayPublisherClient,
  "getProductPurchase" | "consumeProductPurchase" | "listVoidedPurchases"
>;

export type GooglePlayVoidPlan =
  | { kind: "skip" }
  | {
      kind: "revoke";
      /** 아직 쓸 수 있는 코인. 보류로 옮긴 뒤 회수한다. */
      holdCoins: number;
      /** 회수할 코인 전체(쓸 수 있는 코인 + 환불 요청으로 이미 보류된 코인). */
      revokeCoins: number;
      outcome: "canceled" | "review_required";
    };

/**
 * Google이 환불·취소·차지백한 구매의 코인을 얼마나 회수할지 정한다.
 * 이미 쓴 코인은 회수할 수 없으므로 남은 만큼만 거두고 주문을 검토 대상으로 남긴다.
 */
export function planGooglePlayVoid(input: {
  order: { status: MuseunCoinPaymentOrderStatus; failureCode: string | null };
  lot: { grantedCoins: number; availableCoins: number; heldCoins: number } | null;
}): GooglePlayVoidPlan {
  if (!input.lot) return { kind: "skip" };
  if (input.order.status === "canceled") return { kind: "skip" };
  if (input.order.failureCode === GOOGLE_PLAY_VOIDED_FAILURE_CODE) return { kind: "skip" };
  const revokeCoins = input.lot.availableCoins + input.lot.heldCoins;
  return {
    kind: "revoke",
    holdCoins: input.lot.availableCoins,
    revokeCoins,
    outcome: revokeCoins === input.lot.grantedCoins ? "canceled" : "review_required",
  };
}

export function createGooglePlayBillingOperations(input: {
  repo: GooglePlayBillingRepository;
  play: PlayClient;
  mode: GooglePlayBillingConfig["mode"];
  createOrderId?: () => string;
  now?: () => number;
}) {
  const createOrderId =
    input.createOrderId ?? (() => `gp_${randomUUID().replaceAll("-", "")}`);
  const now = input.now ?? Date.now;

  /** 소비에 성공했거나 이미 소비된 것으로 확인되면 true. 실패해도 지급은 그대로다. */
  async function tryConsume(order: GooglePlayOrderRecord): Promise<boolean> {
    if (order.consumedAt) return true;
    if (!order.purchaseToken) return false;
    try {
      await input.play.consumeProductPurchase(order.packageId, order.purchaseToken);
    } catch (error) {
      if (error instanceof GooglePlayApiError && error.ambiguous) return false;
      // 명확한 거부는 대개 이미 소비된 토큰이다. 상태를 확인해 맞으면 기록만 맞춘다.
      try {
        const current = await input.play.getProductPurchase(
          order.packageId,
          order.purchaseToken,
        );
        if (current.consumptionState !== 1) return false;
      } catch {
        return false;
      }
    }
    await input.repo.markConsumed(order.orderId, new Date(now()));
    return true;
  }

  async function existingOrderResult(userId: string, order: GooglePlayOrderRecord) {
    if (order.userId !== userId) {
      throw new MuseunCoinPaymentError("purchase_token_owned_by_other", 409);
    }
    await tryConsume(order);
    return {
      status: "already_granted" as const,
      order: toMuseunCoinPaymentOrderDto(order),
    };
  }

  return {
    async verifyPurchase(
      userId: string,
      request: { sku: string; purchaseToken: string },
    ): Promise<{
      status: "granted" | "already_granted" | "pending";
      order: MuseunCoinPaymentOrderDto | null;
    }> {
      const product = findGooglePlayCoinProduct(request.sku);
      if (!product) throw new MuseunCoinPaymentError("invalid_product");

      const existing = await input.repo.getOrderByPurchaseToken(request.purchaseToken);
      if (existing) return existingOrderResult(userId, existing);

      let purchase: GooglePlayProductPurchase;
      try {
        purchase = await input.play.getProductPurchase(product.sku, request.purchaseToken);
      } catch (error) {
        if (error instanceof GooglePlayApiError && !error.ambiguous) {
          throw new MuseunCoinPaymentError("invalid_purchase");
        }
        // 결과를 모르는 실패. 지급하지 않고, 앱이 남은 구매 목록으로 다시 보내게 둔다.
        throw new MuseunCoinPaymentError("purchase_check_failed", 503);
      }

      if (purchase.productId && purchase.productId !== product.sku) {
        throw new MuseunCoinPaymentError("invalid_purchase");
      }
      if (purchase.purchaseState === 2) return { status: "pending", order: null };
      if (purchase.purchaseState !== 0) {
        throw new MuseunCoinPaymentError("not_purchased", 409);
      }
      if (purchase.purchaseType === 0 && input.mode !== "test") {
        throw new MuseunCoinPaymentError("test_purchase_not_allowed", 403);
      }
      if (purchase.quantity !== 1) {
        throw new MuseunCoinPaymentError("unsupported_quantity", 409);
      }
      if (purchase.consumptionState === 1) {
        throw new MuseunCoinPaymentError("purchase_already_consumed", 409);
      }

      const granted = await input.repo.grant({
        orderId: createOrderId(),
        userId,
        sku: product.sku,
        coins: product.coins,
        amountKrw: product.priceKrw,
        purchaseToken: request.purchaseToken,
        providerOrderId: purchase.orderId,
        approvedAt: new Date(purchase.purchaseTimeMillis ?? now()),
      });
      if (!granted.created) return existingOrderResult(userId, granted.order);

      await tryConsume(granted.order);
      return { status: "granted", order: toMuseunCoinPaymentOrderDto(granted.order) };
    },

    async retryPendingConsumes() {
      const orders = await input.repo.listUnconsumed(CONSUME_RETRY_BATCH);
      let consumed = 0;
      let failed = 0;
      const staleOrderIds: string[] = [];
      for (const order of orders) {
        if (await tryConsume(order)) {
          consumed += 1;
          continue;
        }
        failed += 1;
        const grantedAt = (order.approvedAt ?? order.requestedAt).getTime();
        if (now() - grantedAt > STALE_CONSUME_MS) staleOrderIds.push(order.orderId);
      }
      return { consumed, failed, staleOrderIds };
    },

    async processVoidedPurchases() {
      const startedAt = now();
      const floor = startedAt - VOIDED_LOOKBACK_MS;
      const checkpoint = await input.repo.getVoidedCheckpoint();
      const startTimeMillis = Math.max(
        floor,
        (checkpoint ?? floor) - VOIDED_OVERLAP_MS,
      );
      let seen = 0;
      let canceled = 0;
      let reviewRequired = 0;
      let pageToken: string | null = null;
      for (let page = 0; page < VOIDED_MAX_PAGES; page += 1) {
        const result = await input.play.listVoidedPurchases({ startTimeMillis, pageToken });
        for (const voided of result.purchases) {
          seen += 1;
          const outcome = await input.repo.applyVoid(voided.purchaseToken);
          if (outcome === "canceled") canceled += 1;
          if (outcome === "review_required") reviewRequired += 1;
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      // 도중에 실패하면 여기까지 오지 않는다. 다음 실행이 같은 구간을 다시 본다.
      await input.repo.setVoidedCheckpoint(startedAt);
      return { seen, canceled, reviewRequired };
    },
  };
}

type OrderRow = typeof museunCoinPaymentOrders.$inferSelect;

function createDrizzleGooglePlayBillingRepository(): GooglePlayBillingRepository {
  async function byToken(purchaseToken: string): Promise<GooglePlayOrderRecord | null> {
    const row: OrderRow | undefined = (
      await db
        .select()
        .from(museunCoinPaymentOrders)
        .where(eq(museunCoinPaymentOrders.purchaseToken, purchaseToken))
        .limit(1)
    )[0];
    return row ? hydratePaymentOrder(row) : null;
  }

  return {
    getOrderByPurchaseToken: byToken,

    async grant(grant) {
      const created = await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(museunCoinPaymentOrders)
          .values({
            orderId: grant.orderId,
            userId: grant.userId,
            packageId: grant.sku,
            coinAmount: grant.coins,
            amountKrw: grant.amountKrw,
            status: "paid",
            provider: "google_play",
            purchaseToken: grant.purchaseToken,
            providerOrderId: grant.providerOrderId,
            method: GOOGLE_PLAY_METHOD,
            approvedAt: grant.approvedAt,
          })
          // 같은 토큰이 동시에 들어오면 뒤 요청은 앞 요청이 끝난 뒤 아무것도 넣지 않는다.
          .onConflictDoNothing({ target: museunCoinPaymentOrders.purchaseToken })
          .returning({ orderId: museunCoinPaymentOrders.orderId });
        if (!inserted[0]) return false;
        await grantPaidMuseunCoins(tx, {
          userId: grant.userId,
          orderId: grant.orderId,
          coins: grant.coins,
          eventKey: `google-play:grant:${grant.orderId}`,
        });
        return true;
      });
      const order = await byToken(grant.purchaseToken);
      if (!order) throw new Error("google_play_order_missing");
      return { order, created };
    },

    async markConsumed(orderId, at) {
      await db
        .update(museunCoinPaymentOrders)
        .set({ consumedAt: at, updatedAt: new Date() })
        .where(eq(museunCoinPaymentOrders.orderId, orderId));
    },

    async listUnconsumed(limit) {
      const rows = await db
        .select()
        .from(museunCoinPaymentOrders)
        .where(
          and(
            eq(museunCoinPaymentOrders.provider, "google_play"),
            eq(museunCoinPaymentOrders.status, "paid"),
            isNull(museunCoinPaymentOrders.consumedAt),
          ),
        )
        .orderBy(asc(museunCoinPaymentOrders.approvedAt))
        .limit(limit);
      return rows.map((row) => ({ ...row, refundableCoins: 0, refundStatus: null }));
    },

    async getVoidedCheckpoint() {
      const row = (
        await db
          .select({ value: opsSettings.value })
          .from(opsSettings)
          .where(eq(opsSettings.key, VOIDED_CHECKPOINT_KEY))
          .limit(1)
      )[0];
      const value = (row?.value as { startTimeMillis?: unknown } | undefined)
        ?.startTimeMillis;
      return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
    },

    async setVoidedCheckpoint(startTimeMillis) {
      const value = { startTimeMillis };
      const updatedAt = new Date();
      await db
        .insert(opsSettings)
        .values({ key: VOIDED_CHECKPOINT_KEY, value, updatedAt })
        .onConflictDoUpdate({ target: opsSettings.key, set: { value, updatedAt } });
    },

    async applyVoid(purchaseToken) {
      return db.transaction(async (tx): Promise<GooglePlayVoidOutcome> => {
        const order = (
          await tx
            .select()
            .from(museunCoinPaymentOrders)
            .where(eq(museunCoinPaymentOrders.purchaseToken, purchaseToken))
            .for("update")
            .limit(1)
        )[0];
        // 다른 앱의 토큰이거나 지급 전에 무효가 된 구매.
        if (!order) return "unknown";
        const lot =
          (
            await tx
              .select()
              .from(museunCoinPaidLots)
              .where(eq(museunCoinPaidLots.orderId, order.orderId))
              .for("update")
              .limit(1)
          )[0] ?? null;
        const plan = planGooglePlayVoid({ order, lot });
        if (plan.kind === "skip") return "already";

        const now = new Date();
        // 탈퇴한 계정은 코인이 이미 사라졌다. 주문 상태만 맞춘다.
        if (order.userId) {
          if (plan.holdCoins > 0) {
            await holdPaidLotForRefund(tx, {
              userId: order.userId,
              orderId: order.orderId,
              coins: plan.holdCoins,
              eventKey: `google-play:void-hold:${order.orderId}`,
            });
          }
          if (plan.revokeCoins > 0) {
            await finalizePaidLotRefund(tx, {
              userId: order.userId,
              orderId: order.orderId,
              coins: plan.revokeCoins,
              eventKey: `google-play:void:${order.orderId}`,
            });
          }
          if (plan.outcome === "review_required") {
            await tx
              .update(museunCoinAccounts)
              .set({
                reviewRequiredAt: now,
                reviewReason: "google_play_voided_after_spend",
                updatedAt: now,
              })
              .where(eq(museunCoinAccounts.userId, order.userId));
          }
        }
        // Google이 이미 돌려줬으므로 진행 중이던 환불 요청은 더 처리할 것이 없다.
        await tx
          .update(museunCoinRefundRequests)
          .set({ status: "completed", processedAt: now, updatedAt: now })
          .where(
            and(
              eq(museunCoinRefundRequests.orderId, order.orderId),
              inArray(museunCoinRefundRequests.status, [
                "pending",
                "cancel_pending",
                "review_required",
              ]),
            ),
          );
        await tx
          .update(museunCoinPaymentOrders)
          .set(
            plan.outcome === "canceled"
              ? { status: "canceled", canceledAt: now, updatedAt: now }
              : {
                  status: "review_required",
                  failureCode: GOOGLE_PLAY_VOIDED_FAILURE_CODE,
                  failureMessage:
                    "Google Play에서 환불·취소된 결제입니다. 이미 쓴 코인이 있어 남은 코인만 회수했습니다.",
                  updatedAt: now,
                },
          )
          .where(eq(museunCoinPaymentOrders.orderId, order.orderId));
        return plan.outcome;
      });
    },
  };
}

function operations(config: GooglePlayBillingConfig) {
  return createGooglePlayBillingOperations({
    repo: createDrizzleGooglePlayBillingRepository(),
    play: getGooglePlayPublisher(config),
    mode: config.mode,
  });
}

export async function verifyGooglePlayPurchase(
  userId: string,
  request: { sku: string; purchaseToken: string },
  config: GooglePlayBillingConfig,
) {
  return operations(config).verifyPurchase(userId, request);
}

/** 정기 작업: 소비 재시도와 무효 구매 회수. 한쪽이 실패해도 다른 쪽은 실행한다. */
export async function runGooglePlayBillingMaintenance(config: GooglePlayBillingConfig) {
  const ops = operations(config);
  const [consume, voided] = await Promise.allSettled([
    ops.retryPendingConsumes(),
    ops.processVoidedPurchases(),
  ]);
  return { consume, voided };
}
