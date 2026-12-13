// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_CHANNEL_ATTRIBUTE } from "@/lib/appChannel";

vi.mock("@tosspayments/tosspayments-sdk", () => ({ loadTossPayments: vi.fn() }));
import { GooglePlayCoinCheckout } from "./GooglePlayCoinCheckout";
import { MuseunCoinChargePanel } from "./MuseunCoinChargePanel";

const GOOGLE_PLAY = "/api/v2/museun-coin-payments/google-play";
const ORDERS = "/api/v2/museun-coin-payments/orders";

type Purchase = { itemId: string; purchaseToken: string };

const play = {
  getDetails: vi.fn(),
  listPurchases: vi.fn(),
  getService: vi.fn(),
  show: vi.fn(),
  complete: vi.fn(),
  requests: [] as Array<{ methods: unknown; details: unknown }>,
};

class FakePaymentRequest {
  constructor(methods: unknown, details: unknown) {
    play.requests.push({ methods, details });
  }
  show() {
    return play.show();
  }
}

function stubFetch(options: {
  available?: boolean;
  verify?: (body: { sku: string; purchaseToken: string }) => Response;
  orders?: unknown[];
}) {
  const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) === GOOGLE_PLAY && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as { sku: string; purchaseToken: string };
      return (
        options.verify?.(body) ??
        Response.json({ ok: true, status: "granted", order: { coinAmount: 1_000 } })
      );
    }
    if (String(url) === GOOGLE_PLAY) {
      return options.available === false
        ? new Response(null, { status: 404 })
        : Response.json({ ok: true, mode: "live" });
    }
    if (String(url) === ORDERS) {
      return Response.json({ ok: true, orders: options.orders ?? [] });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function verifyCalls(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls
    .filter(([url, init]) => String(url) === GOOGLE_PLAY && init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)) as Purchase);
}

beforeEach(() => {
  vi.clearAllMocks();
  play.requests = [];
  play.getDetails.mockResolvedValue([
    { itemId: "coin_1000", price: { currency: "KRW", value: "11000" } },
    { itemId: "coin_2000", price: { currency: "KRW", value: "22000" } },
    { itemId: "coin_3000", price: { currency: "KRW", value: "33000" } },
    { itemId: "coin_5000", price: { currency: "KRW", value: "55000" } },
  ]);
  play.listPurchases.mockResolvedValue([]);
  play.getService.mockResolvedValue({
    getDetails: play.getDetails,
    listPurchases: play.listPurchases,
  });
  play.complete.mockResolvedValue(undefined);
  play.show.mockResolvedValue({
    details: { purchaseToken: "token-new-1" },
    complete: play.complete,
  });
  vi.stubGlobal("getDigitalGoodsService", play.getService);
  vi.stubGlobal("PaymentRequest", FakePaymentRequest);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute(APP_CHANNEL_ATTRIBUTE);
  sessionStorage.clear();
});

