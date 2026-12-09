import {
  UNEXPLORED_MONSTER_POOLS,
  UNEXPLORED_POOL_BY_ID,
  type UnexploredPoolId,
} from "./unexploredMonsterPools";
import type { UnexploredPoolSelection } from "./unexploredEncounters";
import { SKILL_SECRET_DROP_CHANCE, skillSecretKindsForPool } from "./skillSecrets";

/** 난이도 노드를 하나도 찍지 않았을 때의 미개척지 난이도. */
export const UNEXPLORED_BASE_DIFFICULTY = 95;
/** 난이도 노드로 올릴 수 있는 미개척지 난이도 상한. */
export const UNEXPLORED_MAX_DIFFICULTY = 130;
/** 이용자가 고를 수 있는 최대 난이도의 하한. 이보다 낮추면 난이도 노드를 위험 없이 경로로만 쓸 수 있다. */
export const UNEXPLORED_MIN_DIFFICULTY_CAP = 120;

/** 이용자가 고를 수 있는 최대 난이도인지. */
export function isUnexploredDifficultyCap(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= UNEXPLORED_MIN_DIFFICULTY_CAP &&
    value <= UNEXPLORED_MAX_DIFFICULTY
  );
}

export const FRONT_UNEXPLORED_POOL_IDS = [
  "iron_legion",
  "mana_barrier",
  "regenerating_swarm",
  "red_berserkers",
  "crystal_artillery",
  "precision_hunters",
] as const satisfies readonly UnexploredPoolId[];

export const BOSS_UNEXPLORED_POOL_IDS = [
  "runaway_machines",
  "shadow_stalkers",
  "venom_colony",
  "bloodstained_dead",
  "frozen_legion",
  "crushing_colossi",
] as const satisfies readonly UnexploredPoolId[];

export type FrontUnexploredPoolId =
  (typeof FRONT_UNEXPLORED_POOL_IDS)[number];
export type BossUnexploredPoolId =
  (typeof BOSS_UNEXPLORED_POOL_IDS)[number];

export type UnexploredRewardKind =
  | "gold"
  | "base_material"
  | "equipment"
  | "quality"
  | "special_material";

export type UnexploredDifficultyRewardKind =
  | "gold"
  | "base"
  | "special"
  | "trace"
  | "rare_copy";

export type UnexploredDeepEffect =
  | "gold"
  | "collector"
  | "armory"
  | "contract"
  | "tracking"
  | "boss";

export type UnexploredNodeEffect =
  | { kind: "start" }
  | { kind: "reward"; reward: UnexploredRewardKind; pct: number }
  | {
      kind: "difficulty_reward";
      difficulty: 1 | 2 | 3 | 4;
      reward: UnexploredDifficultyRewardKind;
      amount: number;
    }
  | {
      kind: "pool_core";
      poolId: UnexploredPoolId;
      requestSharePct: 20;
    }
  | {
      kind: "pool_frequency";
      poolId: UnexploredPoolId;
      requestSharePct: 10;
    }
  | { kind: "pool_material"; poolId: UnexploredPoolId; pct: 20 }
  | { kind: "pool_loot"; poolId: FrontUnexploredPoolId; pct: 20 }
  | {
      kind: "pool_trace";
      poolId: BossUnexploredPoolId;
      extraChancePct: 20;
    }
  | { kind: "pool_focus"; poolId: UnexploredPoolId }
  | { kind: "pool_secret"; poolId: UnexploredPoolId }
  | { kind: "deep"; effect: UnexploredDeepEffect };

export type UnexploredNodeKind =
  | "start"
  | "small"
  | "medium"
  | "pool"
  | "enhancer"
  | "deep";

export type UnexploredNode = {
  id: string;
  kind: UnexploredNodeKind;
  name: string;
  description: string;
  icon: string;
  x: number;
  y: number;
  angle: number;
  region: string;
  effects: readonly UnexploredNodeEffect[];
  poolId?: UnexploredPoolId;
};

export type UnexploredNodeId = string;
export type UnexploredEdge = readonly [UnexploredNodeId, UnexploredNodeId];

type NodeSeed = Omit<UnexploredNode, "angle"> & { angle?: number };

const CENTER = { x: 900, y: 900 };
const nodes: UnexploredNode[] = [];
const edges: UnexploredEdge[] = [];
const nodeById = new Map<string, UnexploredNode>();
const adjacency = new Map<string, Set<string>>();
const edgeKeys = new Set<string>();

function polar(radius: number, degree: number): { x: number; y: number } {
  const radians = degree * Math.PI / 180;
  return {
    x: Math.round((CENTER.x + Math.cos(radians) * radius) * 100) / 100,
    y: Math.round((CENTER.y + Math.sin(radians) * radius) * 100) / 100,
  };
}

function angleDifference(left: number, right: number): number {
  return Math.abs(((left - right + 540) % 360) - 180);
}

function addNode(seed: NodeSeed): UnexploredNode {
  if (nodeById.has(seed.id)) throw new Error(`Duplicate unexplored node: ${seed.id}`);
  const node: UnexploredNode = { ...seed, angle: seed.angle ?? -90 };
  nodes.push(node);
  nodeById.set(node.id, node);
  adjacency.set(node.id, new Set());
  return node;
}

