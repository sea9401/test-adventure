import { RANCH_RARE_ITEM_REPUTATION } from "./ranchLineageRules";
import {
  addRanchFeed,
  collectRanchProducts,
  emptyRanchState,
  parseRanchState,
  ranchFeedPlan,
  rebuildRanchSlot as rebuildRanchSlotDomain,
  swapRanchSlots as swapRanchSlotsDomain,
  unlockRanchSlot,
  type RanchAnimalId,
  type RanchFeedTarget,
  type RanchSlotId,
  type RanchState,
} from "./ranch";
import {
  LIFE_LEVEL_CURVE_VERSION,
  applyLifeXpGain,
  extendedLifeLevelForXp,
  extendedLifeXpThreshold,
  normalizeLifeXp,
} from "./lifeLevelProgression";
import { farmingPost50Bonuses, farmingSeedReturnChancePct } from "./lifeLevelBonuses";
import {
  farmBreedingRareChancePct,
  normalizeFarmBreedingStage,
} from "./farmBreedingRules";

export const FARM_SAVE_KEY = "farm.v2";

export const FARM_PLOT_COUNT = 2;

export const FARM_MAX_PLOT_COUNT = 24;

export const FARM_DAILY_DELIVERY_LIMIT = 2;
export const FARM_WEEKLY_DELIVERY_LIMIT = 3;
export const FARM_RARE_PITY_HARVESTS = 20;

export const FARMING_LEVEL_XP_SCALE = 10;
// 짧은 작물은 4분당 1점을 주되, 4시간을 넘는 장기 작물은 초과 시간의 효율을
// 7분 30초당 1점으로 낮춰 후반 작물의 경험치가 지나치게 커지지 않게 한다.
export const FARMING_XP_MS_PER_POINT = 4 * 60 * 1000;
export const FARMING_XP_FULL_RATE_MS = 4 * 60 * 60 * 1000;
export const FARMING_XP_LATE_MS_PER_POINT = 7.5 * 60 * 1000;

export type FarmCropId =
  | "wheat"
  | "herb"
  | "corn"
  | "tomato"
  | "strawberry"
  | "potato"
  | "onion"
  | "rice"
  | "soybean"
  | "sugarcane"
  | "cacao";

export const FARM_CROP_REQUIRED_SKILL_ID = "v2c_farmer_seedselection";
export const FARM_CROP_REQUIRED_SKILL_NAME = "씨앗 선별";

export const FARM_CROP_UNLOCK_SKILLS = {
  farmer: {
    id: FARM_CROP_REQUIRED_SKILL_ID,
    name: FARM_CROP_REQUIRED_SKILL_NAME,
  },
  horticulturist: {
    id: "v2c_horticulturist_soilreading",
    name: "토양 읽기",
  },
  masterfarmer: {
    id: "v2c_masterfarmer_composting",
    name: "퇴비 배합",
  },
  harvestking: {
    id: "v2c_harvestking_abundance",
    name: "풍작 감각",
  },
  earthartisan: {
    id: "v2c_earthartisan_landcare",
    name: "대지 돌보기",
  },
} as const;

export type FarmSeedInventory = Partial<Record<FarmCropId, number>>;
export type FarmItemInventory = Partial<Record<FarmItemId, number>>;

export const FARM_DAILY_QUEST_SEED_POUCH_NAME = "낡은 씨앗 주머니";

export const FARM_DAILY_QUEST_SEED_REWARD: FarmSeedInventory = {
  wheat: 8,
  herb: 4,
  corn: 2,
};

export const FARM_FISHING_SEED_POUCH_NAME = "물가 씨앗 주머니";

export const FARM_FISHING_CONTRACT_SEED_REWARD: FarmSeedInventory = {
  wheat: 2,
  herb: 1,
};

export const FARM_FISHING_SHOP_SEED_REWARD: FarmSeedInventory = {
  wheat: 3,
  herb: 2,
  corn: 1,
};

export type FarmPlotUpgrade = {
  plotCount: number;
  costReputation: number;
  title: string;
};

export const FARM_PLOT_UPGRADES: readonly FarmPlotUpgrade[] = [
  { plotCount: 3, costReputation: 20, title: "작은 밭두렁" },
  { plotCount: 4, costReputation: 50, title: "두 번째 밭두렁" },
  { plotCount: 5, costReputation: 100, title: "작은 공동 텃밭" },
  { plotCount: 6, costReputation: 180, title: "넓은 공동 텃밭" },
  { plotCount: 7, costReputation: 300, title: "마을 공동 농장" },
  { plotCount: 8, costReputation: 500, title: "풍요의 대농장" },
  { plotCount: 12, costReputation: 1_000, title: "비옥한 경작지" },
  { plotCount: 16, costReputation: 2_000, title: "풍요의 들판" },
  { plotCount: 20, costReputation: 4_000, title: "대지주의 농장" },
  { plotCount: 24, costReputation: 8_000, title: "왕국의 곡창지대" },
];

export type FarmItemId =
  | "wheat"
  | "golden_wheat"
  | "herb"
  | "silverleaf"
  | "corn"
  | "sweet_corn"
  | "tomato"
  | "heirloom_tomato"
  | "strawberry"
  | "white_strawberry"
  | "potato"
  | "golden_potato"
  | "onion"
  | "pearl_onion"
  | "rice"
  | "golden_rice"
  | "soybean"
  | "black_soybean"
  | "sugarcane"
  | "crystal_sugarcane"
  | "cacao"
  | "royal_cacao"
  | "compound_feed"
  | "egg"
  | "milk"
  | "pork"
  // 목장 희귀 산물 — 혈통 등급이 있는 칸에서 수거할 때 나온다.
  | "golden_egg"
  | "rich_milk"
  | "black_pork";

export type FarmItemDefinition = {
  name: string;
  icon: string;
  imageSrc?: string;
};

export const FARM_ITEMS: Record<FarmItemId, FarmItemDefinition> = {
  wheat: { name: "밀", icon: "🌾", imageSrc: "/images/items/farm/wheat.webp" },
  golden_wheat: {
    name: "황금 밀",
    icon: "✨",
    imageSrc: "/images/items/farm/golden_wheat.webp",
  },
  herb: { name: "허브", icon: "🌿", imageSrc: "/images/items/farm/herb.webp" },
  silverleaf: {
    name: "은빛잎",
    icon: "🍃",
    imageSrc: "/images/items/farm/silverleaf.webp",
  },
  corn: { name: "옥수수", icon: "🌽", imageSrc: "/images/items/farm/corn.webp" },
  sweet_corn: {
    name: "달콤 옥수수",
    icon: "🌽",
    imageSrc: "/images/items/farm/sweet_corn.webp",
  },
  tomato: {
    name: "토마토",
    icon: "🍅",
    imageSrc: "/images/items/farm/tomato.webp",
  },
  heirloom_tomato: {
    name: "고대종 토마토",
    icon: "🍅",
    imageSrc: "/images/items/farm/heirloom_tomato.webp",
  },
  strawberry: {
    name: "딸기",
    icon: "🍓",
    imageSrc: "/images/items/farm/strawberry.webp",
  },
  white_strawberry: {
    name: "설향 딸기",
    icon: "🍓",
    imageSrc: "/images/items/farm/white_strawberry.webp",
  },
  potato: {
    name: "감자",
    icon: "🥔",
    imageSrc: "/images/items/farm/potato.webp",
  },
  golden_potato: {
    name: "황금 감자",
    icon: "🥔",
    imageSrc: "/images/items/farm/golden_potato.webp",
  },
  onion: {
    name: "양파",
    icon: "🧅",
    imageSrc: "/images/items/farm/onion.webp",
  },
  pearl_onion: {
    name: "진주 양파",
    icon: "🧅",
    imageSrc: "/images/items/farm/pearl_onion.webp",
  },
  rice: {
    name: "쌀",
    icon: "🍚",
    imageSrc: "/images/items/farm/rice.webp",
  },
  golden_rice: {
    name: "황금 쌀",
    icon: "🌾",
    imageSrc: "/images/items/farm/golden_rice.webp",
  },
  soybean: {
    name: "콩",
    icon: "🫘",
    imageSrc: "/images/items/farm/soybean.webp",
  },
  black_soybean: {
    name: "검은콩",
    icon: "🫘",
    imageSrc: "/images/items/farm/black_soybean.webp",
  },
  sugarcane: {
    name: "사탕수수",
    icon: "🎋",
    imageSrc: "/images/items/farm/sugarcane.webp",
  },
  crystal_sugarcane: {
    name: "수정 사탕수수",
    icon: "💎",
    imageSrc: "/images/items/farm/crystal_sugarcane.webp",
  },
  cacao: {
    name: "카카오",
    icon: "🍫",
    imageSrc: "/images/items/farm/cacao.webp",
  },
  royal_cacao: {
    name: "왕실 카카오",
    icon: "🍫",
    imageSrc: "/images/items/farm/royal_cacao.webp",
  },
  compound_feed: {
    name: "배합 사료",
    icon: "🌾",
    imageSrc: "/images/items/farm/compound_feed.webp",
  },
  egg: {
    name: "달걀",
    icon: "🥚",
    imageSrc: "/images/items/farm/egg.webp",
  },
  milk: {
    name: "우유",
    icon: "🥛",
    imageSrc: "/images/items/farm/milk.webp",
  },
  pork: {
    name: "돼지고기",
    icon: "🥩",
    imageSrc: "/images/items/farm/pork.webp",
  },
  // 목장 희귀 산물은 그림이 아직 없어 기호로 표시한다.
  golden_egg: { name: "황금 달걀", icon: "🥚" },
  rich_milk: { name: "진한 우유", icon: "🥛" },
  black_pork: { name: "흑돼지고기", icon: "🥩" },
};

