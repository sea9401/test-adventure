import {
  STORM_EXPEDITION_RISK_EVENTS,
  type StormExpeditionBoonId,
  type StormExpeditionChoice,
  type StormExpeditionChoiceKind,
  type StormExpeditionMode,
  type StormExpeditionRiskEventOffer,
} from "@/adventure/data/v2/stormExpedition";
import type {
  StormExpeditionMapNode,
  StormExpeditionMapNodeId,
} from "@/adventure/data/v2/stormExpeditionMap";
import {
  chooseStormExpeditionBoon,
  chooseStormExpeditionCheckpointChoice,
  isStormExpeditionPlanCompatible,
  stormExpeditionRiskDecision,
  stormExpeditionPlannedNodeId,
  type StormExpeditionAutoplayPlan,
} from "./stormExpeditionAutoplayPolicy";
import {
  stormExpeditionChooseRequest,
  stormExpeditionFightRequest,
  stormExpeditionMoveRequest,
  stormExpeditionRiskRequest,
  stormExpeditionStartRequest,
  type StormExpeditionActionRequest,
} from "./stormExpeditionViewModel";

export type StormExpeditionAutoplayActive = {
  mode: StormExpeditionMode;
  currentNodeId: StormExpeditionMapNodeId;
  visitedNodeIds: readonly StormExpeditionMapNodeId[];
  completedNodeIds: readonly StormExpeditionMapNodeId[];
  encounterIndex: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  boons: readonly StormExpeditionBoonId[];
  altarOffers: readonly StormExpeditionBoonId[];
  riskEvent: StormExpeditionRiskEventOffer | null;
};

export type StormExpeditionAutoplayStatus = {
  ok?: boolean;
  error?: string;
  retryAfterSec?: number;
  attemptsLeft?: number;
  failed?: boolean;
  bossClear?: boolean;
  practiceCompleted?: boolean;
  state?: { active: StormExpeditionAutoplayActive | null };
  nodes?: readonly StormExpeditionMapNode[];
  availableNextNodeIds?: readonly StormExpeditionMapNodeId[];
  choices?: Partial<Record<StormExpeditionChoiceKind, readonly StormExpeditionChoice[]>>;
};

export type StormExpeditionAutoplayStep =
  | { kind: "request"; request: StormExpeditionActionRequest; label: string }
  | { kind: "complete" }
  | { kind: "defeated" }
  | { kind: "conflict"; message: string };

export type StormExpeditionAutoplayRunResult =
  | { kind: "complete"; status: StormExpeditionAutoplayStatus }
  | { kind: "defeated"; status: StormExpeditionAutoplayStatus }
  | { kind: "stopped"; status: StormExpeditionAutoplayStatus }
  | { kind: "stale"; status: StormExpeditionAutoplayStatus }
  | { kind: "conflict"; status: StormExpeditionAutoplayStatus; message: string }
  | { kind: "error"; status: StormExpeditionAutoplayStatus; error: unknown };

type StormExpeditionAutoplayRunnerOptions = {
  initialStatus: StormExpeditionAutoplayStatus;
  plan: StormExpeditionAutoplayPlan;
  /** 새 원정을 출발할 때 쓸 심층 단계. 0이면 심층이 아니다. */
  deepStage?: number;
  /** 요청 제한에 걸렸을 때 기다리는 함수. 주면 같은 요청을 다시 보내고, 없으면 오류로 끝낸다. */
  waitForRateLimit?: (retryAfterSec: number) => Promise<void>;
  request: (request: StormExpeditionActionRequest) => Promise<StormExpeditionAutoplayStatus>;
  onStatus: (status: StormExpeditionAutoplayStatus, label: string) => void;
  shouldStop: () => boolean;
};