function addEdge(left: string, right: string): void {
  if (left === right) throw new Error(`Self unexplored edge: ${left}`);
  if (!adjacency.has(left) || !adjacency.has(right)) {
    throw new Error(`Dangling unexplored edge: ${left}|${right}`);
  }
  const key = [left, right].sort().join("|");
  if (edgeKeys.has(key)) return;
  edgeKeys.add(key);
  edges.push([left, right]);
  adjacency.get(left)!.add(right);
  adjacency.get(right)!.add(left);
}

function nearestNodeIds(
  candidates: readonly UnexploredNode[],
  angle: number,
  count = 1,
): string[] {
  return [...candidates]
    .sort(
      (left, right) =>
        angleDifference(left.angle, angle) - angleDifference(right.angle, angle),
    )
    .slice(0, count)
    .map((node) => node.id);
}

const smallEffectSeeds: Array<{
  name: string;
  description: string;
  icon: string;
  effect: UnexploredNodeEffect;
}> = [
  ...Array.from({ length: 18 }, () => ({
    name: "골드 탐색",
    description: "미개척지 골드 획득량이 1% 증가합니다.",
    icon: "coin",
    effect: { kind: "reward", reward: "gold", pct: 1 } as const,
  })),
  ...Array.from({ length: 18 }, () => ({
    name: "재료 탐색",
    description: "공통·기본 재료 획득량이 2% 증가합니다.",
    icon: "material",
    effect: { kind: "reward", reward: "base_material", pct: 2 } as const,
  })),
  ...Array.from({ length: 14 }, () => ({
    name: "장비 발견",
    description: "일반 장비 기대 획득량이 2% 증가합니다.",
    icon: "equipment",
    effect: { kind: "reward", reward: "equipment", pct: 2 } as const,
  })),
  ...Array.from({ length: 10 }, () => ({
    name: "품질 감식",
    description: "높은 품질 장비 등장 기대확률이 2% 증가합니다.",
    icon: "quality",
    effect: { kind: "reward", reward: "quality", pct: 2 } as const,
  })),
  ...Array.from({ length: 12 }, () => ({
    name: "특화 채집",
    description: "특화 전용 재료 기대 획득량이 2% 증가합니다.",
    icon: "special-material",
    effect: { kind: "reward", reward: "special_material", pct: 2 } as const,
  })),
];

type MediumSeed = {
  name: string;
  description: string;
  icon: string;
  effects: readonly UnexploredNodeEffect[];
};

const mediumSeeds: readonly MediumSeed[] = [
  {
    name: "탐사 수익",
    description: "골드 획득량이 5% 증가합니다.",
    icon: "coin",
    effects: [{ kind: "reward", reward: "gold", pct: 5 }],
  },
  {
    name: "골드 보상 I",
    description: "난이도 +1, 골드 획득량 +10%.",
    icon: "coin-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 1, reward: "gold", amount: 10 }],
  },
  {
    name: "채집 감식",
    description: "공통·기본 재료 획득량이 8% 증가합니다.",
    icon: "material",
    effects: [{ kind: "reward", reward: "base_material", pct: 8 }],
  },
  {
    name: "기본 보상 I",
    description: "난이도 +1, 공통·기본 재료·장비 기대 획득량 +10%.",
    icon: "base-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 1, reward: "base", amount: 10 }],
  },
  {
    name: "장비 탐색",
    description: "일반 장비 기대 획득량이 8% 증가합니다.",
    icon: "equipment",
    effects: [{ kind: "reward", reward: "equipment", pct: 8 }],
  },
  {
    name: "특화 전용 재료 I",
    description: "난이도 +1, 특화 전용 재료 +10%.",
    icon: "special-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 1, reward: "special", amount: 10 }],
  },
  {
    name: "정교한 감식",
    description: "높은 품질 장비 등장 기대확률이 8% 증가합니다.",
    icon: "quality",
    effects: [{ kind: "reward", reward: "quality", pct: 8 }],
  },
  {
    name: "흔적 추적 I",
    description: "난이도 +2, 추가 흔적 획득 확률 +10%p.",
    icon: "trace-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 2, reward: "trace", amount: 10 }],
  },
  {
    name: "특화 채집",
    description: "특화 전용 재료 기대 획득량이 8% 증가합니다.",
    icon: "special-material",
    effects: [{ kind: "reward", reward: "special_material", pct: 8 }],
  },
  {
    name: "희귀 제작 I",
    description: "난이도 +3, 희귀 재료·아이템 획득 시 20% 확률로 1개 추가.",
    icon: "rare-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 3, reward: "rare_copy", amount: 20 }],
  },
  {
    name: "풍부한 전리품",
    description: "공통·기본 재료와 장비 기대 획득량이 각각 5% 증가합니다.",
    icon: "base",
    effects: [
      { kind: "reward", reward: "base_material", pct: 5 },
      { kind: "reward", reward: "equipment", pct: 5 },
    ],
  },
  {
    name: "골드 보상 II",
    description: "난이도 +2, 골드 획득량 +20%.",
    icon: "coin-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 2, reward: "gold", amount: 20 }],
  },
  {
    name: "기본 보상 II",
    description: "난이도 +2, 공통·기본 재료·장비 기대 획득량 +20%.",
    icon: "base-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 2, reward: "base", amount: 20 }],
  },
  {
    name: "균형 잡힌 수확",
    description: "골드와 특화 전용 재료가 각각 5% 증가합니다.",
    icon: "balanced",
    effects: [
      { kind: "reward", reward: "gold", pct: 5 },
      { kind: "reward", reward: "special_material", pct: 5 },
    ],
  },
  {
    name: "특화 전용 재료 II",
    description: "난이도 +2, 특화 전용 재료 +20%.",
    icon: "special-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 2, reward: "special", amount: 20 }],
  },
  {
    name: "흔적 추적 II",
    description: "난이도 +3, 추가 흔적 획득 확률 +20%p.",
    icon: "trace-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 3, reward: "trace", amount: 20 }],
  },
  {
    name: "희귀 제작 II",
    description: "난이도 +4, 희귀 재료·아이템 획득 시 35% 확률로 1개 추가.",
    icon: "rare-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 4, reward: "rare_copy", amount: 35 }],
  },
  {
    name: "기본 보상 III",
    description: "난이도 +3, 공통·기본 재료·장비 기대 획득량 +35%.",
    icon: "base-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 3, reward: "base", amount: 35 }],
  },
  {
    name: "특화 전용 재료 III",
    description: "난이도 +3, 특화 전용 재료 +35%.",
    icon: "special-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 3, reward: "special", amount: 35 }],
  },
  {
    name: "흔적 추적 III",
    description: "난이도 +4, 추가 흔적 획득 확률 +35%p.",
    icon: "trace-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 4, reward: "trace", amount: 35 }],
  },
  {
    name: "특화 전용 재료 IV",
    description: "난이도 +4, 특화 전용 재료 +50%.",
    icon: "special-risk",
    effects: [{ kind: "difficulty_reward", difficulty: 4, reward: "special", amount: 50 }],
  },
];

