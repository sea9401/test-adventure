import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  gate: vi.fn(async () => null as Response | null),
  currentAdminEmail: vi.fn(async () => "owner@example.com"),
  audit: vi.fn(async () => {}),
  read: vi.fn(async () => ({} as unknown)),
  lock: vi.fn(async () => ({} as unknown)),
  upsert: vi.fn(
    async (_tx: unknown, _userId: string, _key: string, _value: unknown) => {},
  ),
  transaction: vi.fn(),
  targetRows: [
    { id: "target-user", gameName: "대상 모험가" },
  ] as Array<{ id: string; gameName: string | null }>,
  tx: { kind: "transaction" },
}));

vi.mock("@/lib/server/isAdmin", () => ({
  requireAdminRole: mocks.gate,
  currentAdminEmail: mocks.currentAdminEmail,
}));
vi.mock("@/lib/server/adminAudit", () => ({ logAdminAction: mocks.audit }));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: mocks.read,
  lockSaveForUpdate: mocks.lock,
  upsertSave: mocks.upsert,
}));
vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => mocks.targetRows),
        })),
      })),
    })),
    transaction: mocks.transaction,
  },
}));

import {
  ACTIVITY_WATCH_CHECKPOINT_RANGE,
  activeActivityWatch,
  activityGuardView,
  emptyActivityGuardState,
  parseActivityGuardState,
  setActivityWatch,
} from "@/lib/server/activityGuard";
import { DELETE, GET, POST } from "./route";

const DAY_MS = 24 * 60 * 60_000;

function jsonRequest(method: "POST" | "DELETE", body: unknown): Request {
  return new Request("http://test/api/admin/users/activity-watch", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("/api/admin/users/activity-watch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.gate.mockResolvedValue(null);
    mocks.targetRows = [{ id: "target-user", gameName: "대상 모험가" }];
    mocks.read.mockResolvedValue({});
    mocks.lock.mockResolvedValue({});
    mocks.transaction.mockImplementation(
      async (callback: (tx: typeof mocks.tx) => Promise<unknown>) =>
        callback(mocks.tx),
    );
  });

  it("최고 관리자가 아니면 조회·설정·해제를 모두 막는다", async () => {
    mocks.gate.mockResolvedValue(
      Response.json({ ok: false, error: "forbidden" }, { status: 403 }),
    );
    const responses = await Promise.all([
      GET(new Request("http://test/api/admin/users/activity-watch?userId=target-user")),
      POST(jsonRequest("POST", { userId: "target-user", days: 30 })),
      DELETE(jsonRequest("DELETE", { userId: "target-user" })),
    ]);
    expect(responses.map((response) => response.status)).toEqual([403, 403, 403]);
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("걸려 있는 집중 확인과 주기 범위를 조회한다", async () => {
    const now = Date.now();
    mocks.read.mockResolvedValue(
      setActivityWatch(emptyActivityGuardState(), now + 7 * DAY_MS, now),
    );
    const response = await GET(
      new Request("http://test/api/admin/users/activity-watch?userId=target-user"),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      watch: { setAt: now, until: now + 7 * DAY_MS },
      checkpointRange: ACTIVITY_WATCH_CHECKPOINT_RANGE,
    });
  });

  it("기간이 지난 집중 확인은 없는 것으로 조회한다", async () => {
    const now = Date.now();
    mocks.read.mockResolvedValue(
      setActivityWatch(emptyActivityGuardState(), now - 1, now - DAY_MS),
    );
    const response = await GET(
      new Request("http://test/api/admin/users/activity-watch?userId=target-user"),
    );
    await expect(response.json()).resolves.toMatchObject({ watch: null });
  });

  it("기간을 정해 집중 확인을 걸고 감사 기록을 남긴다", async () => {
    const before = Date.now();
    const response = await POST(
      jsonRequest("POST", { userId: "target-user", days: 30 }),
    );
    expect(response.status).toBe(200);

    const saved = parseActivityGuardState(mocks.upsert.mock.calls[0]?.[3]);
    const watch = activeActivityWatch(saved, Date.now());
    expect(watch?.until).toBeGreaterThanOrEqual(before + 30 * DAY_MS);
    expect(
      activityGuardView(saved, "fishing").checkpointTarget,
    ).toBeLessThanOrEqual(ACTIVITY_WATCH_CHECKPOINT_RANGE[1]);
    expect(activityGuardView(saved, "fishing").riskScore).toBe(0);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        adminEmail: "owner@example.com",
        action: "activity-watch.set",
        targetUserId: "target-user",
        detail: expect.objectContaining({ gameName: "대상 모험가", days: 30 }),
      }),
    );
  });

  it.each([0, 366, 1.5, "30", null])(
    "기간 %p 는 받지 않는다",
    async (days) => {
      const response = await POST(
        jsonRequest("POST", { userId: "target-user", days }),
      );
      expect(response.status).toBe(400);
      expect(mocks.upsert).not.toHaveBeenCalled();
    },
  );

  it("없는 유저에게는 걸지 않는다", async () => {
    mocks.targetRows = [];
    const response = await POST(
      jsonRequest("POST", { userId: "ghost", days: 30 }),
    );
    expect(response.status).toBe(404);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("해제하면 표시를 지우고 감사 기록을 남긴다", async () => {
    const now = Date.now();
    mocks.lock.mockResolvedValue(
      setActivityWatch(emptyActivityGuardState(), now + 7 * DAY_MS, now),
    );
    const response = await DELETE(
      jsonRequest("DELETE", { userId: "target-user" }),
    );
    await expect(response.json()).resolves.toEqual({ ok: true, changed: true });
    expect(mocks.upsert.mock.calls[0]?.[3]).not.toHaveProperty("watch");
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "activity-watch.clear",
        detail: expect.objectContaining({ changed: true }),
      }),
    );
  });

  it("걸려 있지 않으면 저장하지 않고 변화 없음으로 답한다", async () => {
    const response = await DELETE(
      jsonRequest("DELETE", { userId: "target-user" }),
    );
    await expect(response.json()).resolves.toEqual({ ok: true, changed: false });
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
