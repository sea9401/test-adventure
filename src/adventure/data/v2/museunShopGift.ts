import { PROFILE_BADGE_STAND_ITEM_ID } from "@/adventure/profile/profileShowcase";
import {
  GROWTH_LEAP_PACKAGE_ITEM_ID,
  GROWTH_LEAP_PACKAGE_POTIONS,
  MONTHLY_STAMINA_BUNDLE_ITEM_ID,
  MONTHLY_STAMINA_BUNDLE_POTIONS,
} from "./growthLeap";
import {
  ADVENTURE_COIN_PRODUCT_IDS,
  MUSEUN_CASH_ITEMS,
  MUSEUN_COIN_SHOP_MAX_PURCHASE_QUANTITY,
  SEASON_PASS_PREMIUM_ITEM_ID,
  type MuseunCashItemId,
  type MuseunShopItemId,
} from "./museunCashItems";

// 상점 선물 규칙 — 무슨 코인 상점에서 파는 상품을 다른 모험가에게 보낼 때의 수량과
// 받는 쪽이 수령했을 때의 효과. 코인 자체는 옮기지 않는다(약관 제7조).

/** 계정당 하나만 가질 수 있는 상품. 미수령 선물이 있는 동안 본인 구매와 같은 선물이 잠긴다. */
export const ONE_TIME_GIFT_ITEM_IDS: readonly MuseunShopItemId[] = [
  GROWTH_LEAP_PACKAGE_ITEM_ID,
  PROFILE_BADGE_STAND_ITEM_ID,
];

export function isOneTimeGiftItemId(itemId: MuseunShopItemId): boolean {
  return ONE_TIME_GIFT_ITEM_IDS.includes(itemId);
}

/** 선물할 수 없는 상품: 모험 주화와 시즌 패스 프리미엄은 산 계정에만 들어간다. */
export const NON_GIFT_ITEM_IDS: readonly MuseunShopItemId[] = [
  SEASON_PASS_PREMIUM_ITEM_ID,
  ...ADVENTURE_COIN_PRODUCT_IDS,
];

export function isGiftableMuseunShopItemId(itemId: MuseunShopItemId): boolean {
  return !NON_GIFT_ITEM_IDS.includes(itemId);
}

export function maxMuseunShopGiftQuantity(itemId: MuseunShopItemId): number {
  return MUSEUN_CASH_ITEMS[itemId].delivery === "inventory"
    ? MUSEUN_COIN_SHOP_MAX_PURCHASE_QUANTITY
    : 1;
}

export function parseMuseunShopGiftQuantity(
  itemId: MuseunShopItemId,
  raw: unknown,
): number | null {
  if (typeof raw !== "number" || !Number.isInteger(raw)) return null;
  if (raw < 1 || raw > maxMuseunShopGiftQuantity(itemId)) return null;
  return raw;
}

export type ShopGiftClaimEffects = {
  cashItems: { itemId: MuseunCashItemId; count: number }[];
  boundStaminaPotions: number;
  activateGrowthLeap: boolean;
  grantBadgeStand: boolean;
};

/** 선물 우편 한 통을 수령했을 때 받는 사람에게 적용할 것. 구매했을 때 받는 것과 같다. */
export function shopGiftClaimEffects(
  itemId: MuseunShopItemId,
  quantity: number,
): ShopGiftClaimEffects {
  if (itemId === MONTHLY_STAMINA_BUNDLE_ITEM_ID) {
    return {
      cashItems: [],
      boundStaminaPotions: MONTHLY_STAMINA_BUNDLE_POTIONS,
      activateGrowthLeap: false,
      grantBadgeStand: false,
    };
  }
  if (itemId === GROWTH_LEAP_PACKAGE_ITEM_ID) {
    return {
      cashItems: [
        { itemId: "chroma_name_box", count: 1 },
        { itemId: "profile_border_box", count: 1 },
      ],
      boundStaminaPotions: GROWTH_LEAP_PACKAGE_POTIONS,
      activateGrowthLeap: true,
      grantBadgeStand: false,
    };
  }
  if (itemId === PROFILE_BADGE_STAND_ITEM_ID) {
    return {
      cashItems: [],
      boundStaminaPotions: 0,
      activateGrowthLeap: false,
      grantBadgeStand: true,
    };
  }
  // 선물할 수 없는 상품은 우편으로 올 수 없다. 와 있더라도 가방에 넣지 않는다.
  if (!isGiftableMuseunShopItemId(itemId)) {
    return {
      cashItems: [],
      boundStaminaPotions: 0,
      activateGrowthLeap: false,
      grantBadgeStand: false,
    };
  }
  return {
    cashItems: [{ itemId, count: quantity }],
    boundStaminaPotions: 0,
    activateGrowthLeap: false,
    grantBadgeStand: false,
  };
}
