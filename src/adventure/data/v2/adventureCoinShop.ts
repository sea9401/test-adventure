import type { WeeklyCoinEarnView } from "./adventureCoinWeekly";
import type { AdventureReward } from "./adventureRewards";
import type { SeasonPassSummary } from "./seasonPass";
import { SUMMON_SCROLL_MATERIAL_ID } from "./coopBosses";
import { COOP_COIN_MATERIAL_ID } from "./coopRewards";
import {
  CULTIVATION_RESET_POTION_ITEM_ID,
  EMBLEM_BOX_ITEM_ID,
  ENCHANT_SCROLL_ITEM_ID,
  QUALITY_REROLL_TICKET_ITEM_ID,
} from "./museunCashItems";
import { UNEXPLORED_BOSS_CORE_MATERIAL } from "./unexploredBosses";
import { UNEXPLORED_MONSTER_POOLS } from "./unexploredMonsterPools";

export const ADVENTURE_COIN_SHOP_SAVE_KEY = "adventure-coin-shop.v1";
/** 하루 새로고침 값. 첫 번째는 무료이고 넷째부터는 마지막 값을 되풀이한다. */
export const ADVENTURE_COIN_SHOP_REFRESH_COSTS = [0, 150, 300, 600] as const;
export const ADVENTURE_COIN_RANDOM_SLOTS = 3;
/** 같은 요청이 다시 왔는지 가리려고 기억해 두는 요청 번호 수. */
export const ADVENTURE_COIN_SHOP_REQUEST_MEMORY = 20;

const ART = (name: string) => `/images/items/cash/${name}.svg`;

export type AdventureCoinGood = {
  id: string;
  name: string;
  price: number;
  /** 한 진열에서 살 수 있는 수. 새로고침하면 다시 찬다(계정 한도 품목 제외). */
  stock: number;
  art: string;
  reward: AdventureReward;
  /** 받은 것을 거래소에 올릴 수 있는가. 구매 확인 문구가 달라진다. */
  tradeable: boolean;
  /** 계정당 살 수 있는 수. 새로고침해도 다시 차지 않는다. */
  accountLimit?: number;
};

const cashItem = (
  itemId:
    | typeof ENCHANT_SCROLL_ITEM_ID
    | typeof EMBLEM_BOX_ITEM_ID
    | typeof CULTIVATION_RESET_POTION_ITEM_ID
    | typeof QUALITY_REROLL_TICKET_ITEM_ID,
  count: number,
): AdventureReward => ({ kind: "cash_item", itemId, count });

/** 늘 진열되는 상품. 순서가 곧 화면 순서다. */
export const ADVENTURE_COIN_FIXED_GOODS: readonly AdventureCoinGood[] = [
  { id: "potion1", name: "스태미나 회복약 1개", price: 50, stock: 1, art: ART("stamina_potion"), tradeable: false, reward: { kind: "bound_stamina_potion", count: 1 } },
  { id: "potion5", name: "스태미나 회복약 5개", price: 250, stock: 1, art: ART("stamina_potion"), tradeable: false, reward: { kind: "bound_stamina_potion", count: 5 } },
  { id: "potion10", name: "스태미나 회복약 10개", price: 500, stock: 1, art: ART("stamina_potion"), tradeable: false, reward: { kind: "bound_stamina_potion", count: 10 } },
  { id: "scroll", name: "마법부여서 1장", price: 200, stock: 2, art: ART("enchant_scroll"), tradeable: false, reward: cashItem(ENCHANT_SCROLL_ITEM_ID, 1) },
  { id: "emblem1", name: "문장 상자 1개", price: 150, stock: 2, art: ART("emblem_box"), tradeable: false, reward: cashItem(EMBLEM_BOX_ITEM_ID, 1) },
  { id: "emblem5", name: "문장 상자 5개", price: 750, stock: 1, art: ART("emblem_box"), tradeable: false, reward: cashItem(EMBLEM_BOX_ITEM_ID, 5) },
  { id: "cert", name: "숙련 증서 100개", price: 250, stock: 2, art: ART("mastery_certificate"), tradeable: false, reward: { kind: "mastery_certificate", count: 100 } },
  { id: "reset", name: "수행 초기화 물약", price: 150, stock: 1, art: ART("cultivation_reset_potion"), tradeable: false, reward: cashItem(CULTIVATION_RESET_POTION_ITEM_ID, 1) },
  // 협동 주화는 거래소에서 거래되는 재료라 귀속으로 줄 수 없다(설계 문서 3절 정정).
  { id: "coop", name: "협동 주화 50개", price: 100, stock: 1, art: ART("coop_coin"), tradeable: true, reward: { kind: "material", materialId: COOP_COIN_MATERIAL_ID, count: 50 } },
  { id: "rune", name: "룬 조각 10개", price: 200, stock: 2, art: ART("rune_fragment"), tradeable: false, reward: { kind: "rune_fragment", count: 10 } },
  { id: "reroll", name: "품질 재굴림권", price: 2000, stock: 1, art: ART("quality_reroll_ticket"), tradeable: false, reward: cashItem(QUALITY_REROLL_TICKET_ITEM_ID, 1) },
];

