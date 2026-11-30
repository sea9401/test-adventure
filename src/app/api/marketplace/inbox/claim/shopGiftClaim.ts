import { GROWTH_LEAP_PACKAGE_ITEM_ID } from "@/adventure/data/v2/growthLeap";
import type { MuseunShopItemId } from "@/adventure/data/v2/museunCashItems";
import {
  shopGiftClaimEffects,
  type ShopGiftClaimEffects,
} from "@/adventure/data/v2/museunShopGift";
import { PROFILE_BADGE_STAND_ITEM_ID } from "@/adventure/profile/profileShowcase";

export type ShopGiftClaimPlan = {
  /** 적용할 선물의 효과. 건너뛴 우편은 들어 있지 않다. */
  apply: ShopGiftClaimEffects[];
  /** 이미 가진 한 번짜리 상품이라 수령 처리하지 않고 우편함에 남길 우편. */
  skippedInboxIds: number[];
  activateGrowthLeap: boolean;
  grantBadgeStand: boolean;
};

/**
 * 한 번의 수령 요청에 담긴 상점 선물 우편들을 어떻게 처리할지 정한다.
 *
 * 한 번짜리 상품(성장 도약·전시대)은 이미 보유했거나 같은 요청의 앞선 우편이 먼저 적용했으면
 * 건너뛴다. 보낼 때의 잠금 규칙상 생기지 않아야 하는 경우이고, 건너뛴 우편은 운영자가 확인한다.
 */
export function planShopGiftClaims(input: {
  gifts: { inboxId: number; itemId: MuseunShopItemId; quantity: number }[];
  ownsBadgeStand: boolean;
  growthLeapOwned: boolean;
}): ShopGiftClaimPlan {
  const plan: ShopGiftClaimPlan = {
    apply: [],
    skippedInboxIds: [],
    activateGrowthLeap: false,
    grantBadgeStand: false,
  };
  for (const gift of input.gifts) {
    if (gift.itemId === GROWTH_LEAP_PACKAGE_ITEM_ID) {
      if (input.growthLeapOwned || plan.activateGrowthLeap) {
        plan.skippedInboxIds.push(gift.inboxId);
        continue;
      }
      plan.activateGrowthLeap = true;
    } else if (gift.itemId === PROFILE_BADGE_STAND_ITEM_ID) {
      if (input.ownsBadgeStand || plan.grantBadgeStand) {
        plan.skippedInboxIds.push(gift.inboxId);
        continue;
      }
      plan.grantBadgeStand = true;
    }
    plan.apply.push(shopGiftClaimEffects(gift.itemId, gift.quantity));
  }
  return plan;
}