export function nextStormExpeditionAutoplayStep(
  status: StormExpeditionAutoplayStatus,
  plan: StormExpeditionAutoplayPlan,
  deepStage: number = 0,
): StormExpeditionAutoplayStep {
  if (status.failed) return { kind: "defeated" };
  if (status.bossClear || status.practiceCompleted) return { kind: "complete" };

  const active = status.state?.active ?? null;
  if (!active) {
    const targetNodeId = stormExpeditionPlannedNodeId(plan, "outer");
    return {
      kind: "request",
      label: `${nodeName(status, targetNodeId)} 출발 중`,
      request: stormExpeditionStartRequest(plan.mode, targetNodeId, deepStage),
    };
  }

  if (active.mode !== plan.mode) {
    return {
      kind: "conflict",
      message: "현재 원정 모드와 일괄 진행 계획의 모드가 다릅니다. 현재 원정을 종료한 뒤 다시 시작해 주세요.",
    };
  }

  if (!isStormExpeditionPlanCompatible(plan, active.visitedNodeIds)) {
    return { kind: "conflict", message: "현재 방문 경로와 저장된 일괄 진행 계획이 다릅니다." };
  }

  const currentNode = status.nodes?.find((node) => node.id === active.currentNodeId);
  if (!currentNode) {
    return { kind: "conflict", message: "현재 체크포인트 정보를 찾을 수 없습니다." };
  }

  if (isPendingRiskAtCurrentNode(active)) {
    const riskName = STORM_EXPEDITION_RISK_EVENTS[active.riskEvent!.id]?.name ?? "위험 이벤트";
    const decision = stormExpeditionRiskDecision(plan, active.riskEvent!.id);
    return {
      kind: "request",
      label: decision === "accept"
        ? `${riskName} 수락하는 중`
        : `${riskName} 지나치는 중`,
      request: stormExpeditionRiskRequest(decision, active.currentNodeId, active.encounterIndex),
    };
  }

  const completed = active.completedNodeIds.includes(active.currentNodeId);
  if (!completed) {
    if (currentNode.kind === "battle") {
      const encounterLabel = (currentNode.encounterCount ?? 1) > 1
        ? ` ${active.encounterIndex + 1}전`
        : "";
      return {
        kind: "request",
        label: `${currentNode.name}${encounterLabel} 전투 중`,
        request: stormExpeditionFightRequest(active.currentNodeId, active.encounterIndex),
      };
    }
    const choiceId = automaticChoiceId(currentNode.kind, active, plan);
    if (!choiceId) {
      return {
        kind: "conflict",
        message: currentNode.kind === "altar"
          ? "자동으로 선택할 수 있는 제단 축복이 없습니다."
          : `${currentNode.name}에서 자동 선택을 결정할 수 없습니다.`,
      };
    }
    const catalog = status.choices?.[currentNode.kind] ?? [];
    const choice = catalog.find((candidate) => candidate.id === choiceId);
    if (!choice) {
      return { kind: "conflict", message: `${currentNode.name} 선택 정보가 서버 상태와 다릅니다.` };
    }
    return {
      kind: "request",
      label: `${choice.name} 선택 중`,
      request: stormExpeditionChooseRequest(choiceId, active.currentNodeId, active.encounterIndex),
    };
  }

  const targetNodeId = plannedNextNodeId(active.currentNodeId, currentNode, plan);
  if (!targetNodeId || !(status.availableNextNodeIds ?? []).includes(targetNodeId)) {
    const targetName = targetNodeId ? nodeName(status, targetNodeId) : "다음 체크포인트";
    return { kind: "conflict", message: `계획한 ${targetName}으로 이동할 수 없습니다.` };
  }
  return {
    kind: "request",
    label: `${nodeName(status, targetNodeId)} 이동 중`,
    request: stormExpeditionMoveRequest(targetNodeId, active.currentNodeId, active.encounterIndex),
  };
}

const MAX_RATE_LIMIT_WAITS = 3;

