import { describe, expect, it, vi } from "vitest";

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/adventure/data/v2/coreLoopConfig")>()),
  V2_UNEXPLORED: true,
}));

const { MARKETPLACE_ITEM_TABS, isStackMarketTab, marketplaceListingTab } = await import("./marketplaceItemTabs");

describe("거래소 분류", () => {
  it("비결 분류는 장비 여섯 부위 다음, 재료 앞에 있다", () => {
    expect(MARKETPLACE_ITEM_TABS.map((tab) => tab.label)).toEqual([
      "무기", "갑옷", "장갑", "신발", "반지", "목걸이", "비결", "재료", "소모품",
    ]);
  });

  it("비결 매물은 소모품이 아니라 비결 분류로 간다", () => {
    expect(marketplaceListingTab("consumable", "skill_secret:sayeon:low")).toBe("skill_secret");
    expect(marketplaceListingTab("consumable", "rare_map")).toBe("consumable");
    expect(marketplaceListingTab("material", "v2_timber")).toBe("material");
  });

  it("묶음 분류는 재료와 소모품뿐이다", () => {
    expect(isStackMarketTab("material")).toBe(true);
    expect(isStackMarketTab("consumable")).toBe(true);
    expect(isStackMarketTab("skill_secret")).toBe(false);
    expect(isStackMarketTab("weapon")).toBe(false);
  });
});
