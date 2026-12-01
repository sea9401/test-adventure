"use client";

import { Package, Sparkle } from "@phosphor-icons/react";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import {
  FARM_WEEKLY_DELIVERY_LIMIT,
  maxFarmItemSets,
  type FarmDeliveryRequest,
  type FarmItemInventory,
  type FarmItemId,
  type FarmSeedInventory,
  type FarmSpecialDeliveryRequest,
  type FarmWeeklyDeliveryRequest,
} from "./farm";
import {
  ITEM_LABELS,
  FarmItemImage,
  formatSeedRewards,
  hasSeedRewards,
  hasRequiredItems,
} from "./farmPanelShared";

export function prioritizeDeliverable<T>(
  items: readonly T[],
  isDeliverable: (item: T) => boolean,
): T[] {
  const deliverable: T[] = [];
  const unavailable: T[] = [];

  for (const item of items) {
    (isDeliverable(item) ? deliverable : unavailable).push(item);
  }

  return [...deliverable, ...unavailable];
}

export function RareDeliveryBoard({
  deliveries,
  inventory,
  busyDeliveryId,
  onDeliver,
}: {
  deliveries: FarmSpecialDeliveryRequest[];
  inventory: FarmItemInventory;
  busyDeliveryId: string | null;
  onDeliver: (requestId: string, count: number) => void;
}) {
  const orderedDeliveries = prioritizeDeliverable(deliveries, (delivery) =>
    hasRequiredItems(inventory, delivery.requiredItems),
  );

  return (
    <div className="rounded-md border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        <Sparkle size={17} weight="duotone" className="text-emerald-500" />
        희귀 수확 납품
      </div>
      <div className="grid gap-2 lg:grid-cols-3">
        {orderedDeliveries.map((delivery) => {
          const deliverableCount = maxFarmItemSets(
            inventory,
            delivery.requiredItems,
          );
          const enough = deliverableCount > 0;
          const busy = busyDeliveryId === delivery.id;
          // 한 번에 하나씩만 요청해 연타로 요청 제한에 걸리지 않게 한다(건의 #814).
          const anyBusy = busyDeliveryId !== null;
          const previewItemId = firstItemId(delivery.requiredItems);
          return (
            <DeliveryRequestCard
              key={delivery.id}
              imageItemId={previewItemId}
              title={delivery.title}
              note={delivery.note}
              requirementText={formatItemRequirements(
                delivery.requiredItems,
                inventory,
              )}
              rewardText={formatFarmDeliveryReward(
                delivery.rewardReputation,
                delivery.rewardSeeds,
              )}
              buttonText={
                busy ? "납품 중..." : enough ? "희귀 납품" : "재료 부족"
              }
              disabled={!enough || anyBusy}
              onClick={() => onDeliver(delivery.id, 1)}
              secondaryAction={
                deliverableCount > 1
                  ? {
                      text: `모두 납품 (${deliverableCount.toLocaleString("ko-KR")}개)`,
                      disabled: anyBusy,
                      onClick: () => onDeliver(delivery.id, deliverableCount),
                    }
                  : undefined
              }
            />
          );
        })}
      </div>
    </div>
  );
}

