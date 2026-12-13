import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ saves: {} as Record<string, unknown>, writes: 0 }));
vi.mock("./savesKv", () => ({
  readSaves: async (_tx: unknown, _user: string, fallbacks: Record<string, unknown>) =>
    Object.fromEntries(Object.keys(fallbacks).map((key) => [key, key in state.saves ? structuredClone(state.saves[key]) : fallbacks[key]])),
  upsertSave: async (_tx: unknown, _user: string, key: string, value: unknown) => {
    state.saves[key] = structuredClone(value);
    state.writes += 1;
  },
}));

import { hpGrowthProgressFromSaves, resolveHpGrowthStages } from "./hpGrowthStages";

beforeEach(() => {
  state.saves = {};
  state.writes = 0;
});

describe("HP 성장 단계 진행도 읽기", () => {
  it("저장이 없으면 전부 0이고 미처치다", () => {
    const empty = { towerBestFloor: 0, sanctuaryClears: 0, stormClears: 0, personalBossDefeated: false, finalBossDefeated: false };
    expect(hpGrowthProgressFromSaves({})).toEqual(empty);
    expect(hpGrowthProgressFromSaves({ tower: null, sanctuary: "x", storm: [], unexplored: 3 })).toEqual(empty);
    expect(hpGrowthProgressFromSaves({ tower: { lifetimeBestFloor: "많음" }, unexplored: { achievementIds: "defeat_tracking_weapon" } })).toEqual(empty);
  });

  it("탑 최고 층, 성소·원정 누적 완주, 보스 처치를 읽는다", () => {
    expect(hpGrowthProgressFromSaves({
      tower: { lifetimeBestFloor: 71, bestFloor: 12 },
      sanctuary: { clears: 80 },
      storm: { clears: 126.9 },
      unexplored: { achievementIds: ["defeat_glacial_colossus"], finalBoss: { defeated: true } },
    })).toEqual({ towerBestFloor: 71, sanctuaryClears: 80, stormClears: 126, personalBossDefeated: true, finalBossDefeated: true });
  });

  it("보스 업적이 아닌 업적은 처치로 세지 않는다", () => {
    expect(hpGrowthProgressFromSaves({ unexplored: { achievementIds: ["defeat_all_personal_bosses", "defeat_unknown"] } }).personalBossDefeated).toBe(false);
  });
});

describe("HP 성장 단계 재계산", () => {
  it("새로 열린 단계가 있을 때만 저장한다", async () => {
    state.saves["mastery-tower.v1"] = { lifetimeBestFloor: 70 };
    const first = await resolveHpGrowthStages({} as never, "u", {}, 1000);
    expect(first).toMatchObject({ count: 1, newlyUnlocked: ["tower"] });
    expect(state.saves["hp-growth-stages.v1"]).toEqual({ unlocked: ["tower"], unlockedAt: { tower: 1000 }, notified: [] });
    expect(state.writes).toBe(1);
    const second = await resolveHpGrowthStages({} as never, "u", {}, 2000);
    expect(second).toMatchObject({ count: 1, newlyUnlocked: [] });
    expect(state.writes).toBe(1);
  });

  it("기록이 사라져도 열린 단계 수는 그대로다", async () => {
    state.saves["hp-growth-stages.v1"] = { unlocked: ["tower", "storm"], unlockedAt: { tower: 1, storm: 2 }, notified: [] };
    const resolved = await resolveHpGrowthStages({} as never, "u", { unexplored: { achievementIds: ["defeat_tracking_weapon"] } }, 3000);
    expect(resolved.count).toBe(3);
    expect(resolved.newlyUnlocked).toEqual(["personal_boss"]);
    expect(resolved.progress.towerBestFloor).toBe(0);
  });
});
