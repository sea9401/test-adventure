"use client";

/* eslint-disable @next/next/no-img-element */

import {
  maxSelectableBossRisk,
  riskBossCoreCount,
  riskHpMultiplier,
  riskJackpotChancePct,
  riskMinimumQualityPct,
  riskStatMultiplier,
} from "@/adventure/data/v2/unexploredBossRisk";
import { useEffect, useMemo, useRef, useState } from "react";
import type { UnexploredPresetIndex } from "@/adventure/data/v2/unexploredState";
import { UnexploredPresetSelector } from "./UnexploredPresetSelector";
import {
  ArrowClockwise,
  CheckCircle,
  Compass,
  Hammer,
  LockKey,
  MapTrifold,
  Trophy,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { confirmGameAction } from "@/components/ui/gameDialog";
import { PageShell } from "@/components/ui/PageShell";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import {
  SURFACE_ACCENT,
  SURFACE_CARD,
  SURFACE_INSET,
} from "@/components/ui/surfaces";
import { useSystemToast } from "@/adventure/v2/RewardToastProvider";
import { UnexploredFinalBossCard } from "@/adventure/v2/unexplored/UnexploredFinalBossCard";
import { SUMMON_SCROLL_MATERIAL_ID } from "@/adventure/data/v2/coopBosses";
import { UNEXPLORED_BOSS_COOP_COIN } from "@/adventure/data/v2/unexploredBossRewards";
import {
  UNEXPLORED_BOSS_CORE_MATERIAL,
  UNEXPLORED_BOSS_EQUIPMENT_CRAFT_RECIPES,
  UNEXPLORED_BOSSES,
  UNEXPLORED_BOSS_IDS,
  UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST,
  UNEXPLORED_SUMMON_STONE_SCROLL_COST,
  UNEXPLORED_SUMMON_STONE_TRACE_COST,
  type UnexploredBossEquipmentCraftRecipe,
  type UnexploredBossId,
} from "@/adventure/data/v2/unexploredBosses";
import {
  UNEXPLORED_FINAL_BOSS,
  UNEXPLORED_FINAL_BOSS_ID,
  UNEXPLORED_FINAL_BOSS_SUMMON_STONE,
  finalBossStoneGoldCost,
  parseUnexploredFinalBoss,
} from "@/adventure/data/v2/unexploredFinalBoss";
import { UNEXPLORED_POOL_BY_ID } from "@/adventure/data/v2/unexploredMonsterPools";
import { UNEXPLORED_ACHIEVEMENTS } from "@/adventure/data/v2/unexploredProgression";
import {
  UNEXPLORED_MAX_DIFFICULTY,
  UNEXPLORED_MIN_DIFFICULTY_CAP,
  UNEXPLORED_NODES,
} from "@/adventure/data/v2/unexploredTree";
import type { V2EquipmentId } from "@/adventure/data/v2/v2Equipment";
import {
  buildUnexploredTreeModel,
  unexploredCanEdit,
  unexploredDifficultyCapNotice,
  unexploredNodeMatchesSearch,
  type UnexploredClientSnapshot,
  type UnexploredTreeNodeModel,
} from "./unexploredTreeModel";
import { unexploredNodeRadius } from "./unexploredTreeGeometry";
import { UnexploredTreeViewport } from "./UnexploredTreeViewport";
import { useGameResourceState } from "./GameResourceContext";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { ItemSearchInput } from "./ItemSearchInput";
import type { SkillSecretsView } from "./skillSecrets/skillSecretViewModel";
import { SecretBranchDetail } from "./unexplored/SecretBranchDetail";
import { SecretBranchLayer } from "./unexplored/SecretBranchLayer";
import { SecretMasteryBar } from "./unexplored/SecretMasteryBar";
import { buildSecretBranchModel, secretBranchMatchesSearch } from "./unexplored/secretBranchModel";
import { useSecretBranch } from "./unexplored/useSecretBranch";

const CRAFTING_LOCKED_TEXT =
  "우두머리의 흔적 노드를 활성화하면 제작할 수 있습니다.";

const DIFFICULTY_CAP_OPTIONS = Array.from(
  { length: UNEXPLORED_MAX_DIFFICULTY - UNEXPLORED_MIN_DIFFICULTY_CAP + 1 },
  (_, index) => UNEXPLORED_MIN_DIFFICULTY_CAP + index,
);

const ERROR_TEXT: Record<string, string> = {
  invalid_preset: "선택할 수 없는 프리셋입니다.",
  preset_locked: "탐사 등급이 모자라 아직 쓸 수 없는 프리셋입니다.",
  preset_changed: "다른 화면에서 프리셋이 변경되었습니다. 새로고침 후 다시 시도해 주세요.",
  level_required: "100레벨 달성 후 탐사망을 변경할 수 있습니다.",
  unknown_node: "존재하지 않는 탐사 노드입니다.",
  already_active: "이미 활성화한 노드입니다.",
  point_limit: "사용할 수 있는 탐사 포인트가 부족합니다.",
  not_adjacent: "활성화한 노드와 연결된 길부터 선택해야 합니다.",
  conversion_conflict: "보상 전환 노드는 하나만 선택할 수 있습니다.",
  not_active: "활성화되지 않은 노드입니다.",
  start_required: "탐사 시작 노드는 반환할 수 없습니다.",
  would_disconnect: "반환하면 활성 경로가 끊어집니다.",
  not_difficulty_node: "난이도를 올리는 노드만 반영 순서를 바꿀 수 있습니다.",
  invalid_difficulty_cap: "고를 수 없는 최대 난이도입니다.",
  insufficient_gold: "노드 반환에 필요한 골드가 부족합니다.",
  boss_node_required: CRAFTING_LOCKED_TEXT,
  insufficient_trace: "소환석 제작에 필요한 흔적이 부족합니다.",
  insufficient_material: "소환석 제작에 필요한 특화 전용 재료가 부족합니다.",
  insufficient_scrolls: "소환석 제작에 필요한 보스 소환서가 부족합니다.",
  insufficient_boss_cores: "장비 제작에 필요한 우두머리 핵이 부족합니다.",
  insufficient_pool_material: "장비 제작에 필요한 연결 특화 전용 재료가 부족합니다.",
  not_craftable: "확정 제작할 수 없는 장비입니다.",
  invalid_request: "장비 제작 요청을 확인해 주세요.",
  request_conflict: "제작 요청 식별자가 충돌했습니다. 다시 시도해 주세요.",
  not_enough_summon_stones: "사용할 소환석이 없습니다.",
  risk_tier_locked: "아직 열리지 않은 위험도입니다.",
  invalid_risk_tier: "위험도 값이 올바르지 않습니다.",
  too_many_active: "같은 우두머리의 활성 세션이 너무 많습니다.",
};

type UnexploredTab = "tree" | "achievements" | "traces" | "forge";

const UNEXPLORED_TABS: ReadonlyArray<{
  id: UnexploredTab;
  label: string;
}> = [
  { id: "tree", label: "탐사망" },
  { id: "achievements", label: "탐사 업적" },
  { id: "traces", label: "흔적 보관함" },
  { id: "forge", label: "우두머리 핵 제작소" },
];

function nodeGlyph(node: UnexploredTreeNodeModel): string {
  if (node.kind === "start") return "🧭";
  if (node.kind === "pool") return "👹";
  if (node.kind === "deep") return node.icon === "boss" ? "♛" : "✦";
  if (node.icon.includes("coin")) return "●";
  if (node.icon.includes("material")) return "◆";
  if (node.icon.includes("equipment")) return "🛡";
  if (node.icon.includes("quality")) return "✧";
  if (node.kind === "medium") return "▲";
  if (node.kind === "enhancer") return "+";
  return "•";
}

function nodeColors(node: UnexploredTreeNodeModel, selected: boolean) {
  // 포인트가 모자란 예상 경로도 활성화 대기와 같은 색으로 이어서 보여 준다.
  if (node.planState === "activate" || node.planState === "route") {
    return { fill: "#7c3aed", stroke: "#c4b5fd", text: "#ffffff" };
  }
  if (node.planState === "refund") {
    return { fill: "#be123c", stroke: "#fda4af", text: "#ffffff" };
  }
  if (selected) return { fill: "#7c3aed", stroke: "#c4b5fd", text: "#ffffff" };
  if (node.state === "active") {
    return { fill: "#d97706", stroke: "#fcd34d", text: "#ffffff" };
  }
  if (node.state === "available") {
    return { fill: "#f5f3ff", stroke: "#8b5cf6", text: "#5b21b6" };
  }
  return { fill: "#e4e4e7", stroke: "#a1a1aa", text: "#71717a" };
}

function isDifficultyCapped(node: UnexploredTreeNodeModel): boolean {
  return node.difficultyApplication !== null &&
    node.difficultyApplication.applied < node.difficultyApplication.total;
}

function formatPct(value: number): string {
  return `${value > 0 ? "+" : ""}${value}%`;
}

/** 배율·확률을 소수 둘째 자리까지, 끝의 0 없이 적는다. */
// 소환석을 만들고 소환하는 대상: 여섯 우두머리와 최종 우두머리(미답의 왕).
type SummonTargetId = UnexploredBossId | typeof UNEXPLORED_FINAL_BOSS_ID;

function summonTarget(id: SummonTargetId): { name: string; summonMaterialId: string } {
  return id === UNEXPLORED_FINAL_BOSS_ID
    ? { name: UNEXPLORED_FINAL_BOSS.name, summonMaterialId: UNEXPLORED_FINAL_BOSS_SUMMON_STONE.id }
    : UNEXPLORED_BOSSES[id];
}

function formatRiskMultiplier(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function V2UnexploredTreeView({
  initialSnapshot = null,
  initialSecretView = null,
  onBack,
  onOpenCoopBosses,
}: {
  initialSnapshot?: UnexploredClientSnapshot | null;
  /** 미리 읽은 룬 저장(시험·미리보기). 스냅샷을 직접 읽을 때는 룬 가지도 함께 읽는다. */
  initialSecretView?: SkillSecretsView | null;
  onBack: () => void;
  onOpenCoopBosses?: () => void;
}) {
  const { notifySystem } = useSystemToast();
  const { applyResourcePatch } = useGameResourceState();
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    initialSnapshot?.selectedNodeIds[0] ?? null,
  );
  const [loading, setLoading] = useState(initialSnapshot === null);
  const [busy, setBusy] = useState(false);
  const mutationPending = useRef(false);
  const [activeTab, setActiveTab] = useState<UnexploredTab>("tree");
  const [nodeSearch, setNodeSearch] = useState("");
  // 룬 가지는 룬 저장에 있어 탐사망 스냅샷과 따로 읽고, 고른 칸도 따로 둔다. 가지는 켜진 프리셋의 것이다.
  const secretPresetIndex = snapshot?.activePresetIndex ?? 0;
  const secretBranch = useSecretBranch({
    initial: initialSecretView,
    fetchOnMount: initialSnapshot === null,
    presetIndex: secretPresetIndex,
  });
  const [secretNodeId, setSecretNodeId] = useState<string | null>(null);
  const secretModel = useMemo(
    () => (secretBranch.view ? buildSecretBranchModel(secretBranch.view.save, secretPresetIndex) : null),
    [secretBranch.view, secretPresetIndex],
  );
  const [bossBusy, setBossBusy] = useState<SummonTargetId | null>(null);
  const [pickedRisk, setPickedRisk] = useState<Partial<Record<UnexploredBossId, number>>>({});
  const [equipmentCraftBusy, setEquipmentCraftBusy] =
    useState<V2EquipmentId | null>(null);
  const pendingCraftRequestIds = useRef<
    Partial<Record<SummonTargetId, string>>
  >({});
  const pendingEquipmentCraftRequestIds = useRef<
    Partial<Record<V2EquipmentId, string>>
  >({});

  useEffect(() => {
    if (initialSnapshot !== null) return;
    let cancelled = false;
    void fetch("/api/v2/unexplored")
      .then(async (response) => {
        const body = (await response.json()) as {
          snapshot?: UnexploredClientSnapshot;
          error?: string;
        };
        if (!response.ok || !body.snapshot) {
          throw new Error(body.error ?? `http ${response.status}`);
        }
        if (!cancelled) {
          setSnapshot(body.snapshot);
          setSelectedNodeId(body.snapshot.selectedNodeIds[0] ?? null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          notifySystem(`✗ 탐사망 조회 실패: ${(error as Error).message}`, "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialSnapshot, notifySystem]);

  const model = useMemo(
    () => (snapshot ? buildUnexploredTreeModel(snapshot, selectedNodeId) : null),
    [selectedNodeId, snapshot],
  );
  async function mutate(
    mutation:
      | { action: "activate_path" | "refund_path"; nodeId: string }
      | { action: "difficulty_order"; nodeId: string; placement: "first" | "last" }
      | { action: "difficulty_cap"; cap: number }
      | { action: "reset" }
      | { action: "switch_preset"; presetIndex: UnexploredPresetIndex },
    nodeCount = 1,
  ) {
    if (!snapshot || mutationPending.current) return;
    mutationPending.current = true;
    setBusy(true);
    try {
      if (mutation.action === "reset") {
        const refundableCount = snapshot.selectedNodeIds.filter((nodeId) => nodeId !== "start").length;
        const resetGoldCost = refundableCount * snapshot.refundGoldCost;
        const confirmed = await confirmGameAction({
          title: `프리셋 ${snapshot.activePresetIndex + 1} 초기화`,
          message: [
            `활성 노드 ${refundableCount.toLocaleString()}개를 반환합니다.`,
            `초기화 비용 ${resetGoldCost.toLocaleString()}G`,
            `현재 보유 골드 ${(snapshot.gold + snapshot.bankedGold).toLocaleString()}G`,
            "",
            "초기화한 노드 구성은 되돌릴 수 없습니다.",
          ].join("\n"),
          confirmLabel: `${resetGoldCost.toLocaleString()}G 사용 · 초기화`,
          tone: "danger",
        });
        if (!confirmed) return;
      }
      const response = await fetch("/api/v2/unexplored", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...mutation, expectedPresetIndex: snapshot.activePresetIndex }),
      });
      const body = (await response.json()) as {
        snapshot?: UnexploredClientSnapshot;
        error?: string;
      };
      if (!response.ok || !body.snapshot) {
        throw new Error(ERROR_TEXT[body.error ?? ""] ?? body.error ?? "변경 실패");
      }
      setSnapshot(body.snapshot);
      if (mutation.action === "switch_preset") {
        setSelectedNodeId(body.snapshot.selectedNodeIds[0] ?? "start");
      }
      applyResourcePatch({
        gold: body.snapshot.gold,
        bankedGold: body.snapshot.bankedGold,
      });
      notifySystem(
        mutation.action === "switch_preset"
          ? `✓ 프리셋 ${body.snapshot.activePresetIndex + 1}로 전환했습니다.`
          : mutation.action === "activate_path"
            ? `✓ 탐사 노드 ${nodeCount.toLocaleString()}개를 활성화했습니다.`
            : mutation.action === "refund_path"
              ? `✓ 탐사 노드 ${nodeCount.toLocaleString()}개를 반환했습니다.`
              : mutation.action === "difficulty_order"
                ? "✓ 난이도 반영 순서를 바꿨습니다."
                : mutation.action === "difficulty_cap"
                  ? `✓ 최대 난이도를 ${body.snapshot.difficultyCap}단으로 바꿨습니다.`
                  : "✓ 탐사망을 초기화했습니다.",
        "success",
      );
    } catch (error) {
      notifySystem(`✗ ${(error as Error).message}`, "error");
    } finally {
      mutationPending.current = false;
      setBusy(false);
    }
  }

  async function resetTree() {
    await mutate({ action: "reset" });
  }

  async function craftSummonStone(bossId: SummonTargetId) {
    if (bossBusy) return;
    const requestId =
      pendingCraftRequestIds.current[bossId] ?? crypto.randomUUID();
    pendingCraftRequestIds.current[bossId] = requestId;
    let serverAnswered = false;
    setBossBusy(bossId);
    try {
      const response = await fetch("/api/v2/unexplored/craft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bossId, requestId }),
      });
      serverAnswered = true;
      const body = (await response.json()) as {
        error?: string;
        gold?: number;
        bankedGold?: number;
        materials?: Record<string, number>;
        traces?: UnexploredClientSnapshot["traces"];
        achievementIds?: UnexploredClientSnapshot["achievementIds"];
        baseGoldCost?: number;
        goldCost?: number;
        liberationDiscountPct?: number;
      };
      if (
        !response.ok ||
        body.gold == null ||
        body.bankedGold == null ||
        !body.materials ||
        !body.traces ||
        !body.achievementIds
      ) {
        throw new Error(ERROR_TEXT[body.error ?? ""] ?? body.error ?? "제작 실패");
      }
      pendingCraftRequestIds.current[bossId] = undefined;
      applyResourcePatch({ gold: body.gold, bankedGold: body.bankedGold });
      setSnapshot((current) =>
        current
          ? {
              ...current,
              gold: body.gold!,
              bankedGold: body.bankedGold!,
              materials: body.materials!,
              traces: body.traces!,
              achievementIds: body.achievementIds!,
              // 미답의 왕 소환석의 골드는 여섯 우두머리 소환석과 달라 이 표시를 바꾸지 않는다.
              summonStoneCraftCost:
                bossId !== UNEXPLORED_FINAL_BOSS_ID &&
                body.baseGoldCost != null &&
                body.goldCost != null &&
                body.liberationDiscountPct != null
                  ? {
                      baseGoldCost: body.baseGoldCost,
                      goldCost: body.goldCost,
                      liberationDiscountPct: body.liberationDiscountPct,
                    }
                  : current.summonStoneCraftCost,
            }
          : current,
      );
      notifySystem(`✓ ${summonTarget(bossId).name} 소환석을 제작했습니다.`, "success");
    } catch (error) {
      // 서버가 명시적으로 거절한 요청은 새 ID로 다시 시도한다. 응답 자체를 받지 못한 경우만
      // 같은 ID를 보존해, 첫 요청이 서버에서 성공했을 가능성을 멱등 영수증으로 확인한다.
      if (serverAnswered) pendingCraftRequestIds.current[bossId] = undefined;
      notifySystem(`✗ ${(error as Error).message}`, "error");
    } finally {
      setBossBusy(null);
    }
  }

  async function summonPersonalBoss(bossId: SummonTargetId, riskTier: number) {
    if (bossBusy) return;
    setBossBusy(bossId);
    try {
      const response = await fetch("/api/v2/unexplored/summon", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(riskTier > 0 ? { bossId, riskTier } : { bossId }),
      });
      const body = (await response.json()) as {
        error?: string;
        sessionId?: string;
        summonStonesLeft?: number;
      };
      if (!response.ok || !body.sessionId || body.summonStonesLeft == null) {
        throw new Error(ERROR_TEXT[body.error ?? ""] ?? body.error ?? "소환 실패");
      }
      const summonMaterialId = summonTarget(bossId).summonMaterialId;
      setSnapshot((current) => {
        if (!current) return current;
        const materials = { ...current.materials };
        if (body.summonStonesLeft! > 0) {
          materials[summonMaterialId] = body.summonStonesLeft!;
        } else {
          delete materials[summonMaterialId];
        }
        return { ...current, materials };
      });
      // 소환 후에도 흔적 보관함에 머문다. 여러 마리 연속 소환 흐름(협동 보스 목록과 같은 동작).
      notifySystem(
        `✓ ${summonTarget(bossId).name}${riskTier > 0 ? `(위험도 ${riskTier})` : ""}을 소환했습니다.`,
        "success",
      );
    } catch (error) {
      notifySystem(`✗ ${(error as Error).message}`, "error");
    } finally {
      setBossBusy(null);
    }
  }

  async function craftBossEquipment(
    recipe: UnexploredBossEquipmentCraftRecipe,
  ) {
    if (equipmentCraftBusy) return;
    setEquipmentCraftBusy(recipe.equipmentId);
    try {
      const confirmed = await confirmGameAction({
        title: `${recipe.equipmentName} 확정 제작`,
        message: [
          `우두머리 핵 ${recipe.bossCoreCost.toLocaleString()}개`,
          ...recipe.materialCosts.map(
            (cost) => `${cost.materialName} ${cost.count.toLocaleString()}개`,
          ),
        ].join("\n"),
        confirmLabel: "확정 제작",
        tone: "warning",
      });
      if (!confirmed) return;

      const requestId =
        pendingEquipmentCraftRequestIds.current[recipe.equipmentId] ??
        crypto.randomUUID();
      pendingEquipmentCraftRequestIds.current[recipe.equipmentId] = requestId;
      let serverAnswered = false;
      try {
        const response = await fetch("/api/v2/unexplored/equipment-craft", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            equipmentId: recipe.equipmentId,
            requestId,
          }),
        });
        serverAnswered = true;
        const body = (await response.json()) as {
          error?: string;
          equipmentId?: V2EquipmentId;
          equipmentIid?: string;
          materials?: Record<string, number>;
        };
        if (
          !response.ok ||
          body.equipmentId !== recipe.equipmentId ||
          !body.equipmentIid ||
          !body.materials
        ) {
          throw new Error(
            ERROR_TEXT[body.error ?? ""] ?? body.error ?? "장비 제작 실패",
          );
        }
        pendingEquipmentCraftRequestIds.current[recipe.equipmentId] = undefined;
        setSnapshot((current) =>
          current ? { ...current, materials: body.materials! } : current
        );
        notifySystem(`✓ ${recipe.equipmentName}을 제작했습니다.`, "success");
      } catch (error) {
        if (serverAnswered) {
          pendingEquipmentCraftRequestIds.current[recipe.equipmentId] = undefined;
        }
        notifySystem(`✗ ${(error as Error).message}`, "error");
      }
    } finally {
      setEquipmentCraftBusy(null);
    }
  }

  if (loading || !snapshot || !model) {
    return (
      <PageShell className="max-w-[1400px] overflow-x-hidden">
        <SubViewHeader title="미개척지 탐사망" onBack={onBack} />
        <div className={`${SURFACE_CARD} p-6 text-center text-sm text-zinc-500`}>
          탐사망을 불러오는 중입니다.
        </div>
      </PageShell>
    );
  }

  const canEdit = unexploredCanEdit(snapshot);
  const selected = model.selected;
  const selectedCapNotice = unexploredDifficultyCapNotice(
    model.selectedDifficultyApplication,
    selected?.state === "active",
    model.difficultyCap,
  );
  const cappedNodeCount = model.nodes.filter(isDifficultyCapped).length;
  const searching = nodeSearch.trim().length > 0;
  const searchMatchIds = new Set(
    model.nodes
      .filter((node) => unexploredNodeMatchesSearch(node, nodeSearch))
      .map((node) => node.id),
  );
  const secretMatchCount = secretModel
    ? secretModel.nodes.filter((node) => secretBranchMatchesSearch(node, nodeSearch)).length
    : 0;
  const completedAchievementIds = new Set(snapshot.achievementIds);
  const spendableGold = snapshot.gold + snapshot.bankedGold;
  const refundGoldCost = snapshot.refundGoldCost * (model.plan?.nodeIds.length ?? 0);
  const canAffordRefund = spendableGold >= refundGoldCost;
  const craftCost = snapshot.summonStoneCraftCost;
  return (
    <PageShell className="max-w-[1400px] overflow-x-hidden" spacing="tight">
      <SubViewHeader
        title="미개척지 탐사망"
        onBack={onBack}
        right={activeTab === "tree" ? (
          <Button
            size="xs"
            variant="secondary"
            disabled={!canEdit || snapshot.spentPoints <= 1 || busy}
            onClick={() => void resetTree()}
          >
            <ArrowClockwise size={15} /> 초기화
          </Button>
        ) : undefined}
      />

      <UnexploredPresetSelector
        snapshot={snapshot}
        busy={busy}
        onSelect={(presetIndex) => void mutate({ action: "switch_preset", presetIndex })}
      />

      <section className={`${SURFACE_ACCENT} grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4`}>
        <div>
          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">탐사 포인트</p>
          <p className="text-lg font-bold">{snapshot.spentPoints} / {snapshot.earnedPoints}</p>
        </div>
        {snapshot.nextPointCost > 0 ? (
          <div>
            <p className="text-xs font-medium text-amber-800 dark:text-amber-200">탐사 경험치</p>
            <p className="text-lg font-bold">
              {snapshot.explorationXp.toLocaleString()} / {snapshot.nextPointCost.toLocaleString()}
            </p>
          </div>
        ) : (
          // 탐사 포인트 30개를 채운 뒤에는 같은 경험치가 탐사 등급으로 쌓인다.
          <div>
            <p className="text-xs font-medium text-amber-800 dark:text-amber-200">탐사 등급</p>
            <p className="text-lg font-bold">{snapshot.explorationGrade.toLocaleString()}등급</p>
            <p className="text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
              다음 등급까지 {snapshot.gradeXp.toLocaleString()} / {snapshot.gradeXpCost.toLocaleString()}
            </p>
            <p className="text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
              탐사 포인트 +1: {snapshot.nextGradePointGrade.toLocaleString()}등급
            </p>
          </div>
        )}
        <div>
          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">현재 사냥터</p>
          <p className="text-lg font-bold">난이도 {snapshot.difficulty}</p>
        </div>
        <div>
          <label
            htmlFor="unexplored-difficulty-cap"
            className="text-xs font-medium text-amber-800 dark:text-amber-200"
          >
            최대 난이도
          </label>
          <select
            id="unexplored-difficulty-cap"
            aria-describedby="unexplored-difficulty-cap-hint"
            value={snapshot.difficultyCap}
            disabled={busy || !canEdit}
            onChange={(event) => void mutate({
              action: "difficulty_cap",
              cap: Number(event.target.value),
            })}
            className="mt-0.5 block min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            {DIFFICULTY_CAP_OPTIONS.map((cap) => (
              <option key={cap} value={cap}>{cap}단</option>
            ))}
          </select>
          <p
            id="unexplored-difficulty-cap-hint"
            className="mt-1 text-xs text-zinc-600 dark:text-zinc-300"
          >
            이 단수를 넘긴 난이도 노드는 경로만 연결합니다.
          </p>
        </div>
      </section>

      {!snapshot.eligible && (
        <div className={`${SURFACE_CARD} flex items-center gap-3 p-4 text-sm`}>
          <LockKey size={22} className="shrink-0 text-zinc-500" />
          <span>
            {canEdit
              ? "미개척지 사냥은 100레벨부터 다시 할 수 있습니다. 탐사망과 프리셋은 지금도 바꿀 수 있습니다."
              : "100레벨 달성 후 다시 입장할 수 있습니다. 기존 탐사 진행도는 유지됩니다."}
          </span>
        </div>
      )}

      <div
        role="tablist"
        aria-label="개척 노드 콘텐츠"
        className={`${SURFACE_CARD} grid grid-cols-2 gap-1 p-1 sm:grid-cols-4`}
      >
        {UNEXPLORED_TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              id={`unexplored-tab-${tab.id}`}
              role="tab"
              aria-selected={selected}
              aria-controls={`unexplored-panel-${tab.id}`}
              className={`min-h-11 rounded-lg px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                selected
                  ? "bg-primary text-on-primary"
                  : "bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id="unexplored-panel-achievements"
        role="tabpanel"
        aria-labelledby="unexplored-tab-achievements"
        aria-label="탐사 업적"
        hidden={activeTab !== "achievements"}
      >
      <section className={`${SURFACE_CARD} space-y-3 p-4`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy size={22} className="text-amber-500" />
            <div>
              <h2 className="font-bold">탐사 업적</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                업적마다 탐사 포인트를 1개 획득합니다.
              </p>
            </div>
          </div>
          <strong className="shrink-0 text-sm text-amber-700 dark:text-amber-300">
            {snapshot.achievementIds.length} / {UNEXPLORED_ACHIEVEMENTS.length} 완료
          </strong>
        </div>
        <ul aria-label="탐사 업적" className="grid gap-2 md:grid-cols-2">
          {UNEXPLORED_ACHIEVEMENTS.map((achievement) => {
            const completed = completedAchievementIds.has(achievement.id);
            return (
              <li
                key={achievement.id}
                aria-label={`${achievement.name} ${completed ? "완료" : "미완료"}`}
                className={`${SURFACE_INSET} flex items-start gap-3 p-3`}
              >
                {completed ? (
                  <CheckCircle
                    size={21}
                    weight="fill"
                    className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  />
                ) : (
                  <LockKey
                    size={21}
                    className="mt-0.5 shrink-0 text-zinc-400 dark:text-zinc-500"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                    <h3 className="text-sm font-bold">{achievement.name}</h3>
                    <span
                      className={
                        completed
                          ? "text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                          : "text-xs font-semibold text-zinc-500 dark:text-zinc-400"
                      }
                    >
                      {completed ? "완료" : "미완료"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-zinc-600 dark:text-zinc-300">
                    {achievement.description}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    탐사 포인트 +1
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      </div>

      <div
        id="unexplored-panel-tree"
        role="tabpanel"
        aria-labelledby="unexplored-tab-tree"
        aria-label="탐사망"
        hidden={activeTab !== "tree"}
        className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <section className={`${SURFACE_CARD} min-w-0 space-y-2 p-2 sm:p-3`}>
          <div className="space-y-1">
            <ItemSearchInput
              value={nodeSearch}
              onChange={setNodeSearch}
              label="탐사 노드 검색"
              placeholder="노드 효과 검색 (예: 골드, 특화 재료)"
            />
            {searching && (
              <p
                role="status"
                className="px-1 text-xs font-medium text-zinc-600 dark:text-zinc-300"
              >
                {searchMatchIds.size + secretMatchCount > 0
                  ? `검색 결과 ${searchMatchIds.size + secretMatchCount}개`
                  : "일치하는 노드가 없습니다."}
              </p>
            )}
            {secretModel && <SecretMasteryBar progress={secretModel.progress} />}
            {secretBranch.loadError && (
              <LoadErrorBanner message={secretBranch.loadError} onRetry={secretBranch.reload} />
            )}
          </div>
          <UnexploredTreeViewport ariaLabel={`미개척지 ${UNEXPLORED_NODES.length}노드 탐사망`}>
              {model.edges.map((edge) => {
                const stroke = edge.state === "active"
                  ? "#f59e0b"
                  : edge.state === "refund"
                    ? "#e11d48"
                  : edge.state === "preview"
                    ? "#8b5cf6"
                    : "#d4d4d8";
                return (
                  <path
                    key={`${edge.left}-${edge.right}`}
                    data-unexplored-edge={`${edge.left}|${edge.right}`}
                    data-unexplored-edge-state={edge.state}
                    d={edge.path}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={edge.state === "inactive" ? 3 : 7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })}
              {model.nodes.map((node) => {
                const isSelected = node.id === selectedNodeId && secretNodeId === null;
                const colors = nodeColors(node, isSelected);
                const radius = unexploredNodeRadius(node);
                const capped = isDifficultyCapped(node);
                const searchMatch = searchMatchIds.has(node.id);
                return (
                  <g
                    key={node.id}
                    data-unexplored-node={node.id}
                    data-unexplored-plan={node.planState ?? undefined}
                    data-unexplored-capped={capped || undefined}
                    data-unexplored-search={
                      searching ? (searchMatch ? "match" : "dim") : undefined
                    }
                    opacity={searching && !searchMatch ? 0.3 : undefined}
                    role="button"
                    tabIndex={0}
                    aria-label={`노드 선택: ${node.name}${
                      node.planState === "activate"
                        ? " · 활성화 대기"
                        : node.planState === "refund"
                          ? " · 반환 대기"
                          : node.planState === "route"
                            ? " · 예상 경로"
                            : ""
                    }${capped ? ` · ${model.difficultyCap}단 초과로 보상 덜 반영` : ""}${
                      searchMatch ? " · 검색 일치" : ""
                    }`}
                    onClick={() => { setSelectedNodeId(node.id); setSecretNodeId(null); }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        setSelectedNodeId(node.id);
                        setSecretNodeId(null);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {searchMatch && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={radius + 11}
                        fill="none"
                        stroke="#06b6d4"
                        strokeWidth={7}
                      />
                    )}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius}
                      fill={colors.fill}
                      stroke={colors.stroke}
                      strokeWidth={isSelected ? 8 : 5}
                      strokeDasharray={capped ? "8 6" : undefined}
                    />
                    <text
                      x={node.x}
                      y={node.y + 7}
                      textAnchor="middle"
                      fontSize={node.kind === "small" ? 20 : 25}
                      fontWeight="700"
                      fill={colors.text}
                    >
                      {nodeGlyph(node)}
                    </text>
                    {node.kind !== "small" && node.kind !== "enhancer" && (
                      <text
                        x={node.x}
                        y={node.y + radius + 24}
                        textAnchor="middle"
                        fontSize="19"
                        fontWeight="700"
                        className="fill-zinc-700 dark:fill-zinc-200"
                      >
                        {node.name}
                      </text>
                    )}
                  </g>
                );
              })}
              {secretModel && (
                <SecretBranchLayer model={secretModel} selectedId={secretNodeId} onSelect={setSecretNodeId} search={nodeSearch} />
              )}
          </UnexploredTreeViewport>
        </section>

        <aside className="min-w-0 space-y-3 lg:sticky lg:top-4 lg:self-start">
          {secretNodeId && <SecretBranchDetail controller={secretBranch} nodeId={secretNodeId} />}
          <section hidden={secretNodeId !== null} className={`${SURFACE_CARD} p-4`}>
            <div className="mb-3 flex items-center gap-2">
              <MapTrifold size={22} className="text-violet-500" />
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {selected?.categoryLabel ?? "노드 상세"}
                </p>
                <h2 className="font-bold">{selected?.name ?? "노드를 선택하세요"}</h2>
              </div>
            </div>
            {selected ? (
              <>
                <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-300">
                  {selected.description}
                </p>
                {model.selectedPoolRewards && (
                  <section
                    aria-label={`${model.selectedPoolRewards.poolName} 획득 가능 아이템`}
                    className={`${SURFACE_INSET} mt-3 space-y-2 p-3`}
                  >
                    <div>
                      <h3 className="text-sm font-bold">획득 가능 아이템</h3>
                      <p className="mt-1 text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                        대상 몬스터 · {model.selectedPoolRewards.monsterNames.join(" · ")}
                      </p>
                    </div>
                    <ul className="space-y-2">
                      {model.selectedPoolRewards.items.map((item) => (
                        <li key={item.id} className={`${SURFACE_CARD} px-3 py-2`}>
                          <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            {item.kind === "material" ? "전용 재료" : "전용 장비"}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                            <strong className="text-sm">{item.name}</strong>
                            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                              {item.rateText}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {model.routePointPreview && (
                  <div className={`${SURFACE_INSET} mt-3 p-3 text-sm`}>
                    <p className="font-medium">
                      최단 경로 · 탐사 포인트 {model.routePointPreview.required.toLocaleString()}개 필요
                    </p>
                    <p className={model.routePointPreview.shortfall > 0
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-zinc-600 dark:text-zinc-300"}>
                      사용 가능 {model.routePointPreview.available.toLocaleString()}개
                      {model.routePointPreview.shortfall > 0 &&
                        ` · ${model.routePointPreview.shortfall.toLocaleString()}개 부족`}
                    </p>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      목표 노드 포함 · 이미 활성화한 노드 제외
                    </p>
                  </div>
                )}
                <div className={`${SURFACE_INSET} mt-3 p-3 text-sm`}>
                  <p className="font-medium">난이도</p>
                  <p>
                    {model.currentDifficulty}
                    {model.previewKind !== null && (
                      <>
                        {" → "}
                        <strong className="text-violet-600 dark:text-violet-300">{model.previewDifficulty}</strong>
                        {model.previewDifficulty !== model.currentDifficulty &&
                          ` (${model.previewDifficulty > model.currentDifficulty ? "+" : ""}${
                            model.previewDifficulty - model.currentDifficulty
                          })`}
                      </>
                    )}
                  </p>
                  {model.routeDifficultyNodes.length > 0 && (
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                      경로에서 난이도를 올리는 노드:{" "}
                      {model.routeDifficultyNodes
                        .map((node) => `${node.name} +${node.applied}`)
                        .join(" · ")}
                    </p>
                  )}
                  {selectedCapNotice ? (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                      {selectedCapNotice}
                    </p>
                  ) : selected.effects.some((effect) =>
                    effect.kind === "difficulty_reward" ||
                    (effect.kind === "deep" && effect.effect === "contract"),
                  ) && (
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                      난이도는 먼저 찍은 노드부터 {model.difficultyCap}단까지 반영됩니다. {model.difficultyCap}단을 넘겨 찍은 노드는 경로만 연결하고 보상은 적용되지 않습니다.
                    </p>
                  )}
                  {model.selectedDifficultyOrder && (
                    <Button
                      className="mt-2"
                      fullWidth
                      size="sm"
                      loading={busy}
                      disabled={!canEdit}
                      onClick={() => void mutate({
                        action: "difficulty_order",
                        nodeId: selected.id,
                        placement: model.selectedDifficultyOrder!,
                      })}
                    >
                      {model.selectedDifficultyOrder === "first" ? "먼저 반영" : "후순위로 미루기"}
                    </Button>
                  )}
                </div>
                <div className="mt-3">
                  {model.plan?.action === "activate" &&
                    model.plan.error === null && (
                    <Button
                      fullWidth
                      variant="primary"
                      loading={busy}
                      disabled={!canEdit}
                      onClick={() => void mutate(
                        { action: "activate_path", nodeId: selected.id },
                        model.plan!.nodeIds.length,
                      )}
                    >
                      탐사 포인트 {model.plan.nodeIds.length.toLocaleString()} 사용 ·{" "}
                      {model.plan.nodeIds.length.toLocaleString()}개 활성화
                    </Button>
                  )}
                  {model.plan?.action === "refund" &&
                    model.plan.error === null && (
                      <div className="space-y-2">
                        {!canAffordRefund && (
                          <p className="text-xs leading-5 text-rose-700 dark:text-rose-300">
                            {ERROR_TEXT.insufficient_gold}
                          </p>
                        )}
                        <Button
                          fullWidth
                          variant="danger"
                          loading={busy}
                          disabled={!canEdit || !canAffordRefund}
                          onClick={() => void mutate(
                            { action: "refund_path", nodeId: selected.id },
                            model.plan!.nodeIds.length,
                          )}
                        >
                          {refundGoldCost.toLocaleString()}G로{" "}
                          {model.plan.nodeIds.length.toLocaleString()}개 반환
                        </Button>
                      </div>
                    )}
                  {model.plan?.error && (
                    <div className="space-y-2">
                      <p className="text-xs leading-5 text-amber-700 dark:text-amber-300">
                        {ERROR_TEXT[model.plan.error] ??
                          `현재 상태에서는 ${
                            model.plan.action === "activate" ? "활성화" : "반환"
                          }할 수 없습니다.`}
                      </p>
                      <Button fullWidth disabled>
                        <LockKey size={16} />{" "}
                        {model.plan.action === "activate" ? "활성화" : "반환"} 불가
                      </Button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-zinc-500">지도에서 노드를 선택하면 효과를 비교할 수 있습니다.</p>
            )}
          </section>

          <section className={`${SURFACE_CARD} p-4`}>
            <div className="mb-2 flex items-center gap-2 font-bold">
              <Compass size={20} className="text-amber-500" /> 활성 특화 풀
            </div>
            {model.poolSummary.length > 0 ? (
              <ul className="space-y-2 text-sm">
                {model.poolSummary.slice(0, 3).map((pool) => (
                  <li key={pool.poolId} className={`${SURFACE_INSET} space-y-1 px-3 py-2`}>
                    <div className="flex justify-between gap-2">
                      <span>{pool.name}</span><strong>{pool.share}%</strong>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300">
                      {pool.materialName} · 재료 {pool.materialRateText}
                    </p>
                    {pool.weaponName && pool.weaponRateText ? (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        {pool.weaponName} · 무기 {pool.weaponRateText}
                      </p>
                    ) : (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">무기 없음</p>
                    )}
                  </li>
                ))}
                <li className={`${SURFACE_INSET} flex justify-between gap-2 px-3 py-2`}>
                  <span>기본 몬스터</span><strong>{model.baseShare}%</strong>
                </li>
                {model.weaponPoolNames.length > 0 ? (
                  <li className="px-1 text-xs leading-5 text-zinc-600 dark:text-zinc-300">
                    무기는 {model.weaponPoolNames.join("·")}에서 나옵니다.
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">기본 몬스터 풀 100%</p>
            )}
          </section>

          <section className={`${SURFACE_CARD} p-4 text-sm`}>
            <h3 className="mb-2 font-bold">현재 보상 보정</h3>
            {cappedNodeCount > 0 && (
              <p className="mb-2 text-xs text-amber-700 dark:text-amber-300">
                {model.difficultyCap}단을 넘겨 보상이 덜 반영된 난이도 노드 {cappedNodeCount}개 (점선 테두리)
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <span>골드</span><strong className="text-right">{formatPct(snapshot.rewardSummary.gold)}</strong>
              <span>공통·기본 재료</span><strong className="text-right">{formatPct(snapshot.rewardSummary.baseMaterial)}</strong>
              <span>장비</span><strong className="text-right">{formatPct(snapshot.rewardSummary.equipment)}</strong>
              <span>특화 전용 재료</span><strong className="text-right">{formatPct(snapshot.rewardSummary.specialMaterial)}</strong>
              <span>희귀 보상</span><strong className="text-right">{formatPct(snapshot.rewardSummary.rare)}</strong>
              {snapshot.rewardSummary.basePoolRewardPct !== 0 && (
                <>
                  <span>기본 몬스터 보상</span><strong className="text-right">{formatPct(snapshot.rewardSummary.basePoolRewardPct)}</strong>
                </>
              )}
            </div>
            <details className="mt-3 text-xs leading-5 text-zinc-600 dark:text-zinc-300">
              <summary className="cursor-pointer font-medium">재료 구분과 적용 대상</summary>
              <div className="mt-2 space-y-2">
                <p>
                  공통·기본 재료: 공통 사냥 재료와 미개척지 기본 몬스터의 일반 재료입니다.
                  강화석·활력의 파편·강화의 불씨·찢어진 지도 조각과 성해 갑각·혜성 깃털 등이 포함됩니다.
                </p>
                <p>
                  특화 전용 재료: 철갑 군단의 강화 철편, 마력 방벽체의 방벽 결정처럼
                  특화 몬스터 무리에서 얻는 재료입니다. 무리별 재료 탐색 노드는 설명에 표시된 재료에만 적용됩니다.
                </p>
                <p>
                  희귀 재료: 성해의 핵·빛바랜 별침·적색거성의 제의구·압축 공허낭·죽은 별의 눈입니다.
                  희귀 재료·아이템 추가 획득 효과는 이 재료들과 유니크 장비·개척자 희귀 무기에 적용됩니다.
                  특화 전용 재료와 활력의 파편·찢어진 지도 조각에는 적용되지 않습니다.
                </p>
                <p>
                  희귀 보상 보정은 위 희귀 재료의 기본 드롭률과 일반 사냥 유니크 장비의 기대 획득량에 적용됩니다.
                  개척자 희귀 무기·특화 전용 장비·SP 열매의 독립 드롭률은 바뀌지 않습니다.
                  희귀 제작 노드는 기본 드롭률 대신 획득 후 추가 1개를 판정합니다.
                </p>
                <p>
                  이 구분은 개척 노드 기준입니다. 장비 해방의 희귀 재료 드롭 효과는
                  강화석·활력의 파편·강화의 불씨·찢어진 지도 조각에도 적용됩니다.
                </p>
              </div>
            </details>
          </section>
        </aside>
      </div>

      <div
        id="unexplored-panel-traces"
        role="tabpanel"
        aria-labelledby="unexplored-tab-traces"
        aria-label="흔적 보관함"
        hidden={activeTab !== "traces"}
      >
      <section className={`${SURFACE_CARD} space-y-3 p-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <Hammer size={22} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <h2 className="font-bold">흔적 보관함</h2>
              <p className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                우두머리의 흔적 노드를 활성화한 뒤 모든 특화
                몬스터를 처치하면 획득합니다. 제작한 소환석은 노드나 레벨
                상태와 관계없이 사용할 수 있습니다. 흔적은
                군마다 {snapshot.traceCap.toLocaleString()}개까지 보관합니다.
              </p>
            </div>
          </div>
          <div className={`${SURFACE_INSET} min-w-0 px-3 py-2 text-right`}>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              보유 골드
            </p>
            <p className="break-all font-mono text-sm font-bold text-amber-700 dark:text-amber-300">
              {spendableGold.toLocaleString()}G
            </p>
          </div>
        </div>
        {onOpenCoopBosses && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              소환한 보스는 협동 보스 목록에서 토벌합니다.
            </p>
            <Button size="sm" onClick={onOpenCoopBosses}>
              협동 보스 목록
            </Button>
          </div>
        )}
        <div className="grid gap-3 xl:grid-cols-3">
          {UNEXPLORED_BOSS_IDS.map((bossId) => {
            const boss = UNEXPLORED_BOSSES[bossId];
            const [poolAId, poolBId] = boss.pools;
            const poolA = UNEXPLORED_POOL_BY_ID[poolAId];
            const poolB = UNEXPLORED_POOL_BY_ID[poolBId];
            const traceA = snapshot.traces[poolAId] ?? 0;
            const traceB = snapshot.traces[poolBId] ?? 0;
            const materialA = snapshot.materials[poolA.materialId] ?? 0;
            const materialB = snapshot.materials[poolB.materialId] ?? 0;
            const scrolls = snapshot.materials[SUMMON_SCROLL_MATERIAL_ID] ?? 0;
            const summonStones = snapshot.materials[boss.summonMaterialId] ?? 0;
            const hasRecipe =
              traceA >= UNEXPLORED_SUMMON_STONE_TRACE_COST &&
              traceB >= UNEXPLORED_SUMMON_STONE_TRACE_COST &&
              materialA >= UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST &&
              materialB >= UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST &&
              scrolls >= UNEXPLORED_SUMMON_STONE_SCROLL_COST &&
              spendableGold >= craftCost.goldCost;
            const craftingUnlocked = snapshot.effects?.traceEnabled === true;
            // 위험도 — 이 보스를 처치한 위험도 다음 단계까지 고를 수 있다.
            const bestRisk = snapshot.bossRisk?.[bossId] ?? 0;
            const maxRisk = maxSelectableBossRisk({
              defeated: snapshot.achievementIds.includes(`defeat_${bossId}`),
              best: bestRisk,
            });
            const riskTier = Math.min(pickedRisk[bossId] ?? 0, maxRisk);
            return (
              <article key={bossId} className={`${SURFACE_INSET} space-y-3 p-3`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">{boss.name} 소환석</h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      보유 {summonStones.toLocaleString()}개 · 나만 전투
                    </p>
                  </div>
                  <img
                    src={boss.monster.image}
                    alt={boss.name}
                    className="h-12 w-12 rounded-md border border-zinc-200 object-cover dark:border-zinc-700"
                  />
                </div>
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-xs">
                  <dt>{poolA.name} 흔적</dt>
                  <dd className="text-right font-mono">{traceA.toLocaleString()} / {UNEXPLORED_SUMMON_STONE_TRACE_COST}</dd>
                  <dt>{poolB.name} 흔적</dt>
                  <dd className="text-right font-mono">{traceB.toLocaleString()} / {UNEXPLORED_SUMMON_STONE_TRACE_COST}</dd>
                  <dt>{poolA.materialName}</dt>
                  <dd className="text-right font-mono">{materialA.toLocaleString()} / {UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST}</dd>
                  <dt>{poolB.materialName}</dt>
                  <dd className="text-right font-mono">{materialB.toLocaleString()} / {UNEXPLORED_SUMMON_STONE_POOL_MATERIAL_COST}</dd>
                  <dt>보스 소환서</dt>
                  <dd className="text-right font-mono">{scrolls.toLocaleString()} / {UNEXPLORED_SUMMON_STONE_SCROLL_COST}</dd>
                  <dt>골드</dt>
                  <dd className="text-right font-mono">
                    {craftCost.goldCost.toLocaleString()}G
                  </dd>
                </dl>
                <div className={`${SURFACE_CARD} space-y-1 p-3 text-xs`}>
                  <p className="font-semibold">토벌 보상 기준 · 기여 등급 없음</p>
                  <p>우두머리 핵 1개 확정 · 연결 특화 재료 1개 확정 (각 50%)</p>
                  <p>협동 주화 {UNEXPLORED_BOSS_COOP_COIN}개 확정</p>
                  <p>장비 확률: {boss.uniqueDrops.map((drop) => `${drop.chancePct}%`).join(" · ")} · 각 장비 독립 판정</p>
                  <ul className="space-y-0.5 text-zinc-600 dark:text-zinc-300">
                    {boss.uniqueDrops.map((drop) => (
                      <li key={drop.equipmentId}>{drop.equipmentName} {drop.chancePct}%</li>
                    ))}
                  </ul>
                </div>
                {maxRisk > 0 && (
                  <div className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`${boss.name} 위험도`}
                        value={riskTier}
                        disabled={bossBusy !== null}
                        onChange={(event) => {
                          const picked = Number(event.target.value);
                          setPickedRisk((current) => ({ ...current, [bossId]: picked }));
                        }}
                        className="min-h-10 rounded-md border border-zinc-300 bg-white px-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        {Array.from({ length: maxRisk + 1 }, (_, tier) => (
                          <option key={tier} value={tier}>위험도 {tier}</option>
                        ))}
                      </select>
                      <span>최고 처치 위험도 {bestRisk}</span>
                    </div>
                    {riskTier > 0 && (
                      <>
                        <p>체력 {formatRiskMultiplier(riskHpMultiplier(riskTier))}배 · 공격·방어 {formatRiskMultiplier(riskStatMultiplier(riskTier))}배</p>
                        <p>
                          우두머리 핵 {riskBossCoreCount(riskTier)}개 · 고유 장비 품질 {riskMinimumQualityPct(riskTier)}% 이상 · 가장 드문 고유{" "}
                          {formatRiskMultiplier(riskJackpotChancePct(riskTier))}%
                        </p>
                      </>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="xs"
                    variant="warning"
                    loading={bossBusy === bossId}
                    disabled={
                      bossBusy !== null || (craftingUnlocked && !hasRecipe)
                    }
                    aria-disabled={!craftingUnlocked || !hasRecipe || undefined}
                    className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-amber-600 dark:aria-disabled:hover:bg-amber-600"
                    aria-label={`${boss.name} 소환석 제작`}
                    onClick={() => {
                      if (!craftingUnlocked) {
                        notifySystem(`✗ ${CRAFTING_LOCKED_TEXT}`, "error");
                        return;
                      }
                      void craftSummonStone(bossId);
                    }}
                  >
                    제작
                  </Button>
                  <Button
                    size="xs"
                    variant="danger"
                    loading={bossBusy === bossId}
                    disabled={bossBusy !== null || summonStones < 1}
                    aria-label={`${boss.name} 소환`}
                    onClick={() => void summonPersonalBoss(bossId, riskTier)}
                  >
                    소환
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
        <UnexploredFinalBossCard
          defeatedCount={UNEXPLORED_BOSS_IDS.filter((id) => snapshot.achievementIds.includes(`defeat_${id}`)).length}
          finalBoss={parseUnexploredFinalBoss(snapshot.finalBoss)}
          stones={snapshot.materials[UNEXPLORED_FINAL_BOSS_SUMMON_STONE.id] ?? 0}
          bossCores={snapshot.materials[UNEXPLORED_BOSS_CORE_MATERIAL.id] ?? 0}
          spendableGold={spendableGold}
          goldCost={finalBossStoneGoldCost(craftCost.liberationDiscountPct)}
          busy={bossBusy === UNEXPLORED_FINAL_BOSS_ID}
          disabled={bossBusy !== null}
          onCraft={() => void craftSummonStone(UNEXPLORED_FINAL_BOSS_ID)}
          onSummon={(riskTier) => void summonPersonalBoss(UNEXPLORED_FINAL_BOSS_ID, riskTier)}
        />
      </section>
      </div>

      <div
        id="unexplored-panel-forge"
        role="tabpanel"
        aria-labelledby="unexplored-tab-forge"
        aria-label="우두머리 핵 제작소"
        hidden={activeTab !== "forge"}
      >
      <section className={`${SURFACE_CARD} space-y-3 p-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <Hammer size={22} className="mt-0.5 shrink-0 text-violet-600" />
            <div>
              <h2 className="font-bold">우두머리 핵 제작소</h2>
              <p className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                일반 고유 장비는 핵과 연결 특화 전용 재료로 확정 제작할 수 있습니다.
                초희귀 고유는 개인 보스 토벌에서만 획득할 수 있습니다.
              </p>
            </div>
          </div>
          <strong className="shrink-0 text-sm text-violet-700 dark:text-violet-300">
            보유 우두머리 핵 {(snapshot.materials[
              UNEXPLORED_BOSS_CORE_MATERIAL.id
            ] ?? 0).toLocaleString()}개
          </strong>
        </div>
        <div className="grid gap-3 xl:grid-cols-3">
          {UNEXPLORED_BOSS_IDS.map((bossId) => {
            const boss = UNEXPLORED_BOSSES[bossId];
            const recipes = UNEXPLORED_BOSS_EQUIPMENT_CRAFT_RECIPES.filter(
              (recipe) => recipe.bossId === bossId,
            );
            const dropOnly = boss.uniqueDrops.find(
              (drop) => drop.chancePct === 0.5,
            );
            return (
              <article
                key={bossId}
                aria-label={`${boss.name} 장비 제작`}
                className={`${SURFACE_INSET} space-y-3 p-3`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">{boss.name}</h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      일반 고유 2종 확정 제작
                    </p>
                  </div>
                  <img
                    src={boss.monster.image}
                    alt=""
                    className="h-10 w-10 rounded-md border border-zinc-200 object-cover dark:border-zinc-700"
                  />
                </div>
                {recipes.map((recipe) => {
                  const coreCount = snapshot.materials[
                    UNEXPLORED_BOSS_CORE_MATERIAL.id
                  ] ?? 0;
                  const craftable =
                    coreCount >= recipe.bossCoreCost &&
                    recipe.materialCosts.every(
                      (cost) =>
                        (snapshot.materials[cost.materialId] ?? 0) >= cost.count,
                    );
                  return (
                    <div
                      key={recipe.equipmentId}
                      className={`${SURFACE_CARD} space-y-2 p-3`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold">
                            {recipe.equipmentName}
                          </h4>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {recipe.chancePct}% 일반 고유
                          </p>
                        </div>
                        <Button
                          size="xs"
                          variant="warning"
                          loading={equipmentCraftBusy === recipe.equipmentId}
                          disabled={equipmentCraftBusy !== null || !craftable}
                          aria-label={`${recipe.equipmentName} 확정 제작`}
                          onClick={() => void craftBossEquipment(recipe)}
                        >
                          확정 제작
                        </Button>
                      </div>
                      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-xs">
                        <dt>우두머리 핵</dt>
                        <dd className="text-right font-mono">
                          {coreCount.toLocaleString()} / {recipe.bossCoreCost.toLocaleString()}
                        </dd>
                        {recipe.materialCosts.map((cost) => (
                          <div key={cost.materialId} className="contents">
                            <dt>{cost.materialName}</dt>
                            <dd className="text-right font-mono">
                              {(snapshot.materials[cost.materialId] ?? 0).toLocaleString()} / {cost.count.toLocaleString()}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })}
                {dropOnly ? (
                  <div className={`${SURFACE_CARD} p-3`}>
                    <h4 className="text-sm font-bold">{dropOnly.equipmentName}</h4>
                    <p className="mt-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                      0.5% · 토벌 드롭 전용
                    </p>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>
      </div>
    </PageShell>
  );
}