export type FarmCrop = {
  id: FarmCropId;
  name: string;
  seedName: string;
  itemId: FarmItemId;
  itemName: string;
  rareItemId: FarmItemId;
  rareItemName: string;
  growMs: number;
  yieldMin: number;
  yieldMax: number;
  rareChance: number;
  requiredSkillId?: string;
  requiredSkillName?: string;
  note: string;
};

export type FarmPlot = {
  id: string;
  cropId: FarmCropId | null;
  plantedAt: number | null;
  readyAt: number | null;
  fertilized?: boolean;
};

export type FarmState = {
  version: 1;
  levelCurveVersion: number;
  plots: FarmPlot[];
  ranch: RanchState;
  inventory: FarmItemInventory;
  seeds: FarmSeedInventory;
  deliveries: {
    dayKey: string;
    claimedIds: string[];
  };
  weekly: {
    weekKey: string;
    claimedIds: string[];
  };
  stats: {
    harvests: number;
    rareHarvests: number;
    deliveries: number;
    reputation: number;
    reputationSpent: number;
    farmingXp: number;
    /** 희귀 작물을 얻지 못한 연속 수확 횟수. 20회째 희귀 수확을 보장한다. */
    rareMissStreak: number;
    /** 추가 작물 1개를 100으로 두는 수확량 보너스 누적치. */
    yieldBonusRemainderPct: number;
  };
  /** 작물별 품종 단계(0~6). 없는 작물은 0단계다. */
  breeding?: Partial<Record<FarmCropId, number>>;
};

export type FarmHarvestResult = {
  seedReturned: number;
  plotId: string;
  cropId: FarmCropId;
  itemId: FarmItemId;
  itemName: string;
  quantity: number;
  rareItemId: FarmItemId | null;
  rareItemName: string | null;
  rareQuantity: number;
  farmingXpGained: number;
  farmingXp: number;
  farmingLevel: number;
};

export type FarmHarvestOptions = {
  yieldBonusPct?: number;
  rareChancePct?: number;
};

export type FarmDeliveryRequest = {
  id: string;
  title: string;
  note: string;
  requiredItemId: FarmItemId;
  requiredItemName: string;
  requiredQuantity: number;
  rewardSeeds: FarmSeedInventory;
  rewardReputation: number;
};

export type FarmDeliveryResult = {
  requestId: string;
  title: string;
  rewardSeeds: FarmSeedInventory;
  rewardReputation: number;
};

export type FarmSpecialDeliveryRequest = {
  id: string;
  title: string;
  note: string;
  requiredItems: FarmItemInventory;
  rewardSeeds: FarmSeedInventory;
  rewardReputation: number;
};

export type FarmSpecialDeliveryResult = {
  requestId: string;
  title: string;
  // 이번 요청으로 납품한 횟수. 보상은 이 횟수만큼 합산된 값이다.
  count: number;
  rewardSeeds: FarmSeedInventory;
  rewardReputation: number;
};

export type FarmWeeklyDeliveryRequest = {
  id: string;
  title: string;
  note: string;
  requiredItems: FarmItemInventory;
  rewardSeeds: FarmSeedInventory;
  rewardReputation: number;
  optionalRareItemId?: FarmItemId;
  optionalRareItemName?: string;
  optionalRareBonusReputation?: number;
};

export type FarmWeeklyDeliveryResult = {
  requestId: string;
  title: string;
  rewardSeeds: FarmSeedInventory;
  rewardReputation: number;
  rareBonusApplied: boolean;
};

export type FarmShopItem = {
  id: string;
  title: string;
  note: string;
  costReputation: number;
  rewardSeeds: FarmSeedInventory;
  requiredSkillId?: string;
  requiredSkillName?: string;
};

export type FarmShopPurchaseResult = {
  itemId: string;
  title: string;
  costReputation: number;
  rewardSeeds: FarmSeedInventory;
};

export type FarmPlotUpgradeResult = {
  title: string;
  plotCount: number;
  costReputation: number;
};

export type FarmRanchFeedResult = {
  slotId: RanchFeedTarget;
  amount: number;
  feedRemaining: number;
};

export type FarmRanchCollectResult = {
  items: FarmItemInventory;
  farmingXpGained: number;
  farmingXp: number;
  farmingLevel: number;
};

export type FarmRanchUpgradeResult = {
  slotId: RanchSlotId;
  animalId: RanchAnimalId;
  costReputation: number;
};

export type FarmRanchRebuildResult = {
  slotId: RanchSlotId;
  animalId: RanchAnimalId;
  costReputation: number;
};

