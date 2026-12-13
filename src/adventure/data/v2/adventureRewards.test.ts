import { describe, expect, it } from "vitest";
import {
  adventureRewardLabel,
  mergeAdventureRewards,
  type AdventureReward,
} from "./adventureRewards";

describe("보상 이름", () => {
  it.each<[AdventureReward, string]>([
    [{ kind: "bound_stamina_potion", count: 3 }, "귀속 스태미나 회복약 3개"],
    [{ kind: "cash_item", itemId: "enchant_scroll", count: 1 }, "마법부여서 1장"],
    [{ kind: "cash_item", itemId: "emblem_box", count: 5 }, "문장 상자 5개"],
    [{ kind: "cash_item", itemId: "quality_reroll_ticket", count: 1 }, "품질 재굴림권 1장"],
    [{ kind: "mastery_certificate", count: 5000 }, "숙련 증서 5,000개"],
    [{ kind: "material", materialId: "v2_coop_coin", count: 50 }, "협동 주화 50개"],
    [{ kind: "material", materialId: "v2_unexplored_boss_core", count: 10 }, "우두머리 핵 10개"],
    [{ kind: "material", materialId: "v2_boss_summon_scroll", count: 20 }, "보스 소환서 20장"],
    [{ kind: "rune_fragment", count: 10 }, "룬 조각 10개"],
    [{ kind: "adventure_support_days", days: 7 }, "월간 모험 지원 7일"],
  ])("%j", (reward, label) => {
    expect(adventureRewardLabel(reward)).toBe(label);
  });
});

describe("보상 합치기", () => {
  it("같은 종류와 같은 아이템끼리 합치고 처음 나온 순서를 지킨다", () => {
    expect(
      mergeAdventureRewards([
        { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
        { kind: "bound_stamina_potion", count: 3 },
        { kind: "cash_item", itemId: "emblem_box", count: 1 },
        { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
        { kind: "bound_stamina_potion", count: 2 },
        { kind: "adventure_support_days", days: 7 },
        { kind: "adventure_support_days", days: 7 },
        { kind: "material", materialId: "a", count: 1 },
        { kind: "material", materialId: "b", count: 1 },
        { kind: "title", titleId: "t" },
        { kind: "title", titleId: "t" },
      ]),
    ).toEqual([
      { kind: "cash_item", itemId: "enchant_scroll", count: 2 },
      { kind: "bound_stamina_potion", count: 5 },
      { kind: "cash_item", itemId: "emblem_box", count: 1 },
      { kind: "adventure_support_days", days: 14 },
      { kind: "material", materialId: "a", count: 1 },
      { kind: "material", materialId: "b", count: 1 },
      { kind: "title", titleId: "t" },
    ]);
  });

  it("넘겨받은 보상을 바꾸지 않는다", () => {
    const first: AdventureReward = { kind: "rune_fragment", count: 10 };
    mergeAdventureRewards([first, { kind: "rune_fragment", count: 10 }]);
    expect(first.count).toBe(10);
  });
});
