import { describe, expect, it } from "vitest";
import { emptyProficiency } from "./proficiency";
import { HP_GROWTH_STAGE_MASTERY_SCALE } from "./hpGrowthStages";
import { lifeResourceRangesForProficiency } from "./statGrowth";

// 전사 숙련 120만은 힘 120만, 민첩·체력 60만으로 센다. 여섯 스탯 숙련 평균은 (120 + 60 + 60) ÷ 6 = 40만이라 단계 하나가 8이다.
const prof = {
  ...emptyProficiency(),
  groups: { warrior: { tier: 1, cultivations: 0, cumLevel: 1_200_000 } },
  jobCumLevel: { warrior: 1_200_000 },
};

describe("HP 성장 단계와 레벨업 HP 범위", () => {
  const base = lifeResourceRangesForProficiency(prof);

  it("단계 0은 지금과 같다", () => {
    expect(lifeResourceRangesForProficiency(prof, undefined, 0)).toEqual(base);
    expect(base.hpPerLevel.min).toBe(31);
    expect(base.hpPerLevel.max).toBe(57);
  });

  it("단계마다 여섯 스탯 숙련 평균 ÷ 5만만큼 범위가 올라간다", () => {
    expect(HP_GROWTH_STAGE_MASTERY_SCALE).toBe(50_000);
    const two = lifeResourceRangesForProficiency(prof, undefined, 2);
    expect(two.hpPerLevel.mastery!.shift).toBeCloseTo(base.hpPerLevel.mastery!.shift + 16, 10);
    expect(two.hpPerLevel.min).toBe(47);
    expect(two.hpPerLevel.max).toBe(73);
    expect(two.hpPerLevel.expected).toBeCloseTo(base.hpPerLevel.expected! + 16, 10);
    const five = lifeResourceRangesForProficiency(prof, undefined, 5);
    expect(five.hpPerLevel.min).toBe(71);
    expect(five.hpPerLevel.max).toBe(97);
  });

  it("단계 수는 0~5 정수로 깎는다", () => {
    const five = lifeResourceRangesForProficiency(prof, undefined, 5);
    expect(lifeResourceRangesForProficiency(prof, undefined, 9)).toEqual(five);
    expect(lifeResourceRangesForProficiency(prof, undefined, -3)).toEqual(base);
    expect(lifeResourceRangesForProficiency(prof, undefined, Number.NaN)).toEqual(base);
    expect(lifeResourceRangesForProficiency(prof, undefined, 2.9)).toEqual(lifeResourceRangesForProficiency(prof, undefined, 2));
  });

  it("MP와 시작 HP·MP는 단계와 무관하다", () => {
    for (const stages of [1, 3, 5]) {
      const ranges = lifeResourceRangesForProficiency(prof, undefined, stages);
      expect(ranges.mpPerLevel).toEqual(base.mpPerLevel);
      expect(ranges.baseHp).toEqual(base.baseHp);
      expect(ranges.baseMp).toEqual(base.baseMp);
    }
  });

  it("숙련이 없으면 단계를 열어도 그대로다", () => {
    const fresh = emptyProficiency();
    expect(lifeResourceRangesForProficiency(fresh, undefined, 5)).toEqual(lifeResourceRangesForProficiency(fresh));
  });
});
