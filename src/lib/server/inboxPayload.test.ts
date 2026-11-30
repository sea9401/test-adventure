import { describe, expect, it } from "vitest";
import {
  inboxClaimState,
  inboxValues,
  isInboxPayloadKind,
  parseInboxPayload,
} from "./inboxPayload";

describe("inboxClaimState", () => {
  it("읽는 것으로 끝나는 쪽지·시세 알림과 별도 행동인 길드 초대를 구분한다", () => {
    expect(inboxClaimState("user_message", { text: "안녕" })).toBe("none");
    expect(inboxClaimState("price_alert", { text: "목표가 도달" })).toBe("none");
    expect(
      inboxClaimState("guild_invite", {
        invite_id: 7,
        guild_id: 42,
        guild_name: "철의장막",
        expires_at: "2026-08-20T00:00:00.000Z",
      }),
    ).toBe("action");
  });

  it("실제 내용물이 있는 우편만 수령 대상으로 분류한다", () => {
    expect(inboxClaimState("admin_gift", { gold: 100 })).toBe("claimable");
    expect(
      inboxClaimState("admin_gift", { masteryCertificates: 100 }),
    ).toBe("claimable");
    expect(
      inboxClaimState("admin_gift", {
        cookingIngredients: [{ ingredientId: "pantry:salt", count: 1 }],
      }),
    ).toBe("claimable");
    expect(inboxClaimState("admin_gift", {})).toBe("none");
    expect(
      inboxClaimState("guild_quest_reward", {
        quest_id: "q1",
        quest_name: "의뢰",
        gold: 0,
        materials: [],
        items: [],
      }),
    ).toBe("none");
    expect(
      inboxClaimState("guild_quest_reward", {
        quest_id: "q1",
        quest_name: "의뢰",
        materials: [{ materialId: "iron_ore", count: 1 }],
      }),
    ).toBe("claimable");
  });

  it("손상된 payload는 자동 완료하거나 수령하지 않도록 invalid로 남긴다", () => {
    expect(
      inboxClaimState("season_reward", { season: "broken", coins: 100 }),
    ).toBe("invalid");
    expect(inboxClaimState("unknown", {})).toBe("invalid");
  });
});

describe("isInboxPayloadKind", () => {
  it("승인된 우편 종류 모두 true", () => {
    for (const k of [
      "sale_proceeds",
      "bid_refund",
      "buy_order_refund",
      "buy_order_item",
      "buy_order_equipment",
      "price_alert",
      "purchase_item",
      "cancel_return",
      "listing_expired",
      "user_message",
      "recipe_gift",
      "guild_invite",
      "guild_quest_reward",
      "season_reward",
      "admin_gift",
    ]) {
      expect(isInboxPayloadKind(k)).toBe(true);
    }
  });
  it("미등록 kind 는 false", () => {
    expect(isInboxPayloadKind("unknown")).toBe(false);
    expect(isInboxPayloadKind("")).toBe(false);
    expect(isInboxPayloadKind("SALE_PROCEEDS")).toBe(false);
  });
});