export function WeeklyDeliveryBoard({
  deliveries,
  inventory,
  claimedIds,
  busyDeliveryId,
  onDeliver,
}: {
  deliveries: FarmWeeklyDeliveryRequest[];
  inventory: FarmItemInventory;
  claimedIds: string[];
  busyDeliveryId: string | null;
  onDeliver: (requestId: string) => void;
}) {
  const completedCount = Math.min(claimedIds.length, FARM_WEEKLY_DELIVERY_LIMIT);
  const limitReached = completedCount >= FARM_WEEKLY_DELIVERY_LIMIT;
  const orderedDeliveries = prioritizeDeliverable(
    deliveries,
    (delivery) =>
      !limitReached && !claimedIds.includes(delivery.id) &&
      hasRequiredItems(inventory, delivery.requiredItems),
  );

  return (
    <div className={`${SURFACE_CARD} p-3`}>
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        <Package size={17} weight="duotone" className="text-emerald-500" />
        주간 농장 납품
        <span className="ml-auto text-xs font-medium text-zinc-600 dark:text-zinc-300">
          {completedCount} / {FARM_WEEKLY_DELIVERY_LIMIT} 완료
        </span>
      </div>
      <p className="mb-3 text-xs text-zinc-600 dark:text-zinc-300">
        매주 전체 작물 중 서로 다른 {FARM_WEEKLY_DELIVERY_LIMIT}종을 납품할 수 있습니다. 납품한 작물이 이번 주 선택으로 기록됩니다.
      </p>
      <div className="grid gap-2 lg:grid-cols-3">
        {orderedDeliveries.map((delivery) => {
          const claimed = claimedIds.includes(delivery.id);
          const enough = hasRequiredItems(inventory, delivery.requiredItems);
          const busy = busyDeliveryId === delivery.id;
          const previewItemId = firstItemId(delivery.requiredItems);
          const rareCount = delivery.optionalRareItemId
            ? (inventory[delivery.optionalRareItemId] ?? 0)
            : 0;
          const rareBonus = delivery.optionalRareBonusReputation ?? 0;
          const bonusBreakdown = `기본 ${delivery.rewardReputation}개 + 보너스 ${rareBonus}개 = 총 ${delivery.rewardReputation + rareBonus}개`;
          const bonusText = !claimed && delivery.optionalRareItemId
            ? `${delivery.optionalRareItemName ?? ITEM_LABELS[delivery.optionalRareItemId]} ${rareCount.toLocaleString("ko-KR")}개 보유 · ${rareCount > 0
              ? `납품 시 1개 자동 사용 · 증표 ${bonusBreakdown}`
              : `미보유로 보너스 미적용 · 1개 보유 시 증표 ${bonusBreakdown}`}`
            : undefined;
          return (
            <DeliveryRequestCard
              key={delivery.id}
              imageItemId={previewItemId}
              title={delivery.title}
              note={delivery.note}
              requirementText={formatItemRequirements(
                delivery.requiredItems,
                inventory,
              )}
              rewardLabel={claimed ? "기본 보상" : "예상 보상"}
              rewardText={formatFarmDeliveryReward(
                delivery.rewardReputation + (!claimed && rareCount > 0 ? rareBonus : 0),
                delivery.rewardSeeds,
              )}
              bonusText={bonusText}
              buttonText={
                busy
                  ? "납품 중..."
                  : claimed
                    ? "이번 주 완료"
                    : limitReached
                      ? "이번 주 한도 도달"
                      : enough
                        ? "주간 납품"
                        : "재료 부족"
              }
              disabled={claimed || limitReached || !enough || busyDeliveryId !== null}
              onClick={() => onDeliver(delivery.id)}
            />
          );
        })}
      </div>
    </div>
  );
}

