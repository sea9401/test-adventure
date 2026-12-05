import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userId: "user-1" as string | null,
  abuse: vi.fn(),
}));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => mocks.userId),
}));
vi.mock("@/lib/server/abuseLog", () => ({
  recordAbuseEventSoon: mocks.abuse,
  clientIpFromRequest: () => "203.0.113.7",
}));

import { resetUserRateLimitForTests } from "@/lib/server/userRateLimit";
import { POST } from "./route";

function request(body: unknown): Request {
  return new Request(
    "https://example.test/api/v2/activity-verification/input-signal",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

describe("POST /api/v2/activity-verification/input-signal", () => {
  beforeEach(() => {
    mocks.userId = "user-1";
    mocks.abuse.mockClear();
    resetUserRateLimitForTests();
  });

  it("로그인하지 않았으면 거부한다", async () => {
    mocks.userId = null;
    const res = await POST(request({ activity: "dangerous_fishing" }));
    expect(res.status).toBe(401);
    expect(mocks.abuse).not.toHaveBeenCalled();
  });

  it("모르는 활동은 거부한다", async () => {
    const res = await POST(request({ activity: "cooking" }));
    expect(res.status).toBe(400);
    expect(mocks.abuse).not.toHaveBeenCalled();
  });

  it.each(["mining", "woodcutting"] as const)(
    "%s 시작에서 걸러낸 입력도 기록한다",
    async (activity) => {
      const res = await POST(request({ activity }));
      expect(res.status).toBe(200);
      expect(mocks.abuse).toHaveBeenCalledWith({
        userId: "user-1",
        ip: "203.0.113.7",
        action: `v2:${activity}:input-integrity`,
        reason: "scripted_input",
      });
    },
  );

  it("걸러낸 입력을 계정별로 기록한다", async () => {
    const res = await POST(request({ activity: "dangerous_fishing" }));
    expect(res.status).toBe(200);
    expect(mocks.abuse).toHaveBeenCalledWith({
      userId: "user-1",
      ip: "203.0.113.7",
      action: "v2:dangerous_fishing:input-integrity",
      reason: "scripted_input",
    });
  });

  it("같은 계정·활동은 한 시간에 한 번만 기록하고 응답은 같다", async () => {
    await POST(request({ activity: "fishing" }));
    const again = await POST(request({ activity: "fishing" }));
    expect(again.status).toBe(200);
    expect(mocks.abuse).toHaveBeenCalledTimes(1);

    await POST(request({ activity: "dangerous_fishing" }));
    expect(mocks.abuse).toHaveBeenCalledTimes(2);
  });
});
