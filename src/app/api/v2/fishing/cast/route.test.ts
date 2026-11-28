import { beforeEach, describe, expect, it, vi } from "vitest";
import { FISHING_SESSION_KEY } from "@/adventure/v2/fishingSession";
import { FISHING_TRAP_KEY } from "@/adventure/v2/fishingTrap";

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "angler-1"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(),
  lockSaveForUpdate: vi.fn(),
  upsertSave: vi.fn(),
}));
vi.mock("@/lib/server/lifeActivityLock", () => ({
  lockAutoGatheringStatesForUpdate: vi.fn(async () => ({})),
  activeAutoGatheringActivity: vi.fn(() => null),
}));
vi.mock("@/lib/server/lifeMajor", async () => {
  const { parseLifeMajorState } = await import("@/adventure/v2/lifeMajor");
  return { readLifeMajorState: vi.fn(async () => parseLifeMajorState(null)) };
});
vi.mock("@/lib/server/opsSettings", () => ({
  readLifeFieldFeatureSettings: vi.fn(async () => ({
    environmentEnabled: false,
    discoveryRewardsEnabled: false,
  })),
}));

import { lockSaveForUpdate, readSave, upsertSave } from "@/lib/server/savesKv";
import { POST } from "./route";

const saves = new Map<string, unknown>();

function cast() {
  return POST(
    new Request("http://localhost/api/v2/fishing/cast", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ spotId: "village_pier" }),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  saves.clear();
  const read = async (_tx: unknown, _userId: string, key: string, fallback: unknown) =>
    saves.get(key) ?? fallback;
  vi.mocked(readSave).mockImplementation(read);
  vi.mocked(lockSaveForUpdate).mockImplementation(read);
  vi.mocked(upsertSave).mockImplementation(async (_tx, _userId, key, value) => {
    saves.set(key, value);
  });
});

describe("찌 던지기와 통발", () => {
  it("통발이 없으면 찌를 던질 수 있다", async () => {
    const response = await cast();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
    expect(saves.has(FISHING_SESSION_KEY)).toBe(true);
  });

  it("통발이 놓여 있으면 거부하고 낚시 세션을 만들지 않는다", async () => {
    saves.set(FISHING_TRAP_KEY, { trap: { spotId: "mist_lake", placedAt: 1 } });
    const response = await cast();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: "trap_active" });
    expect(saves.has(FISHING_SESSION_KEY)).toBe(false);
  });

  it("틀린 통발 세이브는 막지 않는다", async () => {
    saves.set(FISHING_TRAP_KEY, { trap: { spotId: "nowhere", placedAt: 1 } });
    expect((await cast()).status).toBe(200);
  });
});