describe("parseInboxPayload — happy path", () => {
  it("sale_proceeds", () => {
    expect(parseInboxPayload("sale_proceeds", { gold: 1500 })).toEqual({
      kind: "sale_proceeds",
      gold: 1500,
    });
  });

  it("구매 주문 환불·체결 물품·가격 알림", () => {
    expect(parseInboxPayload("buy_order_refund", { gold: 780 })).toEqual({
      kind: "buy_order_refund",
      gold: 780,
    });
    expect(
      parseInboxPayload("buy_order_item", {
        item_kind: "material",
        item_id: "iron_ore",
        quantity: 12,
      }),
    ).toEqual({
      kind: "buy_order_item",
      item_kind: "material",
      item_id: "iron_ore",
      quantity: 12,
    });
    expect(parseInboxPayload("price_alert", { text: "철광석이 목표가에 도달" })).toEqual({
      kind: "price_alert",
      text: "철광석이 목표가에 도달",
    });
  });

  it("구매 주문 체결 물품의 종류와 수량을 검증한다", () => {
    expect(
      parseInboxPayload("buy_order_item", {
        item_kind: "specimen",
        item_id: "fish_specimen_carp",
        quantity: 2,
      }),
    ).toEqual({
      kind: "buy_order_item",
      item_kind: "specimen",
      item_id: "fish_specimen_carp",
      quantity: 2,
    });
    expect(
      parseInboxPayload("buy_order_item", {
        item_kind: "equip",
        item_id: "iron_sword",
        quantity: 1,
      }),
    ).toBeNull();
    expect(
      parseInboxPayload("buy_order_item", {
        item_kind: "cash",
        item_id: "rename_permit",
        quantity: 0,
      }),
    ).toBeNull();
  });

  it("장비 구매 주문 체결 payload를 원형 보존하고 잘못된 형태는 거부한다", () => {
    expect(
      parseInboxPayload("buy_order_equipment", {
        order_id: 42,
        item_id: "v2_wooden_bow",
        instance_payload: { power: 20, weight: 0 },
      }),
    ).toEqual({
      kind: "buy_order_equipment",
      order_id: 42,
      item_id: "v2_wooden_bow",
      instance_payload: { power: 20, weight: 0 },
    });
    expect(
      parseInboxPayload("buy_order_equipment", {
        item_id: "v2_wooden_bow",
        instance_payload: [],
      }),
    ).toBeNull();
  });

  it("purchase_item (equip + grade)", () => {
    const r = parseInboxPayload("purchase_item", {
      item_kind: "equip",
      item_id: "baseball_bat",
      grade: "c1",
      quantity: 1,
    });
    expect(r).toEqual({
      kind: "purchase_item",
      item_kind: "equip",
      item_id: "baseball_bat",
      grade: "c1",
      quantity: 1,
    });
  });

  it("cancel_return (material, grade 누락 → base 로 fallback)", () => {
    const r = parseInboxPayload("cancel_return", {
      item_kind: "material",
      item_id: "spider_silk",
      quantity: 5,
    });
    expect(r).toEqual({
      kind: "cancel_return",
      item_kind: "material",
      item_id: "spider_silk",
      grade: "base",
      quantity: 5,
    });
  });

  it("listing_expired (recipe, quantity 0 허용)", () => {
    const r = parseInboxPayload("listing_expired", {
      item_kind: "recipe",
      item_id: "rec_sword",
      grade: "base",
      quantity: 0,
    });
    expect(r?.kind === "listing_expired" ? r.quantity : null).toBe(0);
  });

  it("user_message", () => {
    expect(parseInboxPayload("user_message", { text: "안녕" })).toEqual({
      kind: "user_message",
      text: "안녕",
    });
  });

  it("recipe_gift (recipe_name 누락 시 recipe_id 로 fallback)", () => {
    const r = parseInboxPayload("recipe_gift", { recipe_id: "rec_x" });
    expect(r).toEqual({
      kind: "recipe_gift",
      recipe_id: "rec_x",
      recipe_name: "rec_x",
    });
  });

  it("guild_invite", () => {
    const r = parseInboxPayload("guild_invite", {
      invite_id: 7,
      guild_id: 42,
      guild_name: "철의장막",
      expires_at: "2026-06-01T00:00:00Z",
    });
    expect(r).toEqual({
      kind: "guild_invite",
      invite_id: 7,
      guild_id: 42,
      guild_name: "철의장막",
      expires_at: "2026-06-01T00:00:00Z",
    });
  });

  it("guild_quest_reward (정상 + 오염된 항목 필터)", () => {
    const r = parseInboxPayload("guild_quest_reward", {
      quest_id: "q_slime",
      quest_name: "슬라임 토벌",
      gold: 300,
      materials: [
        { materialId: "slime_chunk", count: 5 },
        { materialId: "", count: 3 }, // 빈 id → 제외
        { count: 2 }, // 누락 → 제외
      ],
      items: [
        { itemId: "lucky_charm", count: 1 },
        "garbage", // 비-object → 제외
      ],
    });
    expect(r).toEqual({
      kind: "guild_quest_reward",
      quest_id: "q_slime",
      quest_name: "슬라임 토벌",
      gold: 300,
      materials: [{ materialId: "slime_chunk", count: 5 }],
      items: [{ itemId: "lucky_charm", count: 1 }],
    });
  });

  it("season_reward (rank 포함 — 투기장)", () => {
    expect(
      parseInboxPayload("season_reward", { season: "pvp", coins: 600, rank: 2 }),
    ).toEqual({ kind: "season_reward", season: "pvp", coins: 600, rank: 2 });
  });

  it("season_reward (rank 누락 — 낚시/보물 종합집계)", () => {
    expect(
      parseInboxPayload("season_reward", { season: "fishing", coins: 120 }),
    ).toEqual({ kind: "season_reward", season: "fishing", coins: 120 });
  });

  it("admin_gift (운영자 우편 — 골드만, 재료/장비는 빈 배열)", () => {
    expect(parseInboxPayload("admin_gift", { gold: 5000 })).toEqual({
      kind: "admin_gift",
      gold: 5000,
      materials: [],
      cookingIngredients: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
    });
  });

  it("길드 지원품 우편의 출처와 귀속 여부를 수령까지 보존한다", () => {
    expect(parseInboxPayload("admin_gift", {
      source: "guild_weekly_supplies",
      staminaPotions: 3,
      staminaPotionsBound: true,
    })).toMatchObject({
      kind: "admin_gift",
      source: "guild_weekly_supplies",
      staminaPotions: 3,
      staminaPotionsBound: true,
    });
  });

  it("admin_gift (골드 + 재료 + 장비 + 스태미나 회복약)", () => {
    expect(
      parseInboxPayload("admin_gift", {
        gold: 1000,
        materials: [{ materialId: "iron_ore", count: 3 }],
        items: [{ itemId: "iron_sword", count: 2 }],
        staminaPotions: 4,
        staminaPotionsBound: true,
      }),
    ).toEqual({
      kind: "admin_gift",
      gold: 1000,
      materials: [{ materialId: "iron_ore", count: 3 }],
      cookingIngredients: [],
      items: [{ itemId: "iron_sword", count: 2 }],
      staminaPotions: 4,
      staminaPotionsBound: true,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
    });
  });

  it("admin_gift (농장·낚시·상점·가공 요리 재료만 양의 정수로 보존)", () => {
    expect(
      parseInboxPayload("admin_gift", {
        cookingIngredients: [
          { ingredientId: "farm:wheat", count: 5 },
          { ingredientId: "fishing:catch_legendary", count: 1 },
          { ingredientId: "pantry:salt", count: 4 },
          { ingredientId: "processed:flour", count: 2 },
          { ingredientId: "farm:compound_feed", count: 99 },
          { ingredientId: "fishing:unknown", count: 99 },
          { ingredientId: "pantry:unknown", count: 99 },
          { ingredientId: "processed:butter", count: 0 },
        ],
      }),
    ).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [
        { ingredientId: "farm:wheat", count: 5 },
        { ingredientId: "fishing:catch_legendary", count: 1 },
        { ingredientId: "pantry:salt", count: 4 },
        { ingredientId: "processed:flour", count: 2 },
      ],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
    });
  });

  it("admin_gift (골드 0 + 장비만 — 재료/장비/소비템 우편 허용)", () => {
    expect(
      parseInboxPayload("admin_gift", {
        items: [{ itemId: "iron_sword", count: 1 }],
      }),
    ).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [],
      items: [{ itemId: "iron_sword", count: 1 }],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
    });
  });

  it("admin_gift (누락/음수 gold → 0, 잘못된 첨부 항목은 탈락)", () => {
    // 골드만 있던 구 페이로드 + 골드 없는 신 페이로드 모두 0/빈배열로 정규화.
    expect(parseInboxPayload("admin_gift", { gold: -5 })).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
    });
    expect(parseInboxPayload("admin_gift", {})).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
    });
    // count 0/음수, id 누락은 parseRewardMaterials/Items 가 걸러냄.
    expect(
      parseInboxPayload("admin_gift", {
        materials: [{ materialId: "iron_ore", count: 0 }, { count: 5 }],
        items: [{ itemId: "iron_sword", count: -1 }],
      }),
    ).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
    });
  });

  it("admin_gift (무슨 코인 + 코인샵 아이템)", () => {
    expect(
      parseInboxPayload("admin_gift", {
        museunCoins: 800,
        cashItems: [
          { itemId: "rename_permit", count: 2 },
          { itemId: "adventure_support_30d", count: 1 },
          { itemId: "cultivation_reset_potion", count: 1 },
          { itemId: "not_a_shop_item", count: 99 },
        ],
      }),
    ).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 800,
      cashItems: [
        { itemId: "rename_permit", count: 2 },
        { itemId: "adventure_support_30d", count: 1 },
        { itemId: "cultivation_reset_potion", count: 1 },
      ],
      adventureSupportDays: 0,
    });
  });

  it("admin_gift (월간 모험 지원권 기간)", () => {
    expect(
      parseInboxPayload("admin_gift", { adventureSupportDays: 30 }),
    ).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 30,
    });
  });

  it("admin_gift (숙련 증서)", () => {
    expect(
      parseInboxPayload("admin_gift", { masteryCertificates: 750 }),
    ).toMatchObject({
      kind: "admin_gift",
      masteryCertificates: 750,
    });
  });

  it("admin_gift (영구 칭호 — 유효한 칭호만 중복 없이 보존)", () => {
    expect(
      parseInboxPayload("admin_gift", {
        titleIds: ["pre_open_regular", "unknown_title", "pre_open_regular"],
      }),
    ).toEqual({
      kind: "admin_gift",
      gold: 0,
      materials: [],
      cookingIngredients: [],
      items: [],
      staminaPotions: 0,
      museunCoins: 0,
      cashItems: [],
      adventureSupportDays: 0,
      titleIds: ["pre_open_regular"],
    });
  });
});

