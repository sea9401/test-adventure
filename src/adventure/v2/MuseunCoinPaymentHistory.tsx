"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { SURFACE_INSET } from "@/components/ui/surfaces";

type OrderStatus =
  | "ready"
  | "confirming"
  | "paid"
  | "cancel_pending"
  | "partially_canceled"
  | "canceled"
  | "failed"
  | "review_required";

export type MuseunCoinPaymentHistoryOrder = {
  orderId: string;
  orderName: string;
  coinAmount: number;
  amountKrw: number;
  status: OrderStatus;
  method: string | null;
  requestedAt: string;
  refundableCoins: number;
  refundStatus: string | null;
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  ready: "결제 대기",
  confirming: "승인 확인 중",
  paid: "결제 완료",
  cancel_pending: "취소 확인 중",
  partially_canceled: "부분 환불",
  canceled: "환불 완료",
  failed: "결제 실패",
  review_required: "확인 필요",
};

/** 결제 내역과 환불 요청. 웹(토스)과 Android 앱(Google Play) 충전 창이 함께 쓴다. */
export function MuseunCoinPaymentHistory({
  orders,
  setOrders,
  onError,
}: {
  orders: MuseunCoinPaymentHistoryOrder[];
  setOrders: Dispatch<SetStateAction<MuseunCoinPaymentHistoryOrder[]>>;
  onError: (message: string | null) => void;
}) {
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState("");

  async function requestRefund(orderId: string) {
    const reason = refundReason.trim();
    if (reason.length < 2) return;
    onError(null);
    try {
      const response = await fetch("/api/v2/museun-coin-payments/refunds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId, reason }),
      });
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; refund?: { status?: string } }
        | null;
      if (!response.ok || !body?.ok) throw new Error("refund_failed");
      setOrders((current) =>
        current.map((order) =>
          order.orderId === orderId
            ? { ...order, refundStatus: body.refund?.status ?? "review_required" }
            : order,
        ),
      );
      setRefundOrderId(null);
      setRefundReason("");
    } catch {
      onError("환불 요청을 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    }
  }

  return (
    <section aria-labelledby="payment-history-title">
      <h3 id="payment-history-title" className="text-sm font-bold">결제 내역</h3>
      {orders.length === 0 ? (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">아직 결제 내역이 없습니다.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {orders.map((order) => (
            <li key={order.orderId} className={`${SURFACE_INSET} p-3 text-sm`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{order.orderName}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {order.amountKrw.toLocaleString()}원 · {STATUS_LABELS[order.status]}
                  </p>
                </div>
                {order.status === "paid" && order.refundableCoins > 0 && !order.refundStatus ? (
                  <button type="button" className="rounded-md border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-600" onClick={() => setRefundOrderId(order.orderId)}>
                    환불 요청
                  </button>
                ) : null}
              </div>
              {refundOrderId === order.orderId ? (
                <div className="mt-3 space-y-2">
                  <label className="block text-xs font-medium" htmlFor={`refund-${order.orderId}`}>환불 사유</label>
                  <textarea id={`refund-${order.orderId}`} value={refundReason} onChange={(event) => setRefundReason(event.target.value)} maxLength={500} className="w-full rounded-md border border-zinc-300 bg-white p-2 text-sm dark:border-zinc-600 dark:bg-zinc-900" />
                  <div className="flex justify-end gap-2">
                    <button type="button" className="rounded-md px-2 py-1 text-xs" onClick={() => setRefundOrderId(null)}>취소</button>
                    <button type="button" className="rounded-md bg-amber-500 px-2 py-1 text-xs font-bold text-white disabled:opacity-50" disabled={refundReason.trim().length < 2} onClick={() => void requestRefund(order.orderId)}>접수</button>
                  </div>
                </div>
              ) : null}
              {order.refundStatus ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">환불 상태: {order.refundStatus}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
