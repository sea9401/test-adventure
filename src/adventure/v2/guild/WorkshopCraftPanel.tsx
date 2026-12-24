import { Fragment, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { SpinnerGap, Star, X } from "@phosphor-icons/react";
import {
  SURFACE_ACCENT,
  SURFACE_CARD,
  SURFACE_INSET,
} from "@/components/ui/surfaces";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useModalA11y } from "@/lib/useModalA11y";
import {
  GUILD_WORKSHOP_MATERIALS,
  GUILD_WORKSHOP_MATERIAL_IDS,
  GUILD_WORKSHOP_MATERIAL_DROP_PCT,
  GUILD_WORKSHOP_MATERIAL_SOURCES,
  GUILD_WORKSHOP_MATERIAL_SUBSTITUTE,
} from "@/adventure/data/v2/guildWorkshopMaterials";
import {
  MONSTER_CRAFT_MATERIAL_DROP_RULES,
  MONSTER_CRAFT_MATERIALS,
} from "@/adventure/data/v2/monsterCraftMaterials";
import {
  COOP_BOSS_MATERIAL,
  COOP_BOSS_MATERIAL_ID,
} from "@/adventure/data/v2/coopRewards";
import type {
  GuildWorkshopRecipeId,
} from "@/adventure/data/v2/guildWorkshop";
import {
  GUILD_WORKSHOP_MASTERWORK_PLUS2_CHANCE_PCT,
  GUILD_WORKSHOP_NORMAL_QUALITY_CAP_PCT,
  guildWorkshopMaterialName,
} from "@/adventure/data/v2/guildWorkshop";
import {
  BLACKSMITH_STRUCTURE_DESCRIPTIONS,
  blacksmithOptionFocusDescription,
  type BlacksmithOptionFocusId,
  type BlacksmithStructureId,
} from "@/adventure/data/v2/blacksmithSpecialization";
import {
  CRAFTED_EQUIP_TAG_SET_IDS,
  V2_EQUIPMENT,
  V2_EQUIP_TAG_SETS,
  V2_SLOT_LABEL,
  type V2Equipment,
  type V2EquipmentId,
  type V2EquipSlot,
} from "@/adventure/data/v2/v2Equipment";
import {
  CraftOnlyBadge,
  CraftQualityBadge,
  MasterworkBadge,
  V2ItemCard,
  anchorOf,
  type ItemCardAnchor,
} from "../V2ItemCard";
import {
  craftQualityFromLevel,
  craftResultHeadline,
  craftResultMasterworkSummary,
  craftResultMessage,
  craftResultTone,
  masterworkButtonText,
  workshopEquipmentCodexStatus,
  workshopEquipmentDisplayTier,
  workshopEquipmentTierLabel,
  weeklyRecipeHints,
  type CraftResultView,
  type WeeklyState,
  type WorkshopEquipmentCodexLoadStatus,
  type WorkshopEquipmentCodexStatus,
  type WorkshopRecipeView,
  type WorkshopState,
} from "./guildWorkshopPanelModel";
import { ItemSearchInput } from "../ItemSearchInput";
import { matchesEquipmentSearch, matchesItemSearch } from "../itemSearch";
import { WorkshopInspectionPanel } from "./WorkshopInspectionPanel";
import { workshopMaterialSource } from "./workshopMaterialSources";
import {
  useWorkshopCraftAction,
  WORKSHOP_REPEAT_CRAFT_OPTIONS,
  type CraftServerSync,
  type WorkshopCraftControl,
} from "./useWorkshopCraftAction";
import { loadSkipInspection, storeSkipInspection } from "./workshopInspectionPreference";

type WorkshopTierFilter = "all" | 1 | 2 | 3 | 4 | 5 | 6;

export function matchesWorkshopTierFilter(
  recipe: Pick<WorkshopRecipeView, "tier">,
  filter: WorkshopTierFilter,
): boolean {
  return filter === "all" || workshopEquipmentDisplayTier(recipe.tier) === filter;
}

function recipeHasCraftAction(recipe: WorkshopRecipeView): boolean {
  return Boolean(
    recipe.canCraft ||
      recipe.materialSubstitution?.canCraft ||
      recipe.masterwork?.canCraft ||
      recipe.masterwork?.materialSubstitution?.canCraft,
  );
}

// 제작(craft) 모드 패널 — GuildWorkshopPanel 의 제작 클러스터(결과 카드 + 필터/참고 +
// 레시피 목록 + craft mutation)를 분리(2026-07, dismantle/growth 와 같은 분해 레시피).
// 서버 응답의 워크숍 상태 반영(자원/재료/숙련도/레시피 재계산)은 부모 소유 상태라
// onServerSync(성공/실패 공용)로 위임하고, 여기는 fetch·결과 표시·목록만 담당한다.

const CRAFTED_TAG_SET_ID_SET: ReadonlySet<string> = new Set(
  CRAFTED_EQUIP_TAG_SET_IDS,
);

type MaterialSubstitutionView = NonNullable<
  WorkshopRecipeView["materialSubstitution"]
>;

function WorkshopMaterialCostText({
  materialCost,
  materials,
  fallbackText,
}: {
  materialCost?: Partial<Record<string, number>>;
  materials: Record<string, number>;
  fallbackText: string;
}) {
  const entries = Object.entries(materialCost ?? {}).flatMap(([id, amount]) => {
    const required = Math.max(0, Math.floor(Number(amount) || 0));
    return required > 0 ? [{ id, required }] : [];
  });
  if (entries.length === 0) return fallbackText;
  const shortages = entries.filter(({ id, required }) => {
    const owned = Math.max(0, Math.floor(Number(materials[id]) || 0));
    return owned < required;
  });

  return (
    <>
      {entries.map(({ id, required }, index) => {
        const owned = Math.max(0, Math.floor(Number(materials[id]) || 0));
        const shortage = owned < required;
        return (
          <Fragment key={id}>
            {index > 0 ? " · " : null}
            <span
              className={
                shortage
                  ? "font-semibold text-rose-700 dark:text-rose-300"
                  : undefined
              }
            >
              {guildWorkshopMaterialName(id)} {required.toLocaleString()}
              {shortage
                ? ` (필요 ${required.toLocaleString()} · 보유 ${owned.toLocaleString()} · 부족)`
                : null}
            </span>
          </Fragment>
        );
      })}
      {shortages.length > 0 ? (
        <div className={`${SURFACE_INSET} mt-1.5 space-y-1 p-2`}>
          <div className="font-semibold text-zinc-700 dark:text-zinc-200">
            부족 재료 입수처
          </div>
          {shortages.map(({ id }) => {
            const materialName = guildWorkshopMaterialName(id);
            const source = workshopMaterialSource(id);
            return (
              <div
                key={id}
                className="flex flex-wrap items-center justify-between gap-1 text-zinc-600 dark:text-zinc-300"
              >
                <span>
                  <strong>{materialName}</strong> · {source.label}
                </span>
                <Link
                  href={source.href}
                  aria-label={`${materialName} 입수처로 이동`}
                  className="font-semibold text-sky-700 underline underline-offset-2 dark:text-sky-300"
                >
                  이동
                </Link>
              </div>
            );
          })}
        </div>
      ) : null}
    </>
  );
}

