import { beforeEach, describe, expect, it, vi } from "vitest";
import { FISHING_TRAP_KEY } from "@/adventure/v2/fishingTrap";

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "angler-1"),
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(),
}));
vi.mock("@/lib/server/dangerousFishingService", () => ({
  readDangerousFishingView: vi.fn(async () => ({ ok: true, now: 1, activeAutoActivity: null })),
}));

import { readSave } from "@/lib/server/savesKv";
import { GET } from "./route";

const saves = new Map<string, unknown>();

beforeEach(() => {
  saves.clear();
  vi.mocked(readSave).mockImplementation(
    async (_tx: unknown, _userId: string, key: string, fallback: unknown) =>
      (saves.get(key) ?? fallback) as never,
  );
});

describe("위험 해역 상태의 통발 표시", () => {
  it("통발이 놓여 있으면 화면이 출항을 미리 끌 수 있게 알린다", async () => {
    // Break caught: 화면이 통발을 몰라 출항 버튼을 켜 두고, 눌러야 거절당한다.
    saves.set(FISHING_TRAP_KEY, { trap: { spotId: "mist_lake", placedAt: 1 } });
    expect(await (await GET()).json()).toEqual({
      ok: true,
      now: 1,
      activeAutoActivity: null,
      trapPlaced: true,
    });
  });

  it("통발이 없으면 놓여 있지 않다고 알린다", async () => {
    expect((await (await GET()).json()).trapPlaced).toBe(false);
  });
});