let smallIndex = 0;
let mediumIndex = 0;

function addSmall(
  id: string,
  x: number,
  y: number,
  angle: number,
  region: string,
): UnexploredNode {
  const seed = smallEffectSeeds[smallIndex++];
  if (!seed) throw new Error(`Missing small unexplored effect: ${id}`);
  return addNode({
    id,
    kind: "small",
    name: seed.name,
    description: seed.description,
    icon: seed.icon,
    x,
    y,
    angle,
    region,
    effects: [seed.effect],
  });
}

function addMedium(
  id: string,
  x: number,
  y: number,
  angle: number,
  region: string,
): UnexploredNode {
  const seed = mediumSeeds[mediumIndex++];
  if (!seed) throw new Error(`Missing medium unexplored effect: ${id}`);
  return addNode({
    id,
    kind: "medium",
    name: seed.name,
    description: seed.description,
    icon: seed.icon,
    x,
    y,
    angle,
    region,
    effects: seed.effects,
  });
}

addNode({
  id: "start",
  kind: "start",
  name: "탐사 시작",
  description: "미개척지를 개방하고 공용 탐사망을 시작합니다.",
  icon: "compass",
  x: CENTER.x,
  y: CENTER.y,
  region: "중앙",
  effects: [{ kind: "start" }],
});

const innerCounts = [4, 4, 4, 6, 6, 6, 6] as const;
const innerRadii = [75, 130, 185, 240, 295, 350, 405] as const;
const innerLayers: UnexploredNode[][] = [];

innerCounts.forEach((count, layerIndex) => {
  const layer: UnexploredNode[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle =
      -90 + index * (360 / count) + (layerIndex % 2 ? 180 / count : 0);
    const position = polar(innerRadii[layerIndex], angle);
    const node = addSmall(
      `inner-${layerIndex}-${index}`,
      position.x,
      position.y,
      angle,
      "초입 공용",
    );
    layer.push(node);
    if (layerIndex === 0) addEdge("start", node.id);
    else {
      for (const previous of nearestNodeIds(innerLayers[layerIndex - 1], angle)) {
        addEdge(previous, node.id);
      }
    }
  }
  for (let index = 0; index < count; index += 1) {
    addEdge(layer[index].id, layer[(index + 1) % count].id);
  }
  innerLayers.push(layer);
});

const coreIds: string[] = [];
const routeBIds: string[] = [];
const sharedIds: string[] = [];

UNEXPLORED_MONSTER_POOLS.forEach((pool, index) => {
  const angle = -90 + index * 30;
  const corePosition = polar(490, angle);
  const coreId = `pool-${pool.id}`;
  addNode({
    id: coreId,
    kind: "pool",
    name: pool.name,
    description: `${pool.name} 요청 출현 비중을 20%p 추가합니다. ${pool.focusDescription}.`,
    icon: "pool",
    x: corePosition.x,
    y: corePosition.y,
    angle,
    region: "특화 핵심",
    effects: [{ kind: "pool_core", poolId: pool.id, requestSharePct: 20 }],
    poolId: pool.id,
  });
  coreIds.push(coreId);
  for (const previous of nearestNodeIds(innerLayers[innerLayers.length - 1], angle)) {
    addEdge(previous, coreId);
  }

  const routeAPosition = polar(545, angle);
  const routeA = addSmall(
    `route-a-${index}`,
    routeAPosition.x,
    routeAPosition.y,
    angle,
    "특화 접근",
  );
  const routeBPosition = polar(590, angle);
  const routeB = addSmall(
    `route-b-${index}`,
    routeBPosition.x,
    routeBPosition.y,
    angle,
    "특화 접근",
  );
  routeBIds.push(routeB.id);
  addEdge(coreId, routeA.id);
  addEdge(routeA.id, routeB.id);
});

