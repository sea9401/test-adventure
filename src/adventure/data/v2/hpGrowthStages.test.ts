import { describe, expect, it } from "vitest";
import {
  HP_GROWTH_GOALS,
  HP_GROWTH_STAGE_IDS,
  hpGrowthStageRows,
  hpGrowthStages,
  mergeHpGrowthStages,
  parseHpGrowthSave,
  type HpGrowthProgress,
} from "./hpGrowthStages";

const none: HpGrowthProgress = {
  towerBestFloor: 0,
  sanctuaryClears: 0,
  stormClears: 0,
  personalBossDefeated: false,
  finalBossDefeated: false,
};

describe("HP 성장 단계 판정", () => {
  it("목표는 탑 70층, 성소 80회, 원정 100회다", () => {
    expect(HP_GROWTH_GOALS).toEqual({ towerFloor: 70, sanctuaryClears: 80, stormClears: 100 });
    expect(HP_GROWTH_STAGE_IDS).toHaveLength(5);
  });

  it("경계값에서 열린다", () => {
    expect(hpGrowthStages({ ...none, towerBestFloor: 69 })).toEqual([]);
    expect(hpGrowthStages({ ...none, towerBestFloor: 70 })).toEqual(["tower"]);
    expect(hpGrowthStages({ ...none, sanctuaryClears: 79 })).toEqual([]);
    expect(hpGrowthStages({ ...none, sanctuaryClears: 80 })).toEqual(["sanctuary"]);
    expect(hpGrowthStages({ ...none, stormClears: 99 })).toEqual([]);
    expect(hpGrowthStages({ ...none, stormClears: 100 })).toEqual(["storm"]);
    expect(hpGrowthStages({ ...none, personalBossDefeated: true, finalBossDefeated: true })).toEqual(["personal_boss", "final_boss"]);
  });

  it("숫자가 아닌 기록은 0으로 본다", () => {
    expect(hpGrowthStages({ ...none, towerBestFloor: Number.NaN, sanctuaryClears: -5, stormClears: Number.POSITIVE_INFINITY })).toEqual([]);
  });

  it("한 번 열린 단계는 기록이 줄어도 남는다", () => {
    const first = mergeHpGrowthStages(parseHpGrowthSave(undefined), { ...none, towerBestFloor: 70 }, 1000);
    expect(first.newlyUnlocked).toEqual(["tower"]);
    const second = mergeHpGrowthStages(first.save, none, 2000);
    expect(second.save.unlocked).toEqual(["tower"]);
    expect(second.save.unlockedAt.tower).toBe(1000);
    expect(second.newlyUnlocked).toEqual([]);
  });

  it("새로 열린 단계만 시각을 남기고 순서는 목록 순서다", () => {
    const first = mergeHpGrowthStages(parseHpGrowthSave(undefined), { ...none, stormClears: 100 }, 1000);
    const second = mergeHpGrowthStages(first.save, { ...none, towerBestFloor: 80, stormClears: 120 }, 2000);
    expect(second.newlyUnlocked).toEqual(["tower"]);
    expect(second.save.unlocked).toEqual(["tower", "storm"]);
    expect(second.save.unlockedAt).toEqual({ storm: 1000, tower: 2000 });
  });

  it("저장이 없거나 깨지면 0단계다", () => {
    for (const raw of [undefined, null, 3, "x", [], { unlocked: "tower" }, { unlocked: ["nope", 7] }]) {
      expect(parseHpGrowthSave(raw)).toEqual({ unlocked: [], unlockedAt: {}, notified: [] });
    }
    expect(parseHpGrowthSave({ unlocked: ["storm", "tower", "storm"], unlockedAt: { storm: 5, tower: "x" }, notified: ["storm", "final_boss"] })).toEqual({
      unlocked: ["tower", "storm"],
      unlockedAt: { storm: 5 },
      notified: ["storm"],
    });
  });

  it("화면 줄은 다섯 개이고 진행도를 목표와 함께 준다", () => {
    const save = mergeHpGrowthStages(parseHpGrowthSave(undefined), { ...none, towerBestFloor: 70 }, 1).save;
    const rows = hpGrowthStageRows(save, { ...none, towerBestFloor: 64, sanctuaryClears: 82, personalBossDefeated: true });
    expect(rows.map((row) => row.label)).toEqual(["숙련의 탑", "태초의 성소", "폭풍 원정", "미개척지 개인 보스", "미답의 왕"]);
    // 탑은 기록이 줄었어도 이미 열린 단계라 완료로 보인다.
    expect(rows[0]).toMatchObject({ id: "tower", current: 64, goal: 70, done: true });
    // 성소는 저장에는 아직 없지만 지금 기록이 목표를 넘었다. 판정은 저장 기준이라 아직 완료가 아니다.
    expect(rows[1]).toMatchObject({ id: "sanctuary", current: 82, goal: 80, done: false });
    expect(rows[3]).toMatchObject({ id: "personal_boss", current: 1, goal: 1, done: false });
    expect(rows[4]).toMatchObject({ id: "final_boss", current: 0, goal: 1, done: false });
  });
});