function MaterialSubstitutionOption({
  substitution,
  busy,
  crafting,
  onCraft,
}: {
  substitution: MaterialSubstitutionView;
  busy: boolean;
  crafting: boolean;
  onCraft: () => void;
}) {
  return (
    <div
      className={`${SURFACE_ACCENT} mt-2 px-2 py-1.5 text-amber-950 dark:text-amber-100`}
    >
      <div className="space-y-0.5">
        {substitution.replacements.map((replacement) => (
          <div key={replacement.requiredMaterialId}>
            {replacement.requiredMaterialName} 부족분 {replacement.count}개 →{" "}
            <strong>{replacement.substituteMaterialName} {replacement.count}개</strong>
          </div>
        ))}
      </div>
      <div className="mt-1 text-[10px] text-amber-800 dark:text-amber-300">
        1:1 대체 · 추가 {substitution.extraGoldCost.toLocaleString()} G · 총{" "}
        {substitution.totalGoldCost.toLocaleString()} G
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!substitution.canCraft || busy || crafting}
          onClick={onCraft}
          className="inline-flex h-7 items-center justify-center rounded border border-amber-700 bg-amber-700 px-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-zinc-200 disabled:text-zinc-500 dark:border-amber-500 dark:bg-amber-600 dark:text-zinc-950 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
        >
          {busy ? (
            <SpinnerGap size={14} className="animate-spin" aria-hidden />
          ) : !substitution.goldOk ? (
            "골드 부족"
          ) : substitution.canCraft ? (
            "상위 재료로 대체 제작"
          ) : (
            "제작 조건 부족"
          )}
        </button>
        <Link
          href="/plaza/market"
          className="font-medium text-amber-800 underline underline-offset-2 hover:text-amber-950 dark:text-amber-300 dark:hover:text-amber-100"
        >
          거래소에서 재료 찾기
        </Link>
      </div>
    </div>
  );
}

const EQUIPMENT_CODEX_STATUS_VIEW: Record<
  WorkshopEquipmentCodexStatus,
  { label: string; className: string }