coreIds.forEach((id, index) => addEdge(id, coreIds[(index + 1) % 12]));

UNEXPLORED_MONSTER_POOLS.forEach((_pool, index) => {
  const angle = -75 + index * 30;
  const position = polar(635, angle);
  const shared = addSmall(
    `shared-${index}`,
    position.x,
    position.y,
    angle,
    "둘레 연결",
  );
  sharedIds.push(shared.id);
  addEdge(routeBIds[index], shared.id);
  addEdge(routeBIds[(index + 1) % 12], shared.id);
});

const sectorMediumIds: string[] = [];
UNEXPLORED_MONSTER_POOLS.forEach((pool, index) => {
  const baseAngle = -90 + index * 30;
  const leftAngle = baseAngle - 7;
  const rightAngle = baseAngle + 7;
  const leftInner = polar(690, leftAngle);
  const leftOuter = polar(745, leftAngle);
  const rightInner = polar(690, rightAngle);
  const rightOuter = polar(745, rightAngle);
  const isFront = FRONT_UNEXPLORED_POOL_IDS.includes(
    pool.id as FrontUnexploredPoolId,
  );
  const thirdId = isFront
    ? `enh-${pool.id}-loot`
    : `enh-${pool.id}-trace`;
  const thirdEffect: UnexploredNodeEffect = isFront
    ? { kind: "pool_loot", poolId: pool.id as FrontUnexploredPoolId, pct: 20 }
    : {
        kind: "pool_trace",
        poolId: pool.id as BossUnexploredPoolId,
        extraChancePct: 20,
      };
  const enhancers: Array<{
    id: string;
    name: string;
    description: string;
    icon: string;
    position: { x: number; y: number };
    angle: number;
    entry: string | null;
    effect: UnexploredNodeEffect;
  }> = [
    {
      id: `enh-${pool.id}-frequency`,
      name: `${pool.name} · 출현 강화`,
      description: `${pool.name} 요청 출현 비중을 10%p 추가합니다.`,
      icon: "frequency",
      position: leftInner,
      angle: leftAngle,
      entry: sharedIds[(index + 11) % 12],
      effect: { kind: "pool_frequency", poolId: pool.id, requestSharePct: 10 },
    },
    {
      id: `enh-${pool.id}-material`,
      name: `${pool.name} · 재료 탐색`,
      description: `${pool.name}의 특화 전용 재료(${pool.materialName}) 기대 획득량이 20% 증가합니다.`,
      icon: "material",
      position: leftOuter,
      angle: leftAngle,
      entry: null,
      effect: { kind: "pool_material", poolId: pool.id, pct: 20 },
    },
    {
      id: thirdId,
      name: `${pool.name} · ${isFront ? "전리품 탐색" : "흔적 추적"}`,
      description: isFront
        ? `${pool.name} 몬스터의 일반 장비·골드 기대량이 20% 증가합니다.`
        : `${pool.name} 흔적의 추가 획득 확률이 20%p 증가합니다.`,
      icon: isFront ? "loot" : "trace",
      position: rightInner,
      angle: rightAngle,
      entry: sharedIds[index],
      effect: thirdEffect,
    },
    {
      id: `enh-${pool.id}-focus`,
      name: `${pool.name} · 집중 강화`,
      description: `${pool.focusDescription}. 특화 전용 재료(${pool.materialName}) 기본 확률이 1.5%로 증가합니다.`,
      icon: "focus",
      position: rightOuter,
      angle: rightAngle,
      entry: null,
      effect: { kind: "pool_focus", poolId: pool.id },
    },
  ];

  const enhancerIds = enhancers.map((seed) => {
    addNode({
      id: seed.id,
      kind: "enhancer",
      name: seed.name,
      description: seed.description,
      icon: seed.icon,
      x: seed.position.x,
      y: seed.position.y,
      angle: seed.angle,
      region: "풀 강화",
      effects: [seed.effect],
      poolId: pool.id,
    });
    if (seed.entry) addEdge(seed.entry, seed.id);
    return seed.id;
  });
  addEdge(enhancerIds[0], enhancerIds[1]);
  addEdge(enhancerIds[2], enhancerIds[3]);
  // 비결 탐색: 재료 탐색(왼쪽 바깥)과 집중 강화(오른쪽 바깥) 사이. 기존 노드 자리는 그대로 둔다.
  const secretPosition = polar(745, baseAngle);
  const secretId = `enh-${pool.id}-secret`;
  addNode({
    id: secretId,
    kind: "enhancer",
    name: `${pool.name} · 비결 탐색`,
    description: `${pool.name} 특화 몬스터를 이기면 1/${Math.round(1 / SKILL_SECRET_DROP_CHANCE).toLocaleString("ko-KR")} 확률로 비결을 얻습니다. 종류: ${skillSecretKindsForPool(pool.id).map((kind) => kind.name).join("·")}.`,
    icon: "secret",
    x: secretPosition.x,
    y: secretPosition.y,
    angle: baseAngle,
    region: "풀 강화",
    effects: [{ kind: "pool_secret", poolId: pool.id }],
    poolId: pool.id,
  });
  addEdge(enhancerIds[1], secretId);
  addEdge(enhancerIds[3], secretId);

  const mediumPosition = polar(805, baseAngle);
  const medium = addMedium(
    `sector-medium-${index}`,
    mediumPosition.x,
    mediumPosition.y,
    baseAngle,
    "중간 핵심",
  );
  sectorMediumIds.push(medium.id);
  addEdge(enhancerIds[1], medium.id);
  addEdge(enhancerIds[3], medium.id);
});