const materialGood = (
  materialId: string,
  name: string,
  price: number,
  art: string,
  count: number,
): AdventureCoinGood => ({
  id: `mat:${materialId}`,
  name,
  price,
  stock: 1,
  art: ART(art),
  tradeable: true,
  reward: { kind: "material", materialId, count },
});

/** 오늘의 상품 후보 14종. 진열마다 서로 다른 셋을 같은 확률로 뽑는다. 일반 재료라 거래할 수 있다. */
export const ADVENTURE_COIN_RANDOM_POOL: readonly AdventureCoinGood[] = [
  ...UNEXPLORED_MONSTER_POOLS.map((pool) =>
    materialGood(pool.materialId, `${pool.materialName} 10개`, 50, "unexplored_group_material", 10),
  ),
  materialGood(UNEXPLORED_BOSS_CORE_MATERIAL.id, `${UNEXPLORED_BOSS_CORE_MATERIAL.name} 10개`, 100, "unexplored_boss_core", 10),
  materialGood(SUMMON_SCROLL_MATERIAL_ID, "보스 소환서 20장", 40, "boss_summon_scroll", 20),
];

/** 그 시즌의 한정 칭호 상품. 시즌이 없거나 칭호가 정해지지 않았으면 null. */
export function adventureCoinSeasonTitleGood(
  seasonId: string | null,
  titleId: string | null,
): AdventureCoinGood | null {
  if (!seasonId || !titleId) return null;
  return {
    id: `title:${seasonId}`,
    name: "시즌 한정 칭호",
    price: 1000,
    stock: 1,
    art: ART("season_title"),
    tradeable: false,
    accountLimit: 1,
    reward: { kind: "title", titleId },
  };
}

export function findAdventureCoinGood(
  goodId: string,
  titleGood: AdventureCoinGood | null,
): AdventureCoinGood | null {
  if (titleGood && titleGood.id === goodId) return titleGood;
  return (
    ADVENTURE_COIN_FIXED_GOODS.find((good) => good.id === goodId) ??
    ADVENTURE_COIN_RANDOM_POOL.find((good) => good.id === goodId) ??
    null
  );
}

export type AdventureCoinShopState = {
  /** 이 진열의 한국 날짜. */
  day: string;
  /** 오늘 새로고침한 횟수. */
  refreshes: number;
  /** 지금 진열에서 산 수. 새로고침하면 비운다. */
  bought: Record<string, number>;
  /** 지금 진열에 뽑힌 오늘의 상품. */
  random: string[];
  /** 계정 한도 품목을 산 수. 지우지 않는다. */
  owned: Record<string, number>;
  /** 최근에 처리한 요청 번호. */
  requests: string[];
};

function countRecord(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const n = Math.floor(Number(value));
    if (Number.isFinite(n) && n > 0) out[key] = n;
  }
  return out;
}

