// 탐사망 비결 가지(설계 7절). 무리마다 네 칸이고 탐색 포인트로만 찍는다.
//   탐사망 노드와 달리 연결 조건과 프리셋이 없고 비결 저장에 따로 남는다.
import { secretMasteryProgress, secretPointsForMastery } from "./skillSecretMastery";
import type { SkillSecretSave } from "./skillSecretSave";
import { SKILL_SECRET_DROP_CHANCE } from "./skillSecrets";
import { skillSecretTarget } from "./skillSecretTargets";
import {
  UNEXPLORED_MONSTER_POOLS,
  UNEXPLORED_POOL_IDS,
  type UnexploredPoolId,
} from "./unexploredMonsterPools";

export const SECRET_BRANCH_NODE_KINDS = ["search", "target", "refine", "salvage"] as const;
export type SecretBranchNodeKind = (typeof SECRET_BRANCH_NODE_KINDS)[number];

/** 표적을 둔 무리에서 떨어지는 비결이 표적 스킬의 것이 될 몫. 측정 전 시작값이다. */
export const SECRET_TARGET_SHARE = 0.6;
/** 정련을 찍은 무리에서 중급·상급 가중치에 곱하는 값. */
export const SECRET_REFINE_WEIGHT_MULT = 1.5;
/** 회수를 찍은 무리의 비결을 분해할 때 더 얻는 조각 비율. */
export const SECRET_SALVAGE_BONUS = 0.3;

export type SecretBranchNode = {
  id: string;
  poolId: UnexploredPoolId;
  kind: SecretBranchNodeKind;
  name: string;
  description: string;
  x: number;
  y: number;
};

export function secretBranchNodeId(poolId: UnexploredPoolId, kind: SecretBranchNodeKind): string {
  return `secret-${poolId}-${kind}`;
}

// 탐사망 지도의 좌표계(unexploredTree.ts와 같다): 가운데 (900, 900), 무리는 위쪽부터 30°씩 돈다.
const CENTER = { x: 900, y: 900 };
/**
 * 무리 강화 묶음(빈도·재료·전리품·집중 네 노드) 사이에서 안쪽으로 뻗는 빈 자리에 둔다. 탐색이
 * 가장 바깥이고 나머지 셋은 그 아래로 갈라진다. 더 바깥쪽은 중간 노드로 가는 간선과 중간 노드의
 * 이름표(노드 아래에 적힌다)가 있어 쓰지 않는다.
 */
const PLACEMENT: Record<SecretBranchNodeKind, { radius: number; turn: number }> = {
  search: { radius: 696, turn: 0 },
  target: { radius: 660, turn: -3.6 },
  refine: { radius: 660, turn: 3.6 },
  salvage: { radius: 644, turn: 0 },
};
/** 지도에 그리는 반지름. 탐색은 강화 노드, 나머지는 작은 노드 크기다. */
export const SECRET_BRANCH_NODE_RADIUS: Record<SecretBranchNodeKind, number> = {
  search: 22,
  target: 15,
  refine: 15,
  salvage: 15,
};

function polar(radius: number, degree: number): { x: number; y: number } {
  const radians = (degree * Math.PI) / 180;
  return {
    x: Math.round((CENTER.x + Math.cos(radians) * radius) * 100) / 100,
    y: Math.round((CENTER.y + Math.sin(radians) * radius) * 100) / 100,
  };
}

const pct = (value: number) => `${Math.round(value * 100)}%`;
const LABEL: Record<SecretBranchNodeKind, { name: string; describe: (poolName: string) => string }> = {
  search: {
    name: "비결 탐색",
    describe: (poolName) =>
      `${poolName} 특화 몬스터를 이기면 1/${Math.round(1 / SKILL_SECRET_DROP_CHANCE).toLocaleString("ko-KR")} 확률로 비결을 얻습니다.`,
  },
  target: {
    name: "표적 지정",
    describe: (poolName) =>
      `${poolName}에서 스킬 하나를 점찍습니다. 떨어지는 비결의 ${pct(SECRET_TARGET_SHARE)}가 그 스킬의 비결이 됩니다.`,
  },
  refine: {
    name: "정련",
    describe: (poolName) => `${poolName}에서 떨어지는 비결의 중급·상급 비중이 ${SECRET_REFINE_WEIGHT_MULT}배가 됩니다.`,
  },
  salvage: {
    name: "회수",
    describe: (poolName) => `${poolName}의 비결을 분해하면 조각을 ${pct(SECRET_SALVAGE_BONUS)} 더 얻습니다.`,
  },
};

export const SECRET_BRANCH_NODES: readonly SecretBranchNode[] = UNEXPLORED_MONSTER_POOLS.flatMap((pool, index) =>
  SECRET_BRANCH_NODE_KINDS.map((kind) => ({
    id: secretBranchNodeId(pool.id, kind),
    poolId: pool.id,
    kind,
    name: `${pool.name} · ${LABEL[kind].name}`,
    description: LABEL[kind].describe(pool.name),
    ...polar(PLACEMENT[kind].radius, -90 + index * 30 + PLACEMENT[kind].turn),
  })),
);

const NODE_BY_ID = new Map(SECRET_BRANCH_NODES.map((node) => [node.id, node]));

export function secretBranchNode(id: string): SecretBranchNode | undefined {
  return NODE_BY_ID.get(id);
}

/**
 * 저장에서 읽은 가지를 고른다. 없는 노드, 겹친 노드, 탐색 없이 찍힌 칸을 버리고 포인트를 넘는 칸은
 * 뒤에서부터 버린다.
 */
