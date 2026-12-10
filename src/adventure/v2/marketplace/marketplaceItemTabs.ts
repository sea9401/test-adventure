import { V2_UNEXPLORED } from "@/adventure/data/v2/coreLoopConfig";
import {
  V2_ITEM_TABS,
  itemTabForMarketplaceListing,
  type V2ItemTabKey,
} from "@/adventure/v2/v2ItemListShared";

/** 거래소 분류: 인벤토리 분류에 비결을 더한 것. */
export type MarketplaceItemTabKey = V2ItemTabKey | "skill_secret";

const SKILL_SECRET_ITEM_PREFIX = "skill_secret:";

/** 장비 여섯 부위 다음에 비결, 그다음 재료·소모품. 미개척지가 꺼진 설정에서는 비결 분류가 없다. */
export const MARKETPLACE_ITEM_TABS: ReadonlyArray<{ key: MarketplaceItemTabKey; label: string }> = V2_UNEXPLORED
  ? [...V2_ITEM_TABS.slice(0, 6), { key: "skill_secret", label: "비결" }, ...V2_ITEM_TABS.slice(6)]
  : V2_ITEM_TABS;

/** 매물이 들어갈 분류. 비결 매물은 소모품으로 등록되지만 비결 분류에 보인다. */
export function marketplaceListingTab(
  kind: "equip" | "material" | "consumable",
  itemId: string,
): MarketplaceItemTabKey | null {
  if (kind === "consumable" && itemId.startsWith(SKILL_SECRET_ITEM_PREFIX)) return "skill_secret";
  return itemTabForMarketplaceListing(kind, itemId);
}

/** 묶음(수량)으로 사고파는 분류. */
export function isStackMarketTab(tab: MarketplaceItemTabKey): tab is "material" | "consumable" {
  return tab === "material" || tab === "consumable";
}
