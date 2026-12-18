// 협동 보스 보상 확장 — 확정 주화/보스 재료 + 확률 장비 상자.
// 표시 테이블과 claim 라우트가 같은 데이터를 읽어, 보이는 드랍과 실제 지급이 어긋나지 않게 한다.

import {
  coopBossDifficultyOf,
  COOP_TIER_LABEL,
  COOP_TIER_ORDER,
  type CoopRewardTier,
  type StandardCoopBossKindId,
} from "./coopBosses";
import {
  V2_EQUIPMENT,
  isUnique,
  type V2EquipmentId,
  type V2EquipCatalogTier,
} from "./v2Equipment";

export const COOP_COIN_MATERIAL_ID = "v2_coop_coin";
export const COOP_MASTERY_TOME_MATERIAL_ID = "v2_coop_mastery_tome";
export const COOP_MASTERY_TOME_GAIN = 50;
export const COOP_TIER5_EQUIPMENT_BOX_ID = "v2_coop_tier5_equipment_box";
export const COOP_KILLING_BLOW_NORMAL_COIN = 5;
export const COOP_KILLING_BLOW_HARD_COIN = 10;
export const COOP_KILLING_BLOW_MATERIAL_COUNT = 1;

export const COOP_BOSS_MATERIAL_ID: Record<StandardCoopBossKindId, string> = {
  mountain_chief: "v2_coop_mountain_claw",
  mountain_chief_hard: "v2_coop_mountain_trace",
  abyssal_tyrant: "v2_coop_abyssal_scale",
  canyon_predator: "v2_coop_canyon_chitin",
  canyon_predator_hard: "v2_coop_catastrophe_stinger",
  lake_sovereign: "v2_coop_lake_crystal",
  lake_sovereign_hard: "v2_coop_frozen_lake_core",
  void_priest: "v2_coop_void_relic",
};

export const COOP_EQUIPMENT_BOX_ID: Record<StandardCoopBossKindId, string> = {
  mountain_chief: "v2_coop_mountain_equipment_box",
  mountain_chief_hard: "v2_coop_mountain_hard_equipment_box",
  abyssal_tyrant: "v2_coop_abyssal_equipment_box",
  canyon_predator: "v2_coop_canyon_equipment_box",
  canyon_predator_hard: "v2_coop_catastrophe_equipment_box",
  lake_sovereign: "v2_coop_lake_equipment_box",
  lake_sovereign_hard: "v2_coop_frozen_lake_equipment_box",
  void_priest: "v2_coop_void_equipment_box",
};

export type CoopEquipmentBoxDef = {
  id: string;
  name: string;
  description: string;
  displayTier: 1 | 2 | 3 | 4 | 5 | 6;
  source: string;
  catalogTiers: readonly V2EquipCatalogTier[];
  itemIds?: readonly V2EquipmentId[];
  /** 도감에 없고 보유하지도 않은 종류를 먼저 준다. 다 얻었으면 전체에서 균등하게 굴린다. */
  unacquiredFirst?: true;
};

const UNACQUIRED_FIRST_TEXT =
  "장비 도감에 없고 가지고 있지도 않은 종류가 먼저 나온다.";

export const COOP_EQUIPMENT_BOX: Record<
  StandardCoopBossKindId,
  CoopEquipmentBoxDef
