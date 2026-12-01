"use client";

import { farmingSeedReturnChancePct } from "./lifeLevelBonuses";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  CookingPot,
  FlowerTulip,
  House,
  Leaf,
  Package,
  PawPrint,
  Plant,
  PottedPlant,
  Sparkle,
  X,
} from "@phosphor-icons/react";
import { PageShell } from "@/components/ui/PageShell";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { TabBar } from "@/components/ui/TabBar";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import {
  FARM_DAILY_DELIVERY_LIMIT,
  FARM_WEEKLY_DELIVERY_LIMIT,
  FARM_CROPS,
  FARM_MAX_PLOT_COUNT,
  FARM_RARE_PITY_HARVESTS,
  canPlantFarmCrop,
  farmAvailableReputation,
  farmingLevelForState,
  farmingLevelXpThreshold,
  nextFarmPlotUpgrade,
  type FarmCropId,
  type FarmItemId,
  type FarmState,
} from "./farm";
import { RANCH_ANIMAL_DEFINITIONS, ranchReadySlotCount } from "./ranch";
import {
  farmBatchOutcomeText,
  farmReplantOutcomeText,
} from "./farmBatchActions";
import { FarmRanchPanel } from "./FarmRanchPanel";
import { FarmEndgameShopPanel } from "./FarmEndgameShopPanel";
import { FarmBreedingPanel } from "./FarmBreedingPanel";
import { TITLES } from "@/adventure/data/titles";
import { useFarm } from "./useFarm";
import { ProductionJobAdvanceNotice } from "./ProductionJobAdvanceNotice";
import { LIFE_LEVEL_CAP } from "./lifeLevelProgression";
import { LifeLevelMilestoneNotice } from "./LifeLevelMilestoneNotice";
import { LifeFestivalBadge } from "./LifeFestivalBadge";
import { LifeMajorBadge } from "./LifeMajorBadge";
import { ranchBreedNoticeText } from "./RanchLineageRow";
import { diningXpBonusSuffix } from "./diningXpBonus";
import { lifePerkUnlocked } from "./lifeMajorRules";
import {
  FARM_TOAST_MS,
  ITEM_LABELS,
  formatSeedRewards,
  hasSeedRewards,
  hasRequiredItems,
} from "./farmPanelShared";
import {
  RareDeliveryBoard,
  WeeklyDeliveryBoard,
  DeliveryBoard,
} from "./FarmDeliveryBoards";
import {
  CropSelector,
  FarmBatchActionPanel,
  FarmPlotCard,
} from "./FarmPlotPanels";
import { FarmShopPanel, InventoryPanel } from "./FarmShopPanels";

type FarmSectionKey =
  | "home"
  | "grow"
  | "ranch"
  | "delivery"
  | "breeding"
  | "shop";

export function farmSectionFromHash(hash: string): FarmSectionKey | null {
  return hash === "#ranch" ? "ranch" : null;
}

type FarmToast = {
  id: number;
  tone: "ok" | "warn";
  text: string;
};

// 농장 안에서 다른 화면을 다녀와도 마지막 작업 탭으로 돌아오게 한다.
// 새로고침하면 홈부터 시작하므로 브라우저 저장소와 서버 렌더 간 불일치도 없다.
let lastFarmSection: FarmSectionKey = "home";