export function sanitizeSecretBranch(raw: readonly unknown[], mastery: number): string[] {
  const points = secretPointsForMastery(mastery);
  const kept: string[] = [];
  for (const entry of raw) {
    if (kept.length >= points) break;
    const node = typeof entry === "string" ? NODE_BY_ID.get(entry) : undefined;
    if (!node || kept.includes(node.id)) continue;
    if (node.kind !== "search" && !kept.includes(secretBranchNodeId(node.poolId, "search"))) continue;
    kept.push(node.id);
  }
  return kept;
}

/** 저장에서 읽은 표적을 고른다. 그 무리의 대상이 아닌 값은 버린다. */
export function sanitizeSecretTargets(raw: unknown): Partial<Record<UnexploredPoolId, string>> {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const targets: Partial<Record<UnexploredPoolId, string>> = {};
  for (const poolId of UNEXPLORED_POOL_IDS) {
    const targetId = record[poolId];
    if (typeof targetId === "string" && skillSecretTarget(targetId)?.poolId === poolId) targets[poolId] = targetId;
  }
  return targets;
}

export type SecretBranchState = {
  /** 탐색을 찍은 무리. 이 무리 특화 몬스터를 이기면 비결 드롭을 굴린다. */
  searchPoolIds: UnexploredPoolId[];
  /** 표적 지정을 찍은 무리의 표적. 칸을 찍지 않았으면 저장에 남아 있어도 undefined다. */
  targetOf(poolId: UnexploredPoolId): string | undefined;
  refined(poolId: UnexploredPoolId): boolean;
  salvage(poolId: UnexploredPoolId): boolean;
  pointsLeft: number;
};

export function secretBranchState(save: Pick<SkillSecretSave, "mastery" | "branch" | "targets">): SecretBranchState {
  const allocated = new Set(save.branch);
  const has = (poolId: UnexploredPoolId, kind: SecretBranchNodeKind) => allocated.has(secretBranchNodeId(poolId, kind));
  return {
    searchPoolIds: UNEXPLORED_POOL_IDS.filter((poolId) => has(poolId, "search")),
    targetOf: (poolId) => (has(poolId, "target") ? save.targets[poolId] : undefined),
    refined: (poolId) => has(poolId, "refine"),
    salvage: (poolId) => has(poolId, "salvage"),
    pointsLeft: Math.max(0, secretPointsForMastery(save.mastery) - allocated.size),
  };
}

export type SecretBranchProgress = {
  /** 지금까지 얻은 탐색 포인트(처음 2 포함)와 남은 포인트. */
  points: number;
  pointsLeft: number;
  /** 다음 포인트까지의 숙련 진행. 포인트를 다 얻었으면 needNext가 0이다. */
  intoNext: number;
  needNext: number;
};

/** 화면에 보일 숙련 진행도와 포인트. */
export function secretBranchProgress(save: Pick<SkillSecretSave, "mastery" | "branch">): SecretBranchProgress {
  const progress = secretMasteryProgress(save.mastery);
  return { ...progress, pointsLeft: Math.max(0, progress.points - save.branch.length) };
}

export type SecretBranchAllocateError = "unknown" | "no_points" | "needs_search" | "already";

export function allocateSecretBranch(
  save: SkillSecretSave,
  nodeId: string,
): SkillSecretSave | { error: SecretBranchAllocateError } {
  const node = NODE_BY_ID.get(nodeId);
  if (!node) return { error: "unknown" };
  if (save.branch.includes(node.id)) return { error: "already" };
  if (node.kind !== "search" && !save.branch.includes(secretBranchNodeId(node.poolId, "search"))) {
    return { error: "needs_search" };
  }
  if (secretBranchState(save).pointsLeft <= 0) return { error: "no_points" };
  return { ...save, branch: [...save.branch, node.id] };
}

export type SecretBranchRefundError = "unknown" | "not_allocated" | "has_children";

/** 되돌리면 탐색 포인트가 돌아온다. 탐색은 그 무리의 나머지 칸을 먼저 되돌려야 한다. */
export function refundSecretBranch(
  save: SkillSecretSave,
  nodeId: string,
): SkillSecretSave | { error: SecretBranchRefundError } {
  const node = NODE_BY_ID.get(nodeId);
  if (!node) return { error: "unknown" };
  if (!save.branch.includes(node.id)) return { error: "not_allocated" };
  if (
    node.kind === "search" &&
    save.branch.some((id) => id !== node.id && NODE_BY_ID.get(id)?.poolId === node.poolId)
  ) {
    return { error: "has_children" };
  }
  const branch = save.branch.filter((id) => id !== node.id);
  if (node.kind !== "target") return { ...save, branch };
  const targets = { ...save.targets };
  delete targets[node.poolId];
  return { ...save, branch, targets };
}

export type SecretTargetError = "no_target_node" | "wrong_pool";

/** 표적을 정하거나(대상 ID) 비운다(null). 표적 지정을 찍은 무리에서만, 비용 없이 언제든 바꾼다. */
export function setSecretTarget(
  save: SkillSecretSave,
  poolId: UnexploredPoolId,
  targetId: string | null,
): SkillSecretSave | { error: SecretTargetError } {
  if (!save.branch.includes(secretBranchNodeId(poolId, "target"))) return { error: "no_target_node" };
  const targets = { ...save.targets };
  if (targetId === null) delete targets[poolId];
  else if (skillSecretTarget(targetId)?.poolId !== poolId) return { error: "wrong_pool" };
  else targets[poolId] = targetId;
  return { ...save, targets };
}