describe("parseInboxPayload — invalid → null", () => {
  it("미등록 kind", () => {
    expect(parseInboxPayload("evil_payload", { gold: 1 })).toBeNull();
  });
  it("payload null/비-object", () => {
    expect(parseInboxPayload("sale_proceeds", null)).toBeNull();
    expect(parseInboxPayload("sale_proceeds", 42)).toBeNull();
    expect(parseInboxPayload("user_message", "raw text")).toBeNull();
  });
  it("sale_proceeds gold 음수/문자열/누락", () => {
    expect(parseInboxPayload("sale_proceeds", { gold: -1 })).toBeNull();
    expect(parseInboxPayload("sale_proceeds", { gold: "100" })).toBeNull();
    expect(parseInboxPayload("sale_proceeds", {})).toBeNull();
  });
  it("purchase_item — 알 수 없는 item_kind", () => {
    expect(
      parseInboxPayload("purchase_item", {
        item_kind: "weapon", // 'equip' 아님
        item_id: "x",
        quantity: 1,
      }),
    ).toBeNull();
  });
  it("purchase_item — item_id/quantity 누락", () => {
    expect(
      parseInboxPayload("purchase_item", {
        item_kind: "equip",
        quantity: 1,
      }),
    ).toBeNull();
    expect(
      parseInboxPayload("purchase_item", {
        item_kind: "equip",
        item_id: "x",
      }),
    ).toBeNull();
  });
  it("purchase_item — 비유효 grade 는 'base' 로 fallback (잘못된 grade 자체는 거부 아님)", () => {
    const r = parseInboxPayload("purchase_item", {
      item_kind: "equip",
      item_id: "baseball_bat",
      grade: "rare", // 잘못된 grade
      quantity: 1,
    });
    expect(r).not.toBeNull();
    expect(r?.kind === "purchase_item" ? r.grade : null).toBe("base");
  });
  it("user_message — text 빈문자/누락", () => {
    expect(parseInboxPayload("user_message", { text: "" })).toBeNull();
    expect(parseInboxPayload("user_message", {})).toBeNull();
  });
  it("recipe_gift — recipe_id 누락", () => {
    expect(parseInboxPayload("recipe_gift", { recipe_name: "X" })).toBeNull();
  });
  it("guild_invite — id 가 string", () => {
    expect(
      parseInboxPayload("guild_invite", {
        invite_id: "7",
        guild_id: 42,
        guild_name: "X",
        expires_at: "2026-01-01T00:00:00Z",
      }),
    ).toBeNull();
  });
  it("season_reward — 잘못된 season / 음수 coins / 누락", () => {
    expect(
      parseInboxPayload("season_reward", { season: "arena", coins: 100 }),
    ).toBeNull(); // 미등록 season
    expect(
      parseInboxPayload("season_reward", { season: "pvp", coins: -5 }),
    ).toBeNull();
    expect(parseInboxPayload("season_reward", { season: "pvp" })).toBeNull();
    expect(parseInboxPayload("season_reward", { coins: 100 })).toBeNull();
  });
  // admin_gift 는 골드/재료/장비/소비템 누락을 0/빈배열로 정규화(null 아님) — 위 happy 블록에서 검증.
});