export const FARM_CROPS: Record<FarmCropId, FarmCrop> = {
  wheat: {
    id: "wheat",
    name: "밀",
    seedName: "밀 씨앗",
    itemId: "wheat",
    itemName: "밀",
    rareItemId: "golden_wheat",
    rareItemName: "황금 밀",
    growMs: 2 * 60 * 60 * 1000,
    yieldMin: 3,
    yieldMax: 5,
    rareChance: 0.05,
    note: "빠르게 자라는 기본 작물. 납품과 빵 재료로 쓰기 좋습니다.",
  },
  herb: {
    id: "herb",
    name: "허브",
    seedName: "허브 씨앗",
    itemId: "herb",
    itemName: "허브",
    rareItemId: "silverleaf",
    rareItemName: "은빛잎",
    growMs: 3 * 60 * 60 * 1000,
    yieldMin: 2,
    yieldMax: 4,
    rareChance: 0.08,
    note: "회복 음식과 포션 계열로 확장하기 좋은 약초 작물입니다.",
  },
  corn: {
    id: "corn",
    name: "옥수수",
    seedName: "옥수수 씨앗",
    itemId: "corn",
    itemName: "옥수수",
    rareItemId: "sweet_corn",
    rareItemName: "달콤 옥수수",
    growMs: 4 * 60 * 60 * 1000,
    yieldMin: 5,
    yieldMax: 8,
    rareChance: 0.1,
    requiredSkillId: FARM_CROP_REQUIRED_SKILL_ID,
    requiredSkillName: FARM_CROP_REQUIRED_SKILL_NAME,
    note: "농부 패시브를 배운 뒤 다룰 수 있는 장기 작물입니다. 오래 걸리지만 수확량이 좋습니다.",
  },
  tomato: {
    id: "tomato",
    name: "토마토",
    seedName: "토마토 씨앗",
    itemId: "tomato",
    itemName: "토마토",
    rareItemId: "heirloom_tomato",
    rareItemName: "고대종 토마토",
    growMs: 4 * 60 * 60 * 1000,
    yieldMin: 3,
    yieldMax: 5,
    rareChance: 0.08,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.horticulturist.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.horticulturist.name,
    note: "수프, 소스, 샐러드로 폭넓게 이어지는 원예 작물입니다.",
  },
  strawberry: {
    id: "strawberry",
    name: "딸기",
    seedName: "딸기 씨앗",
    itemId: "strawberry",
    itemName: "딸기",
    rareItemId: "white_strawberry",
    rareItemName: "설향 딸기",
    growMs: 6 * 60 * 60 * 1000,
    yieldMin: 2,
    yieldMax: 4,
    rareChance: 0.1,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.horticulturist.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.horticulturist.name,
    note: "잼, 주스, 제과류에 활용하기 좋은 과일 작물입니다.",
  },
  potato: {
    id: "potato",
    name: "감자",
    seedName: "씨감자",
    itemId: "potato",
    itemName: "감자",
    rareItemId: "golden_potato",
    rareItemName: "황금 감자",
    growMs: 8 * 60 * 60 * 1000,
    yieldMin: 4,
    yieldMax: 7,
    rareChance: 0.07,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.masterfarmer.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.masterfarmer.name,
    note: "구이, 수프, 전분 가공에 두루 쓰이는 든든한 뿌리작물입니다.",
  },
  onion: {
    id: "onion",
    name: "양파",
    seedName: "양파 씨앗",
    itemId: "onion",
    itemName: "양파",
    rareItemId: "pearl_onion",
    rareItemName: "진주 양파",
    growMs: 10 * 60 * 60 * 1000,
    yieldMin: 3,
    yieldMax: 6,
    rareChance: 0.08,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.masterfarmer.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.masterfarmer.name,
    note: "볶음, 수프, 육류 요리의 맛을 받쳐 주는 핵심 향채입니다.",
  },
  rice: {
    id: "rice",
    name: "쌀",
    seedName: "볍씨",
    itemId: "rice",
    itemName: "쌀",
    rareItemId: "golden_rice",
    rareItemName: "황금 쌀",
    growMs: 12 * 60 * 60 * 1000,
    yieldMin: 5,
    yieldMax: 8,
    rareChance: 0.06,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.harvestking.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.harvestking.name,
    note: "밥, 죽, 떡과 발효식까지 확장되는 상급 주식 작물입니다.",
  },
  soybean: {
    id: "soybean",
    name: "콩",
    seedName: "콩 씨앗",
    itemId: "soybean",
    itemName: "콩",
    rareItemId: "black_soybean",
    rareItemName: "검은콩",
    growMs: 12 * 60 * 60 * 1000,
    yieldMin: 4,
    yieldMax: 7,
    rareChance: 0.08,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.harvestking.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.harvestking.name,
    note: "두부, 장류, 기름과 단백질 요리로 가공하기 좋은 작물입니다.",
  },
  sugarcane: {
    id: "sugarcane",
    name: "사탕수수",
    seedName: "사탕수수 묘목",
    itemId: "sugarcane",
    itemName: "사탕수수",
    rareItemId: "crystal_sugarcane",
    rareItemName: "수정 사탕수수",
    growMs: 14 * 60 * 60 * 1000,
    yieldMin: 4,
    yieldMax: 6,
    rareChance: 0.07,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.earthartisan.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.earthartisan.name,
    note: "설탕, 시럽, 음료와 고급 디저트의 기반이 되는 가공 작물입니다.",
  },
  cacao: {
    id: "cacao",
    name: "카카오",
    seedName: "카카오 묘목",
    itemId: "cacao",
    itemName: "카카오",
    rareItemId: "royal_cacao",
    rareItemName: "왕실 카카오",
    growMs: 16 * 60 * 60 * 1000,
    yieldMin: 3,
    yieldMax: 5,
    rareChance: 0.1,
    requiredSkillId: FARM_CROP_UNLOCK_SKILLS.earthartisan.id,
    requiredSkillName: FARM_CROP_UNLOCK_SKILLS.earthartisan.name,
    note: "초콜릿, 음료, 제과류에 쓰이는 전설 등급의 고급 작물입니다.",
  },
};

export const FARM_CROP_LIST = Object.values(FARM_CROPS);

/**
 * 배합 사료에 사용할 수 있는 농장 작물 수확물입니다.
 * 일반 작물과 희귀 작물을 제작 화면에 일정한 순서로 표시합니다.
 */
export const FARM_CROP_ITEM_IDS: readonly FarmItemId[] = [
  ...FARM_CROP_LIST.map((crop) => crop.itemId),
  ...FARM_CROP_LIST.map((crop) => crop.rareItemId),
];

const FARM_CROP_ITEM_ID_SET = new Set<FarmItemId>(FARM_CROP_ITEM_IDS);

export type FarmCropSelection = Partial<Record<FarmItemId, number>>;

export function parseFarmCropSelection(
  value: unknown,
  requiredAmount: number,
): FarmCropSelection | null {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Number.isSafeInteger(requiredAmount) ||
    requiredAmount < 1
  ) {
    return null;
  }

  const selection: FarmCropSelection = {};
  let total = 0;
  for (const [rawItemId, rawAmount] of Object.entries(value)) {
    const itemId = rawItemId as FarmItemId;
    if (
      !FARM_CROP_ITEM_ID_SET.has(itemId) ||
      !Number.isSafeInteger(rawAmount) ||
      Number(rawAmount) < 1
    ) {
      return null;
    }
    const amount = Number(rawAmount);
    total += amount;
    if (!Number.isSafeInteger(total) || total > requiredAmount) return null;
    selection[itemId] = amount;
  }

  return total === requiredAmount ? selection : null;
}

export function farmCropItemCount(inventory: FarmItemInventory): number {
  return FARM_CROP_ITEM_IDS.reduce(
    (total, itemId) => total + nonNegativeInt(inventory[itemId]),
    0,
  );
}

export function spendSelectedFarmCropItems(
  inventory: FarmItemInventory,
  selection: FarmCropSelection,
  batches: number,
): FarmItemInventory | null {
  if (!Number.isSafeInteger(batches) || batches < 1) return null;

  const costs = Object.entries(selection) as Array<[FarmItemId, number]>;
  if (costs.length === 0) return null;
  for (const [itemId, amountPerBatch] of costs) {
    const required = amountPerBatch * batches;
    if (
      !FARM_CROP_ITEM_ID_SET.has(itemId) ||
      !Number.isSafeInteger(amountPerBatch) ||
      amountPerBatch < 1 ||
      !Number.isSafeInteger(required) ||
      required < 1 ||
      nonNegativeInt(inventory[itemId]) < required
    ) {
      return null;
    }
  }

  const next = { ...inventory };
  for (const [itemId, amountPerBatch] of costs) {
    const held = nonNegativeInt(next[itemId]);
    setPositiveCount(next, itemId, held - amountPerBatch * batches);
  }
  return next;
}

export const FARM_STARTER_SEEDS: FarmSeedInventory = {
  wheat: 3,
  herb: 1,
};

export function emptyFarmState(now = Date.now()): FarmState {
  return {
    version: 1,
    levelCurveVersion: LIFE_LEVEL_CURVE_VERSION,
    plots: createFarmPlots(FARM_PLOT_COUNT),
    ranch: emptyRanchState(now),
    inventory: {},
    seeds: { ...FARM_STARTER_SEEDS },
    deliveries: { dayKey: farmDayKey(now), claimedIds: [] },
    weekly: { weekKey: farmWeekKey(now), claimedIds: [] },
    stats: {
      harvests: 0,
      rareHarvests: 0,
      deliveries: 0,
      reputation: 0,
      reputationSpent: 0,
      farmingXp: 0,
      rareMissStreak: 0,
      yieldBonusRemainderPct: 0,
    },
  };
}

function parseFarmStateFields(raw: unknown, now = Date.now()): FarmState {
  const fallback = emptyFarmState(now);
  if (!raw || typeof raw !== "object") return fallback;
  const value = raw as Partial<FarmState>;
  const stats = {
    harvests: nonNegativeInt(value.stats?.harvests),
    rareHarvests: nonNegativeInt(value.stats?.rareHarvests),
    deliveries: nonNegativeInt(value.stats?.deliveries),
    reputation: nonNegativeInt(value.stats?.reputation),
    reputationSpent: nonNegativeInt(value.stats?.reputationSpent),
    farmingXp: nonNegativeInt(value.stats?.farmingXp),
    rareMissStreak: Math.min(
      FARM_RARE_PITY_HARVESTS - 1,
      nonNegativeInt(value.stats?.rareMissStreak),
    ),
    yieldBonusRemainderPct: Math.min(
      99,
      nonNegativeInt(value.stats?.yieldBonusRemainderPct),
    ),
  };
  const savedPlots = Array.isArray(value.plots) ? value.plots : [];
  const plotCount = Math.max(
    FARM_PLOT_COUNT,
    Math.min(FARM_MAX_PLOT_COUNT, savedPlots.length || FARM_PLOT_COUNT),
  );
  const plots = createFarmPlots(plotCount).map((base, index) => {
    const candidate = savedPlots[index];
    if (!candidate || typeof candidate !== "object") return base;
    const p = candidate as Partial<FarmPlot>;
    const cropId = isFarmCropId(p.cropId) ? p.cropId : null;
    const plantedAt = cropId ? positiveNumberOrNull(p.plantedAt) : null;
    const readyAt = cropId ? positiveNumberOrNull(p.readyAt) : null;
    return {
      id: base.id,
      cropId,
      plantedAt,
      readyAt,
      ...(cropId && p.fertilized === true ? { fertilized: true } : {}),
    };
  });
  return {
    version: 1,
    levelCurveVersion: Number.isFinite(Number(value.levelCurveVersion))
      ? Math.max(1, Math.floor(Number(value.levelCurveVersion)))
      : 1,
    plots,
    ranch: parseRanchState(value.ranch, now),
    inventory: parseInventory(value.inventory),
    seeds:
      value.seeds === undefined
        ? { ...FARM_STARTER_SEEDS }
        : parseSeedInventory(value.seeds),
    deliveries: parseDeliveryState(value.deliveries),
    weekly: parseWeeklyState(value.weekly),
    stats,
    ...parseBreeding(value.breeding),
  };
}