sectorMediumIds.forEach((id, index) =>
  addEdge(id, sectorMediumIds[(index + 1) % 12]),
);

const outerMediumIds: string[] = [];
for (let index = 0; index < 9; index += 1) {
  const angle = 105 + index * 35;
  const position = polar(850 + index * 3, angle);
  const medium = addMedium(
    `outer-medium-${index}`,
    position.x,
    position.y,
    angle,
    "심부 진입",
  );
  outerMediumIds.push(medium.id);
  if (index === 0) {
    for (const previous of nearestNodeIds(
      sectorMediumIds.map((id) => nodeById.get(id)!),
      angle,
      2,
    )) {
      addEdge(previous, medium.id);
    }
  } else addEdge(outerMediumIds[index - 1], medium.id);
}

// 위쪽 특화 경로도 심부 외곽 사슬로 들어갈 수 있게 한다.
addEdge(sectorMediumIds[0], outerMediumIds[6]);

const deepSeeds: ReadonlyArray<{
  id: string;
  name: string;
  description: string;
  icon: string;
  effect: UnexploredDeepEffect;
}> = [
  {
    id: "gold",
    name: "황금 탐사대",
    description: "골드 +30%. 일반 장비·공통/기본·특화·희귀 재료와 일반 사냥 유니크 장비 -50%.",
    icon: "coin",
    effect: "gold",
  },
  {
    id: "collector",
    name: "수집가의 길",
    description: "공통·기본 재료와 특화 전용 재료 +80%, 골드·장비 -50%.",
    icon: "material",
    effect: "collector",
  },
  {
    id: "armory",
    name: "무구 발굴단",
    description: "일반 장비 +80%, 높은 품질 기대확률 +20%. 골드·공통/기본·특화·희귀 재료와 일반 사냥 유니크 장비 -50%.",
    icon: "equipment",
    effect: "armory",
  },
  {
    id: "contract",
    name: "위험한 계약",
    description: "난이도 +5, 골드 +5%, 비골드 일반 사냥 보상 +15%.",
    icon: "contract",
    effect: "contract",
  },
  {
    id: "tracking",
    name: "집중 추적",
    description:
      "기본 몬스터 최소 비중을 30%에서 25%로 낮춥니다(특화 출현 요청이 70%를 넘을 때만 비중이 바뀝니다). 특화 전용 재료 +30%, 흔적 추가 확률 +10%p. 기본 몬스터의 골드·장비·재료 보상 -25%.",
    icon: "tracking",
    effect: "tracking",
  },
  {
    id: "boss",
    name: "우두머리의 흔적",
    description:
      "모든 특화 몬스터의 흔적 획득과 보관함, 개인 보스 소환석 제작을 개방합니다.",
    icon: "boss",
    effect: "boss",
  },
];

const deepLinks = [[2, 3], [3, 4], [4, 5], [5, 6], [7, 8]] as const;
deepSeeds.slice(0, 5).forEach((seed, index) => {
  const baseNode = nodeById.get(outerMediumIds[deepLinks[index][0]])!;
  const angle = baseNode.angle - 10;
  const position = polar(885, angle);
  const id = `deep-${seed.id}`;
  addNode({
    id,
    kind: "deep",
    name: seed.name,
    description: seed.description,
    icon: seed.icon,
    x: position.x,
    y: position.y,
    angle,
    region: "심부 핵심",
    effects: [{ kind: "deep", effect: seed.effect }],
  });
  addEdge(outerMediumIds[deepLinks[index][0]], id);
  addEdge(outerMediumIds[deepLinks[index][1]], id);
});

const bossBase = nodeById.get(outerMediumIds[8])!;
const bossAngle = bossBase.angle + 14;
const bossPosition = polar(870, bossAngle);
const bossSeed = deepSeeds[5];
addNode({
  id: "deep-boss",
  kind: "deep",
  name: bossSeed.name,
  description: bossSeed.description,
  icon: bossSeed.icon,
  x: bossPosition.x,
  y: bossPosition.y,
  angle: bossAngle,
  region: "최심부 핵심",
  effects: [{ kind: "deep", effect: "boss" }],
});
addEdge(outerMediumIds[8], "deep-boss");
addEdge("deep-tracking", "deep-boss");

if (nodes.length !== 172 || smallIndex !== 72 || mediumIndex !== 21) {
  throw new Error(
    `Invalid unexplored tree: nodes=${nodes.length}, small=${smallIndex}, medium=${mediumIndex}`,
  );
}

export const UNEXPLORED_NODES: readonly UnexploredNode[] = nodes;
export const UNEXPLORED_EDGES: readonly UnexploredEdge[] = edges;
export const UNEXPLORED_NODE_BY_ID: ReadonlyMap<string, UnexploredNode> = nodeById;