export function AdventurerFarmPanel({
  onBack,
  onOpenKitchen,
  onOpenLifeWorkshop,
}: {
  onBack: () => void;
  onOpenKitchen: () => void;
  onOpenLifeWorkshop: () => void;
}) {
  const {
    loading,
    busyPlotId,
    busyPlotAction,
    busyDeliveryId,
    busySpecialDeliveryId,
    busyWeeklyDeliveryId,
    busyShopItemId,
    busyEndgameShopItemId,
    busyPlotUpgrade,
    busyBreedCropId,
    busyRanchFeedSlotId,
    busyRanchBreedSlotId,
    busyRanchCollect,
    busyRanchUpgradeSlotId,
    busyRanchRebuildSlotId,
    busyRanchSwap,
    fertilizerBalance,
    notice,
    now,
    farm,
    learnedSkillIds,
    crops,
    deliveries,
    specialDeliveries,
    weeklyDeliveries,
    shopItems,
    endgameShop,
    breedingInfo,
    clearNotice,
    refresh,
    plant,
    harvest,
    fertilize,
    uproot,
    plantAll,
    harvestAll,
    harvestAndReplant,
    lifeRenown,
    fertilizeAll,
    deliver,
    deliverSpecial,
    deliverWeekly,
    buyShopItem,
    buyEndgameShopItem,
    buyPlotUpgrade,
    breedCrop,
    feedRanchSlot,
    collectRanch,
    breedRanchSlot,
    buyRanchSlot,
    rebuildRanchSlot,
    swapRanchSlots,
  } = useFarm();
  const [selectedCropId, setSelectedCropId] = useState<FarmCropId>("wheat");
  const [activeSection, setActiveSection] = useState<FarmSectionKey>(
    () => lastFarmSection,
  );
  useEffect(() => {
    const selectLinkedSection = () => {
      const linkedSection = farmSectionFromHash(window.location.hash);
      if (!linkedSection) return;
      lastFarmSection = linkedSection;
      setActiveSection(linkedSection);
    };
    const initialSync = window.setTimeout(selectLinkedSection, 0);
    window.addEventListener("hashchange", selectLinkedSection);
    return () => {
      window.clearTimeout(initialSync);
      window.removeEventListener("hashchange", selectLinkedSection);
    };
  }, []);
  const cropById = useMemo(
    () => new Map(crops.map((crop) => [crop.id, crop])),
    [crops],
  );
  const selectedCrop = cropById.get(selectedCropId) ?? crops[0];
  const selectedCropLocked = selectedCrop
    ? !canPlantFarmCrop(selectedCrop.id, learnedSkillIds)
    : false;
  const dailyDeliveryCount = farm?.deliveries.claimedIds.length ?? 0;
  const deliveryLimitReached = dailyDeliveryCount >= FARM_DAILY_DELIVERY_LIMIT;
  const readyPlotIds = useMemo(
    () =>
      farm?.plots
        .filter((plot) => plot.cropId && plot.readyAt && plot.readyAt <= now)
        .map((plot) => plot.id) ?? [],
    [farm?.plots, now],
  );
  const readyPlots = useMemo(
    () =>
      farm?.plots.flatMap((plot) =>
        plot.cropId && plot.readyAt && plot.readyAt <= now
          ? [{ plotId: plot.id, cropId: plot.cropId }]
          : [],
      ) ?? [],
    [farm?.plots, now],
  );
  const plantablePlotIds = useMemo(() => {
    if (!farm || !selectedCrop || selectedCropLocked) return [];
    const seedCount = Math.max(0, farm.seeds[selectedCrop.id] ?? 0);
    return farm.plots
      .filter((plot) => !plot.cropId)
      .slice(0, seedCount)
      .map((plot) => plot.id);
  }, [farm, selectedCrop, selectedCropLocked]);
  const fertilizablePlotIds = useMemo(
    () =>
      farm?.plots
        .filter(
          (plot) =>
            plot.cropId &&
            plot.readyAt &&
            plot.readyAt > now &&
            !plot.fertilized,
        )
        .slice(0, Math.max(0, fertilizerBalance))
        .map((plot) => plot.id) ?? [],
    [farm?.plots, fertilizerBalance, now],
  );
  const readyPlotCount = readyPlotIds.length;
  const readyRanchSlotCount = farm ? ranchReadySlotCount(farm.ranch) : 0;
  const deliverableCount = useMemo(
    () =>
      farm
        ? deliveries.filter((delivery) => {
            const claimed = farm.deliveries.claimedIds.includes(delivery.id);
            const have = farm.inventory[delivery.requiredItemId] ?? 0;
            return (
              !deliveryLimitReached &&
              !claimed &&
              have >= delivery.requiredQuantity
            );
          }).length +
          specialDeliveries.filter((delivery) =>
            hasRequiredItems(farm.inventory, delivery.requiredItems),
          ).length +
          weeklyDeliveries.filter(
            (delivery) =>
              farm.weekly.claimedIds.length < FARM_WEEKLY_DELIVERY_LIMIT &&
              !farm.weekly.claimedIds.includes(delivery.id) &&
              hasRequiredItems(farm.inventory, delivery.requiredItems),
          ).length
        : 0,
    [deliveries, farm, deliveryLimitReached, specialDeliveries, weeklyDeliveries],
  );
  const availableReputation = farm ? farmAvailableReputation(farm) : 0;
  const affordableShopCount = farm
    ? shopItems.filter((item) => availableReputation >= item.costReputation).length
    : 0;
  const farmTabs = useMemo(
    () =>
      [
        {
          key: "home",
          label: "농장 홈",
          icon: <House size={16} weight="duotone" />,
        },
        {
          key: "grow",
          label: "재배",
          icon: <FlowerTulip size={16} weight="duotone" />,
          badge: readyPlotCount > 0 ? readyPlotCount : undefined,
        },
        {
          key: "ranch",
          label: "목장",
          icon: <PawPrint size={16} weight="duotone" />,
          badge: readyRanchSlotCount > 0 ? readyRanchSlotCount : undefined,
        },
        {
          key: "delivery",
          label: "납품",
          icon: <Package size={16} weight="duotone" />,
          badge: deliverableCount > 0 ? deliverableCount : undefined,
        },
        {
          key: "breeding",
          label: "품종",
          icon: <Plant size={16} weight="duotone" />,
        },
        {
          key: "shop",
          label: "상점",
          icon: <Sparkle size={16} weight="duotone" />,
          badge: affordableShopCount > 0 ? affordableShopCount : undefined,
        },
      ] satisfies ReadonlyArray<{
        key: FarmSectionKey;
        label: string;
        icon: ReactNode;
        badge?: number;
      }>,
    [affordableShopCount, deliverableCount, readyPlotCount, readyRanchSlotCount],
  );
  const selectFarmSection = (next: FarmSectionKey) => {
    lastFarmSection = next;
    setActiveSection(next);
  };
  const toast = useMemo<FarmToast | null>(() => {
    if (!notice) return null;
    if (notice.kind === "error") {
      return { id: notice.id, tone: "warn", text: notice.text };
    }
    if (notice.kind === "harvest") {
      const { result } = notice;
      return {
        id: notice.id,
        tone: "ok",
        text: `${result.itemName} ${result.quantity}개를 수확했습니다.${
          result.rareItemName
            ? ` 희귀 수확: ${result.rareItemName} ${result.rareQuantity}개.`
            : ""
        }${result.seedReturned ? ` 씨앗 반환: ${FARM_CROPS[result.cropId].seedName} ${result.seedReturned}개.` : ""} 농사 XP +${result.farmingXpGained}${diningXpBonusSuffix(notice.diningXpBonus)}.${
          notice.masterProduct
            ? ` 명장 산물: ${notice.masterProduct.name} ${notice.masterProduct.count}개.`
            : ""
        }`,
      };
    }
    if (notice.kind === "shop") {
      const { result } = notice;
      return {
        id: notice.id,
        tone: "ok",
        text: `${result.title} 구매 완료. 농장 증표 ${result.costReputation}개를 사용했습니다.${
          hasSeedRewards(result.rewardSeeds)
            ? ` 씨앗 보상: ${formatSeedRewards(result.rewardSeeds)}.`
            : ""
        }`,
      };
    }
    if (notice.kind === "endgameShop") {
      const { result } = notice;
      return {
        id: notice.id,
        tone: "ok",
        text: `${result.title} 구매 완료. 농장 증표 ${result.costReputation.toLocaleString("ko-KR")}개를 사용해 ${result.rewardText}를 받았습니다.`,
      };
    }
    if (notice.kind === "plotUpgrade") {
      const { result } = notice;
      return {
        id: notice.id,
        tone: "ok",
        text: `${result.title} 구매 완료. 농장 증표 ${result.costReputation}개를 사용해 밭 ${result.plotCount}칸을 열었습니다.`,
      };
    }
    if (notice.kind === "breed") {
      const { result } = notice;
      const titleText = result.grantedTitleIds
        .map((titleId) => TITLES[titleId]?.name)
        .filter(Boolean)
        .map((name) => ` 칭호 ‘${name}’를 얻었습니다.`)
        .join("");
      return {
        id: notice.id,
        tone: "ok",
        text: `${result.cropName} 품종을 ${result.stage}단계로 개량했습니다. 희귀 수확 확률 +${result.rareChancePct}%p.${titleText}`,
      };
    }
    if (notice.kind === "fertilizer") {
      return { id: notice.id, tone: "ok", text: `유기질 거름을 사용해 수확 시간을 ${Math.max(1, Math.round(notice.reducedMs / 60_000))}분 줄였습니다.` };
    }
    if (notice.kind === "uproot") {
      return { id: notice.id, tone: "ok", text: "작물을 파내고 밭을 비웠습니다." };
    }
    if (notice.kind === "batchPlant") {
      return {
        id: notice.id,
        tone: "ok",
        text: farmBatchOutcomeText(
          "plant",
          notice.count,
          null,
          notice.cropName,
        ),
      };
    }
    if (notice.kind === "batchHarvest") {
      return {
        id: notice.id,
        tone: "ok",
        text: farmBatchOutcomeText(
          "harvest",
          notice.count,
          null,
          undefined,
          notice.farmingXpGained,
          notice.seedsReturned,
          notice.masterProduct,
          notice.diningXpBonus,
        ),
      };
    }
    if (notice.kind === "batchReplant") {
      return { id: notice.id, tone: "ok", text: farmReplantOutcomeText(notice) };
    }
    if (notice.kind === "batchFertilizer") {
      return {
        id: notice.id,
        tone: "ok",
        text: farmBatchOutcomeText("fertilize", notice.count, null),
      };
    }
    if (notice.kind === "ranchFeed") {
      return {
        id: notice.id,
        tone: "ok",
        text: notice.result.slotId === "all"
          ? notice.result.amount > 0
            ? `축사에 배합 사료 ${notice.result.amount}개를 사용했습니다. 보유 사료 ${notice.result.feedRemaining}개.`
            : "채울 수 있는 사료가 없습니다."
          : `배합 사료 ${notice.result.amount}개를 넣었습니다. 남은 사료 ${notice.result.feedRemaining}개.`,
      };
    }
    if (notice.kind === "ranchBreed") {
      return {
        id: notice.id,
        tone: notice.result.success ? "ok" : "warn",
        text: ranchBreedNoticeText(notice.result),
      };
    }
    if (notice.kind === "ranchCollect") {
      const rewards = Object.entries(notice.result.items)
        .filter(([, amount]) => (amount ?? 0) > 0)
        .map(([itemId, amount]) => `${ITEM_LABELS[itemId as FarmItemId]} ${amount}개`)
        .join(", ");
      return {
        id: notice.id,
        tone: "ok",
        text: `${rewards}를 수확했습니다. 농사 XP +${notice.result.farmingXpGained}.`,
      };
    }
    if (notice.kind === "ranchUpgrade") {
      const animal = RANCH_ANIMAL_DEFINITIONS[notice.result.animalId];
      return {
        id: notice.id,
        tone: "ok",
        text: `${animal.buildingName}을(를) 건설했습니다. 농장 증표 ${notice.result.costReputation.toLocaleString("ko-KR")}개를 사용했습니다.`,
      };
    }
    if (notice.kind === "ranchRebuild") {
      const animal = RANCH_ANIMAL_DEFINITIONS[notice.result.animalId];
      return {
        id: notice.id,
        tone: "ok",
        text: `${animal.buildingName}으로 재건축했습니다. 농장 증표 ${notice.result.costReputation.toLocaleString("ko-KR")}개를 사용했습니다.`,
      };
    }
    const { result } = notice;
    const countText =
      notice.kind === "specialDelivery" && notice.result.count > 1
        ? ` ${notice.result.count.toLocaleString("ko-KR")}회`
        : "";
    return {
      id: notice.id,
      tone: "ok",
      text: `${result.title}${countText} 납품 완료. 농장 증표 ${result.rewardReputation}개를 받았습니다.${
        hasSeedRewards(result.rewardSeeds)
          ? ` 씨앗 보상: ${formatSeedRewards(result.rewardSeeds)}.`
          : ""
      }`,
    };
  }, [notice]);

  useEffect(() => {
    if (!notice) return;
    const timeoutId = window.setTimeout(clearNotice, FARM_TOAST_MS);
    return () => window.clearTimeout(timeoutId);
  }, [clearNotice, notice]);

  return (
    <PageShell spacing="tight">
      <SubViewHeader
        title="모험가 농장"
        onBack={onBack}
        right={
          // 새로고침 자리는 그대로 두고 그 왼쪽에 주방 바로가기를 둔다(주방 화면의 농장 버튼과 대칭).
          // 휴대폰 폭에서는 가운데 제목과 겹치지 않게 아이콘만 보인다.
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenKitchen}
              aria-label="주방"
              className="flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 shadow-sm transition-colors hover:bg-amber-50 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-950"
            >
              <CookingPot size={15} weight="duotone" aria-hidden />
              <span className="hidden sm:inline">주방</span>
            </button>
            <button
              type="button"
              onClick={refresh}
              className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              새로고침
            </button>
          </div>
        }
      />
      <LifeFestivalBadge activity="farming" />
      <LifeMajorBadge activity="farming" />

      <ProductionJobAdvanceNotice
        refreshKey={farm ? farmingLevelForState(farm) : 0}
      />
      {farm ? (
        <LifeLevelMilestoneNotice
          activity="farming"
          level={farmingLevelForState(farm)}
        />
      ) : null}

      <section className={`${SURFACE_CARD} overflow-clip`}>
        {loading ? (
          <div className="px-4 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            농장 상태를 불러오는 중...
          </div>
        ) : farm ? (
          <div>
            <TabBar
              tabs={farmTabs}
              active={activeSection}
              onChange={selectFarmSection}
              ariaLabel="농장 섹션"
              variant="underline"
              scrollable
              className="sticky top-16 z-20 bg-white px-1 dark:bg-zinc-900"
            />

            <div className="p-4">
              {activeSection === "home" ? (
                <FarmHome
                  farm={farm}
                  busyPlotUpgrade={busyPlotUpgrade}
                  readyPlotCount={readyPlotCount}
                  readyRanchSlotCount={readyRanchSlotCount}
                  deliverableCount={deliverableCount}
                  affordableShopCount={affordableShopCount}
                  onBuyPlotUpgrade={buyPlotUpgrade}
                  onOpenKitchen={onOpenKitchen}
                  onNavigate={selectFarmSection}
                />
              ) : null}

              <div
                className={activeSection === "grow" ? "space-y-4" : "hidden"}
              >
                <CropSelector
                  crops={crops}
                  seeds={farm.seeds}
                  inventory={farm.inventory}
                  learnedSkillIds={learnedSkillIds}
                  selectedCropId={selectedCrop?.id ?? selectedCropId}
                  onSelect={setSelectedCropId}
                />

                <FarmBatchActionPanel
                  cropName={selectedCrop?.name ?? "선택한 작물"}
                  harvestCount={readyPlotIds.length}
                  plantCount={plantablePlotIds.length}
                  fertilizerCount={fertilizablePlotIds.length}
                  busyAction={busyPlotAction}
                  onHarvestAll={() => void harvestAll(readyPlotIds)}
                  onHarvestAndReplant={
                    lifePerkUnlocked(lifeRenown, "farm_replant")
                      ? () => void harvestAndReplant(readyPlots)
                      : undefined
                  }
                  onPlantAll={() =>
                    selectedCrop &&
                    void plantAll(plantablePlotIds, selectedCrop.id)
                  }
                  onFertilizeAll={() =>
                    void fertilizeAll(fertilizablePlotIds)
                  }
                />

                <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {farm.plots.map((plot) => (
                    <FarmPlotCard
                      key={plot.id}
                      plot={plot}
                      now={now}
                      crop={plot.cropId ? cropById.get(plot.cropId) : null}
                      selectedCrop={selectedCrop}
                      selectedCropLocked={selectedCropLocked}
                      selectedSeedCount={
                        selectedCrop ? (farm.seeds[selectedCrop.id] ?? 0) : 0
                      }
                      busy={
                        busyPlotAction !== null || busyPlotId === plot.id
                      }
                      fertilizerBalance={fertilizerBalance}
                      onPlant={() =>
                        selectedCrop && plant(plot.id, selectedCrop.id)
                      }
                      onHarvest={() => harvest(plot.id)}
                      onFertilize={() => fertilize(plot.id)}
                      onUproot={() => uproot(plot.id)}
                    />
                  ))}
                </div>
              </div>

              <div className={activeSection === "ranch" ? "space-y-4" : "hidden"}>
                <FarmRanchPanel
                  farm={farm}
                  now={now}
                  learnedSkillIds={learnedSkillIds}
                  busyFeedSlotId={busyRanchFeedSlotId}
                  busyCollect={busyRanchCollect}
                  busyUpgradeSlotId={busyRanchUpgradeSlotId}
                  busyRebuildSlotId={busyRanchRebuildSlotId}
                  onFeed={(slotId, amount) => void feedRanchSlot(slotId, amount)}
                  onCollect={() => void collectRanch()}
                  onUpgrade={(slotId, animalId) => void buyRanchSlot(slotId, animalId)}
                  onRebuild={(slotId, animalId) => void rebuildRanchSlot(slotId, animalId)}
                  busySwap={busyRanchSwap}
                  onSwap={(fromSlotId, toSlotId) => void swapRanchSlots(fromSlotId, toSlotId)}
                  breedingInfo={breedingInfo}
                  busyBreedSlotId={busyRanchBreedSlotId}
                  onBreed={(slotId) => void breedRanchSlot(slotId)}
                  onOpenLifeWorkshop={onOpenLifeWorkshop}
                />
              </div>

              <div
                className={
                  activeSection === "delivery" ? "space-y-4" : "hidden"
                }
              >
                <DeliveryBoard
                  deliveries={deliveries}
                  inventory={farm.inventory}
                  claimedIds={farm.deliveries.claimedIds}
                  dailyDeliveryCount={dailyDeliveryCount}
                  dailyDeliveryLimit={FARM_DAILY_DELIVERY_LIMIT}
                  busyDeliveryId={busyDeliveryId}
                  onDeliver={deliver}
                />

                <RareDeliveryBoard
                  deliveries={specialDeliveries}
                  inventory={farm.inventory}
                  busyDeliveryId={busySpecialDeliveryId}
                  onDeliver={deliverSpecial}
                />

                <WeeklyDeliveryBoard
                  deliveries={weeklyDeliveries}
                  inventory={farm.inventory}
                  claimedIds={farm.weekly.claimedIds}
                  busyDeliveryId={busyWeeklyDeliveryId}
                  onDeliver={deliverWeekly}
                />

                <InventoryPanel inventory={farm.inventory} />
              </div>

              <div
                className={
                  activeSection === "breeding" ? "space-y-4" : "hidden"
                }
              >
                <FarmBreedingPanel
                  farm={farm}
                  crops={crops}
                  info={breedingInfo}
                  busyCropId={busyBreedCropId}
                  onBreed={(cropId) => void breedCrop(cropId)}
                />
              </div>

              <div
                className={activeSection === "shop" ? "space-y-4" : "hidden"}
              >
                <FarmShopPanel
                  items={shopItems}
                  availableReputation={availableReputation}
                  learnedSkillIds={learnedSkillIds}
                  busyShopItemId={busyShopItemId}
                  onBuy={buyShopItem}
                />
                {endgameShop ? (
                  <FarmEndgameShopPanel
                    view={endgameShop}
                    availableReputation={availableReputation}
                    busyItemId={busyEndgameShopItemId}
                    onBuy={(itemId) => void buyEndgameShopItem(itemId)}
                  />
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="px-4 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            농장을 불러오지 못했습니다.
          </div>
        )}
      </section>
      {toast ? <FarmToastMessage toast={toast} onDismiss={clearNotice} /> : null}
    </PageShell>
  );
}

function FarmHome({
  farm,
  busyPlotUpgrade,
  readyPlotCount,
  readyRanchSlotCount,
  deliverableCount,
  affordableShopCount,
  onBuyPlotUpgrade,
  onOpenKitchen,
  onNavigate,
}: {
  farm: FarmState;
  busyPlotUpgrade: boolean;
  readyPlotCount: number;
  readyRanchSlotCount: number;
  deliverableCount: number;
  affordableShopCount: number;
  onBuyPlotUpgrade: () => void;
  onOpenKitchen: () => void;
  onNavigate: (section: FarmSectionKey) => void;
}) {
  return (
    <div className="space-y-4">
      <div className={`${SURFACE_INSET} flex flex-wrap items-center gap-3 p-3`}>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
          <PottedPlant size={24} weight="duotone" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            밭과 납품
          </h2>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            씨앗을 심고 작물을 수확한 뒤, 납품으로 농장 증표를 확보합니다.
            {" "}현재 씨앗 반환 확률 {farmingSeedReturnChancePct(farmingLevelForState(farm)).toFixed(1)}%.
            농사 레벨에 따라 30%에서 최대 55%까지 증가하며, 반환 성공 시 해당 씨앗을 1개 돌려받습니다.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenKitchen}
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-800 shadow-sm transition-colors hover:bg-amber-50 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-950"
        >
          <CookingPot size={18} weight="duotone" aria-hidden />
          주방으로 이동
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="농장 바로가기">
        <FarmHomeShortcut
          icon={<FlowerTulip size={18} weight="duotone" />}
          label="재배"
          status={readyPlotCount > 0 ? `${readyPlotCount}칸 수확` : "밭 확인"}
          onClick={() => onNavigate("grow")}
        />
        <FarmHomeShortcut
          icon={<PawPrint size={18} weight="duotone" />}
          label="목장"
          status={readyRanchSlotCount > 0 ? `${readyRanchSlotCount}칸 수확` : "축사 확인"}
          onClick={() => onNavigate("ranch")}
        />
        <FarmHomeShortcut
          icon={<Package size={18} weight="duotone" />}
          label="납품"
          status={deliverableCount > 0 ? `${deliverableCount}건 가능` : "의뢰 확인"}
          onClick={() => onNavigate("delivery")}
        />
        <FarmHomeShortcut
          icon={<Sparkle size={18} weight="duotone" />}
          label="상점"
          status={
            affordableShopCount > 0
              ? `${affordableShopCount}개 구매`
              : "상품 확인"
          }
          onClick={() => onNavigate("shop")}
        />
      </div>

      <FarmSummary farm={farm} />
      <FarmGrowthPanel
        farm={farm}
        busy={busyPlotUpgrade}
        onBuy={onBuyPlotUpgrade}
      />
    </div>
  );
}