> = {
  mountain_chief: {
    id: COOP_EQUIPMENT_BOX_ID.mountain_chief,
    name: "1T 장비 상자",
    description: `사용하면 1T 정규 장비 중 1개를 획득한다. ${UNACQUIRED_FIRST_TEXT}`,
    displayTier: 1,
    source: "1T 정규 장비",
    catalogTiers: [1, 2, 3],
    unacquiredFirst: true,
  },
  mountain_chief_hard: {
    id: COOP_EQUIPMENT_BOX_ID.mountain_chief_hard,
    name: "흉포한 산군 5T 장비 상자",
    description:
      "사용하면 하드 산군 전용 5T 장비 중 1개를 무작위로 획득한다.",
    displayTier: 5,
    source: "하드 산군",
    catalogTiers: [13],
    itemIds: [
      "v2_hard_sangoon_cleaver",
      "v2_hard_sangoon_hide",
      "v2_hard_sangoon_claws",
      "v2_hard_sangoon_stride",
      "v2_hard_sangoon_ring",
      "v2_hard_sangoon_amulet",
    ],
  },
  abyssal_tyrant: {
    id: COOP_EQUIPMENT_BOX_ID.abyssal_tyrant,
    name: "심연어룡 5T 장비 상자",
    description:
      "사용하면 심연어룡 전용 5T 장비 중 1개를 무작위로 획득한다.",
    displayTier: 5,
    source: "심연어룡",
    catalogTiers: [13],
    itemIds: [
      "v2_boss_abyssal_armor",
      "v2_boss_abyssal_ring",
      "v2_boss_abyssal_necklace",
    ],
  },
  canyon_predator: {
    id: COOP_EQUIPMENT_BOX_ID.canyon_predator,
    name: "2T 장비 상자",
    description: `사용하면 2T 정규 장비 중 1개를 획득한다. ${UNACQUIRED_FIRST_TEXT}`,
    displayTier: 2,
    source: "2T 정규 장비",
    catalogTiers: [4, 5, 6],
    unacquiredFirst: true,
  },
  canyon_predator_hard: {
    id: COOP_EQUIPMENT_BOX_ID.canyon_predator_hard,
    name: "재앙의 스콜피온 킹 6T 장비 상자",
    description:
      "사용하면 재앙의 스콜피온 킹 전용 6T 장비 중 1개를 무작위로 획득한다.",
    displayTier: 6,
    source: "재앙의 스콜피온 킹",
    catalogTiers: [16],
    itemIds: [
      "v2_boss_catastrophe_gloves",
      "v2_boss_catastrophe_boots",
      "v2_boss_catastrophe_ring",
    ],
  },
  lake_sovereign: {
    id: COOP_EQUIPMENT_BOX_ID.lake_sovereign,
    name: "3T 장비 상자",
    description: `사용하면 3T 정규 장비 중 1개를 획득한다. ${UNACQUIRED_FIRST_TEXT}`,
    displayTier: 3,
    source: "3T 정규 장비",
    catalogTiers: [7, 8, 9],
    unacquiredFirst: true,
  },
  lake_sovereign_hard: {
    id: COOP_EQUIPMENT_BOX_ID.lake_sovereign_hard,
    name: "혹한의 호수 괴물 6T 장비 상자",
    description:
      "사용하면 혹한의 호수 괴물 전용 6T 장비 중 1개를 무작위로 획득한다.",
    displayTier: 6,
    source: "혹한의 호수 괴물",
    catalogTiers: [16],
    itemIds: [
      "v2_boss_frozen_lake_armor",
      "v2_boss_frozen_lake_boots",
      "v2_boss_frozen_lake_necklace",
    ],
  },
  void_priest: {
    id: COOP_EQUIPMENT_BOX_ID.void_priest,
    name: "4T 장비 상자",
    description: `사용하면 4T 정규 장비 중 1개를 획득한다. ${UNACQUIRED_FIRST_TEXT}`,
    displayTier: 4,
    source: "4T 정규 장비",
    catalogTiers: [10, 11, 12],
    unacquiredFirst: true,
  },
};

// 교환소용 공용 5T 상자. 보스 드롭으로 이미 풀린 전용 상자는 기존 id·풀을
// 유지하고, 교환소에서만 두 5T 풀을 합친 상자 하나를 제공한다.
export const COOP_TIER5_EQUIPMENT_BOX: CoopEquipmentBoxDef = {
  id: COOP_TIER5_EQUIPMENT_BOX_ID,
  name: "5T 장비 상자",
  description:
    "사용하면 흉포한 산군·심연어룡 전용 5T 장비 9종 중 1개를 무작위로 획득한다.",
  displayTier: 5,
  source: "5T 협동 장비",
  catalogTiers: [13],
  itemIds: [
    ...(COOP_EQUIPMENT_BOX.mountain_chief_hard.itemIds ?? []),
    ...(COOP_EQUIPMENT_BOX.abyssal_tyrant.itemIds ?? []),
  ],
};

export const COOP_ALL_EQUIPMENT_BOXES: readonly CoopEquipmentBoxDef[] = [
  ...Object.values(COOP_EQUIPMENT_BOX),
  COOP_TIER5_EQUIPMENT_BOX,
];

export const COOP_BOSS_MATERIAL: Record<
  StandardCoopBossKindId,
  { id: string; name: string; description: string }