> = {
  registered: {
    label: "도감 등록",
    className:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  unregistered: {
    label: "도감 미등록",
    className:
      "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
  },
  loading: {
    label: "도감 확인 중",
    className:
      "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  },
  error: {
    label: "도감 확인 실패",
    className:
      "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  },
};

export {
  workshopCraftRequestBody,
  type CraftServerSync,
} from "./useWorkshopCraftAction";

/** 제작품 이름이나 그 장비가 속한 세트 이름으로 제작식을 찾는다(건의 #914). */
export function matchesWorkshopRecipeSearch(
  recipe: Pick<WorkshopRecipeView, "equipmentId" | "itemName">,
  search: string,
): boolean {
  return (
    matchesItemSearch(recipe.itemName, search) ||
    matchesEquipmentSearch(recipe.equipmentId as V2EquipmentId, search)
  );
}

export function matchesWorkshopCodexFilter(
  equipmentId: string,
  registeredEquipmentIds: ReadonlySet<string>,
  equipmentCodexStatus: WorkshopEquipmentCodexLoadStatus,
  unregisteredOnly: boolean,
): boolean {
  if (!unregisteredOnly || equipmentCodexStatus !== "ready") return true;
  return !registeredEquipmentIds.has(equipmentId);
}

export function WorkshopCraftPanel({
  state,
  weekly,
  recommendedRecipeId,
  registeredEquipmentIds,
  equipmentCodexStatus,
  loading,
  onMessage,
  onServerSync,
  onAfterCraft,
  onFavoriteRecipeIdsChange,
  outpostId,
  endpoint = "/api/v2/guild/workshop",
}: {
  state: WorkshopState | null;
  /** 주간 제작 의뢰 — 레시피 행의 의뢰 힌트 배지용. */
  weekly: WeeklyState | null;
  /** 추천 행동의 레시피 id — 목록 상단 고정 + "추천" 배지. */
  recommendedRecipeId: string | null;
  /** 현재 캐릭터의 장비 도감 등록 ID — 제작 결과물 등록 여부 배지용. */
  registeredEquipmentIds: ReadonlySet<string>;
  equipmentCodexStatus: WorkshopEquipmentCodexLoadStatus;
  loading: boolean;
  /** 전 모드 공용 메시지 배너(부모 소유) — 제작 실패 문구 표시. */
  onMessage: (text: string | null) => void;
  /** 제작 응답의 워크숍 상태 반영(자원/재료/숙련도/레시피 재계산) — 부모 setState 위임. */
  onServerSync: (sync: CraftServerSync) => void;
  /** 제작 성공 후속 재조회(주간 의뢰·일일 납품·기여도) — 부모 로더 위임. */
  onAfterCraft: () => void;
  /** 계정에 저장된 즐겨찾기를 부모 워크숍 상태에 즉시 반영. */
  onFavoriteRecipeIdsChange: (recipeIds: GuildWorkshopRecipeId[]) => void;
  outpostId?: string;
  endpoint?: string;
}) {
  const [previewCard, setPreviewCard] = useState<{
    item: V2Equipment;
    anchor: ItemCardAnchor;
  } | null>(null);
  const [recipeSlotFilter, setRecipeSlotFilter] = useState<"all" | V2EquipSlot>(
    "all",
  );
  const [recipeScopeFilter, setRecipeScopeFilter] = useState<
    "all" | "craftable" | "favorite"
  >("all");
  const [recipeTierFilter, setRecipeTierFilter] =
    useState<WorkshopTierFilter | null>(null);
  const [repeatCount, setRepeatCount] = useState<number>(1);
  const [expandedRecipeIds, setExpandedRecipeIds] = useState<
    ReadonlySet<GuildWorkshopRecipeId>
  >(() => new Set());
  const [unregisteredCodexOnly, setUnregisteredCodexOnly] = useState(false);
  const [recipeSearch, setRecipeSearch] = useState("");
  const [recipeSort, setRecipeSort] = useState<"level" | "tier" | "chance">(
    "level",
  );
  const [favoriteBusyId, setFavoriteBusyId] =
    useState<GuildWorkshopRecipeId | null>(null);
  const [skipInspection, setSkipInspection] = useState(loadSkipInspection);
  const [craftControls, setCraftControls] = useState<
    Partial<Record<GuildWorkshopRecipeId, WorkshopCraftControl>>
  >({});

  const materials = useMemo(() => state?.materials ?? {}, [state?.materials]);
  const pendingInspection = state?.blacksmithProgression?.pendingInspection;
  const favoriteSet = useMemo(
    () => new Set(state?.favoriteRecipeIds ?? []),
    [state?.favoriteRecipeIds],
  );
  const {
    craftedRecipes,
    trainingRecipes,
    totalCraftedRecipes,
    totalTrainingRecipes,
    availableCraftedTiers,
    craftedTierCounts,
    activeRecipeTier,
  } = useMemo(() => {
    const allRecipes = state?.recipes ?? [];
    const matchesSharedFilter = (recipe: WorkshopRecipeView) => {
      if (!matchesWorkshopRecipeSearch(recipe, recipeSearch)) return false;
      if (recipeSlotFilter !== "all" && recipe.slot !== recipeSlotFilter) {
        return false;
      }
      if (
        recipeScopeFilter === "craftable" &&
        !recipe.canCraft &&
        !recipe.materialSubstitution?.canCraft &&
        !recipe.masterwork?.canCraft &&
        !recipe.masterwork?.materialSubstitution?.canCraft
      ) {
        return false;
      }
      if (recipeScopeFilter === "favorite" && !favoriteSet.has(recipe.id)) {
        return false;
      }
      if (
        !matchesWorkshopCodexFilter(
          recipe.equipmentId,
          registeredEquipmentIds,
          equipmentCodexStatus,
          unregisteredCodexOnly,
        )
      ) {
        return false;
      }
      return true;
    };
    const sortRecipes = (recipes: WorkshopRecipeView[]) =>
      recipes.sort((a, b) => {
        if (recommendedRecipeId) {
          const ar = a.id === recommendedRecipeId ? 1 : 0;
          const br = b.id === recommendedRecipeId ? 1 : 0;
          if (ar !== br) return br - ar;
        }
        const af = favoriteSet.has(a.id) ? 1 : 0;
        const bf = favoriteSet.has(b.id) ? 1 : 0;
        if (af !== bf) return bf - af;
        if (recipeSort === "tier") {
          return b.tier - a.tier || a.requiredArtisanLevel - b.requiredArtisanLevel;
        }
        if (recipeSort === "chance") {
          return (
            b.qualityChancePct - a.qualityChancePct ||
            a.requiredArtisanLevel - b.requiredArtisanLevel
          );
        }
        return (
          a.requiredArtisanLevel - b.requiredArtisanLevel ||
          a.tier - b.tier ||
          a.itemName.localeCompare(b.itemName, "ko")
        );
      });
    const allCraftedRecipes = allRecipes.filter(
      (recipe) => recipe.craftOnly || recipe.baseEquipment,
    );
    const allTrainingRecipes = allRecipes.filter(
      (recipe) => !recipe.craftOnly && !recipe.baseEquipment,
    );
    const availableCraftedTiers = Array.from(
      new Set(
        allCraftedRecipes.map((recipe) =>
          workshopEquipmentDisplayTier(recipe.tier),
        ),
      ),
    ).sort((a, b) => a - b);
    const craftedTierCounts = new Map<number, number>();
    for (const recipe of allCraftedRecipes) {
      const tier = workshopEquipmentDisplayTier(recipe.tier);
      craftedTierCounts.set(tier, (craftedTierCounts.get(tier) ?? 0) + 1);
    }
    const recommendedTier = recommendedRecipeId
      ? allCraftedRecipes.find((recipe) => recipe.id === recommendedRecipeId)
      : undefined;
    const highestCraftableTier = allCraftedRecipes.reduce<number | null>(
      (highest, recipe) =>
        recipeHasCraftAction(recipe)
          ? Math.max(highest ?? 0, workshopEquipmentDisplayTier(recipe.tier))
          : highest,
      null,
    );
    const highestUnlockedTier = allCraftedRecipes.reduce<number | null>(
      (highest, recipe) =>
        recipe.levelOk && recipe.smithyLevelOk
          ? Math.max(highest ?? 0, workshopEquipmentDisplayTier(recipe.tier))
          : highest,
      null,
    );
    const defaultTier: WorkshopTierFilter = recommendedTier
      ? workshopEquipmentDisplayTier(recommendedTier.tier)
      : ((highestCraftableTier ??
          highestUnlockedTier ??
          availableCraftedTiers.at(-1)) as WorkshopTierFilter | undefined) ??
        "all";
    const activeRecipeTier = recipeTierFilter ?? defaultTier;
    return {
      craftedRecipes: sortRecipes(
        allCraftedRecipes
          .filter(matchesSharedFilter)
          .filter((recipe) =>
            matchesWorkshopTierFilter(recipe, activeRecipeTier),
          ),
      ),
      trainingRecipes: sortRecipes(
        allTrainingRecipes.filter(matchesSharedFilter),
      ),
      totalCraftedRecipes: allCraftedRecipes.length,
      totalTrainingRecipes: allTrainingRecipes.length,
      availableCraftedTiers,
      craftedTierCounts,
      activeRecipeTier,
    };
  }, [
    recipeScopeFilter,
    recipeSearch,
    recipeSlotFilter,
    recipeSort,
    recipeTierFilter,
    unregisteredCodexOnly,
    equipmentCodexStatus,
    favoriteSet,
    registeredEquipmentIds,
    state?.recipes,
    recommendedRecipeId,
  ]);
  const craftedTagSets = V2_EQUIP_TAG_SETS.filter((set) =>
    CRAFTED_TAG_SET_ID_SET.has(set.id),
  );

  function toggleRecipeDetails(recipeId: GuildWorkshopRecipeId) {
    setExpandedRecipeIds((current) => {
      const next = new Set(current);
      if (next.has(recipeId)) next.delete(recipeId);
      else next.add(recipeId);
      return next;
    });
  }

  function craftControl(recipeId: GuildWorkshopRecipeId): WorkshopCraftControl {
    return (
      craftControls[recipeId] ?? {
        useCatalyst: false,
      }
    );
  }

  const {
    craftingId,
    craftResult,
    craftProgress,
    closeCraftResult,
    stopCraft,
    craft,
  } =
    useWorkshopCraftAction({
      state,
      endpoint,
      outpostId,
      onMessage,
      onServerSync,
      onAfterCraft,
      controlFor: craftControl,
    });

  function updateCraftControl(
    recipeId: GuildWorkshopRecipeId,
    patch: Partial<WorkshopCraftControl>,
  ) {
    setCraftControls((current) => ({
      ...current,
      [recipeId]: { ...craftControl(recipeId), ...patch },
    }));
  }

  async function toggleFavorite(recipeId: GuildWorkshopRecipeId) {
    setFavoriteBusyId(recipeId);
    onMessage(null);
    try {
      const response = await fetch("/api/v2/guild/workshop/favorite", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipeId }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        favoriteRecipeIds?: unknown;
      } | null;
      if (!response.ok || json?.ok !== true) {
        throw new Error("favorite_failed");
      }
      onFavoriteRecipeIdsChange(
        Array.isArray(json.favoriteRecipeIds)
          ? json.favoriteRecipeIds.filter(
              (id): id is GuildWorkshopRecipeId => typeof id === "string",
            )
          : [],
      );
    } catch {
      onMessage("즐겨찾기를 변경하지 못했습니다.");
    } finally {
      setFavoriteBusyId(null);
    }
  }

  // 연속 제작 중에는 그 레시피의 제작 버튼이 중지 버튼이 된다(#840).
  function onCraftButton(
    recipeId: GuildWorkshopRecipeId,
    mode: "normal" | "masterwork",
  ) {
    if (craftProgress?.recipeId === recipeId) {
      stopCraft();
      return;
    }
    void craft(recipeId, mode, false, repeatCount);
  }

  function repeatLabel(label: string): string {
    if (repeatCount <= 1) return label;
    if (label === "제작") return `${repeatCount}회 제작`;
    if (label === "명장 제작") return `명장 ${repeatCount}회 제작`;
    return label;
  }

  function renderRecipeRow(recipe: WorkshopRecipeView) {
    const busy = craftingId === recipe.id;
    const repeating = craftProgress?.recipeId === recipe.id ? craftProgress : null;
    const expanded = expandedRecipeIds.has(recipe.id);
    const masterwork = recipe.masterwork;
    const weeklyHints = weeklyRecipeHints(recipe, weekly);
    const recommended = recommendedRecipeId === recipe.id;
    const favorite = favoriteSet.has(recipe.id);
    const equipment = V2_EQUIPMENT[recipe.equipmentId as V2EquipmentId];
    const techniques = recipe.techniques;
    const control = craftControl(recipe.id);
    const codexStatus = workshopEquipmentCodexStatus(
      recipe.equipmentId,
      registeredEquipmentIds,
      equipmentCodexStatus,
    );
    const codexStatusView = EQUIPMENT_CODEX_STATUS_VIEW[codexStatus];
    const normalCraftLabel = !recipe.levelOk
      ? `Lv ${recipe.requiredArtisanLevel}`
      : !recipe.smithyLevelOk
        ? `제작소 Lv ${recipe.requiredSmithyLevel}`
        : !recipe.goldOk
          ? "골드 부족"
          : recipe.canCraft
            ? "제작"
            : "부족";
    return (
      <div
        key={recipe.id}
        className={`ui-recipe-row grid gap-3 px-3 py-2.5 ${
          recommended ? "bg-emerald-50 dark:bg-zinc-800" : ""
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex min-w-0 items-center gap-1">
                {equipment ? (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`${recipe.itemName} 옵션 미리보기`}
                    onClick={(event) =>
                      setPreviewCard({
                        item: equipment,
                        anchor: anchorOf(event.currentTarget),
                      })
                    }
                    className="group inline-flex min-w-0 items-center gap-1.5 text-left"
                  >
                    <strong className="truncate text-sm text-zinc-950 underline decoration-dotted underline-offset-4 group-hover:text-emerald-700 dark:text-zinc-50 dark:group-hover:text-emerald-300">
                      {recipe.itemName}
                    </strong>
                    <span className="shrink-0 text-[10px] font-medium text-emerald-700 group-hover:underline dark:text-emerald-300">
                      옵션 보기
                    </span>
                  </button>
                ) : (
                  <strong className="truncate text-sm text-zinc-950 dark:text-zinc-50">
                    {recipe.itemName}
                  </strong>
                )}
                <button
                  type="button"
                  aria-label={`${recipe.itemName} 즐겨찾기 ${favorite ? "해제" : "추가"}`}
                  aria-pressed={favorite}
                  disabled={favoriteBusyId != null}
                  onClick={() => void toggleFavorite(recipe.id)}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded text-amber-500 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:text-zinc-400 dark:hover:bg-amber-950"
                >
                  {favoriteBusyId === recipe.id ? (
                    <SpinnerGap size={17} className="animate-spin" aria-hidden />
                  ) : (
                    <Star
                      size={18}
                      weight={favorite ? "fill" : "regular"}
                      aria-hidden
                    />
                  )}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {recommended ? (
                  <span className="rounded bg-emerald-700 px-1.5 py-px text-[10px] font-semibold text-white dark:bg-emerald-500 dark:text-emerald-950">
                    추천
                  </span>
                ) : null}
                <span
                  className="rounded bg-zinc-100 px-1.5 py-px text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                >
                  {workshopEquipmentTierLabel(recipe.tier)} ·{" "}
                  {V2_SLOT_LABEL[recipe.slot]}
                </span>
                {recipe.craftOnly ? <CraftOnlyBadge /> : null}
                <span
                  className={`rounded px-1.5 py-px text-[10px] font-semibold ${codexStatusView.className}`}
                >
                  {codexStatusView.label}
                </span>
                {recipe.baseEquipment ? (
                  <span className="rounded bg-violet-100 px-1.5 py-px text-[10px] font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                    장비 개량
                  </span>
                ) : null}
                {weeklyHints.slice(0, 2).map((hint) => (
                  <span
                    key={hint}
                    className="rounded bg-emerald-100 px-1.5 py-px text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                  >
                    {hint}
                  </span>
                ))}
              </div>
            </div>
            <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              대장장이 Lv {recipe.requiredArtisanLevel} · 제작소 Lv{" "}
              {recipe.requiredSmithyLevel} · 숙련도 +{recipe.artisanXp}
            </div>
            <div
              className={`${expanded ? "block" : "hidden"} mt-0.5 text-[11px] text-zinc-500 md:block dark:text-zinc-400`}
            >
              {recipe.note}
            </div>
          </div>
          <div className="flex w-full items-center gap-1.5 md:hidden">
            <button
              type="button"
              disabled={
                !repeating &&
                (!recipe.canCraft ||
                  busy ||
                  craftingId != null ||
                  pendingInspection != null)
              }
              onClick={() => onCraftButton(recipe.id, "normal")}
              className="inline-flex h-8 flex-1 items-center justify-center rounded border border-emerald-700 bg-emerald-700 px-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-zinc-200 disabled:text-zinc-500 dark:border-emerald-500 dark:bg-emerald-600 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
            >
              {repeating ? (
                `중지 ${repeating.done}/${repeating.total}`
              ) : busy ? (
                <SpinnerGap size={14} className="animate-spin" aria-hidden />
              ) : (
                repeatLabel(normalCraftLabel)
              )}
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={`workshop-recipe-detail-${recipe.id}`}
              onClick={() => toggleRecipeDetails(recipe.id)}
              className="h-8 rounded border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            >
              {expanded ? "상세 접기" : "상세 보기"}
            </button>
          </div>
        </div>

        {recipe.baseEquipment ? (
          <div
            className={`${expanded ? "block" : "hidden"} rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900 md:block dark:border-amber-900 dark:bg-zinc-950 dark:text-amber-200`}
          >
            <span className="font-semibold">
              개량 재료: {recipe.baseEquipment.itemName} {recipe.baseEquipment.requiredCount}개
            </span>{" "}
            · 사용 가능 {recipe.baseEquipment.eligibleCount}개
            {recipe.baseEquipment.resetOnCraft ? (
              <div className="mt-0.5">
                장착·잠금 장비는 제외되며, 소모한 장비의 강화·품질·개체 옵션은 결과물에 이전되지 않습니다.
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          id={`workshop-recipe-detail-${recipe.id}`}
          className={`${expanded ? "grid" : "hidden"} gap-2 md:grid md:grid-cols-2`}
        >
          {techniques?.eligible ? (
            <div className={`${SURFACE_CARD} space-y-2 p-2 text-[11px] md:col-span-2`}>
              <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                전문 제작 설정
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {techniques.optionFocuses.length > 0 ? (
                  <label className="space-y-1">
                    <span className="block text-zinc-600 dark:text-zinc-300">
                      옵션 성향
                    </span>
                    <select
                      value={control.optionFocus ?? ""}
                      onChange={(event) =>
                        updateCraftControl(recipe.id, {
                          optionFocus: (event.target.value || undefined) as
                            | BlacksmithOptionFocusId
                            | undefined,
                          useCatalyst: event.target.value
                            ? control.useCatalyst
                            : false,
                        })
                      }
                      className="w-full rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    >
                      <option value="">성향 사용 안 함</option>
                      {techniques.optionFocuses.map((focus) => (
                        <option key={focus.id} value={focus.id}>
                          {focus.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className={`${SURFACE_INSET} flex items-center px-2 py-1 text-zinc-500 dark:text-zinc-400`}>
                    이 장비에는 조정 가능한 옵션 성향이 없습니다.
                  </div>
                )}
                <label className="space-y-1">
                  <span className="block text-zinc-600 dark:text-zinc-300">
                    구조 제작술
                  </span>
                  <select
                    value={control.structure ?? ""}
                    onChange={(event) =>
                      updateCraftControl(recipe.id, {
                        structure: (event.target.value || undefined) as
                          | BlacksmithStructureId
                          | undefined,
                      })
                    }
                    className="w-full rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value="">구조 제작술 사용 안 함</option>
                    {techniques.structures.map((structure) => (
                      <option key={structure.id} value={structure.id}>
                        {structure.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <details className={`${SURFACE_INSET} px-2 py-1.5 text-xs`}>
                <summary className="cursor-pointer font-medium text-zinc-700 dark:text-zinc-200">
                  선택지 설명
                </summary>
                <dl className="mt-1.5 space-y-1 text-zinc-600 dark:text-zinc-300">
                  {techniques.optionFocuses.map((focus) => (
                    <div key={focus.id}>
                      <dt className="inline font-semibold text-zinc-800 dark:text-zinc-100">
                        {focus.name}
                      </dt>{" "}
                      <dd className="inline">
                        {blacksmithOptionFocusDescription(
                          focus.optionKeys,
                          techniques.focusChancePct,
                        )}
                      </dd>
                    </div>
                  ))}
                  {techniques.structures.map((structure) => (
                    <div key={structure.id}>
                      <dt className="inline font-semibold text-zinc-800 dark:text-zinc-100">
                        {structure.name}
                      </dt>{" "}
                      <dd className="inline">
                        {BLACKSMITH_STRUCTURE_DESCRIPTIONS[structure.id]}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-1.5 text-zinc-500 dark:text-zinc-400">
                  두 설정 모두 옵션 굴림 총량은 그대로 두고 배분만 바꿉니다.
                </p>
              </details>
              {techniques.catalystUnlocked && techniques.catalyst ? (
                <label className={`${SURFACE_ACCENT} flex items-start gap-2 p-2`}>
                  <input
                    type="checkbox"
                    checked={control.useCatalyst}
                    disabled={!control.optionFocus}
                    onChange={(event) =>
                      updateCraftControl(recipe.id, {
                        useCatalyst: event.target.checked,
                      })
                    }
                    className="mt-0.5"
                  />
                  <span>
                    <strong>촉매 사용</strong> · 기본 {techniques.focusChancePct}% · 촉매{" "}
                    {techniques.catalystFocusChancePct}%
                    <span className="mt-0.5 block text-zinc-600 dark:text-zinc-300">
                      {guildWorkshopMaterialName(techniques.catalyst.materialId)}{" "}
                      {techniques.catalyst.required}개 · 보유{" "}
                      {techniques.catalyst.owned}개
                    </span>
                  </span>
                </label>
              ) : (
                <div className="text-zinc-500 dark:text-zinc-400">
                  선택한 제작술은 일반 제작에 적용됩니다.
                </div>
              )}
              {masterwork && !techniques.masterworkTechniquesUnlocked ? (
                <div className="text-zinc-500 dark:text-zinc-400">
                  명장 제작 적용은 대장장이 Lv 26에 해금됩니다.
                </div>
              ) : null}
              {masterwork && techniques.inspectionUnlocked ? (
                <label className={`${SURFACE_INSET} flex items-start gap-2 p-2`}>
                  <input
                    type="checkbox"
                    checked={skipInspection}
                    onChange={(event) => {
                      setSkipInspection(event.target.checked);
                      storeSkipInspection(event.target.checked);
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>최종 검수 건너뛰기</strong>
                    <span className="mt-0.5 block text-zinc-600 dark:text-zinc-300">
                      후보를 고르지 않고 바로 완성합니다. 모든 명장 제작에 적용됩니다.
                    </span>
                  </span>
                </label>
              ) : null}
            </div>
          ) : null}
          <div className="rounded border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                일반 제작
              </span>
              <button
                type="button"
                disabled={
                  !repeating &&
                  (!recipe.canCraft ||
                    busy ||
                    craftingId != null ||
                    pendingInspection != null)
                }
                onClick={() => onCraftButton(recipe.id, "normal")}
                className="inline-flex h-7 min-w-16 items-center justify-center rounded border border-emerald-700 bg-emerald-700 px-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-zinc-200 disabled:text-zinc-500 dark:border-emerald-500 dark:bg-emerald-600 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
              >
                {repeating ? (
                  `중지 ${repeating.done}/${repeating.total}`
                ) : busy ? (
                  <SpinnerGap size={14} className="animate-spin" aria-hidden />
                ) : (
                  repeatLabel(normalCraftLabel)
                )}
              </button>
            </div>
            <div className="mt-1 text-zinc-600 dark:text-zinc-400">
              개인 재료:{" "}
              <WorkshopMaterialCostText
                materialCost={recipe.materialCost}
                materials={materials}
                fallbackText={recipe.costText}
              />
            </div>
            <div
              className={`mt-0.5 ${
                recipe.goldOk
                  ? "text-zinc-500 dark:text-zinc-500"
                  : "font-semibold text-rose-600 dark:text-rose-400"
              }`}
            >
              제작 수수료: {recipe.goldCost.toLocaleString()} G
            </div>
            <div className="mt-0.5 text-zinc-500 dark:text-zinc-500">
              ★ {recipe.qualityChancePct}% · 상한{" "}
              {GUILD_WORKSHOP_NORMAL_QUALITY_CAP_PCT}%
            </div>
            {recipe.materialSubstitution ? (
              <MaterialSubstitutionOption
                substitution={recipe.materialSubstitution}
                busy={busy}
                crafting={craftingId != null || pendingInspection != null}
                onCraft={() => void craft(recipe.id, "normal", true, repeatCount)}
              />
            ) : null}
          </div>

          <div className="rounded border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                명장 제작
              </span>
              <button
                type="button"
                disabled={
                  !repeating &&
                  (!masterwork?.canCraft ||
                    busy ||
                    craftingId != null ||
                    pendingInspection != null)
                }
                onClick={() => onCraftButton(recipe.id, "masterwork")}
                className="inline-flex h-7 min-w-20 items-center justify-center rounded border border-rose-700 bg-rose-700 px-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-zinc-200 disabled:text-zinc-500 dark:border-rose-500 dark:bg-rose-600 dark:disabled:border-zinc-700 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
              >
                {repeating ? (
                  `중지 ${repeating.done}/${repeating.total}`
                ) : busy ? (
                  <SpinnerGap size={14} className="animate-spin" aria-hidden />
                ) : (
                  repeatLabel(masterworkButtonText(recipe))
                )}
              </button>
            </div>
            <div className="mt-1 text-zinc-600 dark:text-zinc-400">
              {masterwork
                ? (
                    <>
                      개인 재료:{" "}
                      <WorkshopMaterialCostText
                        materialCost={masterwork.materialCost}
                        materials={materials}
                        fallbackText={masterwork.costText}
                      />
                    </>
                  )
                : "대장장이 Lv 8 필요"}
            </div>
            {masterwork ? (
              <div
                className={`mt-0.5 ${
                  masterwork.goldOk
                    ? "text-zinc-500 dark:text-zinc-500"
                    : "font-semibold text-rose-600 dark:text-rose-400"
                }`}
              >
                제작 수수료: {masterwork.goldCost.toLocaleString()} G
              </div>
            ) : null}
            <div className="mt-0.5 text-zinc-500 dark:text-zinc-500">
              {masterwork
                ? masterwork.plus2Unlocked
                  ? `★ 확정 · ★★ ${GUILD_WORKSHOP_MASTERWORK_PLUS2_CHANCE_PCT}%`
                  : "★ 확정 · ★★ Lv9 해금"
                : "명장 각인/★ 확정"}
            </div>
            {masterwork?.materialSubstitution ? (
              <MaterialSubstitutionOption
                substitution={masterwork.materialSubstitution}
                busy={busy}
                crafting={craftingId != null || pendingInspection != null}
                onCraft={() => void craft(recipe.id, "masterwork", true, repeatCount)}
              />
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {craftResult ? (
        <CraftResultDialog
          result={craftResult}
          onClose={closeCraftResult}
        />
      ) : null}

      {pendingInspection ? (
        <WorkshopInspectionPanel
          pending={pendingInspection}
          onConfirmed={(blacksmithProgression) => {
            onServerSync({ ok: true, blacksmithProgression });
            onAfterCraft();
          }}
          onMessage={onMessage}
        />
      ) : null}

      <div className="space-y-2 rounded border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
              제작 세트
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              {craftedRecipes.length.toLocaleString()} /{" "}
              {totalCraftedRecipes.toLocaleString()}종 표시
            </div>
          </div>
          <details className="group">
            <summary className="cursor-pointer rounded border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800">
              제작 참고
            </summary>
            <div className="mt-2 w-full space-y-2 rounded border border-zinc-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900 sm:min-w-[420px]">
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                  재료 수급처
                </div>
                <div
                  className={`${SURFACE_ACCENT} mt-1 px-2 py-1 text-[11px] text-amber-900 dark:text-amber-200`}
                >
                  부족한 제작소 전용 재료는 바로 윗단계 재료로만 1:1 대체할 수
                  있습니다. 대체 재료는 별도 버튼을 눌렀을 때만 소모됩니다. ·{" "}
                  <Link
                    href="/plaza/market"
                    className="font-semibold underline underline-offset-2"
                  >
                    거래소 보기
                  </Link>
                </div>
                <div className="mt-1 grid gap-1 sm:grid-cols-2">
                  {GUILD_WORKSHOP_MATERIAL_IDS.map((id) => {
                    const mat = GUILD_WORKSHOP_MATERIALS[id];
                    const source = GUILD_WORKSHOP_MATERIAL_SOURCES[id];
                    const amount = Math.max(
                      0,
                      Math.floor(Number(materials[id]) || 0),
                    );
                    const substituteId = GUILD_WORKSHOP_MATERIAL_SUBSTITUTE[id];
                    return (
                      <div
                        key={id}
                        className="rounded border border-zinc-200 bg-zinc-50 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {mat.name}
                          </span>
                          <span className="font-mono text-[11px] text-sky-700 dark:text-sky-300">
                            {amount.toLocaleString()}개
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                          {source.source} · {source.depthText} · 드랍{" "}
                          {(GUILD_WORKSHOP_MATERIAL_DROP_PCT[id] * 100).toFixed(
                            1,
                          )}
                          %
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-zinc-500 dark:text-zinc-400">
                          {substituteId ? (
                            <span>
                              부족 시 {GUILD_WORKSHOP_MATERIALS[substituteId].name}
                              으로 1:1 대체
                            </span>
                          ) : (
                            <span>상위 대체 재료 없음</span>
                          )}
                          <span aria-hidden>·</span>
                          <Link
                            href="/plaza/market"
                            className="font-medium text-sky-700 underline underline-offset-2 dark:text-sky-300"
                          >
                            거래소
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                  {MONSTER_CRAFT_MATERIAL_DROP_RULES.map((rule) => {
                    const mat = MONSTER_CRAFT_MATERIALS[rule.materialId];
                    const amount = Math.max(
                      0,
                      Math.floor(Number(materials[rule.materialId]) || 0),
                    );
                    return (
                      <div
                        key={rule.materialId}
                        className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 dark:border-emerald-900 dark:bg-zinc-950"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {mat.name}
                          </span>
                          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                            {amount.toLocaleString()}개
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                          {rule.sourceArea} · {rule.monsterKey} · 드랍{" "}
                          {(rule.chance * 100).toFixed(1)}%
                        </div>
                      </div>
                    );
                  })}
                  {(() => {
                    const id = COOP_BOSS_MATERIAL_ID.canyon_predator;
                    const mat = COOP_BOSS_MATERIAL.canyon_predator;
                    const amount = Math.max(
                      0,
                      Math.floor(Number(materials[id]) || 0),
                    );
                    return (
                      <div
                        key={id}
                        className="rounded border border-violet-200 bg-violet-50 px-2 py-1 dark:border-violet-900 dark:bg-zinc-950"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {mat.name}
                          </span>
                          <span className="font-mono text-[11px] text-violet-700 dark:text-violet-300">
                            {amount.toLocaleString()}개
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                          협동 보스 · 스콜피온 킹 기여 보상
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                  제작 세트 목표
                </div>
                <div className="mt-1 grid gap-1">
                  {craftedTagSets.map((set) => (
                    <div key={set.id} className="flex flex-wrap items-center gap-1">
                      <span className="font-medium text-zinc-700 dark:text-zinc-200">
                        {set.name}
                      </span>
                      {set.thresholds.map((threshold) => (
                        <span
                          key={threshold.count}
                          className="rounded bg-zinc-100 px-1.5 py-px text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                        >
                          {threshold.count}세트
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  해체는 대장장이 Lv 6부터 가능하며, 제작자 각인 장비와 제작
                  전용 장비에서 일부 재료를 회수합니다.
                </div>
              </div>
            </div>
          </details>
        </div>

        <ItemSearchInput
          value={recipeSearch}
          onChange={(next) => {
            // 같은 세트 장비가 여러 티어에 흩어져 있어, 검색을 시작하면 티어를 전체로 넓힌다.
            if (next.trim() && !recipeSearch.trim()) setRecipeTierFilter("all");
            setRecipeSearch(next);
          }}
          label="제작 장비 검색"
          placeholder="장비 이름 또는 세트 이름 검색"
        />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "전체"],
              ["weapon", V2_SLOT_LABEL.weapon],
              ["armor", V2_SLOT_LABEL.armor],
              ["gloves", V2_SLOT_LABEL.gloves],
              ["boots", V2_SLOT_LABEL.boots],
              ["ring", V2_SLOT_LABEL.ring],
              ["necklace", V2_SLOT_LABEL.necklace],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setRecipeSlotFilter(value)}
              className={`rounded-full px-2.5 py-1 font-medium transition ${
                recipeSlotFilter === value
                  ? "bg-emerald-700 text-white dark:bg-emerald-500 dark:text-emerald-950"
                  : "bg-white text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
          <label className="flex items-center gap-2">
            <span className="font-medium text-zinc-800 dark:text-zinc-100">
              제작 횟수
            </span>
            <select
              value={repeatCount}
              disabled={craftingId != null}
              onChange={(e) => setRepeatCount(Number(e.target.value))}
              className="min-h-10 rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-900 sm:min-h-8 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {WORKSHOP_REPEAT_CRAFT_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {count}회
                </option>
              ))}
            </select>
          </label>
          {repeatCount > 1 ? (
            <span className="text-zinc-500 dark:text-zinc-400">
              재료나 골드가 모자라면 그 자리에서 멈춥니다. 제작 중 버튼을 다시
              누르면 중지합니다.
            </span>
          ) : null}
        </div>
        <div className="grid gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
          <select
            value={recipeScopeFilter}
            onChange={(e) => {
              const next = e.target.value as
                | "all"
                | "craftable"
                | "favorite";
              setRecipeScopeFilter(next);
              if (next === "favorite") setRecipeTierFilter("all");
            }}
            className="rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="all">제작 세트 전체</option>
            <option value="craftable">제작 가능</option>
            <option value="favorite">즐겨찾기</option>
          </select>
          <select
            value={recipeSort}
            onChange={(e) =>
              setRecipeSort(e.target.value as "level" | "tier" | "chance")
            }
            className="rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="level">해금 레벨순</option>
            <option value="tier">티어 높은순</option>
            <option value="chance">품질 확률순</option>
          </select>
          <button
            type="button"
            aria-pressed={unregisteredCodexOnly}
            disabled={equipmentCodexStatus !== "ready"}
            onClick={() => setUnregisteredCodexOnly((current) => !current)}
            className={`rounded border px-2.5 py-1 font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              unregisteredCodexOnly
                ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-emerald-950"
                : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            }`}
            title={
              equipmentCodexStatus === "loading"
                ? "장비 도감 정보를 불러오는 중입니다."
                : equipmentCodexStatus === "error"
                  ? "장비 도감 정보를 불러오지 못해 필터를 사용할 수 없습니다."
                  : "장비 도감에 아직 등록하지 않은 제작품만 표시합니다."
            }
          >
            {equipmentCodexStatus === "loading"
              ? "도감 확인 중"
              : equipmentCodexStatus === "error"
                ? "도감 필터 사용 불가"
                : "도감 미등록만"}
          </button>
        </div>
      </div>

      <div
        className={`${SURFACE_CARD} no-scrollbar sticky top-16 z-20 flex gap-1.5 overflow-x-auto p-2 text-xs`}
        role="group"
        aria-label="제작 장비 티어"
      >
        {(["all", ...availableCraftedTiers] as WorkshopTierFilter[]).map(
          (tier) => {
            const active = activeRecipeTier === tier;
            const count =
              tier === "all"
                ? totalCraftedRecipes
                : (craftedTierCounts.get(tier) ?? 0);
            return (
              <button
                key={tier}
                type="button"
                aria-pressed={active}
                onClick={() => setRecipeTierFilter(tier)}
                className={`min-h-8 shrink-0 rounded-full px-3 font-semibold transition ${
                  active
                    ? "bg-emerald-700 text-white dark:bg-emerald-500 dark:text-emerald-950"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                }`}
              >
                {tier === "all" ? "전체" : `${tier}T`} {count.toLocaleString()}종
              </button>
            );
          },
        )}
      </div>

      <div className="divide-y divide-zinc-200 overflow-hidden rounded border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-900">
        {craftedRecipes.map((recipe) => renderRecipeRow(recipe))}
        {!loading && craftedRecipes.length === 0 ? (
          <div className="px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400">
            조건에 맞는 제작 세트 의뢰가 없습니다.
          </div>
        ) : null}
      </div>

      {totalTrainingRecipes > 0 ? (
        <details className="rounded border border-zinc-200 bg-white text-xs dark:border-zinc-700 dark:bg-zinc-900">
          <summary className="cursor-pointer px-3 py-2 font-semibold text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-900">
            수련 제작 {trainingRecipes.length.toLocaleString()} /{" "}
            {totalTrainingRecipes.toLocaleString()}종
          </summary>
          <div className="border-t border-zinc-200 px-3 py-2 text-[11px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
            드랍 장비와 같은 기본 레시피입니다. 초반 숙련도 보강용으로만
            분리해 두었습니다.
          </div>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {trainingRecipes.map((recipe) => renderRecipeRow(recipe))}
            {!loading && trainingRecipes.length === 0 ? (
              <div className="px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400">
                조건에 맞는 수련 제작 의뢰가 없습니다.
              </div>
            ) : null}
          </div>
        </details>
      ) : null}

      {previewCard ? (
        <V2ItemCard
          item={previewCard.item}
          anchor={previewCard.anchor}
          onClose={() => setPreviewCard(null)}
        />
      ) : null}
    </>
  );
}

export function CraftResultDialog({
  result,
  onClose,
}: {
  result: CraftResultView;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEscapeKey(onClose);
  useModalA11y(panelRef);

  const craftQuality = craftQualityFromLevel(result.craftQualityLevel);
  const visual = craftResultTone(result);
  const masterworkLine = craftResultMasterworkSummary(result);

  return createPortal(
    <div
      className="ui-modal-reveal fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-3 sm:items-center sm:p-5"
      onMouseDown={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="workshop-craft-result-title"
        className={`${SURFACE_CARD} ui-modal-panel w-full max-w-lg overflow-hidden text-xs shadow-2xl ${visual.frame}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={`border-b px-4 py-3 ${visual.header}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="workshop-craft-result-title"
                  className={`text-base font-semibold ${visual.title}`}
                >
                  {craftResultHeadline(result)}
                </h2>
                {result.masterwork ? <MasterworkBadge /> : null}
                {result.craftOnly ? <CraftOnlyBadge /> : null}
                <CraftQualityBadge craftQuality={craftQuality} />
              </div>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                {craftResultMessage(result)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="제작 결과 닫기"
              className="flex size-9 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-500 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
        </header>

        <div className="space-y-3 p-4 text-zinc-700 dark:text-zinc-200">
          <div>
            <div className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              {result.itemName}
            </div>
            <div className="mt-1 flex flex-col gap-0.5 text-xs text-zinc-500 sm:flex-row sm:flex-wrap sm:gap-x-1 dark:text-zinc-400">
              <span>
                {V2_SLOT_LABEL[result.slot]} · {workshopEquipmentTierLabel(result.tier)}
              </span>
              <span>
                대장장이 숙련도 +{result.artisanXpGained.toLocaleString()}
              </span>
            </div>
          </div>

          {result.materialSubstitutionText ? (
            <div
              className={`${SURFACE_ACCENT} px-3 py-2 text-[11px] font-medium text-amber-900 dark:text-amber-200`}
            >
              상위 재료 대체: {result.materialSubstitutionText}
              <br className="sm:hidden" />
              <span className="sm:before:content-['·_']">
                추가 {result.substitutionGoldCost.toLocaleString()} G
              </span>
            </div>
          ) : null}

          {masterworkLine ? (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-800 dark:border-rose-800 dark:bg-zinc-950 dark:text-rose-100">
              {masterworkLine}
            </div>
          ) : null}

          {result.grantedTitleNames.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {result.grantedTitleNames.map((name) => (
                <span
                  key={name}
                  className="rounded bg-sky-100 px-2 py-1 font-medium text-sky-700 dark:bg-sky-950 dark:text-sky-300"
                >
                  칭호 {name}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <footer className="grid grid-cols-2 gap-2 border-t border-zinc-200 p-4 dark:border-zinc-700">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-md border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            확인
          </button>
          <Link
            href={`/character/inventory?tab=${result.slot}${
              result.iid ? `&item=${result.iid}` : ""
            }`}
            onClick={onClose}
            className="flex min-h-10 items-center justify-center rounded-md border border-emerald-700 bg-emerald-700 px-3 text-sm font-semibold text-white transition hover:bg-emerald-800 dark:border-emerald-500 dark:bg-emerald-600 dark:text-emerald-950 dark:hover:bg-emerald-500"
          >
            장비 보기
          </Link>
          {result.craftOnly ? (
            <Link
              href="/character/codex?tab=equipment"
              onClick={onClose}
              className="col-span-2 flex min-h-10 items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 px-3 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900"
            >
              장비 도감 등록하기
            </Link>
          ) : null}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
