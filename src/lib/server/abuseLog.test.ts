import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  db: {
    insert: vi.fn(),
    select: vi.fn(),
  },
}));
vi.mock("@/lib/server/opsAlert", () => ({ recordOpsSignal: vi.fn() }));
vi.mock("@/lib/server/activityAutoWatch", () => ({
  applyAutoWatchIfDue: vi.fn(async () => {}),
}));

import { db } from "@/db";
import { applyAutoWatchIfDue } from "@/lib/server/activityAutoWatch";
import { clientIpFromRequest, recordAbuseEvent } from "./abuseLog";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("recordAbuseEvent", () => {
  const entry = {
    userId: "u1",
    action: "v2:fishing:input-integrity",
    reason: "scripted_input",
  };

  it("기록을 저장한 뒤 자동 집중 확인 기준을 확인한다", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://test");
    const order: string[] = [];
    vi.mocked(db.insert).mockReturnValue({
      values: vi.fn(async () => {
        order.push("insert");
      }),
    } as never);
    vi.mocked(applyAutoWatchIfDue).mockImplementation(async () => {
      order.push("auto-watch");
    });

    await recordAbuseEvent(entry);

    expect(applyAutoWatchIfDue).toHaveBeenCalledWith(entry);
    expect(order).toEqual(["insert", "auto-watch"]);
  });

  it("기록 저장에 실패하면 자동 집중 확인을 확인하지 않는다", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://test");
    vi.mocked(db.insert).mockReturnValue({
      values: vi.fn(async () => {
        throw new Error("db down");
      }),
    } as never);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await recordAbuseEvent(entry);

    expect(applyAutoWatchIfDue).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("clientIpFromRequest", () => {
  it("Nginx가 덮어쓴 X-Real-IP를 spoof 가능한 전달 체인보다 우선한다", () => {
    const req = new Request("https://example.test", {
      headers: {
        "x-real-ip": "203.0.113.10",
        "x-forwarded-for": "198.51.100.77, 10.0.0.1",
      },
    });
    expect(clientIpFromRequest(req)).toBe("203.0.113.10");
  });

  it("X-Real-IP가 없으면 전달 체인의 오른쪽 끝 주소만 사용한다", () => {
    const req = new Request("https://example.test", {
      headers: { "x-forwarded-for": "198.51.100.77, 203.0.113.20" },
    });
    expect(clientIpFromRequest(req)).toBe("203.0.113.20");
  });

  it("IP 형식이 아닌 임의 헤더 값은 rate-limit key로 받아들이지 않는다", () => {
    const req = new Request("https://example.test", {
      headers: {
        "x-real-ip": "attacker-controlled-key",
        "x-forwarded-for": "also-not-an-ip",
      },
    });
    expect(clientIpFromRequest(req)).toBeNull();
  });
});
