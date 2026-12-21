import { TITLES, type TitleId } from "@/adventure/data/titles";
import {
  SUMMON_SCROLL_MATERIAL_ID,
  type StandardCoopBossKindId,
} from "@/adventure/data/v2/coopBosses";
import {
  COOP_BOSS_MATERIAL,
  COOP_COIN_MATERIAL_ID,
  COOP_EQUIPMENT_BOX,
  COOP_MASTERY_TOME_GAIN,
  COOP_MASTERY_TOME_MATERIAL_ID,
  COOP_TIER5_EQUIPMENT_BOX,
} from "@/adventure/data/v2/coopRewards";
import { V2_MATERIALS } from "@/adventure/data/v2/dungeonDrops";
import {
  UNEXPLORED_BASE_DROP_MATERIALS,
  UNEXPLORED_BASE_MATERIAL_IDS,
  UNEXPLORED_RARE_MATERIAL_IDS,
} from "@/adventure/data/v2/unexploredRewards";
import {
  REFORGE_STONE_MATERIAL_ID,
  V2_REFORGE_ENABLED,
} from "@/adventure/data/v2/v2EquipVariance";
import {
  SHOP_MAX_QUANTITY,
  maxShopQuantity,
} from "@/adventure/v2/shopQuantity";
import { STAMINA_POTION_RESTORE } from "@/adventure/v2/staminaPotions";

export const COOP_SHOP_STATE_KEY = "coop-shop.v1";
// 2026-11-24 건의 #877: 하루 2장 → 5장. 미개척지 개인 보스 한 번에 30장이 들어
// 2장으로는 15일이 걸렸다. 주화 값(60)은 그대로 둔다.
export const COOP_SUMMON_SCROLL_DAILY_LIMIT = 5;
const COOP_STAMINA_POTION_ITEM_ID = "stamina_potion";
// 2026-12-22 건의 #998: 미개척지 기본·희귀 재료는 개척자 장비 말고 쓸 곳이 없어 쌓이기만 했다
// (활동 142명 합계 기본 59만 개·희귀 1.4만 개, 한 달 소모 약 5,300개). 남는 재료를 보스 소환서로 바꾼다.
// 기본 재료는 드랍 3%라 100개에 1장, 희귀 재료는 드랍 0.1%라 1개에 1장이다.
// 재료마다 주 10장이라 열 종류를 다 채워도 주 100장이다(서버 한 주 소환서 사용량 약 5.5만 장).
export const COOP_UNEXPLORED_BASE_MATERIAL_COST = 100;
export const COOP_UNEXPLORED_RARE_MATERIAL_COST = 1;
export const COOP_UNEXPLORED_EXCHANGE_WEEKLY_LIMIT = 10;

export type CoopShopLimitScope = "daily" | "weekly";

export type CoopShopCost = {
  materials: Record<string, number>;
};

export type CoopShopEntry = {
  itemId: string;
  category: "equipment_box" | "consumable" | "material_exchange" | "title";
  name: string;
  description: string;
  cost: CoopShopCost;
  output:
    | { kind: "material"; materialId: string; count: number }
    | { kind: "stamina_potion"; count: number }
    | { kind: "title"; titleId: TitleId };
  limit?: { scope: CoopShopLimitScope; count: number };
};

export const COOP_SHOP_TITLE_IDS = {
  helpingHand: "coop_helping_hand",
  raider: "coop_raider",
} as const;

const coinCost = (coins: number, materials: Record<string, number> = {}) => ({
  materials: { [COOP_COIN_MATERIAL_ID]: coins, ...materials },
});

const EQUIPMENT_BOX_SHOP_COST_BY_TIER: Record<
  1 | 2 | 3 | 4 | 5 | 6,
  { coins: number; bossMaterial: number }
> = {
  1: { coins: 80, bossMaterial: 10 },
  2: { coins: 160, bossMaterial: 12 },
  3: { coins: 280, bossMaterial: 15 },
  4: { coins: 480, bossMaterial: 20 },
  5: { coins: 720, bossMaterial: 30 },
  6: { coins: 900, bossMaterial: 40 },
};

