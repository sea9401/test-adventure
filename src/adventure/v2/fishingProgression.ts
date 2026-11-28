import {
  FISH,
  FISH_IDS,
  isFishId,
  type FishId,
  type FishTier,
  type FishTierWeightBonuses,
} from "@/adventure/data/v2/fish";
import {
  LIFE_LEVEL_CAP,
  LIFE_LEVEL_CURVE_VERSION,
  applyLifeXpGain,
  extendedLifeLevelForXp,
  extendedLifeXpThreshold,
  normalizeLifeXp,
} from "./lifeLevelProgression";
import { fishingPost50Bonuses } from "./lifeLevelBonuses";

export const FISHING_PROGRESS_KEY = "fishing-progress.v1";
export const FISHING_LEVEL_CAP = LIFE_LEVEL_CAP;
export const FISHING_MASTER_LEVEL = 30;

export type FishingRodId =
  | "reed_rod"
  | "lacquered_rod"
  | "deepcurrent_rod"
  | "master_rod"
  | "storm_rod";

export type FishingLureId =
  | "dough_lure"
  | "daily_bait"
  | "tide_lure"
  | "rare_lure"
  | "trophy_lure"
  | "prism_lure";

export type FishingGearBonuses = {
  waitReductionPct: number;
  sizeBonusPct: number;
  rareSizeBonusPct: number;
  bigCatchSizeBonusPct: number;
  specialWeightPct: number;
  tierWeightPct: FishTierWeightBonuses;
};

export type FishingRod = {
  id: FishingRodId;
  name: string;
  imageSrc: string;
  description: string;
  price: number;
  bonuses: Partial<FishingGearBonuses>;
};

export type FishingLure = {
  id: FishingLureId;
  name: string;
  imageSrc: string;
  description: string;
  price: number;
  bonuses: Partial<FishingGearBonuses>;
};

const FISHING_BONUS_FORMATTER = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 2,
});

export function formatFishingBonusPercent(value: number): string {
  return FISHING_BONUS_FORMATTER.format(value);
}

// 크기 보정의 적용 범위를 장비·숙련도 UI에서 같은 표현으로 안내한다.
// 실제 계산은 fish.ts rollFishSize 에서 모든 어종 → 희귀 이상 → 상위 20% 순으로 중첩된다.
export function fishingSizeBonusLabels(
  bonuses: Partial<FishingGearBonuses>,
): string[] {
  const labels: string[] = [];
  if (bonuses.sizeBonusPct) {
    labels.push(
      `모든 어종 크기 +${formatFishingBonusPercent(bonuses.sizeBonusPct)}%`,
    );
  }
  if (bonuses.rareSizeBonusPct) {
    labels.push(
      `희귀 이상 추가 크기 +${formatFishingBonusPercent(bonuses.rareSizeBonusPct)}%`,
    );
  }
  if (bonuses.bigCatchSizeBonusPct) {
    labels.push(
      `상위 20% 굴림 추가 크기 +${formatFishingBonusPercent(bonuses.bigCatchSizeBonusPct)}%`,
    );
  }
  return labels;
}