describe("inboxValues — drizzle .values() 호환 매핑", () => {
  it("payload.kind 를 컬럼 kind 로 빼고 나머지를 payload 로", () => {
    const v = inboxValues({
      userId: "u1",
      payload: { kind: "sale_proceeds", gold: 100 },
      message: "ok",
    });
    expect(v).toEqual({
      userId: "u1",
      kind: "sale_proceeds",
      payload: { gold: 100 },
      message: "ok",
    });
  });
  it("optional 필드 누락 시 그대로 비움 (undefined 키만 전달)", () => {
    const v = inboxValues({
      userId: "u1",
      payload: { kind: "user_message", text: "hi" },
    });
    expect(v.userId).toBe("u1");
    expect(v.kind).toBe("user_message");
    expect(v.payload).toEqual({ text: "hi" });
  });
});

describe("parseInboxPayload — 인스턴스 매물(instance)", () => {
  const validRing = {
    instanceId: "ring-1",
    itemId: "starlit_ring",
    enhancementLevel: 0,
    remainingAttempts: 0,
    rolledBonus: { str: 12, spd: 8 },
  };

  it("유효한 instance 는 normalizeInstance 통과해 carry", () => {
    const r = parseInboxPayload("purchase_item", {
      item_kind: "equip",
      item_id: "starlit_ring",
      grade: "base",
      quantity: 1,
      instance: validRing,
    });
    expect(r?.kind).toBe("purchase_item");
    expect((r as { instance?: unknown }).instance).toMatchObject({
      itemId: "starlit_ring",
      rolledBonus: { str: 12, spd: 8 },
    });
  });

  it("손상된 instance 는 payload 전체 null (claim 이 행 보존·소실 방지)", () => {
    // 롤이 범위 밖(21) → normalizeInstance drop → payload null.
    expect(
      parseInboxPayload("purchase_item", {
        item_kind: "equip",
        item_id: "starlit_ring",
        grade: "base",
        quantity: 1,
        instance: { ...validRing, rolledBonus: { str: 21, spd: 8 } },
      }),
    ).toBeNull();
  });

  it("instance 없으면 일반 스택형으로 parse (instance undefined)", () => {
    const r = parseInboxPayload("purchase_item", {
      item_kind: "equip",
      item_id: "baseball_bat",
      grade: "base",
      quantity: 1,
    });
    expect(r?.kind).toBe("purchase_item");
    expect((r as { instance?: unknown }).instance).toBeUndefined();
  });
});

describe("shop_gift — 상점 선물 우편", () => {
  it("shop_gift 우편을 읽고 수령 가능으로 본다", () => {
    expect(
      parseInboxPayload("shop_gift", { item_id: "rename_permit", quantity: 2 }),
    ).toEqual({ kind: "shop_gift", item_id: "rename_permit", quantity: 2 });
    expect(
      parseInboxPayload("shop_gift", { item_id: "no_such_item", quantity: 1 }),
    ).toBeNull();
    expect(
      parseInboxPayload("shop_gift", { item_id: "rename_permit", quantity: 0 }),
    ).toBeNull();
    expect(
      inboxClaimState("shop_gift", { item_id: "rename_permit", quantity: 2 }),
    ).toBe("claimable");
    expect(isInboxPayloadKind("shop_gift")).toBe(true);
  });

  it("수량 상한을 넘는 선물 우편은 읽지 않는다", () => {
    expect(
      parseInboxPayload("shop_gift", {
        item_id: "growth_leap_package",
        quantity: 2,
      }),
    ).toBeNull();
  });
});