function DeliveryRequestCard({
  imageItemId,
  title,
  note,
  requirementText,
  rewardLabel = "보상",
  rewardText,
  bonusText,
  buttonText,
  disabled,
  onClick,
  secondaryAction,
}: {
  imageItemId: FarmItemId | null;
  title: string;
  note: string;
  requirementText: string;
  rewardLabel?: string;
  rewardText: string;
  bonusText?: string;
  buttonText: string;
  disabled: boolean;
  onClick: () => void;
  secondaryAction?: { text: string; disabled: boolean; onClick: () => void };
}) {
  return (
    <div className={`${SURFACE_CARD} flex min-h-[12rem] flex-col p-3 text-sm`}>
      <div className="flex items-start gap-3">
        {imageItemId ? (
          <FarmItemImage
            itemId={imageItemId}
            alt={ITEM_LABELS[imageItemId] ?? title}
            className="h-11 w-11"
          />
        ) : null}
        <div className="min-w-0 font-bold text-zinc-900 dark:text-zinc-100">
          {title}
        </div>
      </div>
      <p className="mt-1 min-h-[2.5rem] text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
        {note}
      </p>
      <div className={`${SURFACE_INSET} mt-3 px-2.5 py-2 text-xs`}>
        <div className="flex justify-between gap-2">
          <span className="text-zinc-500 dark:text-zinc-400">필요</span>
          <span className="text-right font-semibold text-zinc-800 dark:text-zinc-100">
            {requirementText}
          </span>
        </div>
        <div className="mt-1 flex justify-between gap-2">
          <span className="shrink-0 text-zinc-500 dark:text-zinc-400">{rewardLabel}</span>
          <span className="text-right font-semibold text-emerald-700 dark:text-emerald-300">
            {rewardText}
          </span>
        </div>
        {bonusText ? (
          <p className="mt-2 text-zinc-600 dark:text-zinc-300">
            선택 보너스: {bonusText}
          </p>
        ) : null}
      </div>
      <div className="mt-auto flex gap-2">
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          className="flex-1 rounded-md bg-emerald-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-zinc-800"
        >
          {buttonText}
        </button>
        {secondaryAction ? (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            disabled={secondaryAction.disabled}
            className="flex-1 rounded-md border border-emerald-600 px-3 py-2 text-sm font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:border-stone-200 disabled:text-stone-500 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950 dark:disabled:border-zinc-800"
          >
            {secondaryAction.text}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function DeliveryBoard({
  deliveries,
  inventory,
  claimedIds,
  dailyDeliveryCount,
  dailyDeliveryLimit,
  busyDeliveryId,
  onDeliver,
}: {
  deliveries: FarmDeliveryRequest[];
  inventory: Partial<Record<FarmItemId, number>>;
  claimedIds: string[];
  dailyDeliveryCount: number;
  dailyDeliveryLimit: number;
  busyDeliveryId: string | null;
  onDeliver: (requestId: string) => void;
}) {
  const dailyLimitReached = dailyDeliveryCount >= dailyDeliveryLimit;
  const orderedDeliveries = prioritizeDeliverable(
    deliveries,
    (delivery) =>
      !dailyLimitReached &&
      !claimedIds.includes(delivery.id) &&
      (inventory[delivery.requiredItemId] ?? 0) >= delivery.requiredQuantity,
  );

  return (
    <div className="rounded-md border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          <Package size={17} weight="duotone" className="text-emerald-500" />
          납품 게시판
        </div>
        <span className="rounded bg-zinc-100 px-2 py-1 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          오늘 {dailyDeliveryCount}/{dailyDeliveryLimit}
        </span>
      </div>
      <div className="grid gap-2 lg:grid-cols-3">
        {orderedDeliveries.map((delivery) => {
          const have = inventory[delivery.requiredItemId] ?? 0;
          const claimed = claimedIds.includes(delivery.id);
          const enough = have >= delivery.requiredQuantity;
          const busy = busyDeliveryId === delivery.id;
          return (
            <div
              key={delivery.id}
              className="flex min-h-[12rem] flex-col rounded-md border border-zinc-200 bg-white p-3 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <div className="flex items-start gap-3">
                <FarmItemImage
                  itemId={delivery.requiredItemId}
                  alt={delivery.requiredItemName}
                  className="h-11 w-11"
                />
                <div className="min-w-0 font-bold text-zinc-900 dark:text-zinc-100">
                  {delivery.title}
                </div>
              </div>
              <p className="mt-1 min-h-[2.5rem] text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {delivery.note}
              </p>
              <div className="mt-3 rounded-md bg-zinc-50 px-2.5 py-2 text-xs dark:bg-zinc-900">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">필요</span>
                  <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                    {delivery.requiredItemName} {have}/
                    {delivery.requiredQuantity}
                  </span>
                </div>
                <div className="mt-1 flex justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">보상</span>
                  <span className="text-right font-semibold text-emerald-700 dark:text-emerald-300">
                    증표 {delivery.rewardReputation}개
                    {hasSeedRewards(delivery.rewardSeeds)
                      ? ` · ${formatSeedRewards(delivery.rewardSeeds)}`
                      : ""}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDeliver(delivery.id)}
                disabled={dailyLimitReached || claimed || !enough || busy}
                className="mt-auto rounded-md bg-emerald-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-zinc-800"
              >
                {busy
                  ? "납품 중..."
                  : dailyLimitReached && !claimed
                    ? "오늘 마감"
                    : claimed
                    ? "오늘 완료"
                    : enough
                      ? "납품하기"
                      : "재료 부족"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatFarmDeliveryReward(
  reputation: number,
  seeds: FarmSeedInventory,
): string {
  const seedText = hasSeedRewards(seeds) ? formatSeedRewards(seeds) : "";
  return seedText
    ? `농장 증표 ${reputation}개 · ${seedText}`
    : `농장 증표 ${reputation}개`;
}

function firstItemId(items: FarmItemInventory): FarmItemId | null {
  return (
    (Object.entries(items).find(([, count]) => (count ?? 0) > 0)?.[0] as
      | FarmItemId
      | undefined) ?? null
  );
}

function formatItemRequirements(
  requirements: FarmItemInventory,
  inventory: FarmItemInventory,
): string {
  const entries = Object.entries(requirements).filter(
    ([, count]) => (count ?? 0) > 0,
  ) as [FarmItemId, number][];
  if (entries.length === 0) return "없음";
  return entries
    .map(([itemId, count]) => {
      const have = inventory[itemId] ?? 0;
      return `${ITEM_LABELS[itemId] ?? itemId} ${have}/${count}`;
    })
    .join(", ");
}