describe("Google Play coin checkout", () => {
  it("shows only a notice while app charging is closed", async () => {
    stubFetch({ available: false });
    render(<GooglePlayCoinCheckout />);
    expect(await screen.findByText("충전 준비 중입니다.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /결제/ })).toBeNull();
    expect(play.getService).not.toHaveBeenCalled();
  });

  it("asks for an update when Google Play billing is not available in this browser", async () => {
    stubFetch({});
    play.getService.mockRejectedValue(new Error("unsupported context"));
    render(<GooglePlayCoinCheckout />);
    expect(await screen.findByText(/최신 버전으로 업데이트/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /결제/ })).toBeNull();
  });

  it("lists the four packs with the prices Google Play returns", async () => {
    stubFetch({});
    render(<GooglePlayCoinCheckout />);
    expect(await screen.findByRole("button", { name: "11,000원 결제" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "55,000원 결제" })).toBeTruthy();
    expect(screen.getByText("1,000코인")).toBeTruthy();
    expect(play.getService).toHaveBeenCalledWith("https://play.google.com/billing");
    expect(play.getDetails).toHaveBeenCalledWith([
      "coin_1000",
      "coin_2000",
      "coin_3000",
      "coin_5000",
    ]);
    // 웹 전용인 금액 직접 입력과 웹 가격은 앱에 없다.
    expect(screen.queryByLabelText("금액 직접 입력")).toBeNull();
    expect(screen.queryByText(/10,000원/)).toBeNull();
  });

  it("hides a pack that is not on sale in Google Play", async () => {
    stubFetch({});
    play.getDetails.mockResolvedValue([
      { itemId: "coin_1000", price: { currency: "KRW", value: "11000" } },
    ]);
    render(<GooglePlayCoinCheckout />);
    await screen.findByRole("button", { name: "11,000원 결제" });
    expect(screen.queryByText("5,000코인")).toBeNull();
  });

  it("buys through Google Play, verifies on the server and refreshes the balance", async () => {
    const fetchMock = stubFetch({});
    const onCharged = vi.fn();
    render(<GooglePlayCoinCheckout onCharged={onCharged} />);

    const button = await screen.findByRole("button", { name: "11,000원 결제" });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(await screen.findByText("1,000코인을 충전했습니다.")).toBeTruthy();
    expect(play.requests).toHaveLength(1);
    expect(play.requests[0].methods).toEqual([
      { supportedMethods: "https://play.google.com/billing", data: { sku: "coin_1000" } },
    ]);
    expect(verifyCalls(fetchMock)).toEqual([{ sku: "coin_1000", purchaseToken: "token-new-1" }]);
    expect(play.complete).toHaveBeenCalledWith("success");
    expect(onCharged).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when the player closes the Google Play sheet", async () => {
    const fetchMock = stubFetch({});
    play.show.mockRejectedValue(new DOMException("closed", "AbortError"));
    render(<GooglePlayCoinCheckout />);
    fireEvent.click(await screen.findByRole("button", { name: "11,000원 결제" }));
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "11,000원 결제" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect(verifyCalls(fetchMock)).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells the player the coins will arrive later when verification fails", async () => {
    stubFetch({
      verify: () => Response.json({ ok: false, error: "purchase_check_failed" }, { status: 503 }),
    });
    const onCharged = vi.fn();
    render(<GooglePlayCoinCheckout onCharged={onCharged} />);
    fireEvent.click(await screen.findByRole("button", { name: "11,000원 결제" }));
    expect((await screen.findByRole("alert")).textContent).toContain("다시 열면");
    expect(play.complete).toHaveBeenCalledWith("fail");
    expect(onCharged).not.toHaveBeenCalled();
  });

  it("explains a payment that is still waiting for approval", async () => {
    stubFetch({ verify: () => Response.json({ ok: true, status: "pending", order: null }) });
    render(<GooglePlayCoinCheckout />);
    fireEvent.click(await screen.findByRole("button", { name: "11,000원 결제" }));
    expect(await screen.findByText(/아직 승인되지 않았습니다/)).toBeTruthy();
  });

  it("recovers purchases left unprocessed when the window opens", async () => {
    const fetchMock = stubFetch({
      verify: (body) =>
        Response.json({
          ok: true,
          status: body.purchaseToken === "token-left-1" ? "granted" : "already_granted",
          order: { coinAmount: 2_000 },
        }),
    });
    play.listPurchases.mockResolvedValue([
      { itemId: "coin_2000", purchaseToken: "token-left-1" },
      { itemId: "coin_1000", purchaseToken: "token-left-2" },
    ]);
    const onCharged = vi.fn();
    render(<GooglePlayCoinCheckout onCharged={onCharged} />);

    expect(await screen.findByText("처리되지 않았던 결제 1건의 코인을 넣었습니다.")).toBeTruthy();
    expect(verifyCalls(fetchMock)).toEqual([
      { sku: "coin_2000", purchaseToken: "token-left-1" },
      { sku: "coin_1000", purchaseToken: "token-left-2" },
    ]);
    expect(onCharged).toHaveBeenCalledTimes(1);
  });

  it("shows the payment history with a refund request", async () => {
    stubFetch({
      orders: [
        {
          orderId: "gp_order1",
          orderName: "무슨 코인 1,000개",
          coinAmount: 1_000,
          amountKrw: 11_000,
          status: "paid",
          method: "Google Play",
          requestedAt: "2026-12-13T00:00:00.000Z",
          refundableCoins: 1_000,
          refundStatus: null,
        },
      ],
    });
    render(<GooglePlayCoinCheckout />);
    expect(await screen.findByText("무슨 코인 1,000개")).toBeTruthy();
    expect(screen.getByText("11,000원 · 결제 완료")).toBeTruthy();
    expect(screen.getByRole("button", { name: "환불 요청" })).toBeTruthy();
  });
});

describe("coin charge panel", () => {
  it("shows Toss checkout in a browser tab", async () => {
    stubFetch({});
    // 일반 브라우저 탭에서는 Google Play 결제 서비스가 응답하지 않는다.
    play.getService.mockRejectedValue(new Error("unsupported context"));
    render(<MuseunCoinChargePanel />);
    expect(await screen.findByLabelText("금액 직접 입력")).toBeTruthy();
    expect(screen.queryByText(/최신 버전으로 업데이트/)).toBeNull();
  });

  it("shows Toss checkout in a browser without the Digital Goods API", async () => {
    stubFetch({});
    vi.stubGlobal("getDigitalGoodsService", undefined);
    render(<MuseunCoinChargePanel />);
    expect(await screen.findByLabelText("금액 직접 입력")).toBeTruthy();
  });

  it("switches to Google Play when an unmarked tab turns out to be the app", async () => {
    // 알림이나 링크로 앱이 열려 표시가 빠졌어도 Google Play 결제가 응답하면 앱이다.
    stubFetch({});
    render(<MuseunCoinChargePanel />);
    expect(await screen.findByRole("button", { name: "11,000원 결제" })).toBeTruthy();
    expect(screen.queryByLabelText("금액 직접 입력")).toBeNull();
    expect(document.documentElement.getAttribute(APP_CHANNEL_ATTRIBUTE)).toBe("android");
  });

  it("never shows Toss checkout in the Android app", async () => {
    document.documentElement.setAttribute(APP_CHANNEL_ATTRIBUTE, "android");
    stubFetch({});
    render(<MuseunCoinChargePanel />);
    expect(await screen.findByRole("button", { name: "11,000원 결제" })).toBeTruthy();
    expect(screen.queryByLabelText("금액 직접 입력")).toBeNull();
    expect(screen.queryByRole("button", { name: "10,000원 결제" })).toBeNull();
  });

  it("does not fall back to Toss when the app cannot use Google Play billing", async () => {
    document.documentElement.setAttribute(APP_CHANNEL_ATTRIBUTE, "android");
    stubFetch({});
    play.getService.mockRejectedValue(new Error("unsupported context"));
    render(<MuseunCoinChargePanel />);
    expect(await screen.findByText(/최신 버전으로 업데이트/)).toBeTruthy();
    expect(screen.queryByLabelText("금액 직접 입력")).toBeNull();
  });
});