export function isUnexploredNodeId(value: unknown): value is UnexploredNodeId {
  return typeof value === "string" && nodeById.has(value);
}

export function shortestUnexploredPath(id: string): string[] {
  return shortestUnexploredPathFromActive([], id);
}

export function shortestUnexploredPathFromActive(
  activeNodeIds: readonly string[],
  id: string,
): string[] {
  if (!nodeById.has(id)) return [];
  const active = new Set(activeNodeIds.filter(isUnexploredNodeId));
  const queue = active.size > 0
    ? UNEXPLORED_NODES.filter((node) => active.has(node.id)).map(
        (node) => node.id,
      )
    : ["start"];
  const parent = new Map<string, string | null>(
    queue.map((nodeId) => [nodeId, null]),
  );
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    if (current === id) break;
    for (const next of adjacency.get(current) ?? []) {
      if (parent.has(next)) continue;
      parent.set(next, current);
      queue.push(next);
    }
  }
  if (!parent.has(id)) return [];
  const path: string[] = [];
  let current: string | null = id;
  while (current !== null) {
    path.push(current);
    current = parent.get(current) ?? null;
  }
  return path.reverse();
}

export type UnexploredRewardPercentages = {
  gold: number;
  baseMaterial: number;
  equipment: number;
  quality: number;
  specialMaterial: number;
  rare: number;
};

export type UnexploredEffects = {
  difficulty: number;
  difficultyIncrease: number;
  encounterSelections: UnexploredPoolSelection[];
  baseMinShare: 25 | 30;
  rewardPct: UnexploredRewardPercentages;
  rareCopyChancePct: number;
  traceEnabled: boolean;
  traceExtraChancePct: number;
  traceExtraChancePctByPool: Partial<Record<UnexploredPoolId, number>>;
  focusedPoolIds: UnexploredPoolId[];
  /** 비결 탐색 노드를 찍은 무리. 이 무리 특화 몬스터를 이기면 비결 드롭을 굴린다. */
  secretPoolIds: UnexploredPoolId[];
  poolMaterialPctByPool: Partial<Record<UnexploredPoolId, number>>;
  poolLootPctByPool: Partial<Record<UnexploredPoolId, number>>;
  basePoolRewardPct: number;
  conversion: null | "gold" | "collector" | "armory";
  /** 이번 계산에 쓴 최대 난이도. 이용자가 고른 값이며 고르지 않았으면 기본 상한이다. */
  difficultyCap: number;
  /** 난이도를 올리는 노드별로 최대 난이도 안에서 실제 반영된 난이도. 먼저 찍은 노드부터 채운다. */
  difficultyApplication: Partial<Record<string, { applied: number; total: number }>>;
};

function addRecordValue<K extends string>(
  record: Partial<Record<K, number>>,
  key: K,
  amount: number,
): void {
  record[key] = (record[key] ?? 0) + amount;
}