export const FISHING_RODS: Record<FishingRodId, FishingRod> = {
  reed_rod: {
    id: "reed_rod",
    name: "갈대 낚싯대",
    imageSrc: "/images/items/fishing/reed_rod.webp",
    description: "기본 낚싯대. 특별한 추가 효과는 없지만 언제든 쓸 수 있다.",
    price: 0,
    bonuses: {},
  },
  lacquered_rod: {
    id: "lacquered_rod",
    name: "옻칠 낚싯대",
    imageSrc: "/images/items/fishing/lacquered_rod.webp",
    description: "입질 대기시간을 조금 줄이고 모든 어종에 기본 크기 보정을 준다.",
    price: 1200,
    bonuses: { waitReductionPct: 8, sizeBonusPct: 2 },
  },
  deepcurrent_rod: {
    id: "deepcurrent_rod",
    name: "깊은물 낚싯대",
    imageSrc: "/images/items/fishing/deepcurrent_rod.webp",
    description: "입질을 줄이고 희귀·영웅·전설 어종에 추가 크기 보정을 준다.",
    price: 3000,
    bonuses: { waitReductionPct: 12, rareSizeBonusPct: 4 },
  },
  master_rod: {
    id: "master_rod",
    name: "장인의 낚싯대",
    imageSrc: "/images/items/fishing/master_rod.webp",
    description: "모든 어종을 크게 잡는 데 유리하며, 희귀 이상과 상위 20% 크기 굴림에는 보정이 더해진다.",
    price: 6500,
    bonuses: {
      waitReductionPct: 15,
      sizeBonusPct: 3,
      rareSizeBonusPct: 5,
      bigCatchSizeBonusPct: 1,
    },
  },
  storm_rod: {
    id: "storm_rod",
    name: "폭풍 낚싯대",
    imageSrc: "/images/items/fishing/storm_rod.webp",
    description: "입질이 가장 빠르다. 모든 어종 기본 보정은 없고, 희귀 이상과 상위 20% 크기 굴림에 집중한다.",
    price: 9000,
    bonuses: {
      waitReductionPct: 20,
      rareSizeBonusPct: 3,
      bigCatchSizeBonusPct: 4,
    },
  },
};

export const FISHING_LURES: Record<FishingLureId, FishingLure> = {
  dough_lure: {
    id: "dough_lure",
    name: "반죽 미끼",
    imageSrc: "/images/items/fishing/dough_lure.webp",
    description: "기본 미끼. 안정적인 입질을 노린다.",
    price: 0,
    bonuses: {},
  },
  daily_bait: {
    id: "daily_bait",
    name: "과제용 떡밥",
    imageSrc: "/images/items/fishing/daily_bait.webp",
    description: "흔함·보통·희귀 어종 쪽으로 입질을 당겨 일일 과제를 맞추기 쉽다.",
    price: 900,
    bonuses: {
      tierWeightPct: {
        common: 70,
        uncommon: 45,
        rare: 15,
        epic: -35,
        legendary: -55,
      },
    },
  },
  tide_lure: {
    id: "tide_lure",
    name: "물때 미끼",
    imageSrc: "/images/items/fishing/tide_lure.webp",
    description: "물때 한정 특별 손님이 더 잘 나오게 하고 모든 어종에 기본 크기 보정을 준다.",
    price: 1200,
    bonuses: { specialWeightPct: 20, sizeBonusPct: 1 },
  },
  rare_lure: {
    id: "rare_lure",
    name: "희귀 미끼",
    imageSrc: "/images/items/fishing/rare_lure.webp",
    description: "희귀 어종 중심으로 입질을 당기고 영웅 어종도 조금 더 노린다.",
    price: 2200,
    bonuses: {
      tierWeightPct: {
        common: -25,
        uncommon: -10,
        rare: 70,
        epic: 20,
      },
    },
  },
  trophy_lure: {
    id: "trophy_lure",
    name: "대물 미끼",
    imageSrc: "/images/items/fishing/trophy_lure.webp",
    description: "희귀·영웅·전설 어종과 상위 20% 크기 굴림에 추가 보정을 준다.",
    price: 1800,
    bonuses: { rareSizeBonusPct: 2, bigCatchSizeBonusPct: 3 },
  },
  prism_lure: {
    id: "prism_lure",
    name: "프리즘 미끼",
    imageSrc: "/images/items/fishing/prism_lure.webp",
    description: "물때 손님이 더 자주 나오며, 희귀 이상과 상위 20% 크기 굴림에 추가 보정을 준다.",
    price: 5000,
    bonuses: { specialWeightPct: 30, rareSizeBonusPct: 4, bigCatchSizeBonusPct: 2 },
  },
};

export const FISHING_ROD_IDS = Object.keys(FISHING_RODS) as FishingRodId[];
export const FISHING_LURE_IDS = Object.keys(FISHING_LURES) as FishingLureId[];

const DEFAULT_ROD: FishingRodId = "reed_rod";
const DEFAULT_LURE: FishingLureId = "dough_lure";

