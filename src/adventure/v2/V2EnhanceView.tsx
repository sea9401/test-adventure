"use client";

// 대장간 — 장비 강화 화면 (docs/v2-equipment-enhance-plan.md PR-3).
// 제작 콘텐츠 삭제(#621) 후 반쯤 죽어 있던 대장간을 강화 허브로 부활.
// 재련은 V2_REFORGE_ENABLED 플래그로 임시 비활성화하고, 강화·기타 조합만 노출한다.
//  · 강화 — 장비 선택 → 돌(붉은/푸른) 선택 → 성공률·비용·미리보기 → 강화.
// 데이터: /api/v2/me/equipment(owned/equipped) + /api/v2/me/inventory(materials).

import { CUT_GEMS, CUT_GEM_GRADES } from "@/adventure/v2/gemCutting";
import { TEMPERING_CATALYST } from "@/adventure/v2/lifeMajorProducts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchGameState } from "./fetchGameState";
import { Hammer } from "@phosphor-icons/react";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { Button } from "@/components/ui/Button";
import { TabBar } from "@/components/ui/TabBar";
import { useGameState } from "@/adventure/v2/GameStateProvider";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { usePagination } from "@/lib/usePagination";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useModalA11y } from "@/lib/useModalA11y";
import {
  effectiveStats,
  equipmentPowerDisplayValue,
  enhanceGoldCostForEquipment,
  isUnique,
  powerWithBonuses,
  V2_EQUIPMENT,
  type V2EquipInstance,
  type V2EquipRoll,
  type V2EquipSlot,
} from "@/adventure/data/v2/v2Equipment";
import {
  canReforge,
  catalogItemStats,
  reforgeGoldCost,
  COMBINE_GOLD_COST,
  REFORGE_COMBINE_COST,
  REFORGE_STONE_MATERIAL_ID,
  REFORGE_STONES,
  V2_REFORGE_ENABLED,
  rollQualityPct,
  type ReforgeStoneId,
} from "@/adventure/data/v2/v2EquipVariance";
import {
  STAMINA_SHARD_COMBINE_COST,
  STAMINA_SHARD_MATERIAL_ID,
} from "@/adventure/data/v2/staminaPotionCrafting";
import {
  ENHANCE_EMBER_MATERIAL_ID,
  TORN_MAP_FRAGMENT_MATERIAL_ID,
  craftedRareMapDepthOptions,
  defaultCraftedRareMapDepth,
  type ScavengedCraftRecipeId,
} from "@/adventure/data/v2/scavengedCrafting";
import {
  ENHANCE_STONE_MATERIAL_ID,
  ENHANCE_STONE_REQUIRED_FROM,
  ENHANCE_UNIQUE_COST_MULT,
  SUPERIOR_ENHANCE_STONE_FROM,
  SUPERIOR_ENHANCE_STONE_MATERIAL_ID,
  SUPERIOR_ENHANCE_STONES,
  enhanceBonusPct,
  enhanceCatalystUsable,
  enhanceChoiceName,
  enhanceChoiceUsable,
  enhanceOutcomeRow,
  enhanceStoneCost,
  isSuperiorEnhanceChoice,
  type EnhanceChoice,
  type V2EnhanceState,
} from "@/adventure/data/v2/v2Enhance";
import {
  canStormRefine,
  isStormRefinementCandidate,
  STORM_REFINEMENT_GOLD_COST,
  STORM_REFINEMENT_HEART_COST,
  STORM_REFINEMENT_ROUTE_MATERIAL_COST,
  stormRefinementPreview,
} from "@/adventure/data/v2/stormEquipmentRefinement";
import {
  STORM_EXPEDITION_ROUTE_MATERIAL_ID,
  STORM_HEART_FRAGMENT_MATERIAL_ID,
} from "@/adventure/data/v2/stormExpeditionRewards";
import {
  enhanceTierOptions,
  filterEnhanceCandidates,
  sortEnhanceCandidates,
  type EnhanceCandidateFilter,
} from "@/adventure/v2/v2EnhanceList";
import { useSystemToast } from "./RewardToastProvider";
import { V2_EQUIPMENT_LIBERATION } from "@/adventure/data/v2/coreLoopConfig";
import {
  EquipmentLiberationPanel,
} from "@/adventure/v2/liberation/EquipmentLiberationPanel";
import { ENCHANT_SCROLL_ITEM_ID } from "@/adventure/data/v2/museunCashItems";
import {
  type CombineRecipeKey,
  type EnhanceStoneCounts,
  SLOT_TABS,
} from "./smithyForgeShared";
import { SmithyCombinePanel } from "./SmithyCombinePanel";
import { SmithyEquipmentPicker } from "./SmithyEquipmentPicker";
import { SmithyReforgePanel } from "./SmithyReforgePanel";
import { SmithyStormRefinePanel } from "./SmithyStormRefinePanel";
import { SmithyEnhancePanel } from "./SmithyEnhancePanel";

// 다른 파일이 이 모듈에서 가져다 쓰던 이름은 그대로 내보낸다.
export {
  enhanceChoiceOptions,
} from "./smithyForgeShared";

/**
 * 고른 강화 방식을 지금 단계에서 쓸 수 있는 것으로 맞춘다. 상급 강화석을 고른 채
 * +12 아래로 내려가면 같은 색 일반 강화석으로 돌아간다.
 */
export function effectiveEnhanceChoice(
  level: number,
  choice: EnhanceChoice,
): EnhanceChoice {
  return isSuperiorEnhanceChoice(choice) && !enhanceChoiceUsable(level, choice)
    ? SUPERIOR_ENHANCE_STONES[choice].base
    : choice;
}

type EnhanceResponse = {
  ok?: boolean;
  error?: string;
  outcome?: "success" | "keep" | "demote" | "destroy";
  enhance?: V2EnhanceState | null;
  stones?: EnhanceStoneCounts;
  catalysts?: number;
  gold?: number;
  stoneCost?: number;
  goldCost?: number;
};