function parseBreeding(raw: unknown): Pick<FarmState, "breeding"> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const breeding: Partial<Record<FarmCropId, number>> = {};
  for (const [cropId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isFarmCropId(cropId)) continue;
    const stage = normalizeFarmBreedingStage(value);
    if (stage > 0) breeding[cropId] = stage;
  }
  return Object.keys(breeding).length > 0 ? { breeding } : {};
}

export function parseFarmStateWithLevelMigration(
  raw: unknown,
  now = Date.now(),
): { state: FarmState; levelCurveMigrated: boolean } {
  const state = parseFarmStateFields(raw, now);
  const normalized = normalizeLifeXp({
    xp: state.stats.farmingXp,
    levelCurveVersion: state.levelCurveVersion,
    legacyThreshold: legacyFarmingLevelXpThreshold,
  });
  return {
    state: {
      ...state,
      levelCurveVersion: normalized.levelCurveVersion,
      stats: { ...state.stats, farmingXp: normalized.xp },
    },
    levelCurveMigrated: normalized.migrated,
  };
}

export function parseFarmState(raw: unknown, now = Date.now()): FarmState {
  return parseFarmStateWithLevelMigration(raw, now).state;
}

export function getFarmDeliveryRequests(): FarmDeliveryRequest[] {
  return [
    {
      id: "bakery-wheat",
      title: "마을 제빵소 보급",
      note: "여관과 제빵소에서 가장 자주 찾는 기본 납품입니다.",
      requiredItemId: "wheat",
      requiredItemName: "밀",
      requiredQuantity: 3,
      rewardSeeds: { wheat: 2 },
      rewardReputation: 2,
    },
    {
      id: "clinic-herb",
      title: "치료소 약초 묶음",
      note: "모험가 치료소가 하루치 약초를 모으고 있습니다.",
      requiredItemId: "herb",
      requiredItemName: "허브",
      requiredQuantity: 2,
      rewardSeeds: { herb: 2 },
      rewardReputation: 3,
    },
    {
      id: "market-corn",
      title: "장터 간식 상자",
      note: "수확량이 좋은 옥수수를 장터 간식 재료로 납품합니다.",
      requiredItemId: "corn",
      requiredItemName: "옥수수",
      requiredQuantity: 5,
      rewardSeeds: { corn: 2 },
      rewardReputation: 3,
    },
    {
      id: "inn-tomato",
      title: "여관 토마토 바구니",
      note: "여관 주방에서 소스와 수프에 쓸 잘 익은 토마토를 찾습니다.",
      requiredItemId: "tomato",
      requiredItemName: "토마토",
      requiredQuantity: 3,
      rewardSeeds: { tomato: 2 },
      rewardReputation: 4,
    },
    {
      id: "bakery-strawberry",
      title: "제빵소 딸기 상자",
      note: "잼과 과일 타르트를 시험할 제빵소의 주문입니다.",
      requiredItemId: "strawberry",
      requiredItemName: "딸기",
      requiredQuantity: 2,
      rewardSeeds: { strawberry: 2 },
      rewardReputation: 4,
    },
    {
      id: "tavern-potato",
      title: "주점 감자 자루",
      note: "든든한 모험가 식사를 준비하기 위한 감자 주문입니다.",
      requiredItemId: "potato",
      requiredItemName: "감자",
      requiredQuantity: 5,
      rewardSeeds: { potato: 2 },
      rewardReputation: 5,
    },
    {
      id: "kitchen-onion",
      title: "공동 주방 양파 망",
      note: "여러 요리의 밑맛을 낼 양파를 공동 주방에 납품합니다.",
      requiredItemId: "onion",
      requiredItemName: "양파",
      requiredQuantity: 4,
      rewardSeeds: { onion: 2 },
      rewardReputation: 5,
    },
    {
      id: "granary-rice",
      title: "마을 곡물창고 쌀 포대",
      note: "마을의 주식 비축분으로 쓸 쌀을 곡물창고에서 매입합니다.",
      requiredItemId: "rice",
      requiredItemName: "쌀",
      requiredQuantity: 6,
      rewardSeeds: { rice: 2 },
      rewardReputation: 6,
    },
    {
      id: "fermenter-soybean",
      title: "발효장 콩 자루",
      note: "장류와 두부를 연구하는 발효장의 정기 주문입니다.",
      requiredItemId: "soybean",
      requiredItemName: "콩",
      requiredQuantity: 5,
      rewardSeeds: { soybean: 2 },
      rewardReputation: 6,
    },
    {
      id: "confectioner-sugarcane",
      title: "제과점 사탕수수 묶음",
      note: "설탕과 시럽을 만들기 위한 고급 제과점 주문입니다.",
      requiredItemId: "sugarcane",
      requiredItemName: "사탕수수",
      requiredQuantity: 5,
      rewardSeeds: { sugarcane: 2 },
      rewardReputation: 7,
    },
    {
      id: "chocolatier-cacao",
      title: "왕실 제과사 카카오 상자",
      note: "고급 초콜릿과 음료를 연구할 카카오를 구하고 있습니다.",
      requiredItemId: "cacao",
      requiredItemName: "카카오",
      requiredQuantity: 4,
      rewardSeeds: { cacao: 2 },
      rewardReputation: 8,
    },
    {
      id: "bakery-eggs",
      title: "제빵소 달걀 상자",
      note: "빵과 과자를 구울 때 쓸 신선한 달걀을 제빵소에 납품합니다.",
      requiredItemId: "egg",
      requiredItemName: "달걀",
      requiredQuantity: 8,
      rewardSeeds: {},
      rewardReputation: 3,
    },
    {
      id: "inn-milk",
      title: "여관 우유병 묶음",
      note: "수프와 음료에 쓸 신선한 우유를 여관 주방에 납품합니다.",
      requiredItemId: "milk",
      requiredItemName: "우유",
      requiredQuantity: 6,
      rewardSeeds: {},
      rewardReputation: 4,
    },
  ];
}

export function getFarmSpecialDeliveryRequests(): FarmSpecialDeliveryRequest[] {
  return [
    {
      id: "rare-golden-wheat",
      title: "제빵장의 황금 밀 주문",
      note: "희귀 수확으로 얻은 황금 밀을 고급 빵 재료로 넘깁니다.",
      requiredItems: { golden_wheat: 1 },
      rewardSeeds: {},
      rewardReputation: 3,
    },
    {
      id: "rare-silverleaf",
      title: "치료소 은빛잎 표본",
      note: "은빛잎은 약효가 좋아 치료소에서 별도 사례를 제공합니다.",
      requiredItems: { silverleaf: 1 },
      rewardSeeds: {},
      rewardReputation: 4,
    },
    {
      id: "rare-sweet-corn",
      title: "장터 달콤 옥수수 상자",
      note: "달콤 옥수수는 축제 간식 재료로 높은 값을 받습니다.",
      requiredItems: { sweet_corn: 1 },
      rewardSeeds: {},
      rewardReputation: 5,
    },
    ...FARM_CROP_LIST.filter(
      (crop) => crop.id !== "corn" && crop.requiredSkillId,
    ).map((crop, index) => ({
      id: `rare-${crop.rareItemId}`,
      title: `${crop.rareItemName} 연구 납품`,
      note: `${crop.rareItemName}의 맛과 가공 특성을 연구하기 위한 희귀 수확 주문입니다.`,
      requiredItems: { [crop.rareItemId]: 1 },
      rewardSeeds: {},
      rewardReputation: 5 + index,
    })),
    // 목장 희귀 산물 — 혈통 등급이 있는 칸에서 나온다.
    {
      id: "rare-golden_egg",
      title: "황금 달걀 연구 납품",
      note: "혈통 좋은 닭이 낳은 황금 달걀을 제과 길드가 사 갑니다.",
      requiredItems: { golden_egg: 1 },
      rewardSeeds: {},
      rewardReputation: RANCH_RARE_ITEM_REPUTATION.golden_egg,
    },
    {
      id: "rare-rich_milk",
      title: "진한 우유 연구 납품",
      note: "혈통 좋은 소에서 짠 진한 우유를 치즈 공방이 사 갑니다.",
      requiredItems: { rich_milk: 1 },
      rewardSeeds: {},
      rewardReputation: RANCH_RARE_ITEM_REPUTATION.rich_milk,
    },
    {
      id: "rare-black_pork",
      title: "흑돼지고기 연구 납품",
      note: "혈통 좋은 돼지의 흑돼지고기를 여관 주방이 사 갑니다.",
      requiredItems: { black_pork: 1 },
      rewardSeeds: {},
      rewardReputation: RANCH_RARE_ITEM_REPUTATION.black_pork,
    },
  ];
}