export type FishingProgressionState = {
  levelCurveVersion: number;
  xp: number;
  catches: number;
  fishCounts: Partial<Record<FishId, number>>;
  claimedGoals: string[];
  ownedRods: FishingRodId[];
  equippedRodId: FishingRodId;
  ownedLures: FishingLureId[];
  equippedLureId: FishingLureId;
};

export type FishingProgressionView = {
  levelCurveVersion: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  catches: number;
  fishCounts: Partial<Record<FishId, number>>;
  claimedGoals: string[];
  goals: FishingGoalView[];
  equippedRodId: FishingRodId;
  equippedLureId: FishingLureId;
  ownedRods: FishingRodId[];
  ownedLures: FishingLureId[];
  levelBonuses: FishingGearBonuses;
  bonuses: FishingGearBonuses;
};

export function emptyFishingProgression(): FishingProgressionState {
  return {
    levelCurveVersion: LIFE_LEVEL_CURVE_VERSION,
    xp: 0,
    catches: 0,
    fishCounts: {},
    claimedGoals: [],
    ownedRods: [DEFAULT_ROD],
    equippedRodId: DEFAULT_ROD,
    ownedLures: [DEFAULT_LURE],
    equippedLureId: DEFAULT_LURE,
  };
}

function posInt(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.max(0, Math.floor(raw))
    : 0;
}

function uniqueStrings(raw: unknown): string[] {
  return Array.isArray(raw)
    ? [...new Set(raw.filter((x): x is string => typeof x === "string"))]
    : [];
}

function parseFishCounts(raw: unknown): Partial<Record<FishId, number>> {
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<Record<FishId, number>> = {};
  for (const [id, count] of Object.entries(raw as Record<string, unknown>)) {
    if (isFishId(id)) {
      const n = posInt(count);
      if (n > 0) out[id] = n;
    }
  }
  return out;
}

function parseRodId(raw: unknown): FishingRodId | null {
  return typeof raw === "string" && raw in FISHING_RODS
    ? (raw as FishingRodId)
    : null;
}

function parseLureId(raw: unknown): FishingLureId | null {
  return typeof raw === "string" && raw in FISHING_LURES
    ? (raw as FishingLureId)
    : null;
}

function uniqueRods(raw: unknown): FishingRodId[] {
  const set = new Set<FishingRodId>([DEFAULT_ROD]);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      const parsed = parseRodId(id);
      if (parsed) set.add(parsed);
    }
  }
  return FISHING_ROD_IDS.filter((id) => set.has(id));
}

function uniqueLures(raw: unknown): FishingLureId[] {
  const set = new Set<FishingLureId>([DEFAULT_LURE]);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      const parsed = parseLureId(id);
      if (parsed) set.add(parsed);
    }
  }
  return FISHING_LURE_IDS.filter((id) => set.has(id));
}

function parseFishingProgressionFields(raw: unknown): FishingProgressionState {
  if (!raw || typeof raw !== "object") return emptyFishingProgression();
  const r = raw as Record<string, unknown>;
  const ownedRods = uniqueRods(r.ownedRods);
  const ownedLures = uniqueLures(r.ownedLures);
  const equippedRodId = parseRodId(r.equippedRodId);
  const equippedLureId = parseLureId(r.equippedLureId);
  return {
    levelCurveVersion: Number.isFinite(Number(r.levelCurveVersion))
      ? Math.max(1, Math.floor(Number(r.levelCurveVersion)))
      : 1,
    xp: posInt(r.xp),
    catches: posInt(r.catches),
    fishCounts: parseFishCounts(r.fishCounts),
    claimedGoals: uniqueStrings(r.claimedGoals),
    ownedRods,
    equippedRodId:
      equippedRodId && ownedRods.includes(equippedRodId)
        ? equippedRodId
        : DEFAULT_ROD,
    ownedLures,
    equippedLureId:
      equippedLureId && ownedLures.includes(equippedLureId)
        ? equippedLureId
        : DEFAULT_LURE,
  };
}

export function parseFishingProgressionWithLevelMigration(raw: unknown): {
  state: FishingProgressionState;
  levelCurveMigrated: boolean;
} {
  const state = parseFishingProgressionFields(raw);
  const normalized = normalizeLifeXp({
    xp: state.xp,
    levelCurveVersion: state.levelCurveVersion,
    legacyThreshold: legacyFishingLevelXpThreshold,
  });
  return {
    state: {
      ...state,
      xp: normalized.xp,
      levelCurveVersion: normalized.levelCurveVersion,
    },
    levelCurveMigrated: normalized.migrated,
  };
}

