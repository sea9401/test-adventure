import type { Dispatch, SetStateAction } from "react";
import { FISH, type FishId } from "@/adventure/data/v2/fish";
import {
  MUSEUN_CASH_ITEMS,
  type MuseunCashItemCounts,
  type MuseunCashItemId,
} from "@/adventure/data/v2/museunCashItems";
import { V2_EQUIPMENT, type V2EquipInstance } from "@/adventure/data/v2/v2Equipment";
import { skillSecretDisplayName } from "@/adventure/data/v2/skillSecrets";
import type { SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import type {
  CookingFoodDefinitionMap,
  CookingFoodId,
  CookingFoodInventory,
} from "@/adventure/v2/cooking/foodShared";
import { fishSpecimenItemId, type FishSpecimenInventory } from "@/adventure/v2/fishSpecimens";
import { parseAmount } from "@/components/ui/NumberInput";
import { marketplaceMaterialName } from "./MarketplaceMaterialTab";
import { MARKETPLACE_V2_PRICE_MAX, MARKETPLACE_V2_PRICE_MAX_LABEL } from "./priceLimit";
import { afterStackListing } from "./sellDraft";

type Drafts = Record<string, string>;

export type MarketplaceSellContext = {
  /** 물건별로 적어 둔 가격과 수량(화면 입력 칸의 값). */
  prices: Drafts;
  qtys: Drafts;
  setPrices: Dispatch<SetStateAction<Drafts>>;
  setQtys: Dispatch<SetStateAction<Drafts>>;
  /** 경매 설정 카드에서 고른 값. 모든 등록에 같이 보낸다. */
  auction: { durationHours: number; autoRelist: boolean; autoRelistCutPct: number };
  /** 묶음으로 파는 물건의 보유 수량. 등록 뒤 칸을 비울지 정할 때 쓴다. */
  have: {
    materials: Record<string, number>;
    cashItems: MuseunCashItemCounts;
    cookingFoods: CookingFoodInventory;
    fishSpecimens: FishSpecimenInventory["items"];
  };
  cookingFoodDefinitions: CookingFoodDefinitionMap;
  setError: (message: string) => void;
  act: (
    url: string,
    body: Record<string, unknown>,
    okMsg: string,
    after: () => Promise<unknown>,
  ) => Promise<boolean>;
  loadInventory: () => Promise<unknown>;
};

const LIST_URL = "/api/v2/marketplace/list";

// 거래소 판매 탭의 등록 요청 일곱 가지. 입력을 확인하고, 틀리면 알리고 보내지 않는다.
export function createMarketplaceSellActions(ctx: MarketplaceSellContext) {
  const { prices, qtys, auction, have, setError, act, loadInventory } = ctx;

  // 개체 하나를 파는 것(장비, 레어맵, 비결): 가격만 본다. 틀리면 알리고 null.
  const singlePrice = (key: string): number | null => {
    const price = parseAmount(prices[key]);
    if (!Number.isInteger(price) || price < 1) {
      setError("가격은 1 이상 정수로 입력하세요.");
      return null;
    }
    return price;
  };
  const listSingle = (iid: string, kind: "equip" | "consumable", okMsg: string) => {
    const price = singlePrice(iid);
    if (price === null) return;
    return act(LIST_URL, { ...auction, kind, iid, price }, okMsg, loadInventory);
  };

  // 묶음으로 파는 것(재료, 상점 물품, 요리, 표본): 수량과 묶음 전체 가격을 본다.
  const listStack = (
    key: string,
    kind: "material" | "consumable",
    quantity: number,
    owned: number,
    okMsg: (quantity: number) => string,
  ) => {
    const price = parseAmount(prices[key]);
    if (!Number.isInteger(price) || price < 1) {
      setError("묶음 전체 시작 입찰가는 1 이상 정수로 입력하세요.");
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      setError("수량은 1 이상 정수로 입력하세요.");
      return;
    }
    if (!Number.isSafeInteger(price) || price > MARKETPLACE_V2_PRICE_MAX) {
      setError(`시작 입찰가는 ${MARKETPLACE_V2_PRICE_MAX_LABEL}골드를 넘을 수 없어요.`);
      return;
    }
    return act(
      LIST_URL,
      { ...auction, kind, itemId: key, quantity, price },
      okMsg(quantity),
      afterStackListing(key, owned, quantity, [ctx.setPrices, ctx.setQtys], loadInventory),
    );
  };

  return {
    listEquip: (inst: V2EquipInstance) =>
      listSingle(inst.iid, "equip", `✓ ${V2_EQUIPMENT[inst.id]?.name ?? inst.id} 등록`),
    // 레어맵 등록 — 개체 단위(가격만 입력).
    listConsumable: (iid: string) => listSingle(iid, "consumable", "✓ 레어맵 등록"),
    // 비결은 비결 저장에서 빠지므로 등록 뒤 비결 목록을 다시 읽는다(after).
    listSkillSecret: (item: SkillSecretItem, after: () => Promise<unknown>) => {
      const price = singlePrice(item.iid);
      if (price === null) return;
      return act(
        LIST_URL,
        { ...auction, kind: "consumable", skillSecretIid: item.iid, price },
        `✓ ${skillSecretDisplayName(item.kindId, item.grade)} 등록`,
        after,
      );
    },
    listMaterial: (matId: string) =>
      listStack(
        matId,
        "material",
        // 재료 수량 칸은 숫자 입력이라 적힌 그대로 읽는다(소수는 정수가 아니어서 걸러진다).
        Number(qtys[matId] ?? "1"),
        have.materials[matId] ?? 0,
        (qty) => `✓ ${marketplaceMaterialName(matId) ?? matId} ${qty}개 묶음 경매 등록`,
      ),
    listCashItem: (itemId: MuseunCashItemId) =>
      listStack(
        itemId,
        "consumable",
        parseAmount(qtys[itemId] ?? "1"),
        have.cashItems[itemId] ?? 0,
        (qty) => `✓ ${MUSEUN_CASH_ITEMS[itemId].name} ${qty}개 등록`,
      ),
    listCookingFood: (itemId: CookingFoodId) =>
      listStack(
        itemId,
        "consumable",
        parseAmount(qtys[itemId] ?? "1"),
        have.cookingFoods[itemId] ?? 0,
        (qty) => `✓ ${ctx.cookingFoodDefinitions[itemId]?.name ?? "음식"} ${qty}개 등록`,
      ),
    listFishSpecimen: (fishId: FishId) => {
      const itemId = fishSpecimenItemId(fishId);
      return listStack(
        itemId,
        "consumable",
        parseAmount(qtys[itemId] ?? "1"),
        have.fishSpecimens[fishId] ?? 0,
        (qty) => `✓ ${FISH[fishId].name} 표본 ${qty}개 등록`,
      );
    },
  };
}
