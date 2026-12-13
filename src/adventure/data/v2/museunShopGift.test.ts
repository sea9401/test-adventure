import { describe, expect, it } from "vitest";
import { PROFILE_BADGE_STAND_ITEM_ID } from "@/adventure/profile/profileShowcase";
import {
  GROWTH_LEAP_PACKAGE_ITEM_ID,
  MONTHLY_STAMINA_BUNDLE_ITEM_ID,
} from "./growthLeap";
import { MUSEUN_SHOP_ITEM_IDS } from "./museunCashItems";
import {
  ONE_TIME_GIFT_ITEM_IDS,
  isGiftableMuseunShopItemId,
  isOneTimeGiftItemId,
  maxMuseunShopGiftQuantity,
  parseMuseunShopGiftQuantity,
  shopGiftClaimEffects,
} from "./museunShopGift";

describe("상점 선물 규칙", () => {
  it("가방 상품은 99개까지, 한도 상품과 전시대는 1개만 선물한다", () => {
    expect(maxMuseunShopGiftQuantity("adventure_support_30d")).toBe(99);
    expect(maxMuseunShopGiftQuantity(MONTHLY_STAMINA_BUNDLE_ITEM_ID)).toBe(1);
    expect(maxMuseunShopGiftQuantity(GROWTH_LEAP_PACKAGE_ITEM_ID)).toBe(1);
    expect(maxMuseunShopGiftQuantity(PROFILE_BADGE_STAND_ITEM_ID)).toBe(1);
    expect(parseMuseunShopGiftQuantity("adventure_support_30d", 100)).toBeNull();
    expect(
      parseMuseunShopGiftQuantity(GROWTH_LEAP_PACKAGE_ITEM_ID, 2),
    ).toBeNull();
    expect(parseMuseunShopGiftQuantity("rename_permit", 3)).toBe(3);
  });

  it("정수가 아니거나 1보다 작은 수량은 받지 않는다", () => {
    expect(parseMuseunShopGiftQuantity("rename_permit", 0)).toBeNull();
    expect(parseMuseunShopGiftQuantity("rename_permit", 1.5)).toBeNull();
    expect(parseMuseunShopGiftQuantity("rename_permit", "2")).toBeNull();
    expect(parseMuseunShopGiftQuantity("rename_permit", undefined)).toBeNull();
  });

  it("한 번만 가질 수 있는 상품은 성장 도약과 전시대다", () => {
    expect([...ONE_TIME_GIFT_ITEM_IDS].sort()).toEqual(
      [GROWTH_LEAP_PACKAGE_ITEM_ID, PROFILE_BADGE_STAND_ITEM_ID].sort(),
    );
    expect(isOneTimeGiftItemId(GROWTH_LEAP_PACKAGE_ITEM_ID)).toBe(true);
    expect(isOneTimeGiftItemId(MONTHLY_STAMINA_BUNDLE_ITEM_ID)).toBe(false);
    expect(isOneTimeGiftItemId("rename_permit")).toBe(false);
  });

  it("선물할 수 있는 모든 상품에 수령 효과가 정해져 있다", () => {
    for (const id of MUSEUN_SHOP_ITEM_IDS) {
      const e = shopGiftClaimEffects(id, 1);
      expect(
        e.cashItems.length > 0 ||
          e.boundStaminaPotions > 0 ||
          e.activateGrowthLeap ||
          e.grantBadgeStand,
      ).toBe(isGiftableMuseunShopItemId(id));
    }
  });

  it("모험 주화와 시즌 패스 프리미엄만 선물 대상에서 뺀다", () => {
    expect(
      MUSEUN_SHOP_ITEM_IDS.filter((id) => !isGiftableMuseunShopItemId(id)),
    ).toEqual([
      "season_pass_premium",
      "adventure_coin_500",
      "adventure_coin_1000",
      "adventure_coin_3000",
      "adventure_coin_5000",
    ]);
  });

  it("상품별 수령 효과", () => {
    expect(shopGiftClaimEffects("rename_permit", 3)).toEqual({
      cashItems: [{ itemId: "rename_permit", count: 3 }],
      boundStaminaPotions: 0,
      activateGrowthLeap: false,
      grantBadgeStand: false,
    });
    expect(shopGiftClaimEffects(MONTHLY_STAMINA_BUNDLE_ITEM_ID, 1)).toEqual({
      cashItems: [],
      boundStaminaPotions: 20,
      activateGrowthLeap: false,
      grantBadgeStand: false,
    });
    expect(shopGiftClaimEffects(GROWTH_LEAP_PACKAGE_ITEM_ID, 1)).toEqual({
      cashItems: [
        { itemId: "chroma_name_box", count: 1 },
        { itemId: "profile_border_box", count: 1 },
      ],
      boundStaminaPotions: 60,
      activateGrowthLeap: true,
      grantBadgeStand: false,
    });
    expect(shopGiftClaimEffects(PROFILE_BADGE_STAND_ITEM_ID, 1)).toEqual({
      cashItems: [],
      boundStaminaPotions: 0,
      activateGrowthLeap: false,
      grantBadgeStand: true,
    });
  });
});
