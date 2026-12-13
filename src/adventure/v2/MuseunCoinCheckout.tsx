"use client";

import { useEffect, useRef, useState } from "react";
import {
  MUSEUN_COIN_CUSTOM_CHARGE,
  MUSEUN_COIN_PACKAGES,
  museunCoinCustomCharge,
} from "@/adventure/data/v2/adventureSupport";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { checkoutErrorCode, reportCheckoutStep } from "./museunCoinCheckoutStepClient";
import {
  MuseunCoinPaymentHistory,
  type MuseunCoinPaymentHistoryOrder,
} from "./MuseunCoinPaymentHistory";

type PaymentOrder = MuseunCoinPaymentHistoryOrder;

type CreatedOrder = PaymentOrder & {
  customerKey: string;
  clientKey: string;
};

const PAY_BUTTON_CLASS =
  "ui-game-button rounded-md border border-amber-500 bg-amber-500 px-3 py-2 text-sm font-bold text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-zinc-100 disabled:text-zinc-400 disabled:opacity-100 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500";

const CUSTOM_AMOUNT_RANGE = `${MUSEUN_COIN_CUSTOM_CHARGE.unitKrw.toLocaleString()}원 단위로 ${MUSEUN_COIN_CUSTOM_CHARGE.minKrw.toLocaleString()}원부터 ${MUSEUN_COIN_CUSTOM_CHARGE.maxKrw.toLocaleString()}원까지`;
const CUSTOM_AMOUNT_DIGITS = String(MUSEUN_COIN_CUSTOM_CHARGE.maxKrw).length;

type ChargeRequest = { packageId: string } | { customAmountKrw: number };

