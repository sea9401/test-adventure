import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  results: [] as unknown[][],
  select: vi.fn(),
  saves: {} as Record<string, unknown>,
  ensureUser: vi.fn(),
}));

vi.mock("@/db", () => ({ db: { select: mocks.select } }));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: mocks.ensureUser }));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(async (_db: unknown, _userId: string, key: string, fallback: unknown) =>
    mocks.saves[key] ?? fallback,
  ),
}));

import { FARM_CROPS, FARM_SAVE_KEY, emptyFarmState, plantCrop } from "@/adventure/v2/farm";
import {
  FARM_READY_NOTIFICATION_SAVE_KEY,
  acknowledgeReadyFarmPlots,
} from "@/adventure/v2/farmReadyNotification";
import type { V2NotificationEntry } from "@/lib/v2-notification-config";
import { GET } from "./route";

type Body = { ok: boolean; notifications: V2NotificationEntry[]; unreadCount: number };

async function read(): Promise<Body> {
  const response = await GET(new Request("http://localhost/api/v2/notifications"));
  return (await response.json()) as Body;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.ensureUser.mockResolvedValue("u-notif");
  mocks.saves = {};
  mocks.results = [[{ unreadCount: 0 }], []];
  mocks.select.mockImplementation(() => {
    const rows = mocks.results.shift() ?? [];
    const query: Record<string, unknown> = {};
    for (const method of ["from", "where", "orderBy", "limit"]) query[method] = vi.fn(() => query);
    query.then = (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject);
    return query;
  });
});

describe("알림 목록 API", () => {
  const plantedAt = Date.now() - FARM_CROPS.wheat.growMs - 60_000;
  const farm = plantCrop(emptyFarmState(plantedAt), "plot-1", "wheat", plantedAt);

  it("확인하지 않은 농장 수확 알림은 안 읽은 알림으로 센다", async () => {
    mocks.saves = { [FARM_SAVE_KEY]: farm };
    const body = await read();
    expect(body.unreadCount).toBe(1);
    expect(body.notifications).toMatchObject([{ type: "farm_ready", readAt: null }]);
  });

  it("확인했지만 아직 거두지 않은 작물은 읽은 알림으로 남기고 세지 않는다", async () => {
    mocks.saves = {
      [FARM_SAVE_KEY]: farm,
      [FARM_READY_NOTIFICATION_SAVE_KEY]: acknowledgeReadyFarmPlots(farm, null).state,
    };
    const body = await read();
    expect(body.unreadCount).toBe(0);
    expect(body.notifications).toMatchObject([{ type: "farm_ready", payload: { readyCount: 1 } }]);
    expect(body.notifications[0]!.readAt).toEqual(expect.any(Number));
  });

  it("거둔 뒤에는 남기지 않는다", async () => {
    mocks.saves = { [FARM_SAVE_KEY]: emptyFarmState(plantedAt) };
    expect(await read()).toMatchObject({ notifications: [], unreadCount: 0 });
  });
});
