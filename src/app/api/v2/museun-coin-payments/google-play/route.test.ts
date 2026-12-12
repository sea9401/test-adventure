import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ensureUser: vi.fn(),
  canUse: vi.fn(),
  config: vi.fn(),
  verify: vi.fn(),
  rateLimit: vi.fn(),
}));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: mocks.ensureUser }));
vi.mock("@/lib/server/museunCoinShopAccess", () => ({ canUseGooglePlayBilling: mocks.canUse }));
vi.mock("@/lib/server/googlePlayConfig", () => ({ readGooglePlayBillingConfig: mocks.config }));
vi.mock("@/lib/server/userRateLimit", () => ({ enforceUserAndIpRateLimit: mocks.rateLimit }));
vi.mock("@/lib/server/googlePlayBilling", () => ({ verifyGooglePlayPurchase: mocks.verify }));
vi.mock("@/lib/server/museunCoinPayments", () => ({
  MuseunCoinPaymentError: class MuseunCoinPaymentError extends Error {
    constructor(public code: string, public status = 400) { super(code); }
  },
}));
import { MuseunCoinPaymentError } from "@/lib/server/museunCoinPayments";
import { GET, POST } from "./route";

const config = { mode: "live", packageName: "com.msmsge.game", clientEmail: "a@b", privateKey: "k" };

function post(body: unknown) {
  return POST(
    new Request("http://x/api/v2/museun-coin-payments/google-play", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("Google Play purchase route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.config.mockReturnValue(config);
    mocks.ensureUser.mockResolvedValue("u1");
    mocks.canUse.mockResolvedValue(true);
    mocks.rateLimit.mockReturnValue(null);
    mocks.verify.mockResolvedValue({ status: "granted", order: { orderId: "gp_1" } });
  });

  it("reports availability to an allowed account", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, mode: "live" });
    expect(mocks.canUse).toHaveBeenCalledWith("u1", "live");
  });

  it("is hidden while billing is disabled", async () => {
    mocks.config.mockReturnValue(null);
    expect((await GET()).status).toBe(404);
    expect((await post({ sku: "coin_1000", purchaseToken: "token-12345" })).status).toBe(404);
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("is hidden from accounts outside the test group", async () => {
    mocks.config.mockReturnValue({ ...config, mode: "test" });
    mocks.canUse.mockResolvedValue(false);
    expect((await GET()).status).toBe(404);
    expect((await post({ sku: "coin_1000", purchaseToken: "token-12345" })).status).toBe(404);
    expect(mocks.canUse).toHaveBeenCalledWith("u1", "test");
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("requires sign-in", async () => {
    mocks.ensureUser.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await post({ sku: "coin_1000", purchaseToken: "token-12345" })).status).toBe(401);
  });

  it("verifies a purchase for the signed-in account", async () => {
    const response = await post({ sku: "coin_1000", purchaseToken: "token-12345" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      status: "granted",
      order: { orderId: "gp_1" },
    });
    expect(mocks.verify).toHaveBeenCalledWith(
      "u1",
      { sku: "coin_1000", purchaseToken: "token-12345" },
      config,
    );
  });

  it.each([
    ["broken JSON", "{"],
    ["a missing token", { sku: "coin_1000" }],
    ["a non-string product", { sku: 1000, purchaseToken: "token-12345" }],
    ["an oversized token", { sku: "coin_1000", purchaseToken: "t".repeat(4097) }],
  ])("rejects %s without asking Google", async (_label, body) => {
    expect((await post(body)).status).toBe(400);
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("passes verification errors through with their status", async () => {
    mocks.verify.mockRejectedValue(new MuseunCoinPaymentError("purchase_token_owned_by_other", 409));
    const response = await post({ sku: "coin_1000", purchaseToken: "token-12345" });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: "purchase_token_owned_by_other" });
  });

  it("stops at the rate limit", async () => {
    mocks.rateLimit.mockReturnValue(new Response(null, { status: 429 }));
    expect((await post({ sku: "coin_1000", purchaseToken: "token-12345" })).status).toBe(429);
    expect(mocks.verify).not.toHaveBeenCalled();
  });
});
