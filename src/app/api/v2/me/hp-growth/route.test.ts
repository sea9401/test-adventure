import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: "hp-user" as string | null, saves: new Map<string, unknown>() }));
vi.mock("@/db", () => ({ db: { transaction: async (fn: (tx: unknown) => unknown) => fn({}) } }));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: async () => state.user }));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: async (_tx: unknown, _user: string, key: string, fallback: unknown) =>
    state.saves.has(key) ? structuredClone(state.saves.get(key)) : fallback,
  readSaves: async (_tx: unknown, _user: string, fallbacks: Record<string, unknown>) =>
    Object.fromEntries(Object.keys(fallbacks).map((key) => [key, state.saves.has(key) ? structuredClone(state.saves.get(key)) : fallbacks[key]])),
  upsertSave: async (_tx: unknown, _user: string, key: string, value: unknown) => {
    state.saves.set(key, structuredClone(value));
  },
}));

import { GET } from "./route";

beforeEach(() => {
  state.user = "hp-user";
  state.saves = new Map();
});

describe("GET /api/v2/me/hp-growth", () => {
  it("로그인하지 않았으면 401이다", async () => {
    state.user = null;
    expect((await GET()).status).toBe(401);
  });

  it("저장이 하나도 없으면 0단계이고 아무것도 쓰지 않는다", async () => {
    const body = await (await GET()).json();
    expect(body).toMatchObject({ ok: true, count: 0, newlyUnlocked: [] });
    expect(body.rows).toHaveLength(5);
    expect(state.saves.size).toBe(0);
  });

  it("새로 열린 단계는 한 번만 알린다", async () => {
    state.saves.set("mastery-tower.v1", { lifetimeBestFloor: 70 });
    state.saves.set("character.v2", { unexplored: { achievementIds: ["defeat_tracking_weapon"] } });
    const first = await (await GET()).json();
    expect(first).toMatchObject({ count: 2, newlyUnlocked: ["tower", "personal_boss"] });
    expect(first.rows[0]).toMatchObject({ id: "tower", current: 70, goal: 70, done: true });
    const second = await (await GET()).json();
    expect(second).toMatchObject({ count: 2, newlyUnlocked: [] });
  });

  it("레벨업 경로가 먼저 연 단계도 화면을 열 때 한 번 알린다", async () => {
    state.saves.set("hp-growth-stages.v1", { unlocked: ["storm"], unlockedAt: { storm: 5 }, notified: [] });
    expect((await (await GET()).json()).newlyUnlocked).toEqual(["storm"]);
    expect((await (await GET()).json()).newlyUnlocked).toEqual([]);
    expect(state.saves.get("hp-growth-stages.v1")).toMatchObject({ unlocked: ["storm"], notified: ["storm"] });
  });
});
