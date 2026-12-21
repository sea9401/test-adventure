import { describe, expect, it } from "vitest";
import {
  COOP_SHOP_ENTRIES,
  coopShopMaxQuantity,
  coopShopPurchaseCount,
  coopShopRelevantMaterialIds,
  visibleCoopShopEntries,
  isCoopShopLimitReached,
  parseCoopShopState,
  recordCoopShopPurchase,
} from "./coopShop";
import {
  COOP_BOSS_MATERIAL,
  COOP_COIN_MATERIAL_ID,
  COOP_EQUIPMENT_BOX,
  COOP_MASTERY_TOME_MATERIAL_ID,
  COOP_TIER5_EQUIPMENT_BOX,
} from "@/adventure/data/v2/coopRewards";
import {
  SUMMON_SCROLL_MATERIAL_ID,
  type StandardCoopBossKindId,
} from "@/adventure/data/v2/coopBosses";
import {
  UNEXPLORED_BASE_MATERIAL_IDS,
  UNEXPLORED_RARE_MATERIAL_IDS,
} from "@/adventure/data/v2/unexploredRewards";

describe("coopShop", () => {
  it("v1 상품은 협동 주화를 비용에 포함한다", () => {
    expect(COOP_SHOP_ENTRIES.length).toBeGreaterThanOrEqual(8);
    for (const entry of COOP_SHOP_ENTRIES) {
      if (entry.category === "material_exchange") continue;
      expect(entry.cost.materials[COOP_COIN_MATERIAL_ID]).toBeGreaterThan(0);
    }
  });

  it("장비 상자는 1T~5T 공용과 신규 HARD 보스별 6T 상자를 노출한다", () => {
    const entries = COOP_SHOP_ENTRIES.filter((e) => e.category === "equipment_box");
    expect(entries.map((entry) => entry.name)).toEqual([
      "1T 장비 상자",
      "2T 장비 상자",
      "3T 장비 상자",
      "4T 장비 상자",
      "5T 장비 상자",
      "재앙의 스콜피온 킹 6T 장비 상자",
      "혹한의 호수 괴물 6T 장비 상자",
    ]);
    for (const bossId of [
      "mountain_chief",
      "canyon_predator",
      "lake_sovereign",
      "void_priest",
    ] as StandardCoopBossKindId[]) {
      const box = COOP_EQUIPMENT_BOX[bossId];
      const entry = entries.find(
        (e) => e.output.kind === "material" && e.output.materialId === box.id,
      );
      expect(entry, bossId).toBeDefined();
      expect(entry?.name).toBe(box.name);
      expect(entry?.cost.materials[COOP_BOSS_MATERIAL[bossId].id]).toBeGreaterThan(0);
    }
    expect(entries.some((entry) => entry.itemId === "mountain_chief_hard_equipment_box"))
      .toBe(false);
    expect(entries.some((entry) => entry.itemId === "abyssal_tyrant_equipment_box"))
      .toBe(false);
    const tier5 = entries.find((entry) => entry.itemId === "tier5_equipment_box");
    expect(tier5?.output).toEqual({
      kind: "material",
      materialId: COOP_TIER5_EQUIPMENT_BOX.id,
      count: 1,
    });
    expect(tier5?.description).toBe(
      "사용하면 흉포한 산군·심연어룡 전용 5T 장비 9종 중 1개를 무작위로 획득한다.",
    );
    expect(
      tier5?.cost.materials[COOP_BOSS_MATERIAL.mountain_chief_hard.id],
    ).toBe(15);
    expect(
      tier5?.cost.materials[COOP_BOSS_MATERIAL.abyssal_tyrant.id],
    ).toBe(15);
    for (const boss of ["canyon_predator_hard", "lake_sovereign_hard"] as const) {
      const box = COOP_EQUIPMENT_BOX[boss];
      const entry = entries.find(
        (candidate) =>
          candidate.output.kind === "material" &&
          candidate.output.materialId === box.id,
      );
      expect(entry?.cost.materials[COOP_COIN_MATERIAL_ID]).toBe(900);
      expect(entry?.cost.materials[COOP_BOSS_MATERIAL[boss].id]).toBe(40);
      expect(entry?.limit).toBeUndefined();
    }
  });

  it("일/주간 제한은 주기 키가 바뀌면 lazy reset 된다", () => {
    const summonScroll = COOP_SHOP_ENTRIES.find(
      (entry) => entry.itemId === "summon_scroll",
    )!;
    const raw = {
      daily: { key: "2026-06-30", purchases: { summon_scroll: 2 } },
      weekly: { key: "2026-06-29", purchases: { mastery_tome: 5 } },
    };
    const reset = parseCoopShopState(raw, "2026-07-01", "2026-06-29");
    expect(coopShopPurchaseCount(reset, summonScroll)).toBe(0);

    const weekly = COOP_SHOP_ENTRIES.find((e) => e.itemId === "mastery_tome")!;
    expect(coopShopPurchaseCount(reset, weekly)).toBe(5);
    expect(isCoopShopLimitReached(reset, weekly)).toBe(true);
  });

  it("보스 소환서는 하루 5장까지 교환한다", () => {
    const scroll = COOP_SHOP_ENTRIES.find(
      (entry) => entry.itemId === "summon_scroll",
    )!;
    expect(scroll.limit).toEqual({ scope: "daily", count: 5 });
    expect(scroll.description).toContain("하루 5장");
    expect(scroll.cost.materials[COOP_COIN_MATERIAL_ID]).toBe(60);
  });

  it("스태미나 회복약은 주간 30개까지 교환한다", () => {
    const stamina = COOP_SHOP_ENTRIES.find(
      (entry) => entry.itemId === "stamina_potion",
    )!;
    expect(stamina.limit).toEqual({ scope: "weekly", count: 30 });
    expect(stamina.description).toContain("주 30개");

    let state = parseCoopShopState({}, "2026-09-01", "2026-08-31");
    for (let i = 0; i < 30; i += 1) {
      state = recordCoopShopPurchase(state, stamina);
    }
    expect(isCoopShopLimitReached(state, stamina)).toBe(true);
    expect(
      isCoopShopLimitReached(
        parseCoopShopState(state, "2026-09-06", "2026-08-31"),
        stamina,
      ),
    ).toBe(true);
    expect(
      isCoopShopLimitReached(
        parseCoopShopState(state, "2026-09-07", "2026-09-07"),
        stamina,
      ),
    ).toBe(false);
  });

  it("현재 일자의 기존 회복약 구매량을 전환 주간에 이어받는다", () => {
    const stamina = COOP_SHOP_ENTRIES.find(
      (entry) => entry.itemId === "stamina_potion",
    )!;
    const state = parseCoopShopState(
      {
        daily: {
          key: "2026-09-01",
          purchases: { stamina_potion: 4 },
        },
        weekly: {
          key: "2026-08-31",
          purchases: { mastery_tome: 2 },
        },
      },
      "2026-09-01",
      "2026-08-31",
    );

    expect(coopShopPurchaseCount(state, stamina)).toBe(4);
    const purchased = recordCoopShopPurchase(state, stamina);
    expect(
      coopShopPurchaseCount(
        parseCoopShopState(
          purchased,
          "2026-09-02",
          "2026-08-31",
        ),
        stamina,
      ),
    ).toBe(5);
  });

  it("재련 비활성 중에는 재련석 교환 상품을 노출하지 않는다", () => {
    expect(
      COOP_SHOP_ENTRIES.some((e) => e.itemId === "reforge_stone"),
    ).toBe(false);
    expect(
      COOP_SHOP_ENTRIES.some((e) => e.itemId === "reforge_stone_high"),
    ).toBe(false);
  });

  it("구매 기록은 해당 제한 버킷에만 누적된다", () => {
    const state = parseCoopShopState({}, "2026-07-01", "2026-06-29");
    const entry = COOP_SHOP_ENTRIES.find((e) => e.itemId === "summon_scroll")!;
    const next = recordCoopShopPurchase(state, entry);
    expect(coopShopPurchaseCount(next, entry)).toBe(1);
    expect(next.weekly.purchases).toEqual({});
  });

  it("관련 재료 id 목록에 비용과 지급 재료를 포함한다", () => {
    const ids = coopShopRelevantMaterialIds();
    expect(ids).toContain(COOP_COIN_MATERIAL_ID);
    expect(ids).toContain("v2_boss_summon_scroll");
    expect(ids).toContain(COOP_MASTERY_TOME_MATERIAL_ID);
    for (const material of Object.values(COOP_BOSS_MATERIAL)) {
      expect(ids).toContain(material.id);
    }
  });

  it("상급 숙련 교본은 주간 제한 거래 소모품으로 제공한다", () => {
    const tome = COOP_SHOP_ENTRIES.find((e) => e.itemId === "mastery_tome");
    expect(tome).toBeDefined();
    expect(tome?.category).toBe("consumable");
    expect(tome?.limit).toEqual({ scope: "weekly", count: 5 });
    expect(tome?.output).toEqual({
      kind: "material",
      materialId: COOP_MASTERY_TOME_MATERIAL_ID,
      count: 1,
    });
  });
});