export function parseAdventureCoinShopState(
  raw: unknown,
): AdventureCoinShopState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.day)) {
    return null;
  }
  const refreshes = Math.floor(Number(value.refreshes));
  const poolIds = new Set(ADVENTURE_COIN_RANDOM_POOL.map((good) => good.id));
  const random = Array.isArray(value.random)
    ? [...new Set(value.random.filter((id): id is string => typeof id === "string" && poolIds.has(id)))]
    : [];
  return {
    day: value.day,
    refreshes: Number.isFinite(refreshes) && refreshes > 0 ? refreshes : 0,
    bought: countRecord(value.bought),
    random: random.slice(0, ADVENTURE_COIN_RANDOM_SLOTS),
    owned: countRecord(value.owned),
    requests: Array.isArray(value.requests)
      ? value.requests
          .filter((id): id is string => typeof id === "string")
          .slice(-ADVENTURE_COIN_SHOP_REQUEST_MEMORY)
      : [],
  };
}

/** 후보 가운데 서로 다른 셋을 같은 확률로 뽑는다. */
export function drawAdventureCoinRandomGoods(rng: () => number): string[] {
  const ids = ADVENTURE_COIN_RANDOM_POOL.map((good) => good.id);
  for (let i = 0; i < ADVENTURE_COIN_RANDOM_SLOTS; i += 1) {
    const span = ids.length - i;
    const j = i + Math.min(span - 1, Math.floor(rng() * span));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, ADVENTURE_COIN_RANDOM_SLOTS);
}

/** 날짜가 바뀌었거나 저장이 없으면 새 진열(무료 새로고침 1회)로 돌린다. */
export function ensureAdventureCoinShopDay(
  state: AdventureCoinShopState | null,
  dayKey: string,
  rng: () => number,
): { state: AdventureCoinShopState; changed: boolean } {
  if (
    state &&
    state.day === dayKey &&
    state.random.length === ADVENTURE_COIN_RANDOM_SLOTS
  ) {
    return { state, changed: false };
  }
  return {
    changed: true,
    state: {
      day: dayKey,
      refreshes: state && state.day === dayKey ? state.refreshes : 0,
      bought: state && state.day === dayKey ? state.bought : {},
      random: drawAdventureCoinRandomGoods(rng),
      owned: state?.owned ?? {},
      requests: state?.requests ?? [],
    },
  };
}

export function adventureCoinRefreshCost(refreshes: number): number {
  const index = Math.min(
    Math.max(0, Math.floor(refreshes)),
    ADVENTURE_COIN_SHOP_REFRESH_COSTS.length - 1,
  );
  return ADVENTURE_COIN_SHOP_REFRESH_COSTS[index];
}

/** 재고를 다시 채우고 오늘의 상품을 다시 뽑는다. 값은 호출부가 먼저 치른다. */
export function refreshAdventureCoinShop(
  state: AdventureCoinShopState,
  rng: () => number,
): AdventureCoinShopState {
  return {
    ...state,
    refreshes: state.refreshes + 1,
    bought: {},
    random: drawAdventureCoinRandomGoods(rng),
  };
}

/** 구매·새로고침 요청이 어느 진열을 보고 온 것인지 가리는 키. */
export function adventureCoinShopDisplayKey(
  state: AdventureCoinShopState,
): string {
  return `${state.day}:${state.refreshes}`;
}

function leftOf(state: AdventureCoinShopState, good: AdventureCoinGood): number {
  if (good.accountLimit !== undefined) {
    return Math.max(0, good.accountLimit - (state.owned[good.id] ?? 0));
  }
  return Math.max(0, good.stock - (state.bought[good.id] ?? 0));
}

export type AdventureCoinBuyError = "sold_out" | "already_owned" | "not_on_display";

