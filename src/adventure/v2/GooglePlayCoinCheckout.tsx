"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import {
  GOOGLE_PLAY_BILLING_METHOD,
  GOOGLE_PLAY_COIN_PRODUCTS,
  findGooglePlayCoinProduct,
} from "@/lib/googlePlayCoinProducts";
import {
  MuseunCoinPaymentHistory,
  type MuseunCoinPaymentHistoryOrder,
} from "./MuseunCoinPaymentHistory";

// Android 앱(TWA)의 충전 화면. Play로 배포한 앱 안에서는 Google Play 결제만 쓸 수 있어서
// 토스 결제(MuseunCoinCheckout) 대신 이 화면을 그린다. 가격은 Google Play가 알려 주는 값을
// 그대로 보여 주고, 결제 뒤 서버가 구매 토큰을 Google에 확인한 다음 코인을 지급한다.
const VERIFY_ENDPOINT = "/api/v2/museun-coin-payments/google-play";
const ORDERS_ENDPOINT = "/api/v2/museun-coin-payments/orders";

type DigitalGoodsService = {
  getDetails(
    itemIds: string[],
  ): Promise<Array<{ itemId: string; price: { currency: string; value: string } }>>;
  listPurchases(): Promise<Array<{ itemId: string; purchaseToken: string }>>;
};

type VerifyResult =
  | { status: "granted"; coins: number }
  | { status: "already_granted" }
  | { status: "pending" }
  | { status: "failed"; code: string };

type Phase = "loading" | "closed" | "unsupported" | "ready";
type Notice = { tone: "done" | "problem"; text: string };

const RETRY_LATER =
  "결제를 확인하지 못했습니다. 잠시 후 이 창을 다시 열면 이어서 처리합니다.";
const NOTICE_BY_ERROR: Record<string, string> = {
  purchase_token_owned_by_other: "다른 계정에서 이미 처리한 결제입니다.",
  not_purchased: "결제가 취소되어 코인을 넣지 않았습니다.",
  test_purchase_not_allowed: "테스트 결제는 코인으로 바꿀 수 없습니다.",
};

async function connectGooglePlay(): Promise<DigitalGoodsService | null> {
  const connect = (
    window as unknown as {
      getDigitalGoodsService?: (method: string) => Promise<DigitalGoodsService>;
    }
  ).getDigitalGoodsService;
  if (typeof connect !== "function" || typeof PaymentRequest === "undefined") return null;
  try {
    return await connect(GOOGLE_PLAY_BILLING_METHOD);
  } catch {
    // 앱이 아닌 탭이거나, 결제를 지원하지 않는 브라우저 엔진으로 열린 경우.
    return null;
  }
}

function priceLabel(price: { currency: string; value: string }) {
  const amount = Number(price.value);
  if (!Number.isFinite(amount)) return null;
  if (price.currency === "KRW") return `${amount.toLocaleString("ko-KR")}원`;
  try {
    return new Intl.NumberFormat("ko-KR", {
      style: "currency",
      currency: price.currency,
    }).format(amount);
  } catch {
    return null;
  }
}

async function verifyPurchase(sku: string, purchaseToken: string): Promise<VerifyResult> {
  try {
    const response = await fetch(VERIFY_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku, purchaseToken }),
    });
    const body = (await response.json().catch(() => null)) as
      | { ok?: boolean; status?: string; error?: string; order?: { coinAmount?: number } | null }
      | null;
    if (!response.ok || !body?.ok) {
      return { status: "failed", code: body?.error ?? `http_${response.status}` };
    }
    if (body.status === "granted") {
      return {
        status: "granted",
        coins: body.order?.coinAmount ?? findGooglePlayCoinProduct(sku)?.coins ?? 0,
      };
    }
    if (body.status === "already_granted" || body.status === "pending") {
      return { status: body.status };
    }
    return { status: "failed", code: "unexpected_response" };
  } catch {
    return { status: "failed", code: "network_error" };
  }
}