describe("coopShop 수량 교환", () => {
  const potion = COOP_SHOP_ENTRIES.find((e) => e.itemId === "stamina_potion")!;
  const title = COOP_SHOP_ENTRIES.find((e) => e.output.kind === "title")!;
  const box = COOP_SHOP_ENTRIES.find((e) => e.category === "equipment_box")!;

  it("한 번에 교환한 수량만큼 주간 횟수를 누적한다", () => {
    const state = parseCoopShopState({}, "d", "w");
    const next = recordCoopShopPurchase(state, potion, 30);
    expect(coopShopPurchaseCount(next, potion)).toBe(30);
  });

  it("남은 횟수를 넘는 수량이면 한도 초과로 본다", () => {
    const state = recordCoopShopPurchase(
      parseCoopShopState({}, "d", "w"),
      potion,
      25,
    );
    expect(isCoopShopLimitReached(state, potion, 5)).toBe(false);
    expect(isCoopShopLimitReached(state, potion, 6)).toBe(true);
    expect(isCoopShopLimitReached(state, potion)).toBe(false);
  });

  it("최대 수량은 재료와 남은 횟수 중 작은 값이다", () => {
    expect(
      coopShopMaxQuantity(
        potion,
        { [COOP_COIN_MATERIAL_ID]: 25 * 100 },
        { used: 12, limit: 30 },
      ),
    ).toBe(18);
    expect(
      coopShopMaxQuantity(
        potion,
        { [COOP_COIN_MATERIAL_ID]: 25 * 3 },
        { used: 0, limit: 30 },
      ),
    ).toBe(3);
  });

  it("장비 상자는 모든 재료가 허용하는 만큼만 고를 수 있다", () => {
    const [coinId, bossId] = [
      COOP_COIN_MATERIAL_ID,
      Object.keys(box.cost.materials).find(
        (id) => id !== COOP_COIN_MATERIAL_ID,
      )!,
    ];
    expect(
      coopShopMaxQuantity(
        box,
        {
          [coinId]: box.cost.materials[coinId] * 9,
          [bossId]: box.cost.materials[bossId] * 2,
        },
        undefined,
      ),
    ).toBe(2);
  });

  it("칭호는 재료가 넉넉해도 수량을 고를 수 없다", () => {
    const rich = Object.fromEntries(
      Object.keys(title.cost.materials).map((id) => [id, 1_000_000]),
    );
    expect(coopShopMaxQuantity(title, rich, undefined)).toBe(1);
  });
});

