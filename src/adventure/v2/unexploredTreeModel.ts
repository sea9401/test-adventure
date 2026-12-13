import type { UnexploredFinalBossState } from "@/adventure/data/v2/unexploredFinalBoss";
import type { UnexploredTraceState } from "@/adventure/data/v2/unexploredRewards";
import {
  UNEXPLORED_POOL_BY_ID,
  UNEXPLORED_POOL_IDS,
  type UnexploredPoolId,
} from "@/adventure/data/v2/unexploredMonsterPools";
import { V2_EQUIPMENT } from "@/adventure/data/v2/v2Equipment";
import {
  UNEXPLORED_EDGES,
  UNEXPLORED_MAX_DIFFICULTY,
  UNEXPLORED_NODE_BY_ID,
  UNEXPLORED_NODES,
  deriveUnexploredEffects,
  shortestUnexploredPathFromActive,
  unexploredActivationError,
  unexploredActivationPath,
  unexploredPoolName,
  unexploredRefundPath,
  type UnexploredActivationError,
  type UnexploredNode,
  type UnexploredRefundError,
} from "@/adventure/data/v2/unexploredTree";
import type { UnexploredBossRiskRecord } from "@/adventure/data/v2/unexploredBossRisk";
import type { UnexploredAchievementId, UnexploredNodePresets, UnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";
import type { UnexploredEncounterShare } from "@/adventure/data/v2/unexploredEncounters";
import type { UnexploredEffects } from "@/adventure/data/v2/unexploredTree";
import { buildUnexploredEdgeRoute } from "./unexploredTreeGeometry";

const UNEXPLORED_EDGE_ROUTES = UNEXPLORED_EDGES.map(([left, right]) =>
  buildUnexploredEdgeRoute(
    UNEXPLORED_NODE_BY_ID.get(left)!,
    UNEXPLORED_NODE_BY_ID.get(right)!,
    UNEXPLORED_NODES,
  ),
);

/** 응답에 canEdit이 없던 때의 화면도 깨지지 않게 eligible로 대신한다. */
export function unexploredCanEdit(
  snapshot: Pick<UnexploredClientSnapshot, "eligible" | "canEdit">,
): boolean {
  return snapshot.canEdit ?? snapshot.eligible;
}

export type UnexploredClientSnapshot = {
  level: number;
  /** 미개척지 사냥에 들어갈 수 있는가(100레벨). */
  eligible: boolean;
  /** 탐사망·프리셋을 바꿀 수 있는가. 탐사 포인트를 얻은 적이 있으면 100레벨 미만에서도 참이다. */
  canEdit?: boolean;
  earnedPoints: number;
  spentPoints: number;
  explorationXp: number;
  xpPoints: number;
  nextPointCost: number;
  nextPointRemaining: number;
  /** 탐사 등급. 탐사 포인트 30개를 채운 뒤 쌓이는 경험치로 오른다(상한 없음). */
  explorationGrade: number;
  /** 지금 등급 안에서 쌓은 경험치와 한 등급에 필요한 경험치. */
  gradeXp: number;
  gradeXpCost: number;
  /** 등급으로 받은 추가 탐사 포인트 수와 다음 포인트를 받는 등급. */
  gradeBonusPoints: number;
  nextGradePointGrade: number;
  /** 지금 쓸 수 있는 프리셋 칸 수와 칸마다 필요한 탐사 등급. */
  presetSlotCount: number;
  presetUnlockGrades: number[];
  /** 군마다 보관할 수 있는 흔적 수. */
  traceCap: number;
  selectedNodeIds: string[];
  activePresetIndex: UnexploredPresetIndex;
  nodePresets: UnexploredNodePresets;
  difficulty: number;
  difficultyIncrease: number;
  /** 지금 프리셋에서 이용자가 고른 최대 난이도. */
  difficultyCap: number;
  encounterShares: UnexploredEncounterShare[];
  rewardSummary: {
    gold: number;
    baseMaterial: number;
    equipment: number;
    quality: number;
    specialMaterial: number;
    rare: number;
    rareCopyChancePct: number;
    traceExtraChancePct: number;
    basePoolRewardPct: number;
    conversion: null | "gold" | "collector" | "armory";
  };
  effects?: Pick<UnexploredEffects, "traceEnabled">;
  traces: UnexploredTraceState;
  gold: number;
  bankedGold: number;
  materials: Record<string, number>;
  achievementIds: UnexploredAchievementId[];
  /** 개인 보스별 최고 처치 위험도. 위험도 기능 전의 응답에는 없다. */
  bossRisk?: UnexploredBossRiskRecord;
  /** 최종 우두머리 진행. 이 기능 전의 응답에는 없다. */
  finalBoss?: UnexploredFinalBossState;
  refundGoldCost: number;
  summonStoneCraftCost: {
    baseGoldCost: number;
    goldCost: number;
    liberationDiscountPct: number;
  };
};

export type UnexploredNodeState = "active" | "available" | "locked";

export type UnexploredDifficultyApplication = { applied: number; total: number };

export type UnexploredTreeNodeModel = UnexploredNode & {
  state: UnexploredNodeState;
  /** activate·refund는 지금 누르면 바뀌는 노드, route는 포인트가 모자라 아직 못 찍는 예상 경로. */
  planState: "activate" | "refund" | "route" | null;
  categoryLabel: string;
  activationError: UnexploredActivationError | "level_required" | null;
  /** 활성 위험 노드가 난이도 상한 안에서 실제로 반영한 난이도. 그 외 노드는 null. */
  difficultyApplication: UnexploredDifficultyApplication | null;
};

export type UnexploredPoolRewardItem = {
  id: string;
  kind: "material" | "equipment";
  name: string;
  rateText: string;
};

export type UnexploredPoolRewards = {
  poolId: UnexploredPoolId;
  poolName: string;
  monsterNames: string[];
  items: UnexploredPoolRewardItem[];
};

export type UnexploredTreePlan = {
  action: "activate" | "refund";
  nodeIds: string[];
  error:
    | UnexploredActivationError
    | UnexploredRefundError
    | "level_required"
    | null;
};

/** 위험 노드가 최대 난이도에 걸려 난이도·보상이 덜 반영될 때 상세 패널에 띄울 안내. 전부 반영되면 null. */
export function unexploredDifficultyCapNotice(
  application: UnexploredDifficultyApplication | null,
  active: boolean,
  difficultyCap: number = UNEXPLORED_MAX_DIFFICULTY,
): string | null {
  if (!application || application.applied >= application.total) return null;
  if (application.applied === 0) {
    return active
      ? `${difficultyCap}단을 넘겨 찍은 노드라 난이도와 보상이 적용되지 않고 경로만 연결합니다. 먼저 반영을 누르면 이 노드부터 ${difficultyCap}단을 채웁니다.`
      : `지금 찍으면 ${difficultyCap}단 상한에 걸려 난이도와 보상이 적용되지 않고 경로만 연결합니다.`;
  }
  const ratio = `난이도 +${application.total} 중 +${application.applied}만 반영되어 보상도 ${application.applied}/${application.total}만 적용`;
  return active ? `${ratio}됩니다.` : `지금 찍으면 ${ratio}됩니다.`;
}

/** 탐사망 검색. 띄어쓰기로 나눈 검색어가 이름·설명·분류에 모두 들어간 노드를 고른다. 빈 검색어는 아무 노드도 고르지 않는다. */
export function unexploredNodeMatchesSearch(
  node: Pick<UnexploredTreeNodeModel, "name" | "description" | "categoryLabel">,
  query: string,
): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return false;
  const haystack = `${node.name} ${node.description} ${node.categoryLabel}`.toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

function categoryLabel(node: UnexploredNode): string {
  if (
    node.effects.some(
      (effect) =>
        effect.kind === "deep" &&
        ["gold", "collector", "armory"].includes(effect.effect),
    )
  ) {
    return "보상 전환";
  }
  if (node.effects.some((effect) => effect.kind === "difficulty_reward")) {
    return "위험과 보상";
  }
  return {
    start: "탐사 시작",
    small: "공용 성장",
    medium: "중형 선택",
    pool: "특화 몬스터",
    enhancer: "특화 강화",
    deep: "심층 선택",
  }[node.kind];
}

function poolRewards(poolId: UnexploredPoolId): UnexploredPoolRewards {
  const pool = UNEXPLORED_POOL_BY_ID[poolId];
  const weapon = pool.weaponEquipmentId
    ? V2_EQUIPMENT[pool.weaponEquipmentId]
    : null;
  const items: UnexploredPoolRewardItem[] = [
    {
      id: pool.materialId,
      kind: "material",
      name: pool.materialName,
      rateText: "기본 1% · 집중 1.5%",
    },
  ];
  if (pool.weaponEquipmentId && weapon) {
    items.push({
      id: pool.weaponEquipmentId,
      kind: "equipment",
      name: weapon.name,
      rateText: "기본 0.1% · 집중 0.2%",
    });
  }
  for (const monster of pool.activeMonsters) {
    items.push({
      id: monster.equipmentId,
      kind: "equipment",
      name: V2_EQUIPMENT[monster.equipmentId].name,
      rateText: `${monster.name} 처치 시 · 기본 0.4% · 집중 0.6%`,
    });
  }
  return {
    poolId,
    poolName: pool.name,
    monsterNames: pool.activeMonsters.map((monster) => monster.name),
    items,
  };
}

export function buildUnexploredTreeModel(
  snapshot: UnexploredClientSnapshot,
  selectedNodeId: string | null,
) {
  const active = new Set(snapshot.selectedNodeIds);
  const previewPath = selectedNodeId
    ? shortestUnexploredPathFromActive(snapshot.selectedNodeIds, selectedNodeId)
    : [];
  const previewPathSet = new Set(previewPath);
  // 비용 안내는 활성화 가능 여부와 분리해 잔액이 부족해도 전체 필요량을 보여준다.
  const requiredPoints = previewPath.filter((id) => !active.has(id)).length;
  const availablePoints = Math.max(0, snapshot.earnedPoints - snapshot.spentPoints);
  const routePointPreview = requiredPoints > 0
    ? {
        required: requiredPoints,
        available: availablePoints,
        shortfall: Math.max(0, requiredPoints - availablePoints),
      }
    : null;
  let plan: UnexploredTreePlan | null = null;
  if (selectedNodeId && !(active.has(selectedNodeId) && selectedNodeId === "start")) {
    const action = active.has(selectedNodeId) ? "refund" : "activate";
    if (!unexploredCanEdit(snapshot)) {
      plan = { action, nodeIds: [], error: "level_required" };
    } else {
      const result = action === "activate"
        ? unexploredActivationPath(
            snapshot.selectedNodeIds,
            selectedNodeId,
            snapshot.earnedPoints,
          )
        : unexploredRefundPath(snapshot.selectedNodeIds, selectedNodeId);
      plan = result.ok
        ? { action, nodeIds: result.nodeIds, error: null }
        : { action, nodeIds: [], error: result.error };
    }
  }
  const activationPlan = new Set(
    plan?.action === "activate" && plan.error === null ? plan.nodeIds : [],
  );
  // 포인트만 모자란 경로는 활성화는 막되 어디로 이어지는지와 찍은 뒤 난이도를 미리 보여 준다(건의 #951).
  // 전환 노드 충돌처럼 포인트가 있어도 못 찍는 경로는 보여 주지 않는다.
  const pointShortRoute =
    selectedNodeId && plan?.action === "activate" && plan.error === "point_limit"
      ? unexploredActivationPath(
          snapshot.selectedNodeIds,
          selectedNodeId,
          Number.MAX_SAFE_INTEGER,
        )
      : null;
  const routeOnlyNodeIds = pointShortRoute?.ok ? pointShortRoute.nodeIds : [];
  const routeOnly = new Set(routeOnlyNodeIds);
  const previewKind: "plan" | "route" | null = plan?.error === null
    ? "plan"
    : routeOnly.size > 0
      ? "route"
      : null;
  const refundPlan = new Set(
    plan?.action === "refund" && plan.error === null ? plan.nodeIds : [],
  );
  const currentEffects = deriveUnexploredEffects(
    snapshot.selectedNodeIds,
    snapshot.difficultyCap,
  );
  const nodes: UnexploredTreeNodeModel[] = UNEXPLORED_NODES.map((node) => {
    const activationError = active.has(node.id)
      ? null
      : !unexploredCanEdit(snapshot)
        ? "level_required"
        : unexploredActivationError(
            snapshot.selectedNodeIds,
            node.id,
            snapshot.earnedPoints,
          );
    const state: UnexploredNodeState = active.has(node.id)
      ? "active"
      : activationError === null
        ? "available"
        : "locked";
    return {
      ...node,
      state,
      planState: activationPlan.has(node.id)
        ? "activate"
        : refundPlan.has(node.id)
          ? "refund"
          : routeOnly.has(node.id)
            ? "route"
            : null,
      categoryLabel: categoryLabel(node),
      activationError,
      difficultyApplication: active.has(node.id)
        ? currentEffects.difficultyApplication[node.id] ?? null
        : null,
    };
  });
  const selected = nodes.find((node) => node.id === selectedNodeId) ?? null;
  const selectedPoolRewards = selected?.poolId
    ? poolRewards(selected.poolId)
    : null;
  const previewNodeIds = plan?.error === null
    ? plan.action === "activate"
      ? [...snapshot.selectedNodeIds, ...plan.nodeIds]
      : snapshot.selectedNodeIds.filter((nodeId) => !refundPlan.has(nodeId))
    : [...snapshot.selectedNodeIds, ...routeOnlyNodeIds];
  const previewEffects = deriveUnexploredEffects(
    previewNodeIds,
    snapshot.difficultyCap,
  );
  const previewDifficulty = previewEffects.difficulty;
  // 활성 노드는 지금 반영분, 활성화 예정·예상 경로 노드는 찍은 뒤 반영분을 보여 준다.
  const selectedDifficultyApplication = selected?.state === "active"
    ? selected.difficultyApplication
    : selected && (activationPlan.has(selected.id) || routeOnly.has(selected.id))
      ? previewEffects.difficultyApplication[selected.id] ?? null
      : null;
  // 경로를 찍으면 난이도를 올리는 노드와 상한 안에서 실제로 오르는 단수. 찍는 순서대로 적는다.
  const routeDifficultyNodes = [
    ...(activationPlan.size > 0 ? plan!.nodeIds : routeOnlyNodeIds),
  ].flatMap((nodeId) => {
    const application = previewEffects.difficultyApplication[nodeId];
    return application && application.applied > 0
      ? [{
          id: nodeId,
          name: UNEXPLORED_NODE_BY_ID.get(nodeId)?.name ?? nodeId,
          applied: application.applied,
          total: application.total,
        }]
      : [];
  });
  // 상한에 걸린 노드가 있을 때만 순서를 바꿔 어느 노드가 보상을 받을지 고를 수 있다.
  const hasCappedNode = nodes.some((node) =>
    node.difficultyApplication !== null &&
    node.difficultyApplication.applied < node.difficultyApplication.total,
  );
  const selectedDifficultyOrder: "first" | "last" | null =
    hasCappedNode && selected?.state === "active" && selected.difficultyApplication
      ? selected.difficultyApplication.applied < selected.difficultyApplication.total
        ? "first"
        : "last"
      : null;
  const edges = UNEXPLORED_EDGES.map(([left, right], index) => ({
    left,
    right,
    path: UNEXPLORED_EDGE_ROUTES[index].path,
    state:
      active.has(left) &&
      active.has(right) &&
      (refundPlan.has(left) || refundPlan.has(right))
        ? ("refund" as const)
        : active.has(left) && active.has(right)
        ? ("active" as const)
        : (activationPlan.size > 0 || routeOnly.size > 0) &&
            previewPathSet.has(left) &&
            previewPathSet.has(right)
          ? ("preview" as const)
          : ("inactive" as const),
  }));
  const focusedPoolIds = new Set(currentEffects.focusedPoolIds);
  const baseShare =
    snapshot.encounterShares.find((share) => share.kind === "base")?.share ?? 0;
  const poolSummary = snapshot.encounterShares.flatMap((share) =>
    share.kind === "pool"
      ? (() => {
          const poolId = share.poolId as UnexploredPoolId;
          const pool = UNEXPLORED_POOL_BY_ID[poolId];
          const weapon = pool.weaponEquipmentId
            ? V2_EQUIPMENT[pool.weaponEquipmentId]
            : null;
          const focused = focusedPoolIds.has(poolId);
          return [{
            poolId,
            name: unexploredPoolName(poolId),
            share: share.share,
            materialName: pool.materialName,
            materialRateText: focused ? "1.5% (집중 적용)" : "1% (집중 시 1.5%)",
            weaponName: weapon?.name ?? null,
            weaponRateText: weapon
              ? focused ? "0.2% (집중 적용)" : "0.1% (집중 시 0.2%)"
              : null,
          }];
        })()
      : [],
  );
  // 켜 둔 특화 풀이 모두 무기를 주지 않으면 무기를 주는 군을 알려 준다(건의 #929).
  const weaponPoolNames =
    poolSummary.length > 0 && poolSummary.every((pool) => pool.weaponName == null)
      ? UNEXPLORED_POOL_IDS.filter((poolId) => UNEXPLORED_POOL_BY_ID[poolId].weaponEquipmentId).map(
          (poolId) => unexploredPoolName(poolId),
        )
      : [];

  return {
    nodes,
    edges,
    selected,
    plan,
    previewKind,
    previewPath,
    routePointPreview,
    routeDifficultyNodes,
    currentDifficulty: snapshot.difficulty,
    difficultyCap: currentEffects.difficultyCap,
    previewDifficulty,
    selectedDifficultyApplication,
    selectedDifficultyOrder,
    poolSummary,
    weaponPoolNames,
    baseShare,
    selectedPoolRewards,
  };
}