function equipmentBoxShopEntries(): CoopShopEntry[] {
  const regularBosses: StandardCoopBossKindId[] = [
    "mountain_chief",
    "canyon_predator",
    "lake_sovereign",
    "void_priest",
  ];
  const regularEntries = regularBosses.map<CoopShopEntry>((boss) => {
    const box = COOP_EQUIPMENT_BOX[boss];
    const material = COOP_BOSS_MATERIAL[boss];
    const cost = EQUIPMENT_BOX_SHOP_COST_BY_TIER[box.displayTier];
    return {
      itemId: `${boss}_equipment_box`,
      category: "equipment_box",
      name: box.name,
      description: box.description,
      cost: coinCost(cost.coins, { [material.id]: cost.bossMaterial }),
      output: {
        kind: "material",
        materialId: box.id,
        count: 1,
      },
    };
  });
  const tier5Cost = EQUIPMENT_BOX_SHOP_COST_BY_TIER[5];
  const tier5Entry: CoopShopEntry = {
    itemId: "tier5_equipment_box",
    category: "equipment_box",
    name: COOP_TIER5_EQUIPMENT_BOX.name,
    description: COOP_TIER5_EQUIPMENT_BOX.description,
    cost: coinCost(tier5Cost.coins, {
      [COOP_BOSS_MATERIAL.mountain_chief_hard.id]: tier5Cost.bossMaterial / 2,
      [COOP_BOSS_MATERIAL.abyssal_tyrant.id]: tier5Cost.bossMaterial / 2,
    }),
    output: {
      kind: "material",
      materialId: COOP_TIER5_EQUIPMENT_BOX.id,
      count: 1,
    },
  };
  const hardTier6Entries = (
    ["canyon_predator_hard", "lake_sovereign_hard"] as const
  ).map<CoopShopEntry>((boss) => {
    const box = COOP_EQUIPMENT_BOX[boss];
    const material = COOP_BOSS_MATERIAL[boss];
    const cost = EQUIPMENT_BOX_SHOP_COST_BY_TIER[6];
    return {
      itemId: `${boss}_equipment_box`,
      category: "equipment_box",
      name: box.name,
      description: box.description,
      cost: coinCost(cost.coins, { [material.id]: cost.bossMaterial }),
      output: { kind: "material", materialId: box.id, count: 1 },
    };
  });
  return [...regularEntries, tier5Entry, ...hardTier6Entries];
}

function unexploredMaterialExchangeEntries(): CoopShopEntry[] {
  const scrollName = V2_MATERIALS[SUMMON_SCROLL_MATERIAL_ID]?.name ?? "보스 소환서";
  const entry = (materialId: string, cost: number): CoopShopEntry => {
    const name =
      (UNEXPLORED_BASE_DROP_MATERIALS as Record<string, { name: string }>)[materialId]
        ?.name ?? materialId;
    return {
      itemId: `exchange_${materialId}`,
      category: "material_exchange",
      name: `${name} 교환`,
      description: `${name} ${cost}개를 ${scrollName} 1장으로 바꾼다. 주 ${COOP_UNEXPLORED_EXCHANGE_WEEKLY_LIMIT}장까지 교환한다.`,
      cost: { materials: { [materialId]: cost } },
      output: { kind: "material", materialId: SUMMON_SCROLL_MATERIAL_ID, count: 1 },
      limit: { scope: "weekly", count: COOP_UNEXPLORED_EXCHANGE_WEEKLY_LIMIT },
    };
  };
  return [
    ...UNEXPLORED_BASE_MATERIAL_IDS.map((id) =>
      entry(id, COOP_UNEXPLORED_BASE_MATERIAL_COST),
    ),
    ...UNEXPLORED_RARE_MATERIAL_IDS.map((id) =>
      entry(id, COOP_UNEXPLORED_RARE_MATERIAL_COST),
    ),
  ];
}

function allBossMaterialCost(count: number): Record<string, number> {
  return Object.fromEntries(
    Object.values(COOP_BOSS_MATERIAL).map((material) => [material.id, count]),
  );
}

