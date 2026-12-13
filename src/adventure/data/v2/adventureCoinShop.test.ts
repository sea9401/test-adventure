import { describe, expect, it } from "vitest";
import {
  ADVENTURE_COIN_FIXED_GOODS,
  ADVENTURE_COIN_RANDOM_POOL,
  ADVENTURE_COIN_SHOP_REQUEST_MEMORY,
  adventureCoinRefreshCost,
  adventureCoinSeasonTitleGood,
  adventureCoinShopDisplayKey,
  adventureCoinShopRequestSeen,
  adventureCoinShopView,
  buyAdventureCoinGood,
  drawAdventureCoinRandomGoods,
  ensureAdventureCoinShopDay,
  findAdventureCoinGood,
  parseAdventureCoinShopState,
  refreshAdventureCoinShop,
  rememberAdventureCoinShopRequest,
  type AdventureCoinShopState,
} from "./adventureCoinShop";
import { MUSEUN_CASH_ITEMS } from "./museunCashItems";
import { UNEXPLORED_MONSTER_POOLS } from "./unexploredMonsterPools";

/** 시험용 고정 난수(mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TITLE = adventureCoinSeasonTitleGood("s1", "season_pass_1_pioneer");

function freshState(day = "2027-01-05"): AdventureCoinShopState {
  return ensureAdventureCoinShopDay(null, day, seeded(1)).state;
}

describe("주화 상점 상품표", () => {
  it("고정 상품은 시안 순서의 11종이고 한 벌을 다 사면 3,400주화다(재굴림권 제외)", () => {
    expect(ADVENTURE_COIN_FIXED_GOODS.map((good) => [good.id, good.price, good.stock])).toEqual([
      ["potion1", 50, 1],
      ["potion5", 250, 1],
      ["potion10", 500, 1],
      ["scroll", 200, 2],
      ["emblem1", 150, 2],
      ["emblem5", 750, 1],
      ["cert", 250, 2],
      ["reset", 150, 1],
      ["coop", 100, 1],
      ["rune", 200, 2],
      ["reroll", 2000, 1],
    ]);
    const full = ADVENTURE_COIN_FIXED_GOODS.filter((good) => good.id !== "reroll").reduce(
      (sum, good) => sum + good.price * good.stock,
      0,
    );
    expect(full).toBe(3400);
  });

  it("고정 상품의 보상은 설계 문서의 수량과 같다", () => {
    const byId = Object.fromEntries(ADVENTURE_COIN_FIXED_GOODS.map((good) => [good.id, good.reward]));
    expect(byId).toEqual({
      potion1: { kind: "bound_stamina_potion", count: 1 },
      potion5: { kind: "bound_stamina_potion", count: 5 },
      potion10: { kind: "bound_stamina_potion", count: 10 },
      scroll: { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
      emblem1: { kind: "cash_item", itemId: "emblem_box", count: 1 },
      emblem5: { kind: "cash_item", itemId: "emblem_box", count: 5 },
      cert: { kind: "mastery_certificate", count: 100 },
      reset: { kind: "cash_item", itemId: "cultivation_reset_potion", count: 1 },
      coop: { kind: "material", materialId: "v2_coop_coin", count: 50 },
      rune: { kind: "rune_fragment", count: 10 },
      reroll: { kind: "cash_item", itemId: "quality_reroll_ticket", count: 1 },
    });
  });

  it("고정 상품은 협동 주화만 거래할 수 있고 가방 아이템은 모두 거래 불가다", () => {
    expect(
      ADVENTURE_COIN_FIXED_GOODS.filter((good) => good.tradeable).map((good) => good.id),
    ).toEqual(["coop"]);
    for (const good of ADVENTURE_COIN_FIXED_GOODS) {
      if (good.reward.kind === "cash_item") {
        expect(MUSEUN_CASH_ITEMS[good.reward.itemId].tradeable).toBe(false);
      }
    }
  });

  it("오늘의 상품 후보는 14종이고 모두 거래할 수 있는 재료다", () => {
    expect(ADVENTURE_COIN_RANDOM_POOL).toHaveLength(14);
    expect(ADVENTURE_COIN_RANDOM_POOL.every((good) => good.tradeable && good.stock === 1)).toBe(true);
    const pools = ADVENTURE_COIN_RANDOM_POOL.filter((good) => good.price === 50);
    expect(pools.map((good) => good.reward)).toEqual(
      UNEXPLORED_MONSTER_POOLS.map((pool) => ({
        kind: "material",
        materialId: pool.materialId,
        count: 10,
      })),
    );
    expect(pools[0].name).toBe("강화 철편 10개");
    expect(findAdventureCoinGood("mat:v2_unexplored_boss_core", null)).toMatchObject({
      name: "우두머리 핵 10개",
      price: 100,
      reward: { kind: "material", materialId: "v2_unexplored_boss_core", count: 10 },
    });
    expect(findAdventureCoinGood("mat:v2_boss_summon_scroll", null)).toMatchObject({
      name: "보스 소환서 20장",
      price: 40,
      reward: { kind: "material", materialId: "v2_boss_summon_scroll", count: 20 },
    });
  });

  it("시즌 칭호는 1,000주화에 계정당 1개다", () => {
    expect(TITLE).toMatchObject({
      id: "title:s1",
      price: 1000,
      stock: 1,
      accountLimit: 1,
      tradeable: false,
      reward: { kind: "title", titleId: "season_pass_1_pioneer" },
    });
    expect(adventureCoinSeasonTitleGood(null, null)).toBeNull();
    expect(adventureCoinSeasonTitleGood("s2", null)).toBeNull();
  });
});

describe("오늘의 상품 뽑기", () => {
  it("서로 다른 셋을 뽑는다", () => {
    const rng = seeded(7);
    for (let i = 0; i < 200; i += 1) {
      const picked = drawAdventureCoinRandomGoods(rng);
      expect(picked).toHaveLength(3);
      expect(new Set(picked).size).toBe(3);
    }
  });

  it("후보마다 뽑힐 확률이 같다", () => {
    const rng = seeded(11);
    const hits = new Map<string, number>();
    const draws = 14_000;
    for (let i = 0; i < draws; i += 1) {
      for (const id of drawAdventureCoinRandomGoods(rng)) {
        hits.set(id, (hits.get(id) ?? 0) + 1);
      }
    }
    expect(hits.size).toBe(14);
    const expected = (draws * 3) / 14;
    for (const count of hits.values()) {
      expect(Math.abs(count - expected) / expected).toBeLessThan(0.06);
    }
  });
});

describe("진열과 새로고침", () => {
  it("저장이 없거나 깨져 있으면 오늘 진열을 새로 만든다", () => {
    expect(parseAdventureCoinShopState(null)).toBeNull();
    expect(parseAdventureCoinShopState({ day: 3 })).toBeNull();
    const { state, changed } = ensureAdventureCoinShopDay(null, "2027-01-05", seeded(1));
    expect(changed).toBe(true);
    expect(state).toMatchObject({ day: "2027-01-05", refreshes: 0, bought: {}, owned: {} });
    expect(state.random).toHaveLength(3);
    expect(adventureCoinShopDisplayKey(state)).toBe("2027-01-05:0");
  });

  it("같은 날에는 진열을 바꾸지 않는다", () => {
    const state = freshState();
    const again = ensureAdventureCoinShopDay(state, "2027-01-05", seeded(99));
    expect(again.changed).toBe(false);
    expect(again.state).toBe(state);
  });

  it("날짜가 바뀌면 새로고침 횟수와 구매 기록을 비우고 계정 한도 기록은 남긴다", () => {
    const bought = buyAdventureCoinGood(freshState(), TITLE!);
    if (!bought.ok) throw new Error("칭호 구매 실패");
    const used = refreshAdventureCoinShop(
      { ...bought.state, bought: { ...bought.state.bought, scroll: 2 } },
      seeded(3),
    );

    const next = ensureAdventureCoinShopDay(used, "2027-01-06", seeded(5));

    expect(next.changed).toBe(true);
    expect(next.state).toMatchObject({
      day: "2027-01-06",
      refreshes: 0,
      bought: {},
      owned: { "title:s1": 1 },
    });
  });

  it("새로고침 값은 무료, 150, 300, 600이고 그 뒤로 600이다", () => {
    expect([0, 1, 2, 3, 4, 9].map(adventureCoinRefreshCost)).toEqual([0, 150, 300, 600, 600, 600]);
  });

  it("새로고침하면 재고가 다시 차고 오늘의 상품을 다시 뽑는다", () => {
    const state: AdventureCoinShopState = { ...freshState(), bought: { scroll: 2, potion1: 1 } };

    const next = refreshAdventureCoinShop(state, seeded(42));

    expect(next.refreshes).toBe(1);
    expect(next.bought).toEqual({});
    expect(next.random).toHaveLength(3);
    expect(adventureCoinShopDisplayKey(next)).toBe("2027-01-05:1");
    expect(adventureCoinShopView(next, TITLE).refreshCost).toBe(150);
  });
});

describe("구매", () => {
  it("재고만큼만 살 수 있다", () => {
    const scroll = findAdventureCoinGood("scroll", null)!;
    const first = buyAdventureCoinGood(freshState(), scroll);
    if (!first.ok) throw new Error("첫 구매 실패");
    const second = buyAdventureCoinGood(first.state, scroll);
    if (!second.ok) throw new Error("둘째 구매 실패");

    expect(second.state.bought).toEqual({ scroll: 2 });
    expect(buyAdventureCoinGood(second.state, scroll)).toEqual({ ok: false, error: "sold_out" });
  });

  it("진열에 없는 오늘의 상품은 살 수 없다", () => {
    const state = freshState();
    const missing = ADVENTURE_COIN_RANDOM_POOL.find((good) => !state.random.includes(good.id))!;

    expect(buyAdventureCoinGood(state, missing)).toEqual({ ok: false, error: "not_on_display" });
  });

  it("칭호는 한 번만 살 수 있고 새로고침해도 다시 차지 않는다", () => {
    const first = buyAdventureCoinGood(freshState(), TITLE!);
    if (!first.ok) throw new Error("칭호 구매 실패");
    const refreshed = refreshAdventureCoinShop(first.state, seeded(8));

    expect(buyAdventureCoinGood(refreshed, TITLE!)).toEqual({ ok: false, error: "already_owned" });
    const view = adventureCoinShopView(refreshed, TITLE);
    expect(view.fixed.at(-1)).toMatchObject({
      id: "title:s1",
      left: 0,
      owned: true,
      limitNote: "계정당 1개",
    });
  });

  it("화면용 목록은 남은 재고를 보여 주고 칭호가 없으면 칸을 뺀다", () => {
    const state: AdventureCoinShopState = { ...freshState(), bought: { scroll: 1 } };

    const view = adventureCoinShopView(state, null);

    expect(view.displayKey).toBe("2027-01-05:0");
    expect(view.refreshCost).toBe(0);
    expect(view.fixed).toHaveLength(11);
    expect(view.fixed.find((good) => good.id === "scroll")).toMatchObject({ stock: 2, left: 1 });
    expect(view.random.map((good) => good.id)).toEqual(state.random);
    expect(view.random.every((good) => good.tradeable && good.left === 1)).toBe(true);
  });
});

describe("요청 번호 기억", () => {
  it("처리한 요청 번호를 기억하고 오래된 것부터 잊는다", () => {
    let state = freshState();
    for (let i = 0; i < ADVENTURE_COIN_SHOP_REQUEST_MEMORY + 1; i += 1) {
      state = rememberAdventureCoinShopRequest(state, `req-${i}`);
    }

    expect(adventureCoinShopRequestSeen(state, "req-0")).toBe(false);
    expect(adventureCoinShopRequestSeen(state, "req-1")).toBe(true);
    expect(adventureCoinShopRequestSeen(state, `req-${ADVENTURE_COIN_SHOP_REQUEST_MEMORY}`)).toBe(true);
  });

  it("새로고침하거나 날짜가 바뀌어도 요청 번호는 남는다", () => {
    const state = rememberAdventureCoinShopRequest(freshState(), "req-keep");

    expect(adventureCoinShopRequestSeen(refreshAdventureCoinShop(state, seeded(2)), "req-keep")).toBe(true);
    expect(
      adventureCoinShopRequestSeen(
        ensureAdventureCoinShopDay(state, "2027-01-06", seeded(2)).state,
        "req-keep",
      ),
    ).toBe(true);
  });
});