export function deriveUnexploredEffects(
  nodeIds: readonly string[],
  requestedDifficultyCap: number = UNEXPLORED_MAX_DIFFICULTY,
): UnexploredEffects {
  const difficultyCap = isUnexploredDifficultyCap(requestedDifficultyCap)
    ? requestedDifficultyCap
    : UNEXPLORED_MAX_DIFFICULTY;
  const maxDifficultyIncrease = difficultyCap - UNEXPLORED_BASE_DIFFICULTY;
  const selected = new Set(nodeIds.filter(isUnexploredNodeId));
  const rewardPct: UnexploredRewardPercentages = {
    gold: 0,
    baseMaterial: 0,
    equipment: 0,
    quality: 0,
    specialMaterial: 0,
    rare: 0,
  };
  const poolMaterialPctByPool: Partial<Record<UnexploredPoolId, number>> = {};
  const poolLootPctByPool: Partial<Record<UnexploredPoolId, number>> = {};
  const traceExtraChancePctByPool: Partial<Record<UnexploredPoolId, number>> = {};
  const focusedPoolIds: UnexploredPoolId[] = [];
  const secretPoolIds: UnexploredPoolId[] = [];
  let difficultyIncrease = 0;
  let rareCopyChancePct = 0;
  let traceEnabled = false;
  let traceExtraChancePct = 0;
  let baseMinShare: 25 | 30 = 30;
  let basePoolRewardPct = 0;
  let conversion: UnexploredEffects["conversion"] = null;
  const difficultyApplication: UnexploredEffects["difficultyApplication"] = {};

  for (const id of selected) {
    const node = nodeById.get(id)!;
    for (const effect of node.effects) {
      switch (effect.kind) {
        case "start":
        case "pool_core":
        case "pool_frequency":
          break;
        case "reward": {
          const key = {
            gold: "gold",
            base_material: "baseMaterial",
            equipment: "equipment",
            quality: "quality",
            special_material: "specialMaterial",
          }[effect.reward] as keyof UnexploredRewardPercentages;
          rewardPct[key] += effect.pct;
          break;
        }
        case "difficulty_reward": {
          // 남은 난이도만큼 보상을 적용한다. 상한 뒤의 노드는 경로만 연결한다.
          const applied = Math.min(
            effect.difficulty,
            Math.max(0, maxDifficultyIncrease - difficultyIncrease),
          );
          difficultyIncrease += applied;
          difficultyApplication[id] = { applied, total: effect.difficulty };
          const amount = Math.round(effect.amount * applied / effect.difficulty);
          if (effect.reward === "gold") rewardPct.gold += amount;
          else if (effect.reward === "base") {
            rewardPct.baseMaterial += amount;
            rewardPct.equipment += amount;
          } else if (effect.reward === "special") {
            rewardPct.specialMaterial += amount;
          } else if (effect.reward === "trace") {
            traceExtraChancePct += amount;
          } else rareCopyChancePct += amount;
          break;
        }
        case "pool_material":
          addRecordValue(poolMaterialPctByPool, effect.poolId, effect.pct);
          break;
        case "pool_loot":
          addRecordValue(poolLootPctByPool, effect.poolId, effect.pct);
          break;
        case "pool_trace":
          addRecordValue(
            traceExtraChancePctByPool,
            effect.poolId,
            effect.extraChancePct,
          );
          break;
        case "pool_focus":
          focusedPoolIds.push(effect.poolId);
          break;
        case "pool_secret":
          secretPoolIds.push(effect.poolId);
          break;
        case "deep":
          if (effect.effect === "gold") {
            conversion = "gold";
            rewardPct.gold += 30;
            rewardPct.baseMaterial -= 50;
            rewardPct.equipment -= 50;
            rewardPct.specialMaterial -= 50;
            rewardPct.rare -= 50;
          } else if (effect.effect === "collector") {
            conversion = "collector";
            rewardPct.baseMaterial += 80;
            rewardPct.specialMaterial += 80;
            rewardPct.gold -= 50;
            rewardPct.equipment -= 50;
          } else if (effect.effect === "armory") {
            conversion = "armory";
            rewardPct.equipment += 80;
            rewardPct.quality += 20;
            rewardPct.gold -= 50;
            rewardPct.baseMaterial -= 50;
            rewardPct.specialMaterial -= 50;
            rewardPct.rare -= 50;
          } else if (effect.effect === "contract") {
            const applied = Math.min(
              5,
              Math.max(0, maxDifficultyIncrease - difficultyIncrease),
            );
            difficultyIncrease += applied;
            difficultyApplication[id] = { applied, total: 5 };
            rewardPct.gold += applied;
            const bonus = applied * 3;
            rewardPct.baseMaterial += bonus;
            rewardPct.equipment += bonus;
            rewardPct.specialMaterial += bonus;
            rewardPct.rare += bonus;
          } else if (effect.effect === "tracking") {
            baseMinShare = 25;
            basePoolRewardPct -= 25;
            rewardPct.specialMaterial += 30;
            traceExtraChancePct += 10;
          } else traceEnabled = true;
          break;
      }
    }
  }

  const encounterSelections = UNEXPLORED_MONSTER_POOLS.flatMap((pool) => {
    const core = selected.has(`pool-${pool.id}`);
    return core
      ? [{
          poolId: pool.id,
          core: true,
          frequency: selected.has(`enh-${pool.id}-frequency`),
        }]
      : [];
  });

  for (const key of Object.keys(rewardPct) as Array<keyof typeof rewardPct>) {
    rewardPct[key] = Math.max(-100, rewardPct[key]);
  }

  return {
    difficulty: Math.min(
      difficultyCap,
      UNEXPLORED_BASE_DIFFICULTY + difficultyIncrease,
    ),
    difficultyIncrease,
    difficultyCap,
    encounterSelections,
    baseMinShare,
    rewardPct,
    rareCopyChancePct: Math.min(100, Math.max(0, rareCopyChancePct)),
    traceEnabled,
    traceExtraChancePct: Math.min(95, Math.max(0, traceExtraChancePct)),
    traceExtraChancePctByPool,
    focusedPoolIds,
    secretPoolIds,
    poolMaterialPctByPool,
    poolLootPctByPool,
    basePoolRewardPct,
    conversion,
    difficultyApplication,
  };
}

export type UnexploredActivationError =
  | "unknown_node"
  | "already_active"
  | "point_limit"
  | "not_adjacent"
  | "conversion_conflict";

const CONVERSION_IDS = new Set(["deep-gold", "deep-collector", "deep-armory"]);

export function unexploredActivationError(
  selectedNodeIds: readonly string[],
  nodeId: string,
  earnedPoints: number,
): UnexploredActivationError | null {
  if (!isUnexploredNodeId(nodeId)) return "unknown_node";
  const selected = new Set(selectedNodeIds.filter(isUnexploredNodeId));
  if (selected.has(nodeId)) return "already_active";
  if (selected.size >= Math.max(0, Math.floor(earnedPoints))) return "point_limit";
  if (nodeId !== "start") {
    if (selected.size === 0) return "not_adjacent";
    const hasActiveNeighbour = [...(adjacency.get(nodeId) ?? [])].some((id) =>
      selected.has(id),
    );
    if (!hasActiveNeighbour) return "not_adjacent";
  } else if (selected.size > 0) return "not_adjacent";

  if (
    CONVERSION_IDS.has(nodeId) &&
    [...CONVERSION_IDS].some((id) => id !== nodeId && selected.has(id))
  ) {
    return "conversion_conflict";
  }
  return null;
}