export function parseFishingProgression(raw: unknown): FishingProgressionState {
  return parseFishingProgressionWithLevelMigration(raw).state;
}

function fishCount(state: FishingProgressionState, fishId: FishId): number {
  return state.fishCounts[fishId] ?? 0;
}

function tierCount(state: FishingProgressionState, tier: FishTier): number {
  return FISH_IDS.reduce(
    (sum, id) => sum + (FISH[id].tier === tier ? fishCount(state, id) : 0),
    0,
  );
}

function specialCount(state: FishingProgressionState): number {
  return FISH_IDS.reduce(
    (sum, id) => sum + (FISH[id].condition ? fishCount(state, id) : 0),
    0,
  );
}

function discoveredSpeciesCount(state: FishingProgressionState): number {
  return FISH_IDS.filter((id) => fishCount(state, id) > 0).length;
}

export type FishingGoalDef = {
  id: string;
  title: string;
  desc: string;
  goal: number;
  rewardCoins: number;
  progress: (state: FishingProgressionState) => number;
};

export type FishingGoalView = {
  id: string;
  title: string;
  desc: string;
  goal: number;
  rewardCoins: number;
  progress: number;
  complete: boolean;
  claimed: boolean;
  claimable: boolean;
};

export const FISHING_COLLECTION_GOALS: readonly FishingGoalDef[] = [
  {
    id: "g_crucian_25",
    title: "붕어 단골",
    desc: "누적 붕어 25마리를 낚으세요.",
    goal: 25,
    rewardCoins: 120,
    progress: (s) => fishCount(s, "crucian_carp"),
  },
  {
    id: "g_carp_20",
    title: "잉어 손맛",
    desc: "누적 잉어 20마리를 낚으세요.",
    goal: 20,
    rewardCoins: 160,
    progress: (s) => fishCount(s, "carp"),
  },
  {
    id: "g_trout_12",
    title: "맑은 물 사냥꾼",
    desc: "누적 송어 12마리를 낚으세요.",
    goal: 12,
    rewardCoins: 220,
    progress: (s) => fishCount(s, "trout"),
  },
  {
    id: "g_marlin_5",
    title: "청새치와의 승부",
    desc: "누적 청새치 5마리를 낚으세요.",
    goal: 5,
    rewardCoins: 360,
    progress: (s) => fishCount(s, "marlin"),
  },
  {
    id: "g_legendary_3",
    title: "전설을 건져 올린 자",
    desc: "누적 전설 어종 3마리를 낚으세요.",
    goal: 3,
    rewardCoins: 500,
    progress: (s) => tierCount(s, "legendary"),
  },
  {
    id: "g_special_10",
    title: "물때를 읽는 손",
    desc: "누적 물때 특별 손님 10마리를 낚으세요.",
    goal: 10,
    rewardCoins: 320,
    progress: specialCount,
  },
  {
    id: "g_species_20",
    title: "어보 수집가",
    desc: "누적 서로 다른 20종을 낚으세요.",
    goal: 20,
    rewardCoins: 420,
    progress: discoveredSpeciesCount,
  },
];

export function fishingGoalById(id: string): FishingGoalDef | undefined {
  return FISHING_COLLECTION_GOALS.find((g) => g.id === id);
}

export function deriveFishingGoalViews(
  state: FishingProgressionState,
): FishingGoalView[] {
  return FISHING_COLLECTION_GOALS.map((g) => {
    const raw = g.progress(state);
    const complete = raw >= g.goal;
    const claimed = state.claimedGoals.includes(g.id);
    return {
      id: g.id,
      title: g.title,
      desc: g.desc,
      goal: g.goal,
      rewardCoins: g.rewardCoins,
      progress: Math.min(g.goal, raw),
      complete,
      claimed,
      claimable: complete && !claimed,
    };
  });
}