export async function runStormExpeditionAutoplay({
  initialStatus,
  plan,
  deepStage = 0,
  request,
  onStatus,
  shouldStop,
  waitForRateLimit,
}: StormExpeditionAutoplayRunnerOptions): Promise<StormExpeditionAutoplayRunResult> {
  let status = freshStormExpeditionAutoplayStatus(initialStatus);
  let rateLimitWaits = 0;
  while (true) {
    const step = nextStormExpeditionAutoplayStep(status, plan, deepStage);
    if (step.kind === "complete" || step.kind === "defeated") return { kind: step.kind, status };
    if (shouldStop()) return { kind: "stopped", status };
    if (step.kind === "conflict") return { kind: "conflict", status, message: step.message };

    try {
      const response = await request(step.request);
      if (response.error === "rate_limited" && waitForRateLimit && rateLimitWaits < MAX_RATE_LIMIT_WAITS) {
        rateLimitWaits += 1;
        await waitForRateLimit(Math.max(1, Math.ceil(Number(response.retryAfterSec) || 1)));
        continue;
      }
      rateLimitWaits = 0;
      status = response;
      onStatus(status, step.label);
    } catch (error) {
      return { kind: "error", status, error };
    }

    if (status.error === "stale_state") return { kind: "stale", status };
    if (status.ok === false || status.error) {
      return { kind: "error", status, error: new Error(status.error ?? "storm_expedition_request_failed") };
    }
  }
}

/** 계획에서 골랐으면 실전 완주 뒤 남은 입장을 이어서 진행한다. 패배·중단·오류면 그 자리에서 끝난다. */
export async function runStormExpeditionAutoplaySeries({
  onRunStart,
  onRunEnd,
  ...options
}: StormExpeditionAutoplayRunnerOptions & {
  onRunStart: () => void;
  onRunEnd: (kind: "complete" | "defeated", status: StormExpeditionAutoplayStatus) => void;
}): Promise<StormExpeditionAutoplayRunResult> {
  const { plan, shouldStop } = options;
  let initialStatus = options.initialStatus;
  while (true) {
    onRunStart();
    const result = await runStormExpeditionAutoplay({ ...options, initialStatus });
    if (result.kind === "complete" || result.kind === "defeated") onRunEnd(result.kind, result.status);
    const hasNextRun =
      result.kind === "complete" &&
      plan.repeatRemaining === true &&
      plan.mode === "normal" &&
      (result.status.attemptsLeft ?? 0) > 0;
    if (!hasNextRun || shouldStop()) return result;
    initialStatus = result.status;
  }
}

function freshStormExpeditionAutoplayStatus(
  status: StormExpeditionAutoplayStatus,
): StormExpeditionAutoplayStatus {
  if (status.state?.active || (!status.failed && !status.bossClear && !status.practiceCompleted)) {
    return status;
  }
  const freshStatus = { ...status };
  delete freshStatus.failed;
  delete freshStatus.bossClear;
  delete freshStatus.practiceCompleted;
  return freshStatus;
}

function automaticChoiceId(
  kind: StormExpeditionChoiceKind,
  active: StormExpeditionAutoplayActive,
  plan: StormExpeditionAutoplayPlan,
): string | null {
  if (kind === "altar") {
    return chooseStormExpeditionBoon(plan.boonStrategy, active.altarOffers, active.boons);
  }
  return chooseStormExpeditionCheckpointChoice(kind, active);
}

function plannedNextNodeId(
  currentNodeId: StormExpeditionMapNodeId,
  currentNode: StormExpeditionMapNode,
  plan: StormExpeditionAutoplayPlan,
): StormExpeditionMapNodeId | null {
  if (currentNodeId === "supply") return stormExpeditionPlannedNodeId(plan, "middle");
  if (currentNodeId === "altar") return stormExpeditionPlannedNodeId(plan, "guardian");
  return currentNode.nextNodeIds.length === 1 ? currentNode.nextNodeIds[0] : null;
}

function isPendingRiskAtCurrentNode(active: StormExpeditionAutoplayActive): boolean {
  const risk = active.riskEvent;
  if (!risk || risk.status !== "offered") return false;
  if (active.currentNodeId === "supply") return risk.triggerCheckpoint === "supply";
  if (active.currentNodeId === "altar") return risk.triggerCheckpoint === "altar";
  return active.currentNodeId.endsWith("_camp") && risk.triggerCheckpoint === "camp";
}

function nodeName(status: StormExpeditionAutoplayStatus, nodeId: StormExpeditionMapNodeId): string {
  return status.nodes?.find((node) => node.id === nodeId)?.name ?? nodeId;
}
