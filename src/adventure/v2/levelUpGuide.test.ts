import { describe, expect, it } from "vitest";
import { LEVEL_UP_GUIDE_MIN_LEVEL, shouldShowLevelUpGuide } from "./levelUpGuide";

const base = { levelsGained: 1, levelAfter: LEVEL_UP_GUIDE_MIN_LEVEL, tutorialEnabled: true, alreadySeen: false };

describe("첫 레벨 업 안내 창", () => {
  it("처음 몇 레벨에서는 띄우지 않는다", () => {
    expect(shouldShowLevelUpGuide({ ...base, levelAfter: 2 })).toBe(false);
    expect(shouldShowLevelUpGuide({ ...base, levelAfter: LEVEL_UP_GUIDE_MIN_LEVEL - 1 })).toBe(false);
  });

  it("정해 둔 레벨에 오르면 한 번 띄운다", () => {
    expect(shouldShowLevelUpGuide(base)).toBe(true);
    expect(shouldShowLevelUpGuide({ ...base, levelAfter: 12, levelsGained: 3 })).toBe(true);
    expect(shouldShowLevelUpGuide({ ...base, alreadySeen: true })).toBe(false);
  });

  it("레벨이 오르지 않았거나 튜토리얼을 끈 계정에는 띄우지 않는다", () => {
    expect(shouldShowLevelUpGuide({ ...base, levelsGained: 0 })).toBe(false);
    expect(shouldShowLevelUpGuide({ ...base, tutorialEnabled: false })).toBe(false);
  });
});