function FarmHomeShortcut({
  icon,
  label,
  status,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  status: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${SURFACE_INSET} min-w-0 px-2 py-2.5 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50 dark:hover:border-emerald-800 dark:hover:bg-emerald-950`}
    >
      <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
        {icon}
        {label}
      </span>
      <span className="mt-1 block truncate text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
        {status}
      </span>
    </button>
  );
}

function FarmToastMessage({
  toast,
  onDismiss,
}: {
  toast: FarmToast;
  onDismiss: () => void;
}) {
  const ok = toast.tone === "ok";
  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className={`fixed bottom-[calc(var(--safe-area-bottom)+1rem+var(--game-bottom-nav,0px))] left-4 z-50 flex max-w-[min(24rem,calc(100vw-2rem))] items-start gap-2 rounded-md border px-4 py-3 text-base font-semibold leading-relaxed shadow-xl sm:left-6 ${
        ok
          ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-zinc-950 dark:text-emerald-100"
          : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-zinc-950 dark:text-rose-100"
      }`}
    >
      <span className="min-w-0 flex-1">{toast.text}</span>
      <button
        type="button"
        aria-label="알림 닫기"
        onClick={onDismiss}
        className="-mr-2 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-md opacity-60 transition hover:bg-black/5 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 dark:hover:bg-white/10"
      >
        <X size={17} weight="bold" aria-hidden />
      </button>
    </div>
  );
}

function FarmSummary({ farm }: { farm: FarmState }) {
  const farmingLevel = farmingLevelForState(farm);
  const maxLevel = farmingLevel >= LIFE_LEVEL_CAP;
  const levelStartXp = farmingLevelXpThreshold(farmingLevel);
  const nextLevelXp = farmingLevelXpThreshold(farmingLevel + 1);
  const farmingLevelProgress = maxLevel
    ? 1
    : Math.max(0, farm.stats.farmingXp - levelStartXp);
  const farmingLevelRequired = Math.max(1, nextLevelXp - levelStartXp);
  const farmingLevelProgressText = maxLevel
    ? "최종 숙련 달성 · MAX"
    : `${farmingLevelProgress.toLocaleString("ko-KR")} / ${farmingLevelRequired.toLocaleString("ko-KR")}`;

  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <SummaryTile
        icon={<Sparkle size={17} weight="duotone" />}
        label="농사 레벨"
        value={`Lv ${farmingLevel.toLocaleString("ko-KR")} / ${LIFE_LEVEL_CAP}`}
      />
      <SummaryTile
        icon={<Leaf size={17} weight="duotone" />}
        label="레벨 EXP"
        value={farmingLevelProgressText}
        progress={{
          value: farmingLevelProgress,
          max: farmingLevelRequired,
        }}
      />
      <SummaryTile
        icon={<Sparkle size={17} weight="duotone" />}
        label="농장 증표"
        value={`${farmAvailableReputation(farm).toLocaleString("ko-KR")}개`}
      />
      <SummaryTile
        icon={<Sparkle size={17} weight="duotone" />}
        label="희귀 수확 보정"
        value={`${farm.stats.rareMissStreak} / ${FARM_RARE_PITY_HARVESTS - 1}`}
        progress={{
          value: farm.stats.rareMissStreak,
          max: FARM_RARE_PITY_HARVESTS - 1,
        }}
      />
    </div>
  );
}

function FarmGrowthPanel({
  farm,
  busy,
  onBuy,
}: {
  farm: FarmState;
  busy: boolean;
  onBuy: () => void;
}) {
  const next = nextFarmPlotUpgrade(farm);
  const unlocked = farm.plots.length;
  const availableReputation = farmAvailableReputation(farm);
  const affordable = next ? availableReputation >= next.costReputation : false;
  return (
    <div className={`${SURFACE_INSET} px-3 py-2 text-sm shadow-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
          <PottedPlant size={17} weight="duotone" className="text-emerald-500" />
          농장 성장
        </div>
        <span className="rounded bg-white px-2 py-1 text-xs font-semibold text-emerald-700 dark:bg-zinc-900 dark:text-emerald-300">
          밭 {unlocked}/{FARM_MAX_PLOT_COUNT}칸
        </span>
      </div>
      {next ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {next.title} 구매 시 밭 {next.plotCount}칸을 사용할 수 있습니다. 비용
            증표 {next.costReputation}개 · 보유 {availableReputation}개
          </p>
          <button
            type="button"
            onClick={onBuy}
            disabled={!affordable || busy}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-zinc-800"
          >
            {busy ? "확장 중..." : affordable ? "밭 확장" : "증표 부족"}
          </button>
        </div>
      ) : (
        <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          현재 준비된 모든 밭을 사용할 수 있습니다.
        </p>
      )}
    </div>
  );
}

function SummaryTile({
  icon,
  label,
  value,
  progress,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  progress?: { value: number; max: number };
}) {
  const progressPct = progress
    ? Math.max(0, Math.min(100, (progress.value / Math.max(1, progress.max)) * 100))
    : 0;

  return (
    <div className={`${SURFACE_INSET} px-3 py-2 text-zinc-900 shadow-sm dark:text-zinc-100`}>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-base font-black tabular-nums">{value}</div>
      {progress ? (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={progress.max}
          aria-valuenow={progress.value}
          aria-valuetext={value}
          className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-900"
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