export function getFarmWeeklyDeliveryRequests(): FarmWeeklyDeliveryRequest[] {
  // 기본 평균 수확량으로 밭 한 칸 약 15~17시간 분량. 씨앗은 재파종 부담에 맞춘다.
  const additionalCrops: readonly [FarmCropId, number, number][] = [
    ["tomato", 15, 3], ["strawberry", 8, 2], ["potato", 10, 1], ["onion", 7, 1],
    ["rice", 8, 1], ["soybean", 7, 1], ["sugarcane", 6, 1], ["cacao", 4, 1],
  ];
  const rareRewards = new Map(getFarmSpecialDeliveryRequests().map(request => [
    Object.keys(request.requiredItems)[0], request.rewardReputation,
  ]));
  return [
    {
      id: "weekly-bakery-crate",
      title: "주간 제빵소 밀 상자",
      note: "이번 주 여관과 제빵소에 들어갈 밀을 한 번에 납품합니다.",
      requiredItems: { wheat: 30 },
      rewardSeeds: { wheat: 6 },
      rewardReputation: 6,
      optionalRareItemId: "golden_wheat",
      optionalRareItemName: "황금 밀",
      optionalRareBonusReputation: 5,
    },
    {
      id: "weekly-clinic-bundle",
      title: "주간 치료소 약초 묶음",
      note: "치료소가 회복약 재료를 넉넉히 확보하려 합니다.",
      requiredItems: { herb: 16 },
      rewardSeeds: { herb: 6 },
      rewardReputation: 7,
      optionalRareItemId: "silverleaf",
      optionalRareItemName: "은빛잎",
      optionalRareBonusReputation: 6,
    },
    {
      id: "weekly-market-cart",
      title: "주간 장터 간식 수레",
      note: "오래 자란 옥수수와 희귀 수확을 모아 장터에 보냅니다.",
      requiredItems: { corn: 24 },
      rewardSeeds: { corn: 6 },
      rewardReputation: 8,
      optionalRareItemId: "sweet_corn",
      optionalRareItemName: "달콤 옥수수",
      optionalRareBonusReputation: 7,
    },
    ...additionalCrops.map(([cropId, quantity, seeds]) => {
      const crop = FARM_CROPS[cropId];
      return {
        id: `weekly-${cropId}`,
        title: `주간 ${crop.itemName} 납품`,
        note: "마을에서 이번 주에 사용할 식재료를 모아 납품합니다.",
        requiredItems: { [crop.itemId]: quantity },
        rewardSeeds: { [cropId]: seeds },
        rewardReputation: 7,
        optionalRareItemId: crop.rareItemId,
        optionalRareItemName: crop.rareItemName,
        optionalRareBonusReputation: rareRewards.get(crop.rareItemId)! + 2,
      };
    }),
  ];
}

export function getFarmShopItems(): FarmShopItem[] {
  const bundles: FarmShopItem[] = [
    {
      id: "seed-crate",
      title: "마을 씨앗 상자",
      note: "씨앗이 끊겼을 때 하루 재파종을 보조하는 소량 묶음입니다.",
      costReputation: 8,
      rewardSeeds: { wheat: 2, herb: 1 },
    },
    {
      id: "herbal-seed-box",
      title: "약초 씨앗 상자",
      note: "허브가 모자랄 때 보충하는 치료소 추천 씨앗입니다.",
      costReputation: 10,
      rewardSeeds: { herb: 2 },
    },
    {
      id: "market-seed-box",
      title: "장터 씨앗 상자",
      note: "옥수수 재배를 이어가기 위한 비싼 장터 보충품입니다.",
      costReputation: 12,
      rewardSeeds: { corn: 2 },
      requiredSkillId: FARM_CROP_UNLOCK_SKILLS.farmer.id,
      requiredSkillName: FARM_CROP_UNLOCK_SKILLS.farmer.name,
    },
    {
      id: "horticulture-seed-box",
      title: "원예가 씨앗 상자",
      note: "소스와 제과 요리의 기반이 될 토마토와 딸기 씨앗입니다.",
      costReputation: 16,
      rewardSeeds: { tomato: 4, strawberry: 2 },
      requiredSkillId: FARM_CROP_UNLOCK_SKILLS.horticulturist.id,
      requiredSkillName: FARM_CROP_UNLOCK_SKILLS.horticulturist.name,
    },
    {
      id: "staple-seed-box",
      title: "숙련 농부 밭작물 상자",
      note: "다양한 식사에 쓰이는 감자와 양파를 함께 보충합니다.",
      costReputation: 20,
      rewardSeeds: { potato: 4, onion: 4 },
      requiredSkillId: FARM_CROP_UNLOCK_SKILLS.masterfarmer.id,
      requiredSkillName: FARM_CROP_UNLOCK_SKILLS.masterfarmer.name,
    },
    {
      id: "artisan-seed-box",
      title: "농업 장인 곡물 상자",
      note: "주식과 발효 요리로 확장되는 볍씨와 콩 씨앗입니다.",
      costReputation: 26,
      rewardSeeds: { rice: 4, soybean: 4 },
      requiredSkillId: FARM_CROP_UNLOCK_SKILLS.harvestking.id,
      requiredSkillName: FARM_CROP_UNLOCK_SKILLS.harvestking.name,
    },
    {
      id: "legendary-seed-box",
      title: "전설의 농부 가공작물 상자",
      note: "설탕과 초콜릿 계열 요리를 위한 사탕수수와 카카오 묘목입니다.",
      costReputation: 34,
      rewardSeeds: { sugarcane: 4, cacao: 2 },
      requiredSkillId: FARM_CROP_UNLOCK_SKILLS.earthartisan.id,
      requiredSkillName: FARM_CROP_UNLOCK_SKILLS.earthartisan.name,
    },
  ];
  const singleSeedCost: Record<FarmCropId, number> = {
    wheat: 3,
    herb: 3,
    corn: 6,
    tomato: 3,
    strawberry: 3,
    potato: 3,
    onion: 3,
    rice: 4,
    soybean: 4,
    sugarcane: 6,
    cacao: 6,
  };
  const singles: FarmShopItem[] = FARM_CROP_LIST.map((crop) => ({
    id: `single-seed-${crop.id}`,
    title: `${crop.seedName} 1개`,
    note: "필요한 밭 한 칸만 심을 수 있도록 씨앗을 한 개씩 구매합니다.",
    costReputation: singleSeedCost[crop.id],
    rewardSeeds: { [crop.id]: 1 },
    requiredSkillId: crop.requiredSkillId,
    requiredSkillName: crop.requiredSkillName,
  }));
  return [...bundles, ...singles];
}

export function normalizeFarmForDay(
  state: FarmState,
  now = Date.now(),
): FarmState {
  const withPlots = normalizeFarmPlotCount(state);
  const dayKey = farmDayKey(now);
  const weekKey = farmWeekKey(now);
  const withDaily =
    withPlots.deliveries.dayKey === dayKey
      ? withPlots
      : {
          ...withPlots,
          deliveries: { dayKey, claimedIds: [] },
        };
  if (withDaily.weekly.weekKey === weekKey) return withDaily;
  return {
    ...withDaily,
    weekly: { weekKey, claimedIds: [] },
  };
}

export function farmAvailableReputation(state: FarmState): number {
  return Math.max(0, state.stats.reputation - state.stats.reputationSpent);
}

