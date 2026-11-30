import { describe, expect, it } from "vitest";
import {
  GROWTH_LEAP_PACKAGE_ITEM_ID,
  MONTHLY_STAMINA_BUNDLE_ITEM_ID,
} from "@/adventure/data/v2/growthLeap";
import { PROFILE_BADGE_STAND_ITEM_ID } from "@/adventure/profile/profileShowcase";
import { planShopGiftClaims } from "./shopGiftClaim";

describe("planShopGiftClaims", () => {
  it("가방 상품과 회복약 세트는 그대로 적용한다", () => {
    const plan = planShopGiftClaims({
      gifts: [
        { inboxId: 1, itemId: "rename_permit", quantity: 2 },
        { inboxId: 2, itemId: MONTHLY_STAMINA_BUNDLE_ITEM_ID, quantity: 1 },
      ],
      ownsBadgeStand: false,
      growthLeapOwned: false,
    });
    expect(plan.skippedInboxIds).toEqual([]);
    expect(plan.apply).toHaveLength(2);
    expect(plan.activateGrowthLeap).toBe(false);
    expect(plan.grantBadgeStand).toBe(false);
  });

  it("보유하지 않은 한 번짜리 선물은 적용한다", () => {
    const plan = planShopGiftClaims({
      gifts: [
        { inboxId: 1, itemId: GROWTH_LEAP_PACKAGE_ITEM_ID, quantity: 1 },
        { inboxId: 2, itemId: PROFILE_BADGE_STAND_ITEM_ID, quantity: 1 },
      ],
      ownsBadgeStand: false,
      growthLeapOwned: false,
    });
    expect(plan.skippedInboxIds).toEqual([]);
    expect(plan.apply).toHaveLength(2);
    expect(plan.activateGrowthLeap).toBe(true);
    expect(plan.grantBadgeStand).toBe(true);
  });

  it("이미 보유한 한 번짜리 선물은 남기고 나머지는 적용한다", () => {
    const plan = planShopGiftClaims({
      gifts: [
        { inboxId: 1, itemId: GROWTH_LEAP_PACKAGE_ITEM_ID, quantity: 1 },
        { inboxId: 2, itemId: PROFILE_BADGE_STAND_ITEM_ID, quantity: 1 },
        { inboxId: 3, itemId: "rename_permit", quantity: 1 },
      ],
      ownsBadgeStand: true,
      growthLeapOwned: true,
    });
    expect(plan.skippedInboxIds).toEqual([1, 2]);
    expect(plan.apply).toHaveLength(1);
    expect(plan.activateGrowthLeap).toBe(false);
    expect(plan.grantBadgeStand).toBe(false);
  });

  it("같은 요청에 같은 한 번짜리 선물이 둘이면 뒤의 것을 남긴다", () => {
    const plan = planShopGiftClaims({
      gifts: [
        { inboxId: 1, itemId: GROWTH_LEAP_PACKAGE_ITEM_ID, quantity: 1 },
        { inboxId: 2, itemId: GROWTH_LEAP_PACKAGE_ITEM_ID, quantity: 1 },
      ],
      ownsBadgeStand: false,
      growthLeapOwned: false,
    });
    expect(plan.skippedInboxIds).toEqual([2]);
    expect(plan.apply).toHaveLength(1);
    expect(plan.activateGrowthLeap).toBe(true);
  });
});
