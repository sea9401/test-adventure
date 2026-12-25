// 행상 화면이 쓰는 응답 타입과 문구. 서버 응답 모양은 /api/v2/peddler 와 같다.

import {
  COOKING_QUALITY_RANK,
  cookingQualityName,
  parseCookingFoodIdFormat,
  type CookingQuality,
} from "./cooking/foodShared";
import {
  PEDDLER_DISH_CARGO_PREFIX,
  PEDDLER_DISH_QUALITY_BONUS_PCT,
  PEDDLER_ROUTES,
  isPeddlerDispatchHours,
  peddlerCargoBonusPct,
  type PeddlerCargoGroup,
  type PeddlerDispatchHours,
  type PeddlerLimitRaise,
  type PeddlerRankCondition,
  type PeddlerRouteId,
  type PeddlerRouteUnlock,
  type PeddlerShopItemId,
} from "./peddlerRules";

export type PeddlerDispatchView = {
  hours: PeddlerDispatchHours;
  startedAt: number;
  readyAt: number;
  points: number;
  tokens: number;
};

export type PeddlerRouteView = {
  id: PeddlerRouteId;
  name: string;
  unlocked: boolean;
  rank: number;
  standingPoints: number;
  /** 다음 등급에 필요한 누적 점수. 최고 등급이면 null. */
  nextRankAt: number | null;
  capacity: number;
  preferred: { id: string; name: string }[];
  dispatch: PeddlerDispatchView | null;
};

export type PeddlerCargoView = {
  id: string;
  group: PeddlerCargoGroup;
  name: string;
  /** 개당 적재 점수. */
  points: number;
  held: number;
};

export type PeddlerShopView = {
  id: PeddlerShopItemId;
  name: string;
  tokenCost: number;
  /** 지금 등급에서의 주간 한도. null이면 한도가 없다. */
  weeklyLimit: number | null;
  /** 등급이 더 오르면 느는 한도. 없으면 null. */
  nextLimit: PeddlerLimitRaise | null;
  purchased: number;
  /** 이 교역로의 등급이 이 값 이상이어야 열린다. null이면 처음부터 판다. */
  unlock: { routeId: PeddlerRouteId; rank: number } | null;
  locked: boolean;
};

export type PeddlerViewData = {
  now: number;
  weekId: string;
  weekEndsAt: string;
  /** 생활 레벨 조건을 채웠는지. */
  unlocked: boolean;
  tokens: number;
  tokenCarry: number;
  totalRank: number;
  routes: PeddlerRouteView[];
  cargo: PeddlerCargoView[];
  shop: PeddlerShopView[];
};

export type PeddlerClaimView = {
  routeId: PeddlerRouteId;
  tokens: number;
  points: number;
  rankBefore: number;
  rankAfter: number;
  titleNames: string[];
};

export type PeddlerPostResult =
  | {
      ok: true;
      view: PeddlerViewData;
      dispatched?: { routeId: PeddlerRouteId; tokens: number; readyAt: number };
      claimed?: PeddlerClaimView;
      bought?: { id: PeddlerShopItemId; name: string; quantity: number };
    }
  | { ok: false; error?: string };

const COOKING_QUALITY_ORDER = (Object.keys(COOKING_QUALITY_RANK) as CookingQuality[]).sort(
  (a, b) => COOKING_QUALITY_RANK[a] - COOKING_QUALITY_RANK[b],
);

const ERROR_LABELS: Record<string, string> = {
  life_level_required: "생활 하나를 Lv.50까지 올리면 행상을 보낼 수 있습니다.",
  route_locked: "아직 열리지 않은 교역로입니다.",
  route_busy: "이 교역로에는 이미 수레가 나가 있습니다.",
  cargo_too_small: "짐이 너무 적습니다. 적재 점수 200점 이상을 실어 주세요.",
  over_capacity: "적재량을 넘었습니다.",
  not_enough_items: "실을 산물이 부족합니다. 새로고침해 주세요.",
  invalid_cargo: "실을 수 없는 품목이 있습니다. 새로고침해 주세요.",
  no_dispatch: "받을 수레가 없습니다.",
  not_ready: "수레가 아직 돌아오지 않았습니다.",
  not_enough_tokens: "행상 증표가 부족합니다.",
  weekly_limit: "이번 주 교환 한도에 닿았습니다.",
  item_locked: "교역 등급이 모자라 아직 교환할 수 없습니다.",
  guild_required: "길드에 가입해야 길드 명성을 보탤 수 있습니다.",
  unknown_item: "교환하지 않는 품목입니다.",
  invalid_quantity: "수량을 다시 확인해 주세요.",
  rate_limited: "요청이 너무 잦습니다. 잠시 뒤 다시 시도해 주세요.",
};

export function peddlerErrorLabel(error: string | undefined): string {
  return (error && ERROR_LABELS[error]) || "요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
}

export function peddlerRankConditionText(condition: PeddlerRankCondition): string {
  if (condition.kind === "total_rank") return `교역 등급 합계 ${condition.rank}`;
  const name = PEDDLER_ROUTES.find((route) => route.id === condition.routeId)!.name;
  return `${name} 교역 ${condition.rank}등급`;
}

export function peddlerRouteUnlockText(unlock: PeddlerRouteUnlock): string {
  return unlock.kind === "start" ? "" : `${peddlerRankConditionText(unlock)}에 열립니다.`;
}