export function GooglePlayCoinCheckout({ onCharged }: { onCharged?: () => void }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [busySku, setBusySku] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [orders, setOrders] = useState<MuseunCoinPaymentHistoryOrder[] | null>(null);
  const inFlight = useRef(false);
  const onChargedRef = useRef(onCharged);
  useEffect(() => {
    onChargedRef.current = onCharged;
  });

  async function loadOrders() {
    try {
      const response = await fetch(ORDERS_ENDPOINT, { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as { orders?: MuseunCoinPaymentHistoryOrder[] };
      setOrders(Array.isArray(body.orders) ? body.orders : []);
    } catch {
      // 내역을 못 불러와도 충전은 할 수 있다.
    }
  }

  useEffect(() => {
    let alive = true;
    void (async () => {
      const availability = await fetch(VERIFY_ENDPOINT, { cache: "no-store" }).catch(() => null);
      if (!alive) return;
      if (!availability?.ok) {
        setPhase("closed");
        return;
      }
      const service = await connectGooglePlay();
      const details = service
        ? await service
            .getDetails(GOOGLE_PLAY_COIN_PRODUCTS.map((item) => item.sku))
            .catch(() => [])
        : [];
      if (!alive) return;
      const nextPrices: Record<string, string> = {};
      for (const detail of details) {
        const label = priceLabel(detail.price);
        if (label && findGooglePlayCoinProduct(detail.itemId)) {
          nextPrices[detail.itemId] = label;
        }
      }
      if (!service || Object.keys(nextPrices).length === 0) {
        setPhase("unsupported");
        return;
      }
      setPrices(nextPrices);
      setPhase("ready");

      // 결제는 됐는데 코인을 못 받은 구매(앱이 꺼졌거나 확인이 실패한 경우)를 이어서 처리한다.
      const leftover = await service.listPurchases().catch(() => []);
      let recovered = 0;
      for (const purchase of leftover) {
        const result = await verifyPurchase(purchase.itemId, purchase.purchaseToken);
        if (result.status === "granted") recovered += 1;
      }
      if (!alive) return;
      if (recovered > 0) {
        setNotice({
          tone: "done",
          text: `처리되지 않았던 결제 ${recovered}건의 코인을 넣었습니다.`,
        });
        onChargedRef.current?.();
      }
      await loadOrders();
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function buy(sku: string) {
    if (inFlight.current || phase !== "ready") return;
    inFlight.current = true;
    setBusySku(sku);
    setNotice(null);
    try {
      let payment: PaymentResponse;
      try {
        payment = await new PaymentRequest(
          [{ supportedMethods: GOOGLE_PLAY_BILLING_METHOD, data: { sku } }],
          // Google Play 결제에서는 쓰이지 않지만 결제 요청 API가 요구하는 값이다.
          { total: { label: "합계", amount: { currency: "KRW", value: "0" } } },
        ).show();
      } catch {
        // 이용자가 결제창을 닫았다.
        return;
      }
      const purchaseToken = (payment.details as { purchaseToken?: unknown } | null)
        ?.purchaseToken;
      const result: VerifyResult =
        typeof purchaseToken === "string"
          ? await verifyPurchase(sku, purchaseToken)
          : { status: "failed", code: "missing_purchase_token" };
      await payment
        .complete(result.status === "failed" ? "fail" : "success")
        .catch(() => undefined);

      if (result.status === "granted") {
        setNotice({
          tone: "done",
          text: `${result.coins.toLocaleString()}코인을 충전했습니다.`,
        });
        onChargedRef.current?.();
        await loadOrders();
      } else if (result.status === "already_granted") {
        setNotice({ tone: "done", text: "이미 코인을 넣은 결제입니다." });
        onChargedRef.current?.();
      } else if (result.status === "pending") {
        setNotice({
          tone: "done",
          text: "결제가 아직 승인되지 않았습니다. 승인된 뒤 이 창을 다시 열면 코인이 들어옵니다.",
        });
      } else {
        setNotice({ tone: "problem", text: NOTICE_BY_ERROR[result.code] ?? RETRY_LATER });
      }
    } finally {
      inFlight.current = false;
      setBusySku(null);
    }
  }

  const products = GOOGLE_PLAY_COIN_PRODUCTS.filter((item) => prices[item.sku]);

  return (
    <div className="space-y-5 p-4">
      {phase === "loading" ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">확인 중…</p>
      ) : phase === "closed" ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">충전 준비 중입니다.</p>
      ) : phase === "unsupported" ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          Google Play 결제를 불러오지 못했습니다. Play 스토어에서 이 앱과 Chrome을 최신
          버전으로 업데이트한 뒤 다시 열어 주세요.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {products.map((item) => (
            <div key={item.sku} className={`${SURFACE_INSET} flex flex-col p-3`}>
              <p className="font-bold tabular-nums">{item.coins.toLocaleString()}코인</p>
              <Button
                variant="primary"
                fullWidth
                className="mt-3 tabular-nums"
                disabled={busySku !== null}
                onClick={() => void buy(item.sku)}
              >
                {busySku === item.sku ? "결제 진행 중…" : `${prices[item.sku]} 결제`}
              </Button>
            </div>
          ))}
        </div>
      )}

      {notice ? (
        <p
          role={notice.tone === "problem" ? "alert" : "status"}
          className={
            notice.tone === "problem"
              ? "text-sm text-red-600 dark:text-red-400"
              : "text-sm text-emerald-700 dark:text-emerald-300"
          }
        >
          {notice.text}
        </p>
      ) : null}

      {orders ? (
        <MuseunCoinPaymentHistory
          orders={orders}
          setOrders={(next) =>
            setOrders((current) =>
              typeof next === "function" ? next(current ?? []) : next,
            )
          }
          onError={(message) =>
            setNotice(message ? { tone: "problem", text: message } : null)
          }
        />
      ) : null}
    </div>
  );
}
