import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saves: new Map<string, unknown>(),
  userId: "active-preset-user" as string | null,
}));

vi.mock("@/db", () => ({ db: {} }));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => mocks.userId),
}));

vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(async (_executor: unknown, _userId: string, key: string, fallback: unknown) =>
    mocks.saves.has(key) ? mocks.saves.get(key) : fallback),
}));

import { GET } from "./route";

const RING = "v2_unexplored_battle_revenge_ring";
const preset = (name: string, skills: string[], ring: string) => ({
  name,
  savedAt: "2026-12-19T00:00:00.000Z",
  skills,
  pattern: null,
  equipment: { ring },
});

describe("GET /api/v2/me/active-preset", () => {
  beforeEach(() => {
    mocks.saves.clear();
    mocks.userId = "active-preset-user";
  });

  it("로그인하지 않으면 401", async () => {
    mocks.userId = null;
    const response = await GET();
    expect(response.status).toBe(401);
  });

  it("지금 스킬·패턴·장비와 같은 전투 프리셋 이름을 돌려준다", async () => {
    mocks.saves.set("combat-loadout-presets.v1", [preset("독왕 양면", ["v2c_martial_combo"], "r1"), preset("토벌전", ["v2c_martial_combo"], "r2")]);
    mocks.saves.set("skills.v2", { learned: ["v2c_martial_combo"], equipped: ["v2c_martial_combo"] });
    mocks.saves.set("equipment.v2", { owned: [{ iid: "r1", id: RING }, { iid: "r2", id: RING }], equipped: { ring: "r2" } });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, activePreset: { name: "토벌전", hasPresets: true } });
  });

  it("프리셋을 저장하지 않았으면 hasPresets가 false", async () => {
    mocks.saves.set("skills.v2", { learned: ["v2c_martial_combo"], equipped: ["v2c_martial_combo"] });
    const response = await GET();
    expect(await response.json()).toEqual({ ok: true, activePreset: { name: null, hasPresets: false } });
  });
});