/** 요리 품질별 증표 배율 안내. 화면 도움말과 안내서가 같이 쓴다. */
export const PEDDLER_DISH_QUALITY_BONUS_TEXT = `요리는 품질이 높을수록 증표를 더 계산합니다: ${COOKING_QUALITY_ORDER.filter(
  (quality) => PEDDLER_DISH_QUALITY_BONUS_PCT[quality] > 0,
)
  .map((quality) => `${cookingQualityName(quality)} ${(100 + PEDDLER_DISH_QUALITY_BONUS_PCT[quality]) / 100}배`)
  .join(", ")}. 적재 점수와 교역 점수는 품질과 무관합니다.`;

/** 도착까지 남은 시간. 도착했으면 빈 문자열. */
export function peddlerRemainingLabel(readyAt: number, now: number): string {
  const ms = readyAt - now;
  if (ms <= 0) return "";
  const minutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}시간 ${minutes % 60}분 남음` : `${minutes}분 남음`;
}

/** 고른 짐의 적재 점수 합계와 증표 가중치(적재 점수 × 추가 비율의 합). */
export function peddlerSelectionTotals(
  cargo: readonly PeddlerCargoView[],
  selection: Readonly<Record<string, number>>,
  preferredIds: readonly string[],
): { points: number; bonusWeight: number; kinds: number } {
  let points = 0;
  let bonusWeight = 0;
  let kinds = 0;
  for (const item of cargo) {
    const quantity = Math.min(item.held, selection[item.id] ?? 0);
    if (quantity <= 0) continue;
    kinds += 1;
    points += quantity * item.points;
    bonusWeight += quantity * item.points * peddlerCargoBonusPct(item.id, preferredIds);
  }
  return { points, bonusWeight, kinds };
}

/** 요리 짐의 품질. 요리가 아니면 null. 품질은 품목 id에 들어 있다. */
export function peddlerCargoDishQuality(item: PeddlerCargoView): CookingQuality | null {
  if (!item.id.startsWith(PEDDLER_DISH_CARGO_PREFIX)) return null;
  return parseCookingFoodIdFormat(item.id.slice(PEDDLER_DISH_CARGO_PREFIX.length))?.quality ?? null;
}

/** 가진 요리 짐의 품질 목록(낮은 품질부터). */
export function peddlerCargoDishQualities(cargo: readonly PeddlerCargoView[]): CookingQuality[] {
  const found = new Set(cargo.flatMap((item) => peddlerCargoDishQuality(item) ?? []));
  return [...found].sort((a, b) => COOKING_QUALITY_RANK[a] - COOKING_QUALITY_RANK[b]);
}

export type PeddlerCargoFilter = {
  group: PeddlerCargoGroup | "all";
  /** 요리에만 적용한다. 다른 계열은 품질을 골라도 그대로 보인다. */
  quality: CookingQuality | "all";
  query: string;
};

const searchKey = (text: string) => text.replace(/\s+/g, "").toLowerCase();

/** 짐 목록을 계열, 요리 품질, 이름으로 좁힌다. 순서는 바꾸지 않는다. */
export function filterPeddlerCargo(
  cargo: readonly PeddlerCargoView[],
  { group, quality, query }: PeddlerCargoFilter,
): PeddlerCargoView[] {
  const needle = searchKey(query);
  return cargo.filter((item) => {
    if (group !== "all" && item.group !== group) return false;
    if (quality !== "all") {
      const dishQuality = peddlerCargoDishQuality(item);
      if (dishQuality && dishQuality !== quality) return false;
    }
    return !needle || searchKey(item.name).includes(needle);
  });
}

/** 다른 짐을 그대로 둔 채 이 품목을 실을 수 있는 최대 수량. */
export function peddlerMaxLoadable(
  item: PeddlerCargoView,
  cargo: readonly PeddlerCargoView[],
  selection: Readonly<Record<string, number>>,
  capacity: number,
): number {
  const others = peddlerSelectionTotals(cargo, { ...selection, [item.id]: 0 }, []).points;
  return Math.max(0, Math.min(item.held, Math.floor((capacity - others) / item.points)));
}

/** 서버에 보낼 짐. 수량이 0인 품목은 뺀다. */
export function peddlerCargoPayload(
  cargo: readonly PeddlerCargoView[],
  selection: Readonly<Record<string, number>>,
): Record<string, number> {
  return Object.fromEntries(
    cargo.flatMap((item) => {
      const quantity = Math.min(item.held, selection[item.id] ?? 0);
      return quantity > 0 ? [[item.id, quantity]] : [];
    }),
  );
}

// ── 파견 시간 기억 ──

/** 짐 싣기 목록의 즐겨찾기(별표). 기기별 편의 설정이다. */
export const PEDDLER_CARGO_FAVORITES_KEY = "adventure.v2.peddlerCargoFavorites";
/** 마지막으로 고른 파견 시간을 기기에 남기는 키. 교역로 구분 없이 하나만 둔다. */
export const PEDDLER_DISPATCH_HOURS_STORAGE_KEY = "peddler-dispatch-hours.v1";
export const PEDDLER_DEFAULT_DISPATCH_HOURS: PeddlerDispatchHours = 8;

/** 기억한 파견 시간. 없거나 고를 수 없는 값이면 처음 값을 돌려준다. */
export function readPeddlerDispatchHours(): PeddlerDispatchHours {
  try {
    const stored = Number(localStorage.getItem(PEDDLER_DISPATCH_HOURS_STORAGE_KEY));
    return isPeddlerDispatchHours(stored) ? stored : PEDDLER_DEFAULT_DISPATCH_HOURS;
  } catch {
    return PEDDLER_DEFAULT_DISPATCH_HOURS;
  }
}

export function writePeddlerDispatchHours(hours: PeddlerDispatchHours): void {
  try {
    localStorage.setItem(PEDDLER_DISPATCH_HOURS_STORAGE_KEY, String(hours));
  } catch {}
}
