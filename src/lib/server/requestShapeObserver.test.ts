import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_REQUEST_SHAPE_RULES,
  type RequestShapeRules,
} from "@/lib/requestShapeProfile";

const mocks = vi.hoisted(() => ({
  rules: vi.fn<() => Promise<RequestShapeRules>>(),
  abuse: vi.fn(),
  signal: vi.fn(),
}));

vi.mock("@/lib/server/opsSettings", () => ({
  readRequestShapeRules: mocks.rules,
}));
vi.mock("@/lib/server/abuseLog", () => ({
  recordAbuseEventSoon: mocks.abuse,
  clientIpFromRequest: (req: Request) => req.headers.get("x-real-ip"),
}));
vi.mock("@/lib/server/opsAlert", () => ({ recordOpsSignal: mocks.signal }));

import {
  noteRejectedClaim,
  observeRequestShape,
  resetRequestShapeObserverForTests,
} from "./requestShapeObserver";

const RULES: RequestShapeRules = {
  headerRules: [
    {
      route: "sample-route",
      header: "x-sample",
      allowPathPrefixes: ["/play/field"],
      countMissing: false,
      minPerDay: 3,
    },
  ],
  rejectedClaims: { minPerDay: 2 },
};

function request(from: string) {
  return new Request("https://game.test/api/sample", {
    method: "POST",
    headers: { "x-sample": `https://game.test${from}`, "x-real-ip": "203.0.113.9" },
  });
}

beforeEach(() => {
  mocks.rules.mockReset();
  mocks.abuse.mockReset();
  mocks.signal.mockReset();
  mocks.rules.mockResolvedValue(RULES);
  resetRequestShapeObserverForTests();
});

describe("observeRequestShape", () => {
  it("설정이 없으면 어떤 요청도 기록하지 않는다", async () => {
    mocks.rules.mockResolvedValue(EMPTY_REQUEST_SHAPE_RULES);
    for (let i = 0; i < 10; i += 1) {
      await observeRequestShape(request("/profile/info"), "u1", "sample-route");
    }
    expect(mocks.abuse).not.toHaveBeenCalled();
    expect(mocks.signal).not.toHaveBeenCalled();
  });

  it("허용한 화면에서 온 요청은 몇 번이든 기록하지 않는다", async () => {
    for (let i = 0; i < 10; i += 1) {
      await observeRequestShape(request("/play/field/3"), "u1", "sample-route");
    }
    expect(mocks.abuse).not.toHaveBeenCalled();
  });

  it("다른 화면에서 온 요청이 기준에 닿으면 한 번만 기록하고 알린다", async () => {
    await observeRequestShape(request("/profile/info"), "u1", "sample-route");
    await observeRequestShape(request("/profile/bag"), "u1", "sample-route");
    expect(mocks.abuse).not.toHaveBeenCalled();

    await observeRequestShape(request("/profile/info"), "u1", "sample-route");
    expect(mocks.abuse).toHaveBeenCalledTimes(1);
    expect(mocks.abuse).toHaveBeenCalledWith({
      userId: "u1",
      ip: "203.0.113.9",
      action: "v2:request-profile",
      reason: "unexpected_origin",
      detail: {
        route: "sample-route",
        count: 3,
        samples: ["/profile/info", "/profile/bag"],
      },
    });
    expect(mocks.signal).toHaveBeenCalledTimes(1);
    expect(mocks.signal).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "abuse:request-profile:u1",
        alertType: "abuse.request_profile",
        threshold: 1,
        windowMs: 24 * 60 * 60_000,
        detail: expect.objectContaining({
          userId: "u1",
          signal: "unexpected_origin",
          observedCount: 3,
        }),
      }),
    );

    await observeRequestShape(request("/profile/info"), "u1", "sample-route");
    expect(mocks.abuse).toHaveBeenCalledTimes(1);
  });

  it("규칙에 없는 요청 이름은 보지 않는다", async () => {
    for (let i = 0; i < 5; i += 1) {
      await observeRequestShape(request("/profile/info"), "u1", "other-route");
    }
    expect(mocks.abuse).not.toHaveBeenCalled();
  });

  it("설정을 읽지 못해도 요청 처리에 예외를 넘기지 않는다", async () => {
    mocks.rules.mockRejectedValue(new Error("db down"));
    await expect(
      observeRequestShape(request("/profile/info"), "u1", "sample-route"),
    ).resolves.toBeUndefined();
  });
});

describe("규칙 기억", () => {
  it("설정을 잠깐 기억해 요청마다 다시 읽지 않는다", async () => {
    for (let i = 0; i < 3; i += 1) {
      await observeRequestShape(request("/play/field/3"), "u1", "sample-route");
    }
    await noteRejectedClaim({ userId: "u1", source: "quest_bundle", error: "not_complete" });
    expect(mocks.rules).toHaveBeenCalledTimes(1);
  });

  it("기억한 시간이 지나면 설정을 다시 읽는다", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-01T00:00:00.000Z"), toFake: ["Date"] });
    try {
      await observeRequestShape(request("/play/field/3"), "u1", "sample-route");
      vi.setSystemTime(Date.parse("2026-12-01T00:00:29.000Z"));
      await observeRequestShape(request("/play/field/3"), "u1", "sample-route");
      expect(mocks.rules).toHaveBeenCalledTimes(1);

      vi.setSystemTime(Date.parse("2026-12-01T00:00:31.000Z"));
      await observeRequestShape(request("/play/field/3"), "u1", "sample-route");
      expect(mocks.rules).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("noteRejectedClaim", () => {
  it("받을 것이 없는 수령 요청이 기준에 닿으면 한 번만 기록하고 알린다", async () => {
    await noteRejectedClaim({ userId: "u1", source: "quest_bundle", error: "not_complete" });
    expect(mocks.abuse).not.toHaveBeenCalled();

    await noteRejectedClaim({ userId: "u1", source: "mastery_tower", error: "no_reward" });
    expect(mocks.abuse).toHaveBeenCalledTimes(1);
    expect(mocks.abuse).toHaveBeenCalledWith({
      userId: "u1",
      ip: null,
      action: "v2:request-profile",
      reason: "rejected_claim_repeat",
      detail: {
        count: 2,
        samples: ["quest_bundle:not_complete", "mastery_tower:no_reward"],
      },
    });
    expect(mocks.signal).toHaveBeenCalledTimes(1);

    await noteRejectedClaim({ userId: "u1", source: "quest_bundle", error: "not_complete" });
    expect(mocks.abuse).toHaveBeenCalledTimes(1);
  });

  it("거절 반복 기준이 꺼져 있으면 기록하지 않는다", async () => {
    mocks.rules.mockResolvedValue({ ...RULES, rejectedClaims: null });
    for (let i = 0; i < 5; i += 1) {
      await noteRejectedClaim({ userId: "u1", source: "quest_bundle", error: "not_complete" });
    }
    expect(mocks.abuse).not.toHaveBeenCalled();
  });

  it("계정마다 따로 센다", async () => {
    await noteRejectedClaim({ userId: "u1", source: "quest_bundle", error: "not_complete" });
    await noteRejectedClaim({ userId: "u2", source: "quest_bundle", error: "not_complete" });
    expect(mocks.abuse).not.toHaveBeenCalled();
  });
});