export function farmCropMasteryGain(cropId: FarmCropId): number {
  const crop = FARM_CROPS[cropId];
  const fullRateMs = Math.min(crop.growMs, FARMING_XP_FULL_RATE_MS);
  const lateRateMs = Math.max(0, crop.growMs - FARMING_XP_FULL_RATE_MS);
  return Math.max(
    1,
    Math.round(
      fullRateMs / FARMING_XP_MS_PER_POINT +
        lateRateMs / FARMING_XP_LATE_MS_PER_POINT,
    ),
  );
}

function legacyFarmingLevelXpThreshold(level: number): number {
  const safeLevel = Math.max(1, Math.min(50, Math.floor(level) || 1));
  return (safeLevel - 1) * (safeLevel - 1) * FARMING_LEVEL_XP_SCALE;
}

export function farmingLevelXpThreshold(level: number): number {
  return extendedLifeXpThreshold(level, legacyFarmingLevelXpThreshold);
}

export function farmingLevelForXp(xp: number): number {
  return extendedLifeLevelForXp(xp, legacyFarmingLevelXpThreshold);
}

export function farmingLevelForState(state: FarmState): number {
  return farmingLevelForXp(state.stats.farmingXp);
}

export function buyFarmShopItem(
  state: FarmState,
  itemId: string,
  options: { learnedSkillIds?: Iterable<string> | null } = {},
): { state: FarmState; result: FarmShopPurchaseResult } {
  const item = getFarmShopItems().find((entry) => entry.id === itemId);
  if (!item) throw new FarmError("shop_item_not_found");
  if (
    item.requiredSkillId &&
    !hasFarmCropRequiredSkill(options.learnedSkillIds, item.requiredSkillId)
  ) {
    throw new FarmError("shop_item_locked");
  }
  if (farmAvailableReputation(state) < item.costReputation) {
    throw new FarmError("not_enough_reputation");
  }
  const next = grantFarmSeeds(
    {
      ...state,
      stats: {
        ...state.stats,
        reputationSpent: state.stats.reputationSpent + item.costReputation,
      },
    },
    item.rewardSeeds,
  );
  return {
    state: next,
    result: {
      itemId: item.id,
      title: item.title,
      costReputation: item.costReputation,
      rewardSeeds: item.rewardSeeds,
    },
  };
}

export function buyFarmPlotUpgrade(
  state: FarmState,
): { state: FarmState; result: FarmPlotUpgradeResult } {
  const current = normalizeFarmPlotCount(state);
  const upgrade = nextFarmPlotUpgrade(current);
  if (!upgrade) throw new FarmError("plot_upgrade_not_available");
  if (farmAvailableReputation(current) < upgrade.costReputation) {
    throw new FarmError("not_enough_reputation");
  }
  const nextState = normalizeFarmPlotCount({
    ...current,
    plots: createFarmPlots(upgrade.plotCount).map(
      (plot, index) => current.plots[index] ?? plot,
    ),
    stats: {
      ...current.stats,
      reputationSpent: current.stats.reputationSpent + upgrade.costReputation,
    },
  });
  return {
    state: nextState,
    result: {
      title: upgrade.title,
      plotCount: upgrade.plotCount,
      costReputation: upgrade.costReputation,
    },
  };
}

export function claimFarmSpecialDelivery(
  state: FarmState,
  requestId: string,
  count = 1,
): { state: FarmState; result: FarmSpecialDeliveryResult } {
  const request = getFarmSpecialDeliveryRequests().find(
    (item) => item.id === requestId,
  );
  if (!request) throw new FarmError("special_delivery_not_found");
  if (!Number.isInteger(count) || count < 1) {
    throw new FarmError("bad_quantity");
  }
  // 희귀 납품은 횟수 제한이 없으므로 요청 수량을 보유 수량 안으로 줄여 한 번에 처리한다(건의 #814).
  const times = Math.min(count, maxFarmItemSets(state.inventory, request.requiredItems));
  if (times < 1) throw new FarmError("not_enough_items");
  const requiredItems = scaleFarmCounts(request.requiredItems, times);
  const rewardSeeds = scaleFarmCounts(request.rewardSeeds, times);
  const rewardReputation = request.rewardReputation * times;
  const seedState = grantFarmSeeds(state, rewardSeeds);
  const nextState = normalizeFarmPlotCount({
    ...seedState,
    inventory: spendFarmItems(seedState.inventory, requiredItems),
    stats: {
      ...seedState.stats,
      deliveries: seedState.stats.deliveries + times,
      reputation: seedState.stats.reputation + rewardReputation,
    },
  });

  return {
    state: nextState,
    result: {
      requestId: request.id,
      title: request.title,
      count: times,
      rewardSeeds,
      rewardReputation,
    },
  };
}

// 보유 재료로 요구량을 몇 번 채울 수 있는지.
export function maxFarmItemSets(
  inventory: FarmItemInventory,
  requirements: FarmItemInventory,
): number {
  let sets = Number.POSITIVE_INFINITY;
  for (const [itemId, count] of Object.entries(requirements)) {
    const need = nonNegativeInt(count);
    if (!isFarmItemId(itemId) || need === 0) continue;
    sets = Math.min(sets, Math.floor((inventory[itemId] ?? 0) / need));
  }
  return Number.isFinite(sets) ? sets : 0;
}

function scaleFarmCounts<T extends Partial<Record<string, number>>>(
  counts: T,
  times: number,
): T {
  return Object.fromEntries(
    Object.entries(counts).map(([id, count]) => [id, nonNegativeInt(count) * times]),
  ) as T;
}

export function claimFarmWeeklyDelivery(
  state: FarmState,
  requestId: string,
  now = Date.now(),
): { state: FarmState; result: FarmWeeklyDeliveryResult } {
  const weeklyState = normalizeFarmForDay(state, now);
  const request = getFarmWeeklyDeliveryRequests().find(
    (item) => item.id === requestId,
  );
  if (!request) throw new FarmError("weekly_delivery_not_found");
  if (weeklyState.weekly.claimedIds.includes(request.id)) {
    throw new FarmError("weekly_delivery_already_claimed");
  }
  if (weeklyState.weekly.claimedIds.length >= FARM_WEEKLY_DELIVERY_LIMIT) {
    throw new FarmError("weekly_delivery_limit");
  }
  if (!hasFarmItems(weeklyState.inventory, request.requiredItems)) {
    throw new FarmError("not_enough_items");
  }
  const rareBonusApplied = Boolean(
    request.optionalRareItemId &&
      (weeklyState.inventory[request.optionalRareItemId] ?? 0) > 0,
  );
  const requiredItems = { ...request.requiredItems };
  if (rareBonusApplied && request.optionalRareItemId) {
    requiredItems[request.optionalRareItemId] = 1;
  }
  const rewardReputation =
    request.rewardReputation +
    (rareBonusApplied ? (request.optionalRareBonusReputation ?? 0) : 0);
  const seedState = grantFarmSeeds(weeklyState, request.rewardSeeds);
  const nextState = normalizeFarmPlotCount({
    ...seedState,
    inventory: spendFarmItems(seedState.inventory, requiredItems),
    weekly: {
      ...seedState.weekly,
      claimedIds: [...seedState.weekly.claimedIds, request.id],
    },
    stats: {
      ...seedState.stats,
      deliveries: seedState.stats.deliveries + 1,
      reputation: seedState.stats.reputation + rewardReputation,
    },
  });

  return {
    state: nextState,
    result: {
      requestId: request.id,
      title: request.title,
      rewardSeeds: request.rewardSeeds,
      rewardReputation,
      rareBonusApplied,
    },
  };
}

export function nextFarmPlotUpgrade(state: FarmState): FarmPlotUpgrade | null {
  const count = normalizeFarmPlotCount(state).plots.length;
  return (
    FARM_PLOT_UPGRADES.find((upgrade) => upgrade.plotCount > count) ?? null
  );
}

export function fillFarmRanchFeed(state: FarmState, now = Date.now()): FarmState {
  const plan = ranchFeedPlan(state.ranch, state.inventory.compound_feed ?? 0, now);
  return plan.reduce(
    (current, { slotId, amount }) => feedFarmRanch(current, slotId, amount, now),
    state,
  );
}

export function feedFarmRanch(
  state: FarmState,
  slotId: RanchSlotId,
  amount: number,
  now = Date.now(),
): FarmState {
  const count = Math.floor(Number(amount));
  if (!Number.isFinite(count) || count < 1) throw new FarmError("bad_quantity");
  if ((state.inventory.compound_feed ?? 0) < count) {
    throw new FarmError("not_enough_feed");
  }
  const ranch = addRanchFeed(state.ranch, slotId, count, now);
  return {
    ...state,
    ranch,
    inventory: spendFarmItems(state.inventory, { compound_feed: count }),
  };
}

