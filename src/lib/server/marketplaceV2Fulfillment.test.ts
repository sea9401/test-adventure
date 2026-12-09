import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, unknown>());

vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(async (_executor, _userId, key: string, fallback: unknown) =>
    store.has(key) ? store.get(key) : fallback,
  ),
  upsertSave: vi.fn(async (_executor, _userId, key: string, value: unknown) => {
    store.set(key, value);
  }),
}));
vi.mock("@/lib/server/equipGrant", () => ({
  appendEquipInstances: vi.fn(),
}));

import { deliverMarketplaceListing } from "./marketplaceV2Fulfillment";
import { cookingFoodId } from "@/adventure/v2/cooking/food";

function specimenListing(quantity: number) {
  return {
    kind: "consumable",
    itemId: "fish_specimen_carp",
    quantity,
    instancePayload: { kind: "fish_specimen", fishId: "carp" },
  } as Parameters<typeof deliverMarketplaceListing>[2];
}

describe("거래소 물고기 표본 배송", () => {
  beforeEach(() => {
    store.clear();
    store.set("character.v2", {});
  });

  it("구매자 표본 인벤토리에 체결 수량만 더한다", async () => {
    store.set("fishing-specimens.v1", { version: 1, items: { carp: 1 } });

    const result = await deliverMarketplaceListing(
      {} as Parameters<typeof deliverMarketplaceListing>[0],
      "buyer",
      specimenListing(2),
    );

    expect(result).toBeNull();
    expect(store.get("fishing-specimens.v1")).toEqual({
      version: 1,
      items: { carp: 3 },
    });
    expect(store.get("character.v2")).toEqual({});
  });
});

describe("거래소 위험 해역 어획물 배송", () => {
  beforeEach(() => {
    store.clear();
    store.set("character.v2", {
      materials: { danger_catch_ironjaw_tuna: 1 },
    });
  });

  it("구매자 재료 인벤토리에 체결 수량을 더한다", async () => {
    const result = await deliverMarketplaceListing(
      {} as Parameters<typeof deliverMarketplaceListing>[0],
      "buyer",
      {
        kind: "material",
        itemId: "danger_catch_ironjaw_tuna",
        quantity: 4,
        instancePayload: null,
      } as Parameters<typeof deliverMarketplaceListing>[2],
    );

    expect(result).toBeNull();
    expect(store.get("character.v2")).toEqual({
      materials: { danger_catch_ironjaw_tuna: 5 },
    });
  });
});

describe("거래소 생활 재료 배송", () => {
  beforeEach(() => {
    store.clear();
    store.set("character.v2", {});
    store.set("farm.v2", {
      version: 1,
      seeds: { wheat: 1 },
      inventory: {},
    });
  });

  it("씨앗을 일반 재료가 아니라 구매자의 농장에 더한다", async () => {
    const result = await deliverMarketplaceListing(
      {} as Parameters<typeof deliverMarketplaceListing>[0],
      "buyer",
      {
        kind: "material",
        itemId: "farm_seed:wheat",
        quantity: 2,
        instancePayload: null,
      } as Parameters<typeof deliverMarketplaceListing>[2],
    );

    expect(result).toBeNull();
    expect(store.get("farm.v2")).toMatchObject({ seeds: { wheat: 3 } });
    expect(store.get("character.v2")).toEqual({});
  });
});

describe("거래소 요리 배송", () => {
  beforeEach(() => {
    store.clear();
    store.set("character.v2", {});
    store.set("inventory.v2", { cookingFoods: {} });
  });

  it("원조·전문 분야 성능 스냅샷이 든 음식 ID를 그대로 배송한다", async () => {
    const itemId = cookingFoodId({
      recipeId: "tomato_salad",
      quality: "masterpiece",
      originator: true,
      specialtyBonusPct: 5,
    });
    const result = await deliverMarketplaceListing(
      {} as Parameters<typeof deliverMarketplaceListing>[0],
      "buyer",
      {
        kind: "consumable",
        itemId,
        quantity: 2,
        instancePayload: null,
      } as Parameters<typeof deliverMarketplaceListing>[2],
    );

    expect(result).toBeNull();
    expect(store.get("inventory.v2")).toEqual({ cookingFoods: { [itemId]: 2 } });
  });
});

describe("거래소 비결 배송", () => {
  beforeEach(() => {
    store.clear();
    store.set("character.v2", { rareMaps: [] });
  });

  it("낙찰자 비결 저장에 묶이지 않은 새 개체로 더하고 희귀 지도는 건드리지 않는다", async () => {
    const full = Array.from({ length: 500 }, (_, index) => ({
      iid: `s${index}`, kindId: "samchim", grade: "low", value: 27,
      bound: false, locked: false, obtainedAt: "", seen: true,
    }));
    store.set("skill-secrets.v1", { items: full, fragments: 0, slots: [null, null, null] });

    const result = await deliverMarketplaceListing(
      {} as Parameters<typeof deliverMarketplaceListing>[0],
      "buyer",
      {
        kind: "consumable",
        itemId: "skill_secret:samchim:apex",
        quantity: 1,
        instancePayload: { kind: "skill_secret", iid: "seller-iid", grade: "apex", value: 97, obtainedAt: "t" },
      } as Parameters<typeof deliverMarketplaceListing>[2],
      { enforceRareMapCap: false },
    );

    expect(result).toBeNull();
    const saved = store.get("skill-secrets.v1") as { items: Array<Record<string, unknown>> };
    expect(saved.items).toHaveLength(501);
    expect(saved.items.at(-1)).toMatchObject({
      kindId: "samchim", grade: "apex", value: 97, bound: false, seen: false,
    });
    expect(saved.items.at(-1)?.iid).not.toBe("seller-iid");
    expect(store.get("character.v2")).toEqual({ rareMaps: [] });
  });
});
