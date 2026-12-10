import { describe, expect, it, vi } from "vitest";
import { FISH, type FishId } from "@/adventure/data/v2/fish";
import {
  MUSEUN_CASH_ITEMS,
  type MuseunCashItemId,
} from "@/adventure/data/v2/museunCashItems";
import type { CookingFoodId } from "@/adventure/v2/cooking/foodShared";
import { fishSpecimenItemId } from "@/adventure/v2/fishSpecimens";
import { createMarketplaceSellActions } from "./sellActions";

// 거래소 판매 등록 여섯 가지(장비, 재료, 레어맵, 무슨 코인 상점 물품, 요리, 물고기 표본)가
// 서버에 보내는 내용과 입력 오류 문구. 화면 파일에서 옮겨 온 것이라 바뀌면 안 된다.

const CASH_ID = Object.keys(MUSEUN_CASH_ITEMS)[0] as MuseunCashItemId;
const FISH_ID = Object.keys(FISH)[0] as FishId;
const FOOD_ID = "food2:stew:normal:o0:s0" as CookingFoodId;
const AUCTION = { durationHours: 24, autoRelist: true, autoRelistCutPct: 20 };

type Draft = Record<string, string>;

function setup(drafts: { prices?: Draft; qtys?: Draft } = {}) {
  const act = vi.fn(
    async (
      _url: string,
      _body: Record<string, unknown>,
      _okMsg: string,
      _after: () => Promise<unknown>,
    ) => true,
  );
  const setError = vi.fn();
  const loadInventory = vi.fn(async () => {});
  const state = { prices: drafts.prices ?? {}, qtys: drafts.qtys ?? {} };
  const setPrices = vi.fn((next: Draft | ((current: Draft) => Draft)) => {
    state.prices = typeof next === "function" ? next(state.prices) : next;
  });
  const setQtys = vi.fn((next: Draft | ((current: Draft) => Draft)) => {
    state.qtys = typeof next === "function" ? next(state.qtys) : next;
  });
  const actions = createMarketplaceSellActions({
    prices: state.prices,
    qtys: state.qtys,
    auction: AUCTION,
    have: {
      materials: { v2_timber: 10 },
      cashItems: { [CASH_ID]: 3 },
      cookingFoods: { [FOOD_ID]: 5 },
      fishSpecimens: { [FISH_ID]: 2 },
    },
    cookingFoodDefinitions: {},
    setError,
    act,
    setPrices,
    setQtys,
    loadInventory,
  });
  return { actions, act, setError, loadInventory, state };
}

describe("거래소 판매 등록 요청", () => {
  it("장비는 개체와 가격을 보내고 등록 뒤 인벤토리를 다시 읽는다", async () => {
    const { actions, act, loadInventory } = setup({ prices: { "sword-1": "1,500" } });
    await actions.listEquip({ iid: "sword-1", id: "v2_iron_sword" });

    expect(act).toHaveBeenCalledTimes(1);
    const [url, body, okMsg, after] = act.mock.calls[0];
    expect(url).toBe("/api/v2/marketplace/list");
    expect(body).toEqual({ ...AUCTION, kind: "equip", iid: "sword-1", price: 1500 });
    expect(okMsg).toBe("✓ 철검 등록");
    expect(after).toBe(loadInventory);
  });

  it("재료는 수량과 묶음 가격을 보낸다", async () => {
    const { actions, act } = setup({ prices: { v2_timber: "100" }, qtys: { v2_timber: "4" } });
    await actions.listMaterial("v2_timber");

    const [, body, okMsg] = act.mock.calls[0];
    expect(body).toEqual({ ...AUCTION, kind: "material", itemId: "v2_timber", quantity: 4, price: 100 });
    expect(okMsg).toMatch(/^✓ .+ 4개 묶음 경매 등록$/);
  });

  it("수량을 적지 않으면 한 개로 올린다", async () => {
    const { actions, act } = setup({ prices: { v2_timber: "100" } });
    await actions.listMaterial("v2_timber");
    expect(act.mock.calls[0][1]).toMatchObject({ quantity: 1 });
  });

  it("레어맵은 개체와 가격만 보낸다", async () => {
    const { actions, act, loadInventory } = setup({ prices: { "map-1": "700" } });
    await actions.listConsumable("map-1");

    const [, body, okMsg, after] = act.mock.calls[0];
    expect(body).toEqual({ ...AUCTION, kind: "consumable", iid: "map-1", price: 700 });
    expect(okMsg).toBe("✓ 레어맵 등록");
    expect(after).toBe(loadInventory);
  });

  it("무슨 코인 상점 물품은 소모품 묶음으로 보낸다", async () => {
    const { actions, act } = setup({ prices: { [CASH_ID]: "900" }, qtys: { [CASH_ID]: "2" } });
    await actions.listCashItem(CASH_ID);

    const [, body, okMsg] = act.mock.calls[0];
    expect(body).toEqual({ ...AUCTION, kind: "consumable", itemId: CASH_ID, quantity: 2, price: 900 });
    expect(okMsg).toBe(`✓ ${MUSEUN_CASH_ITEMS[CASH_ID].name} 2개 등록`);
  });

  it("요리는 이름을 모르면 음식이라고 알린다", async () => {
    const { actions, act } = setup({ prices: { [FOOD_ID]: "50" }, qtys: { [FOOD_ID]: "3" } });
    await actions.listCookingFood(FOOD_ID);

    const [, body, okMsg] = act.mock.calls[0];
    expect(body).toEqual({ ...AUCTION, kind: "consumable", itemId: FOOD_ID, quantity: 3, price: 50 });
    expect(okMsg).toBe("✓ 음식 3개 등록");
  });

  it("물고기 표본은 표본 물품 번호로 보낸다", async () => {
    const itemId = fishSpecimenItemId(FISH_ID);
    const { actions, act } = setup({ prices: { [itemId]: "80" }, qtys: { [itemId]: "1" } });
    await actions.listFishSpecimen(FISH_ID);

    const [, body, okMsg] = act.mock.calls[0];
    expect(body).toEqual({ ...AUCTION, kind: "consumable", itemId, quantity: 1, price: 80 });
    expect(okMsg).toBe(`✓ ${FISH[FISH_ID].name} 표본 1개 등록`);
  });
});