export function collectFarmRanch(
  state: FarmState,
  now = Date.now(),
  rng: () => number = Math.random,
): { state: FarmState; result: FarmRanchCollectResult } {
  const collected = collectRanchProducts(state.ranch, now, rng);
  const inventory = { ...state.inventory };
  const gained = { ...collected.items, ...collected.rareItems };
  for (const [itemId, amount] of Object.entries(gained)) {
    setPositiveCount(
      inventory,
      itemId as FarmItemId,
      (inventory[itemId as FarmItemId] ?? 0) + nonNegativeInt(amount),
    );
  }
  const farmingXp = applyLifeXpGain({
    xp: state.stats.farmingXp,
    gainedXp: collected.farmingXp,
    legacyThreshold: legacyFarmingLevelXpThreshold,
  }).xp;
  return {
    state: {
      ...state,
      ranch: collected.ranch,
      inventory,
      stats: { ...state.stats, farmingXp },
    },
    result: {
      items: gained,
      farmingXpGained: collected.farmingXp,
      farmingXp,
      farmingLevel: farmingLevelForXp(farmingXp),
    },
  };
}

export function buyFarmRanchSlot(
  state: FarmState,
  slotId: RanchSlotId,
  animalId: RanchAnimalId,
  now = Date.now(),
): { state: FarmState; result: FarmRanchUpgradeResult } {
  const unlocked = unlockRanchSlot(
    state.ranch,
    slotId,
    animalId,
    farmingLevelForState(state),
    now,
  );
  if (farmAvailableReputation(state) < unlocked.costReputation) {
    throw new FarmError("not_enough_reputation");
  }
  return {
    state: {
      ...state,
      ranch: unlocked.ranch,
      stats: {
        ...state.stats,
        reputationSpent:
          state.stats.reputationSpent + unlocked.costReputation,
      },
    },
    result: { slotId, animalId, costReputation: unlocked.costReputation },
  };
}

export function rebuildFarmRanchSlot(
  state: FarmState,
  slotId: RanchSlotId,
  animalId: RanchAnimalId,
  now = Date.now(),
): { state: FarmState; result: FarmRanchRebuildResult } {
  const rebuilt = rebuildRanchSlotDomain(
    state.ranch,
    slotId,
    animalId,
    farmingLevelForState(state),
    now,
  );
  if (farmAvailableReputation(state) < rebuilt.costReputation) {
    throw new FarmError("not_enough_reputation");
  }
  return {
    state: {
      ...state,
      ranch: rebuilt.ranch,
      stats: {
        ...state.stats,
        reputationSpent:
          state.stats.reputationSpent + rebuilt.costReputation,
      },
    },
    result: { slotId, animalId, costReputation: rebuilt.costReputation },
  };
}

export function swapFarmRanchSlots(
  state: FarmState,
  fromSlotId: RanchSlotId,
  toSlotId: RanchSlotId,
  now = Date.now(),
): FarmState {
  return { ...state, ranch: swapRanchSlotsDomain(state.ranch, fromSlotId, toSlotId, now) };
}

export function plantCrop(
  state: FarmState,
  plotId: string,
  cropId: FarmCropId,
  now = Date.now(),
  options: { learnedSkillIds?: Iterable<string> | null } = {},
): FarmState {
  const crop = FARM_CROPS[cropId];
  const found = state.plots.find((p) => p.id === plotId);
  if (!found) throw new FarmError("plot_not_found");
  if (found.cropId) throw new FarmError("plot_occupied");
  if (!canPlantFarmCrop(cropId, options.learnedSkillIds)) {
    throw new FarmError("crop_locked");
  }
  if ((state.seeds[cropId] ?? 0) <= 0) throw new FarmError("no_seed");
  const seeds = { ...state.seeds };
  setPositiveCount(seeds, cropId, (seeds[cropId] ?? 0) - 1);
  return {
    ...state,
    seeds,
    plots: state.plots.map((p) =>
      p.id === plotId
        ? {
            id: p.id,
            cropId,
            plantedAt: now,
            readyAt: now + crop.growMs,
          }
        : p,
    ),
  };
}

// 여러 밭을 한 번에 심는다. 앞에서부터 심다가 실패하면 그때까지 심은 상태와
// 사유를 돌려주고, 첫 칸부터 실패하면 그 오류를 그대로 던진다.
export function plantCrops(
  state: FarmState,
  plotIds: readonly string[],
  cropId: FarmCropId,
  now = Date.now(),
  options: { learnedSkillIds?: Iterable<string> | null } = {},
): { state: FarmState; planted: number; stoppedError: string | null } {
  let next = state;
  let planted = 0;
  for (const plotId of plotIds) {
    try {
      next = plantCrop(next, plotId, cropId, now, options);
      planted += 1;
    } catch (e) {
      if (!(e instanceof FarmError) || planted === 0) throw e;
      return { state: next, planted, stoppedError: e.code };
    }
  }
  return { state: next, planted, stoppedError: null };
}

export function uprootCrop(
  state: FarmState,
  plotId: string,
  now = Date.now(),
): FarmState {
  const plot = state.plots.find((entry) => entry.id === plotId);
  if (!plot) throw new FarmError("plot_not_found");
  if (!plot.cropId || !plot.readyAt) throw new FarmError("plot_empty");
  if (plot.readyAt <= now) throw new FarmError("already_ready");

  return {
    ...state,
    plots: state.plots.map((entry) =>
      entry.id === plotId
        ? { id: entry.id, cropId: null, plantedAt: null, readyAt: null }
        : entry,
    ),
  };
}

// 여러 밭을 한 번에 파낸다. 자라는 중인 칸만 비우고, 빈 칸과 다 자란 칸은 건너뛴다
// (다 자란 작물은 수확할 대상이라 파내지 않는다). 없는 칸이 섞이면 아무것도 바꾸지 않는다.
export function uprootCrops(
  state: FarmState,
  plotIds: readonly string[],
  now = Date.now(),
): { state: FarmState; uprooted: number } {
  const targets = new Set<string>();
  for (const plotId of plotIds) {
    const plot = state.plots.find((entry) => entry.id === plotId);
    if (!plot) throw new FarmError("plot_not_found");
    if (plot.cropId && plot.readyAt && plot.readyAt > now) targets.add(plot.id);
  }
  if (targets.size === 0) throw new FarmError("nothing_to_uproot");
  return {
    state: {
      ...state,
      plots: state.plots.map((entry) =>
        targets.has(entry.id)
          ? { id: entry.id, cropId: null, plantedAt: null, readyAt: null }
          : entry,
      ),
    },
    uprooted: targets.size,
  };
}

export function grantFarmSeeds(
  state: FarmState,
  reward: FarmSeedInventory,
): FarmState {
  const seeds = { ...state.seeds };
  for (const [cropId, count] of Object.entries(reward)) {
    if (isFarmCropId(cropId)) {
      setPositiveCount(seeds, cropId, (seeds[cropId] ?? 0) + nonNegativeInt(count));
    }
  }
  return { ...state, seeds };
}

export function claimFarmDelivery(
  state: FarmState,
  requestId: string,
  now = Date.now(),
): { state: FarmState; result: FarmDeliveryResult } {
  const dailyState = normalizeFarmForDay(state, now);
  const request = getFarmDeliveryRequests().find((item) => item.id === requestId);
  if (!request) throw new FarmError("delivery_not_found");
  if (dailyState.deliveries.claimedIds.includes(request.id)) {
    throw new FarmError("delivery_already_claimed");
  }
  if (dailyState.deliveries.claimedIds.length >= FARM_DAILY_DELIVERY_LIMIT) {
    throw new FarmError("delivery_daily_limit");
  }
  if ((dailyState.inventory[request.requiredItemId] ?? 0) < request.requiredQuantity) {
    throw new FarmError("not_enough_items");
  }

  const inventory = { ...dailyState.inventory };
  setPositiveCount(
    inventory,
    request.requiredItemId,
    (inventory[request.requiredItemId] ?? 0) - request.requiredQuantity,
  );
  const seedState = grantFarmSeeds(dailyState, request.rewardSeeds);

  const nextState = normalizeFarmPlotCount({
    ...seedState,
    inventory,
    deliveries: {
      ...dailyState.deliveries,
      claimedIds: [...dailyState.deliveries.claimedIds, request.id],
    },
    stats: {
      ...dailyState.stats,
      deliveries: dailyState.stats.deliveries + 1,
      reputation: dailyState.stats.reputation + request.rewardReputation,
    },
  });

  return {
    state: nextState,
    result: {
      requestId: request.id,
      title: request.title,
      rewardSeeds: request.rewardSeeds,
      rewardReputation: request.rewardReputation,
    },
  };
}

