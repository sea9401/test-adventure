import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rules: null as unknown,
  eventCount: 0,
  gameName: "대상 모험가" as string | null,
  lock: vi.fn(async () => ({} as unknown)),
  upsert: vi.fn(
    async (_tx: unknown, _userId: string, _key: string, _value: unknown) => {},
  ),
  audit: vi.fn(async (_entry: unknown) => {}),
  signal: vi.fn((_options: unknown) => {}),
  transaction: vi.fn(),
  where: vi.fn(),
  tx: { kind: "transaction" },
}));

vi.mock("@/lib/server/opsSettings", () => ({
  readActivityAutoWatchRules: vi.fn(async () => mocks.rules),
}));
vi.mock("@/lib/server/adminAudit", () => ({ logAdminAction: mocks.audit }));
vi.mock("@/lib/server/opsAlert", () => ({ recordOpsSignal: mocks.signal }));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: mocks.lock,
  upsertSave: mocks.upsert,
}));
vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: mocks.where })) })),
    transaction: mocks.transaction,
  },
}));

import {
  ACTIVITY_GUARD_KEY,
  activeActivityWatch,
  emptyActivityGuardState,
  parseActivityGuardState,
  setActivityWatch,
} from "@/lib/server/activityGuard";
import {
  AUTO_WATCH_ADMIN_LABEL,
  applyAutoWatchIfDue,
} from "./activityAutoWatch";

const DAY_MS = 24 * 60 * 60_000;
const NOW = 1_800_000_000_000;
const SIGNAL = { action: "v2:fishing:input-integrity", reason: "scripted_input" };
const RULES = { signals: [SIGNAL], minEvents: 3, withinDays: 7, watchDays: 7 };

describe("applyAutoWatchIfDue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rules = RULES;
    mocks.eventCount = 3;
    mocks.gameName = "대상 모험가";
    mocks.lock.mockResolvedValue({});
    // 첫 조회는 기록 수, 다음 조회는 계정 이름.
    mocks.where.mockImplementation(() => {
      const count = Promise.resolve([{ count: mocks.eventCount }]);
      return Object.assign(count, {
        limit: async () => [{ gameName: mocks.gameName }],
      });
    });
    mocks.transaction.mockImplementation(
      async (callback: (tx: typeof mocks.tx) => Promise<unknown>) =>
        callback(mocks.tx),
    );
  });

  it("운영 설정이 없으면 아무것도 하지 않는다", async () => {
    mocks.rules = null;
    await applyAutoWatchIfDue({ userId: "u1", ...SIGNAL }, NOW);
    expect(mocks.where).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("설정에 없는 기록이나 계정 없는 기록은 세지 않는다", async () => {
    await applyAutoWatchIfDue({ userId: "u1", action: "v2:fishing:human-check", reason: "x" }, NOW);
    await applyAutoWatchIfDue({ userId: null, ...SIGNAL }, NOW);
    expect(mocks.where).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("기간 안 기록이 기준 횟수에 못 미치면 걸지 않는다", async () => {
    mocks.eventCount = 2;
    await applyAutoWatchIfDue({ userId: "u1", ...SIGNAL }, NOW);
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("기준 횟수에 닿으면 집중 확인을 걸고 감사 기록과 운영 알림을 남긴다", async () => {
    await applyAutoWatchIfDue({ userId: "u1", ...SIGNAL }, NOW);

    expect(mocks.lock).toHaveBeenCalledWith(mocks.tx, "u1", ACTIVITY_GUARD_KEY, {});
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
    const [, userId, key, value] = mocks.upsert.mock.calls[0];
    expect([userId, key]).toEqual(["u1", ACTIVITY_GUARD_KEY]);
    expect(activeActivityWatch(parseActivityGuardState(value), NOW)).toEqual({
      setAt: NOW,
      until: NOW + 7 * DAY_MS,
    });
    expect(mocks.audit).toHaveBeenCalledWith({
      adminEmail: AUTO_WATCH_ADMIN_LABEL,
      action: "activity-watch.set",
      targetUserId: "u1",
      detail: {
        gameName: "대상 모험가",
        days: 7,
        until: NOW + 7 * DAY_MS,
        auto: true,
        events: 3,
        signal: "v2:fishing:input-integrity:scripted_input",
      },
    });
    expect(mocks.signal).toHaveBeenCalledWith(
      expect.objectContaining({
        alertType: "abuse.auto_watch",
        threshold: 1,
        detail: expect.objectContaining({ userId: "u1", events: 3, days: 7 }),
      }),
    );
  });

  it("이미 집중 확인이 걸려 있으면 기간을 다시 늘리거나 알리지 않는다", async () => {
    mocks.lock.mockResolvedValue(
      setActivityWatch(emptyActivityGuardState(), NOW + 2 * DAY_MS, NOW - DAY_MS),
    );
    await applyAutoWatchIfDue({ userId: "u1", ...SIGNAL }, NOW);
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.signal).not.toHaveBeenCalled();
  });

  it("도중에 실패해도 기록을 남긴 쪽으로 오류를 넘기지 않는다", async () => {
    mocks.transaction.mockRejectedValue(new Error("db down"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      applyAutoWatchIfDue({ userId: "u1", ...SIGNAL }, NOW),
    ).resolves.toBeUndefined();
    error.mockRestore();
  });
});