describe("거래소 판매 입력 오류", () => {
  it("장비와 레어맵은 가격이 없으면 보내지 않고 알린다", () => {
    const { actions, act, setError } = setup();
    expect(actions.listEquip({ iid: "sword-1", id: "v2_iron_sword" })).toBeUndefined();
    expect(actions.listConsumable("map-1")).toBeUndefined();

    expect(act).not.toHaveBeenCalled();
    expect(setError.mock.calls).toEqual([
      ["가격은 1 이상 정수로 입력하세요."],
      ["가격은 1 이상 정수로 입력하세요."],
    ]);
  });

  it("묶음은 가격, 수량, 가격 상한 순서로 확인한다", () => {
    const noPrice = setup({ qtys: { v2_timber: "4" } });
    noPrice.actions.listMaterial("v2_timber");
    expect(noPrice.setError).toHaveBeenCalledWith(
      "묶음 전체 시작 입찰가는 1 이상 정수로 입력하세요.",
    );

    const badQty = setup({ prices: { v2_timber: "100" }, qtys: { v2_timber: "0" } });
    badQty.actions.listMaterial("v2_timber");
    expect(badQty.setError).toHaveBeenCalledWith("수량은 1 이상 정수로 입력하세요.");

    const tooHigh = setup({ prices: { [CASH_ID]: "99999999999999999999" }, qtys: { [CASH_ID]: "1" } });
    tooHigh.actions.listCashItem(CASH_ID);
    expect(tooHigh.setError.mock.calls[0][0]).toMatch(/^시작 입찰가는 .+골드를 넘을 수 없어요\.$/);

    for (const { act } of [noPrice, badQty, tooHigh]) expect(act).not.toHaveBeenCalled();
  });
});

describe("묶음 등록 뒤의 칸 정리", () => {
  it("남은 수량이 모자라면 그 물건의 칸을 비우고 인벤토리를 다시 읽는다", async () => {
    const { actions, act, loadInventory, state } = setup({
      prices: { [CASH_ID]: "900" },
      qtys: { [CASH_ID]: "2" },
    });
    await actions.listCashItem(CASH_ID);
    await act.mock.calls[0][3]();

    // 3개 중 2개를 올려 1개가 남았다.
    expect(state.prices).toEqual({});
    expect(state.qtys).toEqual({});
    expect(loadInventory).toHaveBeenCalledTimes(1);
  });
});

describe("비결 등록", () => {
  const item = { iid: "s1", kindId: "sayeon" as const, grade: "low" as const, value: 24, bound: false, locked: false, obtainedAt: "", seen: true };

  it("비결 개체 하나를 가격과 함께 소모품 등록으로 보낸다", async () => {
    const { actions, act } = setup({ prices: { s1: "300,000" } });
    const after = vi.fn(async () => {});
    await actions.listSkillSecret(item, after);
    expect(act).toHaveBeenCalledWith(
      "/api/v2/marketplace/list",
      { ...AUCTION, kind: "consumable", skillSecretIid: "s1", price: 300_000 },
      "✓ 사연 비결(하급) 등록",
      after,
    );
  });

  it("가격이 비었으면 알리고 보내지 않는다", () => {
    const { actions, act, setError } = setup();
    actions.listSkillSecret(item, vi.fn(async () => {}));
    expect(act).not.toHaveBeenCalled();
    expect(setError).toHaveBeenCalledWith("가격은 1 이상 정수로 입력하세요.");
  });
});