> = {
  mountain_chief: {
    id: COOP_BOSS_MATERIAL_ID.mountain_chief,
    name: "산군의 발톱",
    description:
      "산군 토벌 기여 보상으로 얻는 재료. 협동 보스 교환 보상에 쓰일 수 있다.",
  },
  mountain_chief_hard: {
    id: COOP_BOSS_MATERIAL_ID.mountain_chief_hard,
    name: "산군의 흔적",
    description:
      "흉포한 산군 토벌 기여 보상으로 얻는 재료. 하드 보스 장비 성장에 쓰일 수 있다.",
  },
  abyssal_tyrant: {
    id: COOP_BOSS_MATERIAL_ID.abyssal_tyrant,
    name: "심연어룡의 비늘",
    description:
      "심연어룡 토벌 기여 보상으로 얻는 재료. 수압을 머금은 하드 보스 장비 성장에 쓰일 수 있다.",
  },
  canyon_predator: {
    id: COOP_BOSS_MATERIAL_ID.canyon_predator,
    name: "전갈왕의 꼬리침",
    description:
      "스콜피온 킹 토벌 기여 보상으로 얻는 재료. 독샘 단검을 전갈왕의 독침으로 개량하는 데 쓰인다.",
  },
  canyon_predator_hard: {
    id: COOP_BOSS_MATERIAL_ID.canyon_predator_hard,
    name: "재앙의 꼬리침",
    description:
      "재앙의 스콜피온 킹 토벌 기여 보상으로 얻는 재료. 재앙독갑 장비 교환에 쓰인다.",
  },
  lake_sovereign: {
    id: COOP_BOSS_MATERIAL_ID.lake_sovereign,
    name: "호수의 서리 결정",
    description:
      "호수의 괴물 토벌 기여 보상으로 얻는 재료. 협동 보스 교환 보상에 쓰일 수 있다.",
  },
  lake_sovereign_hard: {
    id: COOP_BOSS_MATERIAL_ID.lake_sovereign_hard,
    name: "혹한의 심핵",
    description:
      "혹한의 호수 괴물 토벌 기여 보상으로 얻는 재료. 빙호수호 장비 교환에 쓰인다.",
  },
  void_priest: {
    id: COOP_BOSS_MATERIAL_ID.void_priest,
    name: "공허 사제의 성물",
    description:
      "공허 사제 토벌 기여 보상으로 얻는 재료. 협동 보스 교환 보상에 쓰일 수 있다.",
  },
};

export type CoopKillingBlowReward = {
  coin: number;
  bossMaterialId: string;
  bossMaterialName: string;
  bossMaterialCount: number;
};

/** 기여 등급과 별도로 처치 확정타를 넣은 한 명에게 즉시 지급하는 소액 보상. */
export function coopKillingBlowReward(
  boss: StandardCoopBossKindId,
): CoopKillingBlowReward {
  const hard = coopBossDifficultyOf(boss) === "hard";
  const material = COOP_BOSS_MATERIAL[boss];
  return {
    coin: hard
      ? COOP_KILLING_BLOW_HARD_COIN
      : COOP_KILLING_BLOW_NORMAL_COIN,
    bossMaterialId: material.id,
    bossMaterialName: material.name,
    bossMaterialCount: COOP_KILLING_BLOW_MATERIAL_COUNT,
  };
}

export const COOP_REWARD_MATERIALS: Record<
  string,
  { id: string; name: string; description: string }
> = {
  [COOP_COIN_MATERIAL_ID]: {
    id: COOP_COIN_MATERIAL_ID,
    name: "협동 주화",
    description:
      "협동 보스 토벌 기여 보상으로 얻는 주화. 향후 협동 보상 교환에 쓰인다.",
  },
  [COOP_MASTERY_TOME_MATERIAL_ID]: {
    id: COOP_MASTERY_TOME_MATERIAL_ID,
    name: "상급 숙련 교본",
    description: `사용하면 현재 직업 숙련도가 ${COOP_MASTERY_TOME_GAIN} 오른다. 거래소에서 거래할 수 있다.`,
  },
  ...Object.fromEntries(
    Object.values(COOP_BOSS_MATERIAL).map((m) => [m.id, m]),
  ),
  ...Object.fromEntries(COOP_ALL_EQUIPMENT_BOXES.map((b) => [b.id, b])),
};

export type CoopExtraRewardRule = {
  coin: number;
  bossMaterial: number;
  equipmentBoxChance: number;
};

// 단계별 보상 합계. base 는 최소 기여도를 채운 모두가 받는 기본 보상이고,
// gold·epic·legend 는 기본 보상에 기여 추가 보상을 더한 합계다.
// 2026-11-24 개편: 기본 보상을 옛 GOLD 수준으로 올리고 BRONZE·SILVER를 없앴다. EPIC·LEGEND 합계는 그대로다.
export const COOP_EXTRA_REWARD_RULES: Record<
  CoopRewardTier,
  CoopExtraRewardRule
> = {
  base: { coin: 15, bossMaterial: 4, equipmentBoxChance: 0.06 },
  gold: { coin: 22, bossMaterial: 6, equipmentBoxChance: 0.09 },
  epic: { coin: 28, bossMaterial: 8, equipmentBoxChance: 0.12 },
  legend: { coin: 45, bossMaterial: 15, equipmentBoxChance: 0.2 },
};

