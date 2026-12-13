import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ config: vi.fn(), run: vi.fn(), alert: vi.fn() }));
vi.mock("@/lib/server/googlePlayConfig", () => ({ readGooglePlayBillingConfig: mocks.config }));
vi.mock("@/lib/server/googlePlayBilling", () => ({ runGooglePlayBillingMaintenance: mocks.run }));
vi.mock("@/lib/server/opsAlert", () => ({ sendOpsAlert: mocks.alert }));
import { POST } from "./route";

function call(authorized = true) {
  return POST(
    new Request("http://localhost/api/v2/cron/google-play-billing", {
      method: "POST",
      headers: authorized ? { Authorization: "Bearer test-cron-secret" } : {},
    }),
  );
}

describe("POST /api/v2/cron/google-play-billing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    mocks.config.mockReturnValue({ mode: "live" });
    mocks.run.mockResolvedValue({
      consume: { status: "fulfilled", value: { consumed: 2, failed: 0, staleOrderIds: [] } },
      voided: { status: "fulfilled", value: { seen: 3, canceled: 1, reviewRequired: 0 } },
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses requests without the cron secret", async () => {
    const response = await call(false);
    expect(response.status).toBe(401);
    expect(mocks.run).not.toHaveBeenCalled();
  });

  it("does nothing while Google Play billing is disabled", async () => {
    mocks.config.mockReturnValue(null);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, skipped: true });
    expect(mocks.run).not.toHaveBeenCalled();
  });

  it("reports what it consumed and revoked", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      consume: { consumed: 2, failed: 0, staleOrderIds: [] },
      voided: { seen: 3, canceled: 1, reviewRequired: 0 },
    });
    expect(mocks.alert).not.toHaveBeenCalled();
  });

  it("alerts when a purchase stays unconsumed past 48 hours", async () => {
    mocks.run.mockResolvedValue({
      consume: { status: "fulfilled", value: { consumed: 0, failed: 1, staleOrderIds: ["gp_1"] } },
      voided: { status: "fulfilled", value: { seen: 0, canceled: 0, reviewRequired: 0 } },
    });
    expect((await call()).status).toBe(200);
    expect(mocks.alert).toHaveBeenCalledWith(
      expect.stringContaining("Google Play"),
      expect.objectContaining({ orderIds: ["gp_1"] }),
    );
  });

  it("alerts when a revoked purchase needs review", async () => {
    await call();
    expect(mocks.alert).not.toHaveBeenCalled();
    mocks.run.mockResolvedValue({
      consume: { status: "fulfilled", value: { consumed: 0, failed: 0, staleOrderIds: [] } },
      voided: { status: "fulfilled", value: { seen: 2, canceled: 0, reviewRequired: 2 } },
    });
    await call();
    expect(mocks.alert).toHaveBeenCalledWith(
      expect.stringContaining("Google Play"),
      expect.objectContaining({ reviewRequired: 2 }),
    );
  });

  it("fails the run when either half fails, keeping the other half's result", async () => {
    mocks.run.mockResolvedValue({
      consume: { status: "fulfilled", value: { consumed: 1, failed: 0, staleOrderIds: [] } },
      voided: { status: "rejected", reason: new Error("HTTP_503") },
    });
    const response = await call();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      consume: { consumed: 1, failed: 0, staleOrderIds: [] },
      voided: { error: "HTTP_503" },
    });
  });
});
