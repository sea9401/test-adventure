import { describe, expect, it, vi } from "vitest";
import {
  createGooglePlayPublisherClient,
  GooglePlayApiError,
} from "./googlePlayPublisher";

type FetchArgs = [input: string | URL | Request, init?: RequestInit];

function client(fetchImpl: (...args: FetchArgs) => Promise<Response>) {
  return createGooglePlayPublisherClient({
    packageName: "com.msmsge.game",
    getAccessToken: async () => "ya29.token",
    fetchImpl,
  });
}

const BASE =
  "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.msmsge.game";

describe("Google Play publisher client", () => {
  it("reads a product purchase", async () => {
    const fetchImpl = vi.fn(async (..._args: FetchArgs) =>
      Response.json({
        purchaseTimeMillis: "1800000000000",
        purchaseState: 0,
        consumptionState: 0,
        orderId: "GPA.1234-5678-9012-34567",
        productId: "coin_1000",
        acknowledgementState: 0,
      }),
    );
    const purchase = await client(fetchImpl).getProductPurchase("coin_1000", "tok/en+1");

    expect(purchase).toEqual({
      purchaseState: 0,
      consumptionState: 0,
      orderId: "GPA.1234-5678-9012-34567",
      purchaseType: null,
      productId: "coin_1000",
      quantity: 1,
      purchaseTimeMillis: 1_800_000_000_000,
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${BASE}/purchases/products/coin_1000/tokens/tok%2Fen%2B1`);
    expect(init?.method).toBe("GET");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer ya29.token");
  });

  it("keeps the test purchase marker and the quantity", async () => {
    const purchase = await client(async () =>
      Response.json({ purchaseState: 2, consumptionState: 0, purchaseType: 0, quantity: 3 }),
    ).getProductPurchase("coin_1000", "token");
    expect(purchase).toMatchObject({
      purchaseState: 2,
      purchaseType: 0,
      quantity: 3,
      orderId: null,
      productId: null,
      purchaseTimeMillis: null,
    });
  });

  it("consumes a purchase and refunds an order with an empty POST", async () => {
    const fetchImpl = vi.fn(async (..._args: FetchArgs) => new Response(null, { status: 204 }));
    const play = client(fetchImpl);
    await play.consumeProductPurchase("coin_2000", "token-2");
    await play.refundOrder("GPA.1234-5678-9012-34567");

    expect(fetchImpl.mock.calls.map(([url, init]) => [String(url), init?.method])).toEqual([
      [`${BASE}/purchases/products/coin_2000/tokens/token-2:consume`, "POST"],
      [`${BASE}/orders/GPA.1234-5678-9012-34567:refund?revoke=true`, "POST"],
    ]);
  });

  it("lists voided in-app purchases page by page", async () => {
    const fetchImpl = vi.fn(async (..._args: FetchArgs) =>
      Response.json({
        tokenPagination: { nextPageToken: "page-2" },
        voidedPurchases: [
          {
            purchaseToken: "token-a",
            orderId: "GPA.1",
            voidedTimeMillis: "1800000100000",
            voidedSource: 0,
            voidedReason: 1,
          },
          { orderId: "GPA.broken" },
        ],
      }),
    );
    const page = await client(fetchImpl).listVoidedPurchases({
      startTimeMillis: 1_800_000_000_000,
      pageToken: "page-1",
    });

    expect(page).toEqual({
      purchases: [
        { purchaseToken: "token-a", orderId: "GPA.1", voidedTimeMillis: 1_800_000_100_000 },
      ],
      nextPageToken: "page-2",
    });
    const url = new URL(String(fetchImpl.mock.calls[0][0]));
    expect(url.pathname).toBe(
      "/androidpublisher/v3/applications/com.msmsge.game/purchases/voidedpurchases",
    );
    expect(url.searchParams.get("startTime")).toBe("1800000000000");
    expect(url.searchParams.get("type")).toBe("0");
    expect(url.searchParams.get("token")).toBe("page-1");
  });

  it("returns an empty page when nothing was voided", async () => {
    expect(
      await client(async () => Response.json({})).listVoidedPurchases({
        startTimeMillis: 1,
      }),
    ).toEqual({ purchases: [], nextPageToken: null });
  });

  it("treats a rejected token as a clear error", async () => {
    const error = await client(async () =>
      Response.json(
        { error: { code: 400, status: "INVALID_ARGUMENT", message: "Invalid Value" } },
        { status: 400 },
      ),
    )
      .getProductPurchase("coin_1000", "bad")
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GooglePlayApiError);
    expect(error).toMatchObject({ code: "INVALID_ARGUMENT", status: 400, ambiguous: false });
  });

  it.each([429, 500, 503])("treats HTTP %i as ambiguous", async (status) => {
    await expect(
      client(async () => new Response("busy", { status })).consumeProductPurchase("coin_1000", "t"),
    ).rejects.toMatchObject({ ambiguous: true, status });
  });

  it("treats a network failure and an unreadable body as ambiguous", async () => {
    await expect(
      client(async () => {
        throw new Error("ECONNRESET");
      }).getProductPurchase("coin_1000", "t"),
    ).rejects.toMatchObject({ code: "NETWORK_ERROR", ambiguous: true });
    await expect(
      client(async () => new Response("<html>", { status: 200 })).getProductPurchase("coin_1000", "t"),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE", ambiguous: true });
    await expect(
      client(async () => Response.json({ purchaseState: 7 })).getProductPurchase("coin_1000", "t"),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE", ambiguous: true });
  });
});