export const COOP_HARD_EXTRA_REWARD_RULES: Record<
  CoopRewardTier,
  CoopExtraRewardRule
> = {
  base: { coin: 15, bossMaterial: 4, equipmentBoxChance: 0.1 },
  gold: { coin: 22, bossMaterial: 5, equipmentBoxChance: 0.17 },
  epic: { coin: 28, bossMaterial: 7, equipmentBoxChance: 0.25 },
  legend: { coin: 45, bossMaterial: 12, equipmentBoxChance: 1 },
};

export function coopExtraRewardRuleFor(
  boss: StandardCoopBossKindId,
  tier: CoopRewardTier,
): CoopExtraRewardRule {
  return coopBossDifficultyOf(boss) === "hard"
    ? COOP_HARD_EXTRA_REWARD_RULES[tier]
    : COOP_EXTRA_REWARD_RULES[tier];
}

export type CoopExtraRewardRoll = {
  coin: number;
  bossMaterialId: string;
  bossMaterialName: string;
  bossMaterialCount: number;
  equipmentBoxId: string | null;
  equipmentBoxName: string | null;
};

export function rollCoopExtraRewards(
  boss: StandardCoopBossKindId,
  tier: CoopRewardTier,
  rng: () => number,
): CoopExtraRewardRoll {
  const rule = coopExtraRewardRuleFor(boss, tier);
  const material = COOP_BOSS_MATERIAL[boss];
  const box = COOP_EQUIPMENT_BOX[boss];
  const gotBox = rule.equipmentBoxChance > 0 && rng() < rule.equipmentBoxChance;
  return {
    coin: rule.coin,
    bossMaterialId: material.id,
    bossMaterialName: material.name,
    bossMaterialCount: rule.bossMaterial,
    equipmentBoxId: gotBox ? box.id : null,
    equipmentBoxName: gotBox ? box.name : null,
  };
}

export function coopExtraRewardDropText(
  boss: StandardCoopBossKindId,
): string[] {
  const material = COOP_BOSS_MATERIAL[boss];
  const box = COOP_EQUIPMENT_BOX[boss];
  return COOP_TIER_ORDER.map((tier) => {
    const rule = coopExtraRewardRuleFor(boss, tier);
    const parts = [
      `협동 주화 x${rule.coin}`,
      `${material.name} x${rule.bossMaterial}`,
    ];
    if (rule.equipmentBoxChance > 0) {
      parts.push(`${box.name} ${Math.round(rule.equipmentBoxChance * 100)}%`);
    }
    return `${COOP_TIER_LABEL[tier]}: ${parts.join(", ")}`;
  });
}

export function parseCoopEquipmentBoxId(
  value: unknown,
): StandardCoopBossKindId | null {
  if (typeof value !== "string") return null;
  for (const boss of Object.keys(
    COOP_EQUIPMENT_BOX_ID,
  ) as StandardCoopBossKindId[]) {
    if (COOP_EQUIPMENT_BOX_ID[boss] === value) return boss;
  }
  return null;
}

export function coopEquipmentBoxById(
  value: unknown,
): CoopEquipmentBoxDef | null {
  if (typeof value !== "string") return null;
  return COOP_ALL_EQUIPMENT_BOXES.find((box) => box.id === value) ?? null;
}

export function rollCoopEquipmentBoxDefItem(
  box: CoopEquipmentBoxDef,
  rng: () => number,
  /** 도감에 등록했거나 보유 중인 종류. unacquiredFirst 상자만 참고한다. */
  acquired: ReadonlySet<string> = new Set(),
): V2EquipmentId | null {
  if (box.itemIds && box.itemIds.length > 0) {
    return box.itemIds[Math.floor(rng() * box.itemIds.length)] ?? null;
  }
  const allowed = new Set<V2EquipCatalogTier>(box.catalogTiers);
  const candidates = Object.values(V2_EQUIPMENT)
    .filter((item) => {
      if (!allowed.has(item.tier)) return false;
      if (isUnique(item)) return false;
      if (item.craftOnly || item.starterOnly) return false;
      return true;
    })
    .map((item) => item.id);
  const unacquired = box.unacquiredFirst
    ? candidates.filter((id) => !acquired.has(id))
    : [];
  const pool = unacquired.length > 0 ? unacquired : candidates;
  return pool[Math.floor(rng() * pool.length)] ?? null;
}

export function rollCoopEquipmentBoxItem(
  boss: StandardCoopBossKindId,
  rng: () => number,
): V2EquipmentId | null {
  return rollCoopEquipmentBoxDefItem(COOP_EQUIPMENT_BOX[boss], rng);
}