export const COOP_SHOP_ENTRIES: readonly CoopShopEntry[] = [
  ...equipmentBoxShopEntries(),
  {
    itemId: COOP_STAMINA_POTION_ITEM_ID,
    category: "consumable",
    name: "스태미나 회복약",
    description: `사용 시 스태미나 ${STAMINA_POTION_RESTORE} 회복. 주 30개까지 교환한다.`,
    cost: coinCost(25),
    output: { kind: "stamina_potion", count: 1 },
    limit: { scope: "weekly", count: 30 },
  },
  {
    itemId: "summon_scroll",
    category: "consumable",
    name: V2_MATERIALS[SUMMON_SCROLL_MATERIAL_ID]?.name ?? "보스 소환서",
    description: `협동 보스를 소환하는 재료. 하루 ${COOP_SUMMON_SCROLL_DAILY_LIMIT}장까지 교환한다.`,
    cost: coinCost(60),
    output: { kind: "material", materialId: SUMMON_SCROLL_MATERIAL_ID, count: 1 },
    limit: { scope: "daily", count: COOP_SUMMON_SCROLL_DAILY_LIMIT },
  },
  ...(V2_REFORGE_ENABLED
    ? [
        {
          itemId: "reforge_stone",
          category: "consumable" as const,
          name:
            V2_MATERIALS[REFORGE_STONE_MATERIAL_ID.basic]?.name ?? "재련석",
          description:
            "장비 옵션 재굴림에 쓰는 재료. 주 10개까지 교환한다.",
          cost: coinCost(45),
          output: {
            kind: "material" as const,
            materialId: REFORGE_STONE_MATERIAL_ID.basic,
            count: 1,
          },
          limit: { scope: "weekly" as const, count: 10 },
        },
        {
          itemId: "reforge_stone_high",
          category: "consumable" as const,
          name:
            V2_MATERIALS[REFORGE_STONE_MATERIAL_ID.high]?.name ??
            "상급 재련석",
          description:
            "고품질 옵션 재굴림 확률을 높이는 재료. 주 3개까지 교환한다.",
          cost: coinCost(120),
          output: {
            kind: "material" as const,
            materialId: REFORGE_STONE_MATERIAL_ID.high,
            count: 1,
          },
          limit: { scope: "weekly" as const, count: 3 },
        },
      ]
    : []),
  {
    itemId: "mastery_tome",
    category: "consumable",
    name:
      V2_MATERIALS[COOP_MASTERY_TOME_MATERIAL_ID]?.name ?? "상급 숙련 교본",
    description: `사용 시 현재 직업 숙련도 +${COOP_MASTERY_TOME_GAIN}. 거래 가능. 주 5개까지 교환한다.`,
    cost: coinCost(120),
    output: {
      kind: "material",
      materialId: COOP_MASTERY_TOME_MATERIAL_ID,
      count: 1,
    },
    limit: { scope: "weekly", count: 5 },
  },
  ...unexploredMaterialExchangeEntries(),
  {
    itemId: "title_helping_hand",
    category: "title",
    name: TITLES[COOP_SHOP_TITLE_IDS.helpingHand]?.name ?? "협동의 손",
    description:
      TITLES[COOP_SHOP_TITLE_IDS.helpingHand]?.description ??
      "협동 토벌에 손을 보탠 자.",
    cost: coinCost(300),
    output: { kind: "title", titleId: COOP_SHOP_TITLE_IDS.helpingHand },
  },
  {
    itemId: "title_raider",
    category: "title",
    name: TITLES[COOP_SHOP_TITLE_IDS.raider]?.name ?? "토벌대원",
    description:
      TITLES[COOP_SHOP_TITLE_IDS.raider]?.description ??
      "꾸준히 협동 전선에 선 자.",
    cost: coinCost(800, allBossMaterialCost(10)),
    output: { kind: "title", titleId: COOP_SHOP_TITLE_IDS.raider },
  },
];

export const COOP_SHOP_ENTRY_BY_ID = new Map(
  COOP_SHOP_ENTRIES.map((entry) => [entry.itemId, entry]),
);

export type CoopShopState = {
  daily: { key: string; purchases: Record<string, number> };
  weekly: { key: string; purchases: Record<string, number> };
};

function countsOf(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const n = Math.floor(Number(v));
      if (Number.isFinite(n) && n > 0) out[k] = n;
    }
  }
  return out;
}

