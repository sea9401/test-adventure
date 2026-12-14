// 탐사망 지도에 그리는 룬 가지의 순수 계산(칸 상태, 가지 선, 찾기).
import {
  SECRET_BRANCH_NODE_RADIUS,
  SECRET_BRANCH_NODES,
  secretBranchNodeId,
  secretBranchOf,
  secretBranchProgress,
  type SecretBranchNode,
  type SecretBranchProgress,
} from "@/adventure/data/v2/skillSecretBranch";
import type { SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import type { UnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";

export type SecretBranchNodeState = "active" | "available" | "locked";
export type SecretBranchLockReason = "needs_search" | "no_points";

export type SecretBranchNodeModel = SecretBranchNode & {
  state: SecretBranchNodeState;
  lockReason: SecretBranchLockReason | null;
  radius: number;
};

export type SecretBranchEdgeModel = {
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** 찍은 칸으로 가는 선. */
  active: boolean;
};

export type SecretBranchModel = {
  nodes: SecretBranchNodeModel[];
  edges: SecretBranchEdgeModel[];
  progress: SecretBranchProgress;
};

export const SECRET_BRANCH_STATE_LABEL: Record<SecretBranchNodeState, string> = {
  active: "찍음",
  available: "찍을 수 있음",
  locked: "잠김",
};

export const SECRET_BRANCH_LOCK_TEXT: Record<SecretBranchLockReason, string> = {
  needs_search: "룬 탐색을 먼저 찍어야 합니다.",
  no_points: "탐색 포인트가 없습니다. 사냥에서 룬을 얻으면 탐색 숙련이 올라 포인트가 늘어납니다.",
};

/** 지금 켜진 탐사망 프리셋(presetIndex)의 가지로 칸 상태와 남은 포인트를 정한다. */
export function buildSecretBranchModel(
  save: Pick<SkillSecretSave, "mastery" | "branchPresets">,
  presetIndex: UnexploredPresetIndex,
): SecretBranchModel {
  const allocated = new Set(secretBranchOf(save, presetIndex));
  const progress = secretBranchProgress(save, presetIndex);
  const nodes = SECRET_BRANCH_NODES.map((node): SecretBranchNodeModel => {
    const lockReason: SecretBranchLockReason | null = allocated.has(node.id)
      ? null
      : node.kind !== "search" && !allocated.has(secretBranchNodeId(node.poolId, "search"))
        ? "needs_search"
        : progress.pointsLeft <= 0
          ? "no_points"
          : null;
    return {
      ...node,
      state: allocated.has(node.id) ? "active" : lockReason ? "locked" : "available",
      lockReason,
      radius: SECRET_BRANCH_NODE_RADIUS[node.kind],
    };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = nodes
    .filter((node) => node.kind !== "search")
    .map((node): SecretBranchEdgeModel => {
      const search = byId.get(secretBranchNodeId(node.poolId, "search"))!;
      return { from: search.id, to: node.id, x1: search.x, y1: search.y, x2: node.x, y2: node.y, active: node.state === "active" };
    });
  return { nodes, edges, progress };
}

/** 탐사 노드 찾기와 같은 입력으로 가지 칸의 이름과 설명을 찾는다. 빈 입력은 맞지 않는 것으로 친다. */
export function secretBranchMatchesSearch(node: Pick<SecretBranchNode, "name" | "description">, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle.length > 0 && `${node.name} ${node.description}`.toLowerCase().includes(needle);
}
