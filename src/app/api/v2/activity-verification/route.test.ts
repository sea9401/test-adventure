import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  state: {} as unknown,
  saved: null as unknown,
  abuse: vi.fn(),
  turnstile: vi.fn(async () => ({ ok: true as const })),
  hcaptcha: vi.fn(async () => ({ ok: true as const })),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: async (run: (tx: unknown) => Promise<unknown>) => run({}),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "user-1"),
}));
vi.mock("@/lib/server/abuseLog", () => ({
  recordAbuseEventSoon: mocks.abuse,
  clientIpFromRequest: () => "203.0.113.7",
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(async () => mocks.state),
  lockSaveForUpdate: vi.fn(async () => mocks.state),
  upsertSave: vi.fn(async (_tx: unknown, _user: string, _key: string, value: unknown) => {
    mocks.saved = value;
  }),
}));
vi.mock("@/lib/server/turnstile", () => ({
  turnstileConfig: () => ({ configured: true, siteKey: "site" }),
  verifyTurnstileToken: mocks.turnstile,
}));
vi.mock("@/lib/server/hcaptcha", () => ({
  hcaptchaConfig: () => ({ configured: true, siteKey: "captcha-site" }),
  verifyHcaptchaToken: mocks.hcaptcha,
}));

import {
  emptyActivityGuardState,
  recordActivityCompletion,
  setActivityWatch,
  type ActivityGuardState,
} from "@/lib/server/activityGuard";
import { resetUserRateLimitForTests } from "@/lib/server/userRateLimit";
import { POST } from "./route";

const DAY = 86_400_000;

function request(body: unknown): Request {
  return new Request("https://example.test/api/v2/activity-verification", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// 평소 확인이 뜰 때까지 채광을 이어 간 상태를 만든다.
function stateWithDueCheck(start: ActivityGuardState, startAt: number) {
  let state = start;
  let now = startAt;
  for (let count = 0; count < 2_000; count += 1) {
    now += 5_000 + ((count * 977) % 4_000);
    const update = recordActivityCompletion(state, "mining", now);
    state = update.state;
    if (update.checkpointNewlyRequired) return state;
  }
  throw new Error("확인이 뜨지 않았다");
}

describe("POST /api/v2/activity-verification", () => {
  beforeEach(() => {
    mocks.saved = null;
    mocks.abuse.mockClear();
    mocks.turnstile.mockClear();
    mocks.hcaptcha.mockClear();
    resetUserRateLimitForTests();
  });

  it("집중 적용 중인 계정은 그림 맞추기 없이 평소 확인을 통과할 수 없다", async () => {
    const now = Date.now();
    mocks.state = stateWithDueCheck(
      setActivityWatch(emptyActivityGuardState(), now + 30 * DAY, now - DAY, () => 0),
      now - DAY,
    );

    const res = await POST(request({ activity: "mining", token: "turnstile" }));

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: "captcha_verification_required",
    });
    expect(mocks.turnstile).not.toHaveBeenCalled();
    expect(mocks.saved).toBeNull();
  });

  it("집중 적용 중인 계정은 그림 맞추기까지 확인한 뒤 통과시킨다", async () => {
    const now = Date.now();
    mocks.state = stateWithDueCheck(
      setActivityWatch(emptyActivityGuardState(), now + 30 * DAY, now - DAY, () => 0),
      now - DAY,
    );

    const res = await POST(
      request({ activity: "mining", token: "turnstile", captchaToken: "puzzle" }),
    );

    expect(res.status).toBe(200);
    expect(mocks.hcaptcha).toHaveBeenCalledWith(
      expect.objectContaining({ token: "puzzle" }),
    );
    expect(mocks.saved).not.toBeNull();
  });

  it("걸려 있지 않은 계정의 평소 확인은 기본 확인만으로 통과한다", async () => {
    mocks.state = stateWithDueCheck(emptyActivityGuardState(), Date.now() - DAY);

    const res = await POST(request({ activity: "mining", token: "turnstile" }));

    expect(res.status).toBe(200);
    expect(mocks.turnstile).toHaveBeenCalledTimes(1);
    expect(mocks.hcaptcha).not.toHaveBeenCalled();
  });
});