export function parseCoopShopState(
  raw: unknown,
  dailyKey: string,
  weeklyKey: string,
): CoopShopState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const dailyRaw =
    obj.daily && typeof obj.daily === "object"
      ? (obj.daily as Record<string, unknown>)
      : {};
  const weeklyRaw =
    obj.weekly && typeof obj.weekly === "object"
      ? (obj.weekly as Record<string, unknown>)
      : {};
  const daily = {
    key: dailyKey,
    purchases: dailyRaw.key === dailyKey ? countsOf(dailyRaw.purchases) : {},
  };
  const weekly = {
    key: weeklyKey,
    purchases:
      weeklyRaw.key === weeklyKey ? countsOf(weeklyRaw.purchases) : {},
  };
  const legacyStaminaPurchases =
    daily.purchases[COOP_STAMINA_POTION_ITEM_ID] ?? 0;
  if (
    legacyStaminaPurchases > 0 &&
    weekly.purchases[COOP_STAMINA_POTION_ITEM_ID] === undefined
  ) {
    weekly.purchases[COOP_STAMINA_POTION_ITEM_ID] = legacyStaminaPurchases;
  }
  return { daily, weekly };
}

export function coopShopPurchaseCount(
  state: CoopShopState,
  entry: CoopShopEntry,
): number {
  if (!entry.limit) return 0;
  const bucket = entry.limit.scope === "daily" ? state.daily : state.weekly;
  return bucket.purchases[entry.itemId] ?? 0;
}

export function isCoopShopLimitReached(
  state: CoopShopState,
  entry: CoopShopEntry,
  quantity = 1,
): boolean {
  return Boolean(
    entry.limit &&
      coopShopPurchaseCount(state, entry) + quantity > entry.limit.count,
  );
}

/** 지금 재료와 남은 횟수로 한 번에 교환할 수 있는 수. 칭호는 항상 1개씩. */
export function coopShopMaxQuantity(
  entry: CoopShopEntry,
  materials: Record<string, number>,
  limit: { used: number; limit: number } | undefined,
): number {
  if (entry.output.kind === "title") return 1;
  return maxShopQuantity(
    ...Object.entries(entry.cost.materials).map(
      ([id, need]) => (materials[id] ?? 0) / need,
    ),
    limit ? limit.limit - limit.used : SHOP_MAX_QUANTITY,
  );
}

/**
 * 화면에 보일 상품. 미개척지 재료 교환은 그 재료를 가졌거나 이번 주에 바꾼 적이 있는 줄만 보인다
 * (미개척지에 가 본 적 없는 계정에 열 줄이 늘어나지 않게).
 */
export function visibleCoopShopEntries(
  materials: Record<string, number>,
  limits: Record<string, { used: number } | undefined>,
): CoopShopEntry[] {
  return COOP_SHOP_ENTRIES.filter(
    (entry) =>
      entry.category !== "material_exchange" ||
      (limits[entry.itemId]?.used ?? 0) > 0 ||
      Object.keys(entry.cost.materials).some((id) => (materials[id] ?? 0) > 0),
  );
}

export function recordCoopShopPurchase(
  state: CoopShopState,
  entry: CoopShopEntry,
  quantity = 1,
): CoopShopState {
  if (!entry.limit) return state;
  if (entry.limit.scope === "daily") {
    return {
      ...state,
      daily: {
        ...state.daily,
        purchases: {
          ...state.daily.purchases,
          [entry.itemId]:
            (state.daily.purchases[entry.itemId] ?? 0) + quantity,
        },
      },
    };
  }
  return {
    ...state,
    weekly: {
      ...state.weekly,
      purchases: {
        ...state.weekly.purchases,
        [entry.itemId]:
            (state.weekly.purchases[entry.itemId] ?? 0) + quantity,
      },
    },
  };
}

export function coopShopRelevantMaterialIds(): string[] {
  const ids = new Set<string>();
  for (const entry of COOP_SHOP_ENTRIES) {
    for (const id of Object.keys(entry.cost.materials)) ids.add(id);
    if (entry.output.kind === "material") ids.add(entry.output.materialId);
  }
  return [...ids];
}