export function unexploredActivationPath(
  selectedNodeIds: readonly string[],
  targetNodeId: string,
  earnedPoints: number,
):
  | { ok: true; nodeIds: string[] }
  | { ok: false; error: UnexploredActivationError } {
  if (!isUnexploredNodeId(targetNodeId)) {
    return { ok: false, error: "unknown_node" };
  }
  const selected = [
    ...new Set(selectedNodeIds.filter(isUnexploredNodeId)),
  ];
  const selectedSet = new Set(selected);
  if (selectedSet.has(targetNodeId)) {
    return { ok: false, error: "already_active" };
  }

  const nodeIds: string[] = [];
  for (const nodeId of shortestUnexploredPathFromActive(
    selected,
    targetNodeId,
  )) {
    if (selectedSet.has(nodeId)) continue;
    const error = unexploredActivationError(selected, nodeId, earnedPoints);
    if (error) return { ok: false, error };
    selected.push(nodeId);
    selectedSet.add(nodeId);
    nodeIds.push(nodeId);
  }
  return { ok: true, nodeIds };
}

export type UnexploredRefundError =
  | "unknown_node"
  | "not_active"
  | "start_required"
  | "would_disconnect";

export function unexploredRefundError(
  selectedNodeIds: readonly string[],
  nodeId: string,
): UnexploredRefundError | null {
  if (!isUnexploredNodeId(nodeId)) return "unknown_node";
  const selected = new Set(selectedNodeIds.filter(isUnexploredNodeId));
  if (!selected.has(nodeId)) return "not_active";
  if (nodeId === "start") return "start_required";
  selected.delete(nodeId);
  if (selected.size === 0) return null;
  if (!selected.has("start")) return "would_disconnect";

  const visited = new Set<string>(["start"]);
  const queue = ["start"];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const next of adjacency.get(queue[cursor]) ?? []) {
      if (!selected.has(next) || visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return visited.size === selected.size ? null : "would_disconnect";
}

export function unexploredRefundPath(
  selectedNodeIds: readonly string[],
  targetNodeId: string,
):
  | { ok: true; nodeIds: string[] }
  | { ok: false; error: UnexploredRefundError } {
  if (!isUnexploredNodeId(targetNodeId)) {
    return { ok: false, error: "unknown_node" };
  }
  const selected = [
    ...new Set(selectedNodeIds.filter(isUnexploredNodeId)),
  ];
  const remaining = new Set(selected);
  if (!remaining.has(targetNodeId)) {
    return { ok: false, error: "not_active" };
  }
  if (targetNodeId === "start") {
    return { ok: false, error: "start_required" };
  }
  remaining.delete(targetNodeId);

  const reachable = new Set<string>();
  const queue: string[] = [];
  if (remaining.has("start")) {
    reachable.add("start");
    queue.push("start");
  }
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const next of adjacency.get(queue[cursor]) ?? []) {
      if (!remaining.has(next) || reachable.has(next)) continue;
      reachable.add(next);
      queue.push(next);
    }
  }

  const refundable = new Set(
    selected.filter((nodeId) => !reachable.has(nodeId)),
  );
  return {
    ok: true,
    nodeIds: selected.toReversed().filter((nodeId) => refundable.has(nodeId)),
  };
}

export type UnexploredDifficultyReorderError =
  | "unknown_node"
  | "not_active"
  | "not_difficulty_node";

function raisesDifficulty(node: UnexploredNode): boolean {
  return node.effects.some((effect) =>
    effect.kind === "difficulty_reward" ||
    (effect.kind === "deep" && effect.effect === "contract"),
  );
}

/**
 * 난이도 상한은 선택 목록 순서대로 채워지므로, 난이도 노드 하나를 다른 난이도 노드보다
 * 먼저(first) 또는 가장 나중(last)으로 옮겨 어느 노드가 보상을 받을지 고른다.
 * 노드 구성과 총 난이도는 바뀌지 않는다.
 */
export function unexploredDifficultyReorder(
  selectedNodeIds: readonly string[],
  nodeId: string,
  placement: "first" | "last",
):
  | { ok: true; nodeIds: string[] }
  | { ok: false; error: UnexploredDifficultyReorderError } {
  if (!isUnexploredNodeId(nodeId)) return { ok: false, error: "unknown_node" };
  const selected = [...new Set(selectedNodeIds.filter(isUnexploredNodeId))];
  if (!selected.includes(nodeId)) return { ok: false, error: "not_active" };
  if (!raisesDifficulty(nodeById.get(nodeId)!)) {
    return { ok: false, error: "not_difficulty_node" };
  }
  const rest = selected.filter((id) => id !== nodeId);
  if (placement === "last") return { ok: true, nodeIds: [...rest, nodeId] };
  const firstDifficultyIndex = rest.findIndex((id) => raisesDifficulty(nodeById.get(id)!));
  const insertAt = firstDifficultyIndex === -1 ? rest.length : firstDifficultyIndex;
  return {
    ok: true,
    nodeIds: [...rest.slice(0, insertAt), nodeId, ...rest.slice(insertAt)],
  };
}

export function unexploredNodeName(id: string): string | null {
  return nodeById.get(id)?.name ?? null;
}

export function unexploredPoolName(poolId: UnexploredPoolId): string {
  return UNEXPLORED_POOL_BY_ID[poolId].name;
}