export function fishingLevelForXp(xp: number): number {
  return extendedLifeLevelForXp(xp, legacyFishingLevelXpThreshold);
}

export function fishingLevelRewardCoins(level: number): number {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  if (safeLevel <= 1) return 0;
  const milestoneBonus = safeLevel % 5 === 0 ? safeLevel * 20 : 0;
  return 40 + milestoneBonus;
}

export function fishingLevelBonuses(level: number): FishingGearBonuses {
  const safeLevel = Math.max(1, Math.min(50, Math.floor(Number(level) || 1)));
  const masterLevel = Math.max(0, safeLevel - FISHING_MASTER_LEVEL);
  const post50 = fishingPost50Bonuses(level);
  return {
    waitReductionPct: 0,
    sizeBonusPct:
      Math.min(7, Math.floor((safeLevel - 1) / 4)) +
      Math.min(2, Math.floor((masterLevel + 5) / 10)) +
      post50.sizeBonusPct,
    rareSizeBonusPct:
      Math.min(2, Math.floor(masterLevel / 10)) + post50.rareSizeBonusPct,
    bigCatchSizeBonusPct:
      Math.min(1, Math.floor(masterLevel / 20)) +
      post50.bigCatchSizeBonusPct,
    specialWeightPct:
      Math.min(14, Math.floor((safeLevel - 1) / 2)) +
      Math.min(10, Math.floor(masterLevel / 2)) +
      post50.specialWeightPct,
    tierWeightPct: {},
  };
}

function legacyFishingLevelXpThreshold(level: number): number {
  const lv = Math.max(1, Math.min(50, Math.floor(level) || 1));
  return (lv - 1) ** 2 * 35;
}

export function fishingLevelXpThreshold(level: number): number {
  return extendedLifeXpThreshold(level, legacyFishingLevelXpThreshold);
}

export function fishingProgressionView(
  state: FishingProgressionState,
): FishingProgressionView {
  const level = fishingLevelForXp(state.xp);
  const levelStart = fishingLevelXpThreshold(level);
  const levelEnd = fishingLevelXpThreshold(level + 1);
  const capped = level >= FISHING_LEVEL_CAP;
  const levelBonuses = fishingLevelBonuses(level);
  return {
    ...state,
    level,
    xpIntoLevel: capped ? 0 : Math.max(0, state.xp - levelStart),
    xpForNext: capped ? 0 : Math.max(1, levelEnd - levelStart),
    goals: deriveFishingGoalViews(state),
    levelBonuses,
    bonuses: fishingBonusesFromProgression(state),
  };
}

export function fishingXpForCatch(fishId: FishId): number {
  const byTier: Record<FishTier, number> = {
    common: 3,
    uncommon: 4,
    rare: 6,
    epic: 10,
    legendary: 18,
  };
  const fish = FISH[fishId];
  return byTier[fish.tier] + (fish.condition ? 4 : 0);
}

export function addFishingCatchXp(
  state: FishingProgressionState,
  fishId: FishId,
  bonusXp = 0,
): { state: FishingProgressionState; xpGained: number; leveledUp: boolean } {
  const before = fishingLevelForXp(state.xp);
  const xpGained = fishingXpForCatch(fishId) + Math.max(0, Math.floor(bonusXp));
  const nextFishCounts = {
    ...state.fishCounts,
    [fishId]: (state.fishCounts[fishId] ?? 0) + 1,
  };
  const applied = applyLifeXpGain({
    xp: state.xp,
    gainedXp: xpGained,
    legacyThreshold: legacyFishingLevelXpThreshold,
  });
  const next = {
    ...state,
    levelCurveVersion: Math.max(
      LIFE_LEVEL_CURVE_VERSION,
      state.levelCurveVersion,
    ),
    xp: applied.xp,
    catches: state.catches + 1,
    fishCounts: nextFishCounts,
  };
  return {
    state: next,
    xpGained,
    leveledUp: fishingLevelForXp(next.xp) > before,
  };
}