type ReforgeResponse = {
  ok?: boolean;
  error?: string;
  itemId?: string;
  stone?: ReforgeStoneId;
  stoneLeft?: number;
  goldCost?: number;
  gold?: number;
  oldRoll?: V2EquipRoll;
  newRoll?: V2EquipRoll;
  oldQuality?: number | null;
  newQuality?: number | null;
  improved?: boolean;
};

type StormRefineResponse = {
  ok?: boolean;
  error?: string;
  oldPower?: number;
  newPower?: number;
};

type StormRefinementConfirmMaterial = {
  label: string;
  have: number;
  need: number;
};

export function StormRefinementConfirmDialog({
  itemName,
  enhanceLevel,
  currentPower,
  refinedPower,
  goldCost,
  materials,
  busy,
  onConfirm,
  onClose,
}: {
  itemName: string;
  enhanceLevel: number;
  currentPower: number;
  refinedPower: number;
  goldCost: number;
  materials: readonly StormRefinementConfirmMaterial[];
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeIfIdle = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);
  useEscapeKey(closeIfIdle);
  useModalA11y(panelRef);

  return (
    <div
      className="ui-modal-reveal fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) closeIfIdle();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="storm-refinement-confirm-title"
        aria-describedby="storm-refinement-confirm-description"
        className={`${SURFACE_CARD} ui-modal-panel w-full max-w-md p-5 shadow-2xl`}
      >
        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
          폭풍 개량 작업 확인
        </p>
        <h2
          id="storm-refinement-confirm-title"
          className="mt-1 text-lg font-bold"
        >
          {enhanceLevel > 0 ? `+${enhanceLevel} ` : ""}
          {itemName} 장비를 개량할까요?
        </h2>
        <p
          id="storm-refinement-confirm-description"
          className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300"
        >
          고유 효과·옵션·강화·제작 품질은 유지하고, 현재 위력 굴림의 품질을
          같은 부위의 6T 기준으로 옮깁니다. 새 세트 효과는 추가되지 않습니다.
        </p>

        <div className={`${SURFACE_INSET} mt-4 space-y-2 p-3 text-sm`}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-zinc-500 dark:text-zinc-400">위력</span>
            <strong className="tabular-nums text-violet-700 dark:text-violet-300">
              {currentPower.toLocaleString()} → {refinedPower.toLocaleString()}
            </strong>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-zinc-500 dark:text-zinc-400">개량비</span>
            <strong className="tabular-nums text-amber-700 dark:text-amber-300">
              {goldCost.toLocaleString()} G
            </strong>
          </div>
          <div className="border-t border-zinc-200 pt-2 text-xs dark:border-zinc-700">
            {materials.map((material) => (
              <div
                key={material.label}
                className="flex items-center justify-between gap-3 py-0.5"
              >
                <span className="text-zinc-500 dark:text-zinc-400">
                  {material.label}
                </span>
                <span className="font-medium tabular-nums">
                  {material.have.toLocaleString()}/{material.need.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-zinc-950 dark:text-amber-200">
          개량은 한 번만 가능하고 되돌릴 수 없습니다. 개량한 장비는 향후에도
          재련할 수 없으며, 현재 옵션과 품질이 그대로 확정됩니다.
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button size="md" disabled={busy} onClick={onClose}>
            취소
          </Button>
          <Button
            size="md"
            variant="primary"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "개량 중…" : "비용 확인 · 개량 확정"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export type ForgeMode =
  | "enhance"
  | "refine"
  | "liberation"
  | "reforge"
  | "combine";

export function smithyForgeTabs(
  liberationEnabled: boolean,
  reforgeEnabled: boolean = V2_REFORGE_ENABLED,
): { key: ForgeMode; label: string }[] {
  return [
    { key: "enhance", label: "강화" },
    { key: "refine", label: "폭풍 개량" },
    ...(liberationEnabled
      ? [{ key: "liberation" as const, label: "마법부여" }]
      : []),
    ...(reforgeEnabled ? [{ key: "reforge" as const, label: "재련" }] : []),
    { key: "combine", label: "조합" },
  ];
}

export function resolveSmithyForgeMode(
  requested: string | undefined,
  liberationEnabled: boolean,
  reforgeEnabled: boolean = V2_REFORGE_ENABLED,
): ForgeMode {
  if (requested === "liberation") {
    return liberationEnabled ? "liberation" : "enhance";
  }
  if (requested === "reforge") return reforgeEnabled ? "reforge" : "enhance";
  return requested === "refine" ||
    requested === "combine" ||
    requested === "enhance"
    ? requested
    : "enhance";
}

export function V2EnhanceView({
  onBack,
  initialMode,
  initialItemIid,
}: {
  onBack: () => void;
  initialMode?: string;
  initialItemIid?: string;
}) {
  // 강화·재련·조합은 골드 sink — 보유 골드를 헤더에 노출(사용자 요청). 코어루프면 지갑+은행이
  //   결제 가능액(서버 enhance/reforge 가 spendGold 로 둘 다 차감)이라 그 합을 보여준다.
  const {
    coreLoopOn,
    frontierDepth,
    playerCombat,
    setBankedGold: syncCtxBanked,
    refreshGameState,
  } = useGameState();
  const [owned, setOwned] = useState<V2EquipInstance[]>([]);
  const [equipped, setEquipped] = useState<
    Partial<Record<V2EquipSlot, string>>
  >({});
  const [gold, setGold] = useState<number | null>(null);
  const [bankedGold, setBankedGold] = useState(0);
  const [enchantScrolls, setEnchantScrolls] = useState(0);
  const [stones, setStones] = useState<EnhanceStoneCounts>({
    red: 0,
    blue: 0,
    superior_red: 0,
    superior_blue: 0,
  });
  const [catalysts, setCatalysts] = useState(0);
  // 세공 보석(재료 id → 개수) — 마법부여 작업대의 줄 고정에 쓴다.
  const [cutGems, setCutGems] = useState<Record<string, number>>({});
  const [useCatalyst, setUseCatalyst] = useState(false);
  const [reforgeStones, setReforgeStones] = useState({ basic: 0, high: 0 });
  const [staminaShards, setStaminaShards] = useState(0);
  const [scavengedMats, setScavengedMats] = useState({
    enhanceEmbers: 0,
    tornMapFragments: 0,
  });
  const [rareMapCount, setRareMapCount] = useState(0);
  const [combineQuantities, setCombineQuantities] = useState<
    Record<CombineRecipeKey, number>
  >({
    "reforge-stone": 1,
    "stamina-potion": 1,
    "blue-enhance-stone": 1,
    "red-enhance-stone": 1,
    "superior-blue-enhance-stone": 1,
    "superior-red-enhance-stone": 1,
    "rare-map": 1,
  });
  const [combineMessageKey, setCombineMessageKey] = useState<CombineRecipeKey | null>(null);
  const [stormMats, setStormMats] = useState({
    wreckage: 0,
    gale: 0,
    thunder: 0,
    heart: 0,
  });
  const [chosenRareMapDepth, setChosenRareMapDepth] = useState<number | null>(
    null,
  );
  const [tab, setTab] = useState<V2EquipSlot>("weapon");
  const [candidateFilter, setCandidateFilter] = useState<EnhanceCandidateFilter>({
    search: "",
    lock: "all",
    tier: "all",
  });
  const [selectedIid, setSelectedIid] = useState<string | null>(null);
  const [stoneChoice, setStone] = useState<EnhanceChoice>("none");
  const [reforgeStone, setReforgeStone] = useState<ReforgeStoneId>("basic");
  const [feedIid, setFeedIid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{
    kind: "success" | "fail" | "error";
    text: string;
  } | null>(null);
  const [mode, setMode] = useState<ForgeMode>(() =>
    resolveSmithyForgeMode(initialMode, V2_EQUIPMENT_LIBERATION),
  );
  const [stormRefineConfirmOpen, setStormRefineConfirmOpen] = useState(false);
  const { notifySystem } = useSystemToast();
  const rareMapDepthOptions = useMemo(
    () => craftedRareMapDepthOptions(frontierDepth),
    [frontierDepth],
  );
  const recommendedRareMapDepth = useMemo(
    () => defaultCraftedRareMapDepth(frontierDepth, playerCombat?.power),
    [frontierDepth, playerCombat?.power],
  );
  const rareMapDepth =
    chosenRareMapDepth != null &&
    rareMapDepthOptions.includes(chosenRareMapDepth)
      ? chosenRareMapDepth
      : recommendedRareMapDepth;

  useEffect(() => {
    if (!msg) return;
    notifySystem(msg.text, msg.kind === "success" ? "success" : "error");
  }, [msg, notifySystem]);

  const refresh = useCallback(async () => {
    try {
      const [eqRes, invRes, stateRes, rareMapRes] = await Promise.all([
        fetch("/api/v2/me/equipment"),
        fetch("/api/v2/me/inventory"),
        // 골드 표시용 보조 조회 — 거부(네트워크 끊김)돼도 장비/인벤 로드를 깨지 않게 격리.
        fetchGameState().catch(() => null),
        fetch("/api/v2/me/rare-maps"),
      ]);
      // 보유 골드 — 매 작업 후 핸들러가 refresh() 를 부르므로 여기서만 읽으면 자동 갱신.
      if (stateRes?.ok) {
        const j = (await stateRes.json().catch(() => null)) as {
          character?: { gold?: number; bankedGold?: number };
        } | null;
        if (j?.character) {
          setGold(j.character.gold ?? 0);
          setBankedGold(j.character.bankedGold ?? 0);
          syncCtxBanked(j.character.bankedGold ?? 0);
        }
      }
      if (eqRes.ok) {
        const j = (await eqRes.json()) as {
          owned?: V2EquipInstance[];
          equipped?: Partial<Record<V2EquipSlot, string>>;
        };
        setOwned(j.owned ?? []);
        setEquipped(j.equipped ?? {});
      }
      if (invRes.ok) {
        const j = (await invRes.json()) as {
          materials?: Record<string, number>;
        };
        setStones({
          red: j.materials?.[ENHANCE_STONE_MATERIAL_ID.red] ?? 0,
          blue: j.materials?.[ENHANCE_STONE_MATERIAL_ID.blue] ?? 0,
          superior_red:
            j.materials?.[SUPERIOR_ENHANCE_STONE_MATERIAL_ID.superior_red] ?? 0,
          superior_blue:
            j.materials?.[SUPERIOR_ENHANCE_STONE_MATERIAL_ID.superior_blue] ?? 0,
        });
        setCatalysts(j.materials?.[TEMPERING_CATALYST.id] ?? 0);
        setCutGems(
          Object.fromEntries(
            CUT_GEM_GRADES.map((grade) => [
              CUT_GEMS[grade].id,
              j.materials?.[CUT_GEMS[grade].id] ?? 0,
            ]),
          ),
        );
        setReforgeStones({
          basic: j.materials?.[REFORGE_STONE_MATERIAL_ID.basic] ?? 0,
          high: j.materials?.[REFORGE_STONE_MATERIAL_ID.high] ?? 0,
        });
        setStaminaShards(j.materials?.[STAMINA_SHARD_MATERIAL_ID] ?? 0);
        setScavengedMats({
          enhanceEmbers: j.materials?.[ENHANCE_EMBER_MATERIAL_ID] ?? 0,
          tornMapFragments:
            j.materials?.[TORN_MAP_FRAGMENT_MATERIAL_ID] ?? 0,
        });
        setStormMats({
          wreckage:
            j.materials?.[STORM_EXPEDITION_ROUTE_MATERIAL_ID.wreckage] ?? 0,
          gale: j.materials?.[STORM_EXPEDITION_ROUTE_MATERIAL_ID.gale] ?? 0,
          thunder:
            j.materials?.[STORM_EXPEDITION_ROUTE_MATERIAL_ID.thunder] ?? 0,
          heart: j.materials?.[STORM_HEART_FRAGMENT_MATERIAL_ID] ?? 0,
        });
      }
      if (rareMapRes.ok) {
        // 같은 응답에 캐시 아이템 보유량이 있어 마법부여서 수도 여기서 읽는다.
        const j = (await rareMapRes.json()) as {
          rareMaps?: unknown[];
          cashItems?: Record<string, number>;
        };
        setRareMapCount(j.rareMaps?.length ?? 0);
        setEnchantScrolls(j.cashItems?.[ENCHANT_SCROLL_ITEM_ID] ?? 0);
      }
    } catch {
      /* 폴링 아님 — 조용히 */
    }
  }, [syncCtxBanked]);

  useEffect(() => {
    // 비동기 fetch 후 setState — cascading render 아님(인벤토리와 동일 패턴).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const tabInstances = useMemo(
    () =>
      sortEnhanceCandidates(
        owned.filter(
          (o) =>
            V2_EQUIPMENT[o.id]?.slot === tab &&
            (mode !== "refine" ||
              isStormRefinementCandidate(V2_EQUIPMENT[o.id])),
        ),
        equipped[tab] ?? null,
      ),
    [equipped, mode, owned, tab],
  );
  const tierOptions = useMemo(() => enhanceTierOptions(tabInstances), [tabInstances]);
  const lockedCount = useMemo(
    () => tabInstances.filter((o) => o.locked === true).length,
    [tabInstances],
  );
  // 강화↔개량 전환 등으로 고른 티어가 목록에서 사라지면 모든 티어로 본다.
  const activeTier = tierOptions.some((o) => o.tier === candidateFilter.tier)
    ? candidateFilter.tier
    : "all";
  const activeFilter = useMemo<EnhanceCandidateFilter>(
    () => ({ ...candidateFilter, tier: activeTier }),
    [activeTier, candidateFilter],
  );
  const filteredInstances = useMemo(
    () => filterEnhanceCandidates(tabInstances, activeFilter),
    [activeFilter, tabInstances],
  );
  const pager = usePagination(
    filteredInstances,
    8,
    `${tab}:${activeFilter.search}:${activeFilter.lock}:${activeFilter.tier}`,
  );

  const selected = owned.find((o) => o.iid === selectedIid) ?? null;
  const item = selected ? V2_EQUIPMENT[selected.id] : null;
  const level = selected?.enhance?.level ?? 0;
  const stone = effectiveEnhanceChoice(level, stoneChoice);
  // 상급 강화석은 같은 장비를 재료로 넣어 면제받을 수 없다.
  const feedAllowed = stone !== "none" && !isSuperiorEnhanceChoice(stone);
  const uniqueMult = item && isUnique(item) ? ENHANCE_UNIQUE_COST_MULT : 1;
  const basePower =
    selected && item ? effectiveStats(item, selected.roll).power : 0;
  const curPower = equipmentPowerDisplayValue(
    powerWithBonuses(basePower, selected?.enhance, selected?.craftQuality),
  );
  const nextPower = equipmentPowerDisplayValue(
    powerWithBonuses(
      basePower,
      {
        level: level + 1,
        bonusPct: enhanceBonusPct(level + 1),
      },
      selected?.craftQuality,
    ),
  );
  const stoneRequired = level >= ENHANCE_STONE_REQUIRED_FROM;
  const catalystActive =
    useCatalyst && catalysts > 0 && enhanceCatalystUsable(level, stone);
  const outcomeRow = enhanceOutcomeRow(level, stone, { catalyst: catalystActive });
  const successPct = outcomeRow[0];
  const stoneCost = enhanceStoneCost(level) * uniqueMult;
  const goldCost = item
    ? enhanceGoldCostForEquipment(item, basePower, level) * uniqueMult
    : 0;
  // 먹이 후보 — 같은 id·다른 개체·미장착·미잠금.
  const feedCandidates = useMemo(() => {
    if (!selected) return [];
    const equippedIids = new Set(Object.values(equipped));
    return owned.filter(
      (o) =>
        o.id === selected.id &&
        o.iid !== selected.iid &&
        !o.locked &&
        !equippedIids.has(o.iid),
    );
  }, [owned, equipped, selected]);
  const haveStones = stone === "none" ? 0 : stones[stone];
  const feedActive = feedAllowed && !!feedIid;
  const stoneShort = stone !== "none" && !feedActive && haveStones < stoneCost;
  const goldOnlyBlocked = stoneRequired && stone === "none";
  // 결제 가능 골드 — 코어루프면 지갑+은행(서버 spendGold 와 동일 기준), 아니면 지갑만.
  const spendable = coreLoopOn ? (gold ?? 0) + bankedGold : (gold ?? 0);

  const setCombineQuantity = useCallback(
    (key: CombineRecipeKey, nextValue: number, maxQuantity: number) => {
      const normalized = Number.isFinite(nextValue)
        ? Math.max(1, Math.floor(nextValue))
        : 1;
      setCombineQuantities((current) => ({
        ...current,
        [key]: Math.min(normalized, Math.max(1, maxQuantity)),
      }));
    },
    [],
  );

  const doEnhance = useCallback(async () => {
    if (!selected || busy) return;
    const destroyPct = enhanceOutcomeRow(level, stone)[3];
    if (
      destroyPct > 0 &&
      !window.confirm(
        `${item?.name ?? selected.id} (+${level} → +${level + 1}) 강화 시 파괴 확률은 ${destroyPct}%입니다.\n장비가 파괴되면 사라집니다. 강화를 진행할까요?`,
      )
    ) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v2/me/enhance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          iid: selected.iid,
          stone,
          ...(feedActive && feedIid ? { feedIid } : {}),
          ...(catalystActive ? { catalyst: true } : {}),
        }),
      });
      const json = (await res.json()) as EnhanceResponse;
      if (!json.ok) {
        setMsg({
          kind: "error",
          text:
            json.error === "insufficient_stone"
              ? "강화석이 부족합니다"
              : json.error === "insufficient_gold"
                ? "골드가 부족합니다"
                : json.error === "stone_required"
                  ? "+8부터는 강화석이 필요합니다"
                  : json.error === "superior_stone_level"
                    ? `상급 강화석은 +${SUPERIOR_ENHANCE_STONE_FROM + 1} 도전부터 쓸 수 있습니다`
                  : json.error === "insufficient_catalyst"
                    ? "단련 촉매가 부족합니다"
                    : json.error === "catalyst_not_needed"
                      ? "이 단계는 하락하지 않아 단련 촉매를 쓸 수 없습니다"
                      : `실패: ${json.error ?? "unknown"}`,
        });
        return;
      }
      if (json.stones) setStones(json.stones);
      if (typeof json.catalysts === "number") setCatalysts(json.catalysts);
      setFeedIid(null);
      if (json.outcome === "success") {
        setMsg({
          kind: "success",
          text: `강화 성공! +${json.enhance?.level} (위력 +${json.enhance?.bonusPct}%)`,
        });
      } else if (json.outcome === "demote") {
        setMsg({
          kind: "fail",
          text: `강화 실패, 한 단계 하락… +${json.enhance?.level ?? 0}`,
        });
      } else if (json.outcome === "destroy") {
        setMsg({
          kind: "fail",
          text: "장비가 산산조각 났습니다… (파괴)",
        });
        setSelectedIid(null);
      } else {
        setMsg({ kind: "fail", text: "강화 실패. 수치는 유지되고 재료만 소모됐습니다" });
      }
      // 강화는 장착 장비의 위력을 바꾸므로 전역 상태(스탯 합계)도 갱신.
      await Promise.all([refresh(), refreshGameState()]);
    } catch {
      setMsg({ kind: "error", text: "네트워크 오류입니다. 다시 시도해 주세요" });
    } finally {
      setBusy(false);
    }
  }, [selected, item, level, stone, feedIid, feedActive, catalystActive, busy, refresh, refreshGameState]);

  // ── 폭풍 개량 — 특화 유니크의 옵션·강화는 유지하고 위력만 6T 밴드로 확정 이전 ──
  const refineable = !!(
    selected &&
    item &&
    canStormRefine(item, selected)
  );
  const refinePreview =
    selected && item ? stormRefinementPreview(item, selected) : null;
  const refineCurrentPower = refinePreview
    ? equipmentPowerDisplayValue(
        powerWithBonuses(
          refinePreview.currentPower,
          selected?.enhance,
          selected?.craftQuality,
        ),
      )
    : 0;
  const refinedPower = refinePreview
    ? equipmentPowerDisplayValue(
        powerWithBonuses(
          refinePreview.refinedPower,
          selected?.enhance,
          selected?.craftQuality,
        ),
      )
    : 0;
  const stormMaterialShort =
    stormMats.wreckage < STORM_REFINEMENT_ROUTE_MATERIAL_COST ||
    stormMats.gale < STORM_REFINEMENT_ROUTE_MATERIAL_COST ||
    stormMats.thunder < STORM_REFINEMENT_ROUTE_MATERIAL_COST ||
    stormMats.heart < STORM_REFINEMENT_HEART_COST;
  const refineActionDisabled =
    busy ||
    !refineable ||
    stormMaterialShort ||
    spendable < STORM_REFINEMENT_GOLD_COST;

  const doStormRefine = useCallback(async () => {
    if (!selected || !item || busy || !refineable) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v2/me/storm-refine", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ iid: selected.iid }),
      });
      const json = (await res.json()) as StormRefineResponse;
      if (!json.ok) {
        setMsg({
          kind: "error",
          text:
            json.error === "insufficient_material"
              ? "폭풍 개량 재료가 부족합니다"
              : json.error === "insufficient_gold"
                ? "골드가 부족합니다"
                : json.error === "already_refined"
                  ? "이미 폭풍 개량을 마친 장비입니다"
                  : json.error === "not_refineable"
                    ? "폭풍 개량 대상이 아닌 장비입니다"
                    : `실패: ${json.error ?? "unknown"}`,
        });
        return;
      }
      setMsg({
        kind: "success",
        text: `폭풍 개량 완료: 위력 ${refineCurrentPower} → ${refinedPower}`,
      });
      await Promise.all([refresh(), refreshGameState()]);
    } catch {
      setMsg({ kind: "error", text: "네트워크 오류입니다. 다시 시도해 주세요" });
    } finally {
      setStormRefineConfirmOpen(false);
      setBusy(false);
    }
  }, [busy, item, refineCurrentPower, refineable, refinedPower, refresh, refreshGameState, selected]);

  // ── 재련(reforge) — 골드로 옵션 굴림 재시도(항상 적용 = 도박) ──
  const reforgeCost = item ? reforgeGoldCost(item) : 0;
  const reforgeable = !!(selected && item && canReforge(item, selected.roll, selected));
  const reforgeRoll =
    selected && item && reforgeable ? (selected.roll ?? catalogItemStats(item)) : undefined;
  const reforgeStoneShort = reforgeStones[reforgeStone] < 1;
  const curQuality = selected && item ? rollQualityPct(item, reforgeRoll) : null;
  const curRollPower =
    selected && item ? effectiveStats(item, reforgeRoll).power : 0;

  const doReforge = useCallback(async () => {
    if (!selected || !item || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v2/me/reforge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ iid: selected.iid, stone: reforgeStone }),
      });
      const json = (await res.json()) as ReforgeResponse;
      if (!json.ok) {
        setMsg({
          kind: "error",
          text:
            json.error === "insufficient_gold"
              ? "골드가 부족합니다"
              : json.error === "insufficient_stone"
                ? "재련석이 부족합니다"
                : json.error === "not_reforgeable"
                  ? "재련할 수 없는 장비입니다"
                  : `실패: ${json.error ?? "unknown"}`,
        });
        return;
      }
      const oldP = json.oldRoll ? effectiveStats(item, json.oldRoll).power : 0;
      const newP = json.newRoll ? effectiveStats(item, json.newRoll).power : 0;
      const resultLabel = json.improved
        ? "상승"
        : (json.newQuality ?? 0) < (json.oldQuality ?? 0)
          ? "하락"
          : "유지";
      setMsg({
        kind: json.improved ? "success" : "fail",
        text: `재련 ${resultLabel}: 품질 ${json.oldQuality ?? "?"}% → ${json.newQuality ?? "?"}% (위력 ${oldP} → ${newP})`,
      });
      // 재련은 장착 장비의 옵션(위력)을 바꾸므로 전역 상태(스탯 합계)도 갱신.
      await Promise.all([refresh(), refreshGameState()]);
    } catch {
      setMsg({ kind: "error", text: "네트워크 오류입니다. 다시 시도해 주세요" });
    } finally {
      setBusy(false);
    }
  }, [selected, item, busy, refresh, reforgeStone, refreshGameState]);

  // ── 조합(combine) — 일반 재련석 3개 → 상급 재련석 1개(결정론·무료) ──
  const doCombine = useCallback(async (quantity: number) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v2/me/reforge-stone-combine", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quantity }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!json.ok) {
        setMsg({
          kind: "error",
          text:
            json.error === "insufficient_stone"
              ? "재련석이 부족합니다"
              : json.error === "insufficient_gold"
                ? `골드가 부족합니다 (${COMBINE_GOLD_COST.toLocaleString()} G 필요)`
                : `실패: ${json.error ?? "unknown"}`,
        });
        return;
      }
      setMsg({
        kind: "success",
        text: `재련석 ${(REFORGE_COMBINE_COST * quantity).toLocaleString()}개 → 상급 재련석 ${quantity.toLocaleString()}개 (−${(COMBINE_GOLD_COST * quantity).toLocaleString()} G)`,
      });
      await refresh();
    } catch {
      setMsg({ kind: "error", text: "네트워크 오류입니다. 다시 시도해 주세요" });
    } finally {
      setBusy(false);
    }
  }, [busy, refresh]);

  // ── 조합(combine) — 활력의 파편 6개 → 스태미나 회복약 1개 ──
  const doCombineStaminaPotion = useCallback(async (quantity: number) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/v2/me/stamina-potion-combine", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quantity }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!json.ok) {
        setMsg({
          kind: "error",
          text:
            json.error === "insufficient_material"
              ? `활력의 파편이 부족합니다 (${(STAMINA_SHARD_COMBINE_COST * quantity).toLocaleString()}개 필요)`
              : json.error === "insufficient_gold"
                ? `골드가 부족합니다 (${(COMBINE_GOLD_COST * quantity).toLocaleString()} G 필요)`
                : `실패: ${json.error ?? "unknown"}`,
        });
        return;
      }
      setMsg({
        kind: "success",
        text: `활력의 파편 ${(STAMINA_SHARD_COMBINE_COST * quantity).toLocaleString()}개 → 스태미나 회복약 ${quantity.toLocaleString()}개 (−${(COMBINE_GOLD_COST * quantity).toLocaleString()} G)`,
      });
      await Promise.all([refresh(), refreshGameState()]);
    } catch {
      setMsg({ kind: "error", text: "네트워크 오류입니다. 다시 시도해 주세요" });
    } finally {
      setBusy(false);
    }
  }, [busy, refresh, refreshGameState]);

  const doCombineScavenged = useCallback(
    async (
      recipe: ScavengedCraftRecipeId,
      materialLabel: string,
      need: number,
      outputLabel: string,
      quantity: number,
      mapDepth?: number,
    ) => {
      if (busy) return;
      setBusy(true);
      setMsg(null);
      try {
        const res = await fetch("/api/v2/me/scavenged-crafting", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            recipe,
            quantity,
            ...(recipe === "rare_map" ? { depth: mapDepth } : {}),
          }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          error?: string;
          outputName?: string;
          rareMap?: { depth?: number };
        };
        if (!json.ok) {
          setMsg({
            kind: "error",
            text:
              json.error === "insufficient_material"
                ? `${materialLabel}이 부족합니다 (${(need * quantity).toLocaleString()}개 필요)`
                : json.error === "insufficient_gold"
                  ? `골드가 부족합니다 (${(COMBINE_GOLD_COST * quantity).toLocaleString()} G 필요)`
                : json.error === "rare_map_full"
                  ? "희귀 지도 보유 한도(5장)가 가득 찼습니다"
                  : json.error === "invalid_map_depth"
                    ? "지도 단계를 다시 선택해주세요"
                  : `실패: ${json.error ?? "unknown"}`,
          });
          return;
        }
        const craftedLabel =
          recipe === "rare_map" && quantity === 1 && json.outputName
            ? `${json.outputName} (깊이 ${json.rareMap?.depth ?? "?"})`
            : outputLabel
                .replace("1개", `${quantity.toLocaleString()}개`)
                .replace("1장", `${quantity.toLocaleString()}장`);
        setMsg({
          kind: "success",
          text: `${materialLabel} ${(need * quantity).toLocaleString()}개 → ${craftedLabel} (−${(COMBINE_GOLD_COST * quantity).toLocaleString()} G)`,
        });
        await Promise.all([refresh(), refreshGameState()]);
      } catch {
        setMsg({ kind: "error", text: "네트워크 오류입니다. 다시 시도해 주세요" });
      } finally {
        setBusy(false);
      }
    },
    [busy, refresh, refreshGameState],
  );

  const selectedSlotLabel = item
    ? (SLOT_TABS.find((slot) => slot.key === item.slot)?.label ?? item.slot)
    : "";
  const selectedLevelLabel = level > 0 ? `+${level} ` : "";
  const enhanceCostLabel =
    stone === "none"
      ? `${goldCost.toLocaleString()} G`
      : `${feedActive ? "강화석 면제(먹이)" : `${enhanceChoiceName(stone)} ×${stoneCost}`} + ${goldCost.toLocaleString()} G`;
  const enhanceActionDisabled = busy || stoneShort || goldOnlyBlocked;
  const enhanceActionLabel = busy
    ? "강화 중…"
    : goldOnlyBlocked
      ? "+8부터는 강화석 필요"
      : stoneShort
        ? "강화석 부족"
        : `강화 (성공 ${successPct}%)`;
  const reforgeCostLabel = `${reforgeCost.toLocaleString()} G + ${
    REFORGE_STONES[reforgeStone].name
  } 1개${uniqueMult > 1 ? " (유니크 ×2)" : ""}`;
  const reforgeActionDisabled = busy || reforgeStoneShort;
  const reforgeActionLabel = busy
    ? "재련 중…"
    : reforgeStoneShort
      ? `${REFORGE_STONES[reforgeStone].name} 부족`
      : `재련 (${reforgeCost.toLocaleString()} G + 재련석 1)`;
  const mobileAction =
    mode === "enhance" && selected && item
      ? {
          title: `${selectedLevelLabel}${item.name}`,
          subtitle: `위력 ${curPower} → ${nextPower} · ${enhanceCostLabel}`,
          label: enhanceActionLabel,
          disabled: enhanceActionDisabled,
          variant: "warning" as const,
          onClick: () => void doEnhance(),
        }
      : mode === "refine" && selected && item && refinePreview
        ? {
            title: `${selectedLevelLabel}${item.name}`,
            subtitle: `위력 ${refineCurrentPower} → ${refinedPower} · ${STORM_REFINEMENT_GOLD_COST.toLocaleString()} G`,
            label: selected.stormRefined
              ? "개량 완료"
              : !refineable
                ? "이미 6T 기준 위력"
              : stormMaterialShort
                ? "재료 부족"
                : spendable < STORM_REFINEMENT_GOLD_COST
                  ? "골드 부족"
                  : busy
                    ? "개량 중…"
                    : "폭풍 개량",
            disabled: refineActionDisabled,
            variant: "primary" as const,
            onClick: () => setStormRefineConfirmOpen(true),
          }
      : mode === "reforge" && selected && item && reforgeable
        ? {
            title: `${selectedLevelLabel}${item.name}`,
            subtitle: `품질 ${
              curQuality != null ? `${curQuality}%` : "—%"
            } · ${reforgeCostLabel}`,
            label: reforgeActionLabel,
            disabled: reforgeActionDisabled,
            variant: "primary" as const,
            onClick: () => void doReforge(),
          }
        : null;

  return (
    <main
      className={`mx-auto space-y-4 p-6 pb-28 text-zinc-900 dark:text-zinc-100 sm:pb-6 ${
        mode === "liberation" ? "max-w-[820px]" : "max-w-[720px]"
      }`}
    >
      <SubViewHeader
        title={
          <>
            <Hammer size={18} weight="duotone" />
            대장간
          </>
        }
        onBack={onBack}
        right={
          // 강화석/재련석만 — 골드까지 넣으면 우측이 넓어져 가운데 타이틀과 겹쳐(모바일) 아래 줄로 분리.
          <div className="flex items-center gap-3 text-sm tabular-nums">
            {mode === "enhance" ? (
              <>
                <span className="inline-flex items-center gap-1 text-rose-500">
                  <GameIcon name="Circle" size={12} weight="fill" />
                  {stones.red}
                </span>
                <span className="inline-flex items-center gap-1 text-sky-500">
                  <GameIcon name="Circle" size={12} weight="fill" />
                  {stones.blue}
                </span>
              </>
            ) : mode === "refine" ? (
              <span className="inline-flex items-center gap-1 text-violet-500">
                <GameIcon name="Sparkle" size={15} />
                {stormMats.heart}
              </span>
            ) : mode === "reforge" && V2_REFORGE_ENABLED ? (
              <>
                <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                  <GameIcon name="Wrench" size={15} />
                  {reforgeStones.basic}
                </span>
                <span className="inline-flex items-center gap-1 text-indigo-500">
                  <GameIcon name="Sparkle" size={15} />
                  {reforgeStones.high}
                </span>
              </>
            ) : null}
          </div>
        }
      />

      {/* 보유 골드 — 강화/재련/조합 결제 통화. 헤더 우측은 타이틀과 겹쳐서 별도 줄로(모바일 겹침 수정). */}
      {gold != null && (
        <div className="-mt-2 flex items-center justify-end gap-1 text-xs font-medium tabular-nums text-amber-600 dark:text-amber-400">
          <GameIcon name="Coins" size={15} />
          보유 골드 {spendable.toLocaleString()} G
        </div>
      )}

      {/* 작업 모드 — 강화 / 폭풍 개량 / 마법부여 / 재련 / 조합 */}
      <TabBar
        tabs={smithyForgeTabs(V2_EQUIPMENT_LIBERATION)}
        active={mode}
        onChange={(m) => {
          setMode(m);
          setSelectedIid(null);
          setFeedIid(null);
          setMsg(null);
          setCombineMessageKey(null);
          setStormRefineConfirmOpen(false);
        }}
        ariaLabel="대장간 작업"
        size="sm"
        variant="highlight"
      />

      {mode === "liberation" && V2_EQUIPMENT_LIBERATION ? (
        <EquipmentLiberationPanel
          owned={owned}
          equipped={equipped}
          gold={gold ?? 0}
          bankedGold={bankedGold}
          initialItemIid={initialItemIid}
          enchantScrolls={enchantScrolls}
          onEnchantScrollsUpdated={setEnchantScrolls}
          cutGems={cutGems}
          onCutGemsUpdated={setCutGems}
          onItemUpdated={(updated) => {
            setOwned((current) =>
              current.map((instance) =>
                instance.iid === updated.iid ? updated : instance,
              ),
            );
          }}
          onWalletUpdated={(nextGold, nextBankedGold) => {
            setGold(nextGold);
            setBankedGold(nextBankedGold);
            syncCtxBanked(nextBankedGold);
          }}
        />
      ) : null}

      {/* 강화 패널 — 장비 선택 시 */}
      {mode === "enhance" && selected && item && (
        <SmithyEnhancePanel
          selectedSlotLabel={selectedSlotLabel}
          level={level}
          selected={selected}
          item={item}
          setSelectedIid={setSelectedIid}
          setMsg={setMsg}
          setFeedIid={setFeedIid}
          curPower={curPower}
          nextPower={nextPower}
          successPct={successPct}
          basePower={basePower}
          stoneRequired={stoneRequired}
          setStone={setStone}
          stone={stone}
          stones={stones}
          catalysts={catalysts}
          useCatalyst={useCatalyst}
          setUseCatalyst={setUseCatalyst}
          outcomeRow={outcomeRow}
          feedAllowed={feedAllowed}
          feedCandidates={feedCandidates}
          feedIid={feedIid}
          enhanceCostLabel={enhanceCostLabel}
          uniqueMult={uniqueMult}
          doEnhance={doEnhance}
          enhanceActionDisabled={enhanceActionDisabled}
          enhanceActionLabel={enhanceActionLabel}
          msg={msg}
        />
      )}

      {/* 폭풍 개량 — 세트가 없는 특화 유니크를 6T 조합용 단품으로 보존한다. */}
      {mode === "refine" && selected && item && refinePreview && (
        <SmithyStormRefinePanel
          selectedSlotLabel={selectedSlotLabel}
          level={level}
          selected={selected}
          item={item}
          setSelectedIid={setSelectedIid}
          setMsg={setMsg}
          setStormRefineConfirmOpen={setStormRefineConfirmOpen}
          refineCurrentPower={refineCurrentPower}
          refinedPower={refinedPower}
          stormMats={stormMats}
          refineActionDisabled={refineActionDisabled}
          refineable={refineable}
          stormMaterialShort={stormMaterialShort}
          spendable={spendable}
          busy={busy}
          msg={msg}
        />
      )}

      {/* 재련 패널 — 장비 선택 시 */}
      {mode === "reforge" && selected && item && (
        <SmithyReforgePanel
          selectedSlotLabel={selectedSlotLabel}
          level={level}
          selected={selected}
          item={item}
          setSelectedIid={setSelectedIid}
          setMsg={setMsg}
          curRollPower={curRollPower}
          curQuality={curQuality}
          reforgeable={reforgeable}
          setReforgeStone={setReforgeStone}
          reforgeStone={reforgeStone}
          reforgeStones={reforgeStones}
          reforgeCostLabel={reforgeCostLabel}
          doReforge={doReforge}
          reforgeActionDisabled={reforgeActionDisabled}
          reforgeActionLabel={reforgeActionLabel}
          msg={msg}
        />
      )}

      {/* 조합 — 수집형 재료를 포함한 레시피 목록. 카드마다 산출물·조합비·재료 충족(✓/✗) + 조합 버튼. */}
      {mode === "combine" && (
        <SmithyCombinePanel
          reforgeStones={reforgeStones}
          doCombine={doCombine}
          staminaShards={staminaShards}
          doCombineStaminaPotion={doCombineStaminaPotion}
          scavengedMats={scavengedMats}
          doCombineScavenged={doCombineScavenged}
          stones={stones}
          rareMapDepth={rareMapDepth}
          rareMapCount={rareMapCount}
          busy={busy}
          setChosenRareMapDepth={setChosenRareMapDepth}
          rareMapDepthOptions={rareMapDepthOptions}
          recommendedRareMapDepth={recommendedRareMapDepth}
          spendable={spendable}
          combineQuantities={combineQuantities}
          setCombineQuantity={setCombineQuantity}
          setCombineMessageKey={setCombineMessageKey}
          msg={msg}
          combineMessageKey={combineMessageKey}
        />
      )}

      {/* 장비 선택 — 슬롯 탭 + 그리드(착용 우선, 이후 강화 높은 순). 조합 모드는 장비 선택이 불필요해 숨긴다. */}
      {mode !== "combine" && mode !== "liberation" && (
        <SmithyEquipmentPicker
          tab={tab}
          setTab={setTab}
          setCandidateFilter={setCandidateFilter}
          setSelectedIid={setSelectedIid}
          setMsg={setMsg}
          setFeedIid={setFeedIid}
          setStormRefineConfirmOpen={setStormRefineConfirmOpen}
          tabInstances={tabInstances}
          activeFilter={activeFilter}
          tierOptions={tierOptions}
          lockedCount={lockedCount}
          selectedIid={selectedIid}
          pager={pager}
          equipped={equipped}
        />
      )}
      {mobileAction ? (
        <div className="fixed inset-x-0 bottom-[calc(var(--safe-area-bottom)+var(--game-bottom-nav,0px))] z-40 border-t border-zinc-200 bg-white/95 px-3 py-2 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur sm:hidden dark:border-zinc-700 dark:bg-zinc-900/95">
          <div className="mx-auto flex max-w-[720px] items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">
                {mobileAction.title}
              </div>
              <div className="truncate text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                {mobileAction.subtitle}
              </div>
            </div>
            <Button
              onClick={mobileAction.onClick}
              disabled={mobileAction.disabled}
              variant={mobileAction.variant}
              size="sm"
              className="min-w-28 shrink-0"
            >
              {mobileAction.label}
            </Button>
          </div>
        </div>
      ) : null}
      {stormRefineConfirmOpen && selected && item && refinePreview ? (
        <StormRefinementConfirmDialog
          itemName={item.name}
          enhanceLevel={level}
          currentPower={refineCurrentPower}
          refinedPower={refinedPower}
          goldCost={STORM_REFINEMENT_GOLD_COST}
          materials={[
            {
              label: "부유 합금핵",
              have: stormMats.wreckage,
              need: STORM_REFINEMENT_ROUTE_MATERIAL_COST,
            },
            {
              label: "칼바람 정수",
              have: stormMats.gale,
              need: STORM_REFINEMENT_ROUTE_MATERIAL_COST,
            },
            {
              label: "뇌운 결정",
              have: stormMats.thunder,
              need: STORM_REFINEMENT_ROUTE_MATERIAL_COST,
            },
            {
              label: "폭풍 심장 조각",
              have: stormMats.heart,
              need: STORM_REFINEMENT_HEART_COST,
            },
          ]}
          busy={busy}
          onClose={() => setStormRefineConfirmOpen(false)}
          onConfirm={() => void doStormRefine()}
        />
      ) : null}
    </main>
  );
}