export function MuseunCoinCheckout() {
  const [availability, setAvailability] = useState<"loading" | "disabled" | "enabled">("loading");
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [busyPackage, setBusyPackage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState("");
  const inFlight = useRef(false);
  const customCharge =
    customAmount === "" ? null : museunCoinCustomCharge(Number(customAmount));

  useEffect(() => {
    let alive = true;
    void fetch("/api/v2/museun-coin-payments/orders", { cache: "no-store" })
      .then(async (response) => {
        if (!alive) return;
        if (response.status === 404) {
          setAvailability("disabled");
          return;
        }
        if (!response.ok) throw new Error("history_failed");
        const body = (await response.json()) as { orders?: PaymentOrder[] };
        setOrders(Array.isArray(body.orders) ? body.orders : []);
        setAvailability("enabled");
      })
      .catch(() => {
        if (alive) setAvailability("disabled");
      });
    return () => {
      alive = false;
    };
  }, []);

  async function startPayment(request: ChargeRequest) {
    if (inFlight.current || availability !== "enabled") return;
    inFlight.current = true;
    setBusyPackage(
      "packageId" in request ? request.packageId : MUSEUN_COIN_CUSTOM_CHARGE.id,
    );
    setError(null);
    // 결제가 어느 단계에서 끊기는지 남긴다. 주문을 만든 뒤부터 기록한다.
    let stepOrderId: string | null = null;
    try {
      const response = await fetch("/api/v2/museun-coin-payments/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
      });
      const body = (await response.json().catch(() => null)) as
        | ({ ok?: boolean } & Partial<CreatedOrder>)
        | null;
      if (
        !response.ok ||
        !body?.ok ||
        typeof body.orderId !== "string" ||
        typeof body.orderName !== "string" ||
        typeof body.amountKrw !== "number" ||
        typeof body.customerKey !== "string" ||
        typeof body.clientKey !== "string"
      ) {
        throw new Error("order_failed");
      }
      const { orderId, orderName, amountKrw, customerKey, clientKey } = body;
      stepOrderId = orderId;
      const { loadTossPayments } = await import("@tosspayments/tosspayments-sdk");
      const toss = await loadTossPayments(clientKey);
      const widgets = toss.widgets({ customerKey });
      await widgets.setAmount({ value: amountKrw, currency: "KRW" });
      const paymentWindow = await widgets.renderPaymentWindow();
      reportCheckoutStep(orderId, "window_opened");
      paymentWindow.on("cancel", async () => {
        reportCheckoutStep(orderId, "window_closed");
        inFlight.current = false;
        setBusyPackage(null);
      });
      paymentWindow.on("paymentRequest", async () => {
        reportCheckoutStep(orderId, "payment_requested");
        try {
          await widgets.requestPayment({
            orderId,
            orderName,
            successUrl: `${window.location.origin}/settings/coin-shop/payment/success`,
            failUrl: `${window.location.origin}/settings/coin-shop/payment/fail`,
          });
        } catch (caught) {
          reportCheckoutStep(orderId, "request_error", checkoutErrorCode(caught));
          await paymentWindow.destroy().catch(() => undefined);
          setError("결제창을 열지 못했습니다. 잠시 후 다시 시도해 주세요.");
          inFlight.current = false;
          setBusyPackage(null);
        }
      });
    } catch (caught) {
      reportCheckoutStep(stepOrderId, "request_error", checkoutErrorCode(caught));
      setError("결제창을 열지 못했습니다. 잠시 후 다시 시도해 주세요.");
      inFlight.current = false;
      setBusyPackage(null);
    }
  }

  return (
    <div className="space-y-5 p-4">
      <div className="grid grid-cols-2 gap-3">
        {MUSEUN_COIN_PACKAGES.map((item) => {
          const busy = busyPackage === item.id;
          return (
            <div key={item.id} className={`${SURFACE_INSET} flex flex-col p-3`}>
              <p className="font-bold tabular-nums">{item.coins.toLocaleString()}코인</p>
              <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {item.priceKrw.toLocaleString()}원
              </p>
              <button
                type="button"
                disabled={availability !== "enabled" || busyPackage !== null}
                onClick={() => void startPayment({ packageId: item.id })}
                className={`${PAY_BUTTON_CLASS} mt-3 w-full`}
              >
                {availability === "loading"
                  ? "확인 중…"
                  : availability === "disabled"
                    ? "결제 준비 중"
                    : busy
                      ? "결제창 여는 중…"
                      : `${item.priceKrw.toLocaleString()}원 결제`}
              </button>
            </div>
          );
        })}
      </div>

      <div className={`${SURFACE_INSET} p-3`}>
        <label htmlFor="museun-coin-custom-amount" className="text-sm font-bold">
          금액 직접 입력
        </label>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {CUSTOM_AMOUNT_RANGE} 충전할 수 있습니다.{" "}
          {MUSEUN_COIN_CUSTOM_CHARGE.unitKrw.toLocaleString()}원에{" "}
          {MUSEUN_COIN_CUSTOM_CHARGE.coinsPerUnit.toLocaleString()}코인입니다.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <input
            id="museun-coin-custom-amount"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="7000"
            value={customAmount}
            onChange={(event) =>
              setCustomAmount(
                event.target.value
                  .replace(/\D/g, "")
                  .replace(/^0+/, "")
                  .slice(0, CUSTOM_AMOUNT_DIGITS),
              )
            }
            aria-describedby="museun-coin-custom-amount-status"
            className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-right text-sm tabular-nums dark:border-zinc-600 dark:bg-zinc-900"
          />
          <span className="shrink-0 text-sm">원</span>
          <button
            type="button"
            disabled={
              availability !== "enabled" || busyPackage !== null || !customCharge
            }
            onClick={() => {
              if (customCharge) {
                void startPayment({ customAmountKrw: customCharge.priceKrw });
              }
            }}
            className={`${PAY_BUTTON_CLASS} shrink-0`}
          >
            {availability === "loading"
              ? "확인 중…"
              : availability === "disabled"
                ? "결제 준비 중"
                : busyPackage === MUSEUN_COIN_CUSTOM_CHARGE.id
                  ? "결제창 여는 중…"
                  : customCharge
                    ? `${customCharge.priceKrw.toLocaleString()}원 결제`
                    : "금액 입력"}
          </button>
        </div>
        <p
          id="museun-coin-custom-amount-status"
          aria-live="polite"
          className="mt-2 min-h-4 text-xs tabular-nums text-zinc-600 dark:text-zinc-300"
        >
          {customCharge
            ? `${customCharge.coins.toLocaleString()}코인을 받습니다.`
            : customAmount !== ""
              ? `${CUSTOM_AMOUNT_RANGE} 입력해 주세요.`
              : null}
        </p>
      </div>

      {error ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}

      {availability === "enabled" ? (
        <MuseunCoinPaymentHistory orders={orders} setOrders={setOrders} onError={setError} />
      ) : null}
    </div>
  );
}