function normalizeFarmPlotCount(state: FarmState): FarmState {
  const expected = Math.max(
    FARM_PLOT_COUNT,
    Math.min(FARM_MAX_PLOT_COUNT, state.plots.length),
  );
  if (state.plots.length === expected) return state;
  const base = createFarmPlots(expected);
  return {
    ...state,
    plots: base.map((plot, index) => state.plots[index] ?? plot),
  };
}

function createFarmPlots(count: number): FarmPlot[] {
  const safeCount = Math.max(
    FARM_PLOT_COUNT,
    Math.min(FARM_MAX_PLOT_COUNT, nonNegativeInt(count)),
  );
  return Array.from({ length: safeCount }, (_, i) => ({
    id: `plot-${i + 1}`,
    cropId: null,
    plantedAt: null,
    readyAt: null,
  }));
}

export function harvestPlot(
  state: FarmState,
  plotId: string,
  now = Date.now(),
  rng = Math.random,
  options: FarmHarvestOptions = {},
): { state: FarmState; result: FarmHarvestResult } {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot) throw new FarmError("plot_not_found");
  if (!plot.cropId || !plot.readyAt) throw new FarmError("plot_empty");
  if (plot.readyAt > now) throw new FarmError("not_ready");

  const crop = FARM_CROPS[plot.cropId];
  const levelBonuses = farmingPost50Bonuses(farmingLevelForState(state));
  const baseQuantity =
    crop.yieldMin +
    Math.floor(rng() * (crop.yieldMax - crop.yieldMin + 1));
  const yieldBonusPct = Math.max(
    0,
    (options.yieldBonusPct ?? 0) + levelBonuses.yieldBonusPct,
  );
  const yieldBonusProgress =
    state.stats.yieldBonusRemainderPct + baseQuantity * yieldBonusPct;
  const bonusQuantity = Math.floor(yieldBonusProgress / 100);
  const fertilizerQuantity = plot.fertilized ? 1 : 0;
  const quantity = baseQuantity + bonusQuantity + fertilizerQuantity;
  const yieldBonusRemainderPct = yieldBonusProgress % 100;
  const rareChance = Math.min(
    0.75,
    crop.rareChance +
      Math.max(
        0,
        (options.rareChancePct ?? 0) +
          levelBonuses.rareChancePct +
          farmBreedingRareChancePct(state.breeding?.[crop.id] ?? 0),
      ) /
        100,
  );
  const pityReady = state.stats.rareMissStreak >= FARM_RARE_PITY_HARVESTS - 1;
  const gotRare = pityReady || rng() < rareChance;
  const rareQuantity = gotRare ? 1 : 0;
  const seedReturned =
    rng() < farmingSeedReturnChancePct(farmingLevelForState(state)) / 100 ? 1 : 0;
  const seeds = { ...state.seeds };
  if (seedReturned) seeds[crop.id] = (seeds[crop.id] ?? 0) + seedReturned;
  const inventory = { ...state.inventory };
  inventory[crop.itemId] = (inventory[crop.itemId] ?? 0) + quantity;
  if (gotRare) {
    inventory[crop.rareItemId] = (inventory[crop.rareItemId] ?? 0) + 1;
  }
  const farmingXpGained = farmCropMasteryGain(crop.id);
  const farmingXp = applyLifeXpGain({
    xp: state.stats.farmingXp,
    gainedXp: farmingXpGained,
    legacyThreshold: legacyFarmingLevelXpThreshold,
  }).xp;
  const farmingLevel = farmingLevelForXp(farmingXp);

  return {
    state: {
      ...state,
      plots: state.plots.map((p) =>
        p.id === plotId
          ? { id: p.id, cropId: null, plantedAt: null, readyAt: null }
          : p,
      ),
      inventory,
      seeds,
      stats: {
        ...state.stats,
        harvests: state.stats.harvests + 1,
        rareHarvests: state.stats.rareHarvests + rareQuantity,
        farmingXp,
        rareMissStreak: gotRare ? 0 : state.stats.rareMissStreak + 1,
        yieldBonusRemainderPct,
      },
    },
    result: {
      plotId,
      cropId: crop.id,
      itemId: crop.itemId,
      itemName: crop.itemName,
      quantity,
      rareItemId: gotRare ? crop.rareItemId : null,
      rareItemName: gotRare ? crop.rareItemName : null,
      rareQuantity,
      seedReturned,
      farmingXpGained,
      farmingXp,
      farmingLevel,
    },
  };
}

export class FarmError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export function isFarmCropId(value: unknown): value is FarmCropId {
  return typeof value === "string" && value in FARM_CROPS;
}

export function canPlantFarmCrop(
  cropId: FarmCropId,
  learnedSkillIds: Iterable<string> | null | undefined,
): boolean {
  const requiredSkillId = FARM_CROPS[cropId]?.requiredSkillId;
  if (!requiredSkillId) return true;
  return hasFarmCropRequiredSkill(learnedSkillIds, requiredSkillId);
}

export function hasFarmCropRequiredSkill(
  learnedSkillIds: Iterable<string> | null | undefined,
  requiredSkillId: string | undefined = FARM_CROP_REQUIRED_SKILL_ID,
): boolean {
  if (!requiredSkillId) return true;
  if (!learnedSkillIds) return false;
  for (const skillId of learnedSkillIds) {
    if (skillId === requiredSkillId) return true;
  }
  return false;
}

function parseInventory(raw: unknown): FarmItemInventory {
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<Record<FarmItemId, number>> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isFarmItemId(key)) {
      const n = nonNegativeInt(value);
      if (n > 0) out[key] = n;
    }
  }
  return out;
}

function parseSeedInventory(raw: unknown): FarmSeedInventory {
  if (!raw || typeof raw !== "object") return {};
  const out: FarmSeedInventory = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isFarmCropId(key)) {
      const n = nonNegativeInt(value);
      if (n > 0) out[key] = n;
    }
  }
  return out;
}

function parseDeliveryState(raw: unknown): FarmState["deliveries"] {
  if (!raw || typeof raw !== "object") {
    return { dayKey: farmDayKey(), claimedIds: [] };
  }
  const value = raw as Partial<FarmState["deliveries"]>;
  const claimedIds = Array.isArray(value.claimedIds)
    ? value.claimedIds.filter((id): id is string => typeof id === "string")
    : [];
  return {
    dayKey: typeof value.dayKey === "string" ? value.dayKey : farmDayKey(),
    claimedIds,
  };
}

function parseWeeklyState(raw: unknown): FarmState["weekly"] {
  if (!raw || typeof raw !== "object") {
    return { weekKey: farmWeekKey(), claimedIds: [] };
  }
  const value = raw as Partial<FarmState["weekly"]>;
  const claimedIds = Array.isArray(value.claimedIds)
    ? value.claimedIds.filter((id): id is string => typeof id === "string")
    : [];
  return {
    weekKey: typeof value.weekKey === "string" ? value.weekKey : farmWeekKey(),
    claimedIds,
  };
}

export function hasFarmItems(
  inventory: FarmItemInventory,
  requirements: FarmItemInventory,
): boolean {
  return Object.entries(requirements).every(([itemId, count]) => {
    if (!isFarmItemId(itemId)) return true;
    return (inventory[itemId] ?? 0) >= nonNegativeInt(count);
  });
}

export function spendFarmItems(
  inventory: FarmItemInventory,
  requirements: FarmItemInventory,
): FarmItemInventory {
  const next = { ...inventory };
  for (const [itemId, count] of Object.entries(requirements)) {
    if (!isFarmItemId(itemId)) continue;
    setPositiveCount(next, itemId, (next[itemId] ?? 0) - nonNegativeInt(count));
  }
  return next;
}

function isFarmItemId(value: string): value is FarmItemId {
  return Object.prototype.hasOwnProperty.call(FARM_ITEMS, value);
}

function positiveNumberOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

function nonNegativeInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function setPositiveCount<T extends string>(
  record: Partial<Record<T, number>>,
  key: T,
  value: number,
) {
  if (value > 0) {
    record[key] = Math.floor(value);
  } else {
    delete record[key];
  }
}

function farmDayKey(now = Date.now()): string {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function farmWeekKey(now = Date.now()): string {
  const date = new Date(now + 9 * 60 * 60 * 1000);
  const day = date.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}