export function buyAdventureCoinGood(
  state: AdventureCoinShopState,
  good: AdventureCoinGood,
):
  | { ok: true; state: AdventureCoinShopState }
  | { ok: false; error: AdventureCoinBuyError } {
  if (good.accountLimit !== undefined) {
    if (leftOf(state, good) <= 0) return { ok: false, error: "already_owned" };
    return {
      ok: true,
      state: {
        ...state,
        owned: { ...state.owned, [good.id]: (state.owned[good.id] ?? 0) + 1 },
      },
    };
  }
  const fixed = ADVENTURE_COIN_FIXED_GOODS.some((entry) => entry.id === good.id);
  if (!fixed && !state.random.includes(good.id)) {
    return { ok: false, error: "not_on_display" };
  }
  if (leftOf(state, good) <= 0) return { ok: false, error: "sold_out" };
  return {
    ok: true,
    state: {
      ...state,
      bought: { ...state.bought, [good.id]: (state.bought[good.id] ?? 0) + 1 },
    },
  };
}

export function adventureCoinShopRequestSeen(
  state: AdventureCoinShopState,
  requestId: string,
): boolean {
  return state.requests.includes(requestId);
}

export function rememberAdventureCoinShopRequest(
  state: AdventureCoinShopState,
  requestId: string,
): AdventureCoinShopState {
  return {
    ...state,
    requests: [...state.requests, requestId].slice(
      -ADVENTURE_COIN_SHOP_REQUEST_MEMORY,
    ),
  };
}

export type AdventureCoinGoodView = {
  id: string;
  name: string;
  price: number;
  stock: number;
  left: number;
  art: string;
  tradeable: boolean;
  /** 계정 한도 품목의 안내("계정당 1개"). */
  limitNote?: string;
  /** 계정 한도를 다 채웠는가. */
  owned?: boolean;
};

export type AdventureCoinShopView = {
  displayKey: string;
  refreshes: number;
  refreshCost: number;
  fixed: AdventureCoinGoodView[];
  random: AdventureCoinGoodView[];
};

function goodView(
  state: AdventureCoinShopState,
  good: AdventureCoinGood,
): AdventureCoinGoodView {
  const left = leftOf(state, good);
  return {
    id: good.id,
    name: good.name,
    price: good.price,
    stock: good.accountLimit ?? good.stock,
    left,
    art: good.art,
    tradeable: good.tradeable,
    ...(good.accountLimit !== undefined
      ? { limitNote: `계정당 ${good.accountLimit}개`, owned: left <= 0 }
      : {}),
  };
}

/** 화면에 그릴 진열. 시즌 칭호는 고정 상품의 맨 끝에 놓는다. */
export function adventureCoinShopView(
  state: AdventureCoinShopState,
  titleGood: AdventureCoinGood | null,
): AdventureCoinShopView {
  const fixed = titleGood
    ? [...ADVENTURE_COIN_FIXED_GOODS, titleGood]
    : [...ADVENTURE_COIN_FIXED_GOODS];
  return {
    displayKey: adventureCoinShopDisplayKey(state),
    refreshes: state.refreshes,
    refreshCost: adventureCoinRefreshCost(state.refreshes),
    fixed: fixed.map((good) => goodView(state, good)),
    random: state.random
      .map((id) => ADVENTURE_COIN_RANDOM_POOL.find((good) => good.id === id))
      .filter((good): good is AdventureCoinGood => good !== undefined)
      .map((good) => goodView(state, good)),
  };
}

/** GET /api/v2/adventure-coin-shop 의 응답. 구매·새로고침 응답도 같은 진열을 싣는다. */
export type AdventureCoinShopResponse = AdventureCoinShopView & {
  ok: true;
  coins: number;
  /** 이번 주 수입. 읽지 못했으면 null(조회에서만 싣는다). */
  earn?: WeeklyCoinEarnView | null;
  /** 진행 중인 시즌 패스 요약. 시즌 전이거나 읽지 못했으면 null(조회에서만 싣는다). */
  pass?: SeasonPassSummary | null;
  /** 방금 산 상품의 보상(구매 응답). */
  granted?: AdventureReward;
  /** 이미 처리한 요청이 다시 왔다. */
  duplicate?: true;
};

export type AdventureCoinShopErrorCode =
  | "unauthorized"
  | "invalid_json"
  | "invalid_request"
  | "unknown_good"
  | "display_changed"
  | "insufficient_coins"
  | AdventureCoinBuyError;