describe("coopShop 미개척지 재료 교환", () => {
  const exchanges = COOP_SHOP_ENTRIES.filter(
    (entry) => entry.category === "material_exchange",
  );
  const costOf = (materialId: string) =>
    exchanges.find((entry) => materialId in entry.cost.materials);

  it("기본 재료는 100개, 희귀 재료는 1개를 보스 소환서 1장으로 바꾼다", () => {
    expect(exchanges).toHaveLength(10);
    for (const id of UNEXPLORED_BASE_MATERIAL_IDS) {
      expect(costOf(id)?.cost.materials, id).toEqual({ [id]: 100 });
    }
    for (const id of UNEXPLORED_RARE_MATERIAL_IDS) {
      expect(costOf(id)?.cost.materials, id).toEqual({ [id]: 1 });
    }
    for (const entry of exchanges) {
      expect(entry.output).toEqual({
        kind: "material",
        materialId: SUMMON_SCROLL_MATERIAL_ID,
        count: 1,
      });
    }
  });

  it("재료마다 주 10장까지 바꾼다", () => {
    for (const entry of exchanges) {
      expect(entry.limit, entry.itemId).toEqual({ scope: "weekly", count: 10 });
    }
    expect(new Set(exchanges.map((entry) => entry.itemId)).size).toBe(10);
  });

  it("이름과 설명에 재료 이름·수량·주간 한도를 적는다", () => {
    const shell = costOf("v2_unexplored_star_sea_shell");
    expect(shell?.name).toBe("성해 갑각 교환");
    expect(shell?.description).toBe(
      "성해 갑각 100개를 보스 소환서 1장으로 바꾼다. 주 10장까지 교환한다.",
    );
    const core = costOf("v2_unexplored_star_sea_core");
    expect(core?.description).toBe(
      "성해의 핵 1개를 보스 소환서 1장으로 바꾼다. 주 10장까지 교환한다.",
    );
  });

  it("가진 적 없는 재료의 교환 줄은 숨기고 다른 상품은 그대로 보인다", () => {
    const shell = costOf("v2_unexplored_star_sea_shell")!;
    const core = costOf("v2_unexplored_star_sea_core")!;
    const none = visibleCoopShopEntries({}, {});
    expect(none.some((entry) => entry.category === "material_exchange")).toBe(false);
    expect(none).toHaveLength(COOP_SHOP_ENTRIES.length - 10);

    const holding = visibleCoopShopEntries({ v2_unexplored_star_sea_shell: 37 }, {});
    expect(holding).toContain(shell);
    expect(holding).not.toContain(core);
  });

  it("이번 주에 바꿔서 재료가 0이 된 줄은 계속 보인다", () => {
    const core = costOf("v2_unexplored_star_sea_core")!;
    const visible = visibleCoopShopEntries(
      {},
      { [core.itemId]: { used: 3 } },
    );
    expect(visible).toContain(core);
  });
});