/** 어획 수와 어종별 마릿수는 그대로 두고 경험치만 더한다. 통발처럼 누적 목표에 세지 않는 보상에 쓴다. */
export function addFishingBonusXp(
  state: FishingProgressionState,
  xp: number,
): {
  state: FishingProgressionState;
  xpGained: number;
  levelBefore: number;
  levelAfter: number;
} {
  const levelBefore = fishingLevelForXp(state.xp);
  const applied = applyLifeXpGain({
    xp: state.xp,
    gainedXp: Math.max(0, Math.floor(Number(xp) || 0)),
    legacyThreshold: legacyFishingLevelXpThreshold,
  });
  if (applied.appliedXp <= 0) {
    return { state, xpGained: 0, levelBefore, levelAfter: levelBefore };
  }
  const next = {
    ...state,
    levelCurveVersion: Math.max(LIFE_LEVEL_CURVE_VERSION, state.levelCurveVersion),
    xp: applied.xp,
  };
  return {
    state: next,
    xpGained: applied.appliedXp,
    levelBefore,
    levelAfter: fishingLevelForXp(next.xp),
  };
}

function addBonuses(
  target: FishingGearBonuses,
  source: Partial<FishingGearBonuses> | undefined,
) {
  if (!source) return;
  target.waitReductionPct += source.waitReductionPct ?? 0;
  target.sizeBonusPct += source.sizeBonusPct ?? 0;
  target.rareSizeBonusPct += source.rareSizeBonusPct ?? 0;
  target.bigCatchSizeBonusPct += source.bigCatchSizeBonusPct ?? 0;
  target.specialWeightPct += source.specialWeightPct ?? 0;
  if (source.tierWeightPct) {
    target.tierWeightPct = { ...target.tierWeightPct };
    for (const tier of Object.keys(source.tierWeightPct) as FishTier[]) {
      target.tierWeightPct[tier] =
        (target.tierWeightPct[tier] ?? 0) + (source.tierWeightPct[tier] ?? 0);
    }
  }
}

export function fishingBonusesFromProgression(
  state: FishingProgressionState,
): FishingGearBonuses {
  const level = fishingLevelForXp(state.xp);
  const bonuses = fishingLevelBonuses(level);
  addBonuses(bonuses, FISHING_RODS[state.equippedRodId]?.bonuses);
  addBonuses(bonuses, FISHING_LURES[state.equippedLureId]?.bonuses);
  return bonuses;
}

export function buyFishingRod(
  state: FishingProgressionState,
  rodId: FishingRodId,
): FishingProgressionState {
  if (state.ownedRods.includes(rodId)) {
    return { ...state, equippedRodId: rodId };
  }
  return {
    ...state,
    ownedRods: FISHING_ROD_IDS.filter(
      (id) => id === rodId || state.ownedRods.includes(id),
    ),
    equippedRodId: rodId,
  };
}

export function buyFishingLure(
  state: FishingProgressionState,
  lureId: FishingLureId,
): FishingProgressionState {
  if (state.ownedLures.includes(lureId)) {
    return { ...state, equippedLureId: lureId };
  }
  return {
    ...state,
    ownedLures: FISHING_LURE_IDS.filter(
      (id) => id === lureId || state.ownedLures.includes(id),
    ),
    equippedLureId: lureId,
  };
}

export function equipFishingRod(
  state: FishingProgressionState,
  rodId: FishingRodId,
): FishingProgressionState | null {
  return state.ownedRods.includes(rodId)
    ? { ...state, equippedRodId: rodId }
    : null;
}

export function equipFishingLure(
  state: FishingProgressionState,
  lureId: FishingLureId,
): FishingProgressionState | null {
  return state.ownedLures.includes(lureId)
    ? { ...state, equippedLureId: lureId }
    : null;
}

export function fishingGearPrice(kind: "rod" | "lure", id: string): number | null {
  if (kind === "rod") {
    const rod = parseRodId(id);
    return rod ? FISHING_RODS[rod].price : null;
  }
  const lure = parseLureId(id);
  return lure ? FISHING_LURES[lure].price : null;
}

export function fishingGearName(kind: "rod" | "lure", id: string): string {
  if (kind === "rod") return FISHING_RODS[id as FishingRodId]?.name ?? id;
  return FISHING_LURES[id as FishingLureId]?.name ?? id;
}
