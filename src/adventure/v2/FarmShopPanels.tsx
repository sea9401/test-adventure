"use client";

import { useEffect } from "react";
import { Sparkle } from "@phosphor-icons/react";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import {
  FARM_CROPS,
  farmAvailableReputation,
  type FarmCropId,
  type FarmItemId,
  type FarmSeedInventory,
  type FarmShopItem,
} from "./farm";
import { FarmEndgameShopPanel } from "./FarmEndgameShopPanel";
import { useFarm } from "./useFarm";
import {
  FARM_TOAST_MS,
  ITEM_LABELS,
  FarmItemImage,
  formatSeedRewards,
} from "./farmPanelShared";

/** 통합 교환소에서 농장 전체 화면을 불러오지 않고 상점만 노출한다. */
export function FarmExchangeShopPanel() {
  const {
    loading,
    error,
    notice,
    farm,
    learnedSkillIds,
    shopItems,
    endgameShop,
    busyShopItemId,
    busyEndgameShopItemId,
    clearNotice,
    refresh,
    buyShopItem,
    buyEndgameShopItem,
  } = useFarm();
  const availableReputation = farm ? farmAvailableReputation(farm) : 0;
  const shopNotice =
    notice?.kind === "shop"
      ? `${notice.result.title} 구매 완료. 농장 증표 ${notice.result.costReputation}개를 사용했습니다.`
      : notice?.kind === "endgameShop"
        ? `${notice.result.title} 구매 완료. 농장 증표 ${notice.result.costReputation.toLocaleString("ko-KR")}개를 사용해 ${notice.result.rewardText}를 받았습니다.`
      : notice?.kind === "error"
        ? notice.text
        : null;

  useEffect(() => {
    if (!shopNotice) return;
    const timeoutId = window.setTimeout(clearNotice, FARM_TOAST_MS);
    return () => window.clearTimeout(timeoutId);
  }, [clearNotice, shopNotice]);

  return (
    <section className="space-y-3 text-zinc-900 dark:text-zinc-100">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          납품으로 모은 농장 증표를 씨앗과 농장 물품으로 교환합니다.
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="shrink-0 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          새로고침
        </button>
      </div>

      {shopNotice ? (
        <p
          className={`rounded-md border px-3 py-2 text-sm ${
            notice?.kind === "error"
              ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-zinc-950 dark:text-amber-200"
              : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-zinc-950 dark:text-emerald-300"
          }`}
        >
          {shopNotice}
        </p>
      ) : null}

      {loading && !farm ? (
        <div className={`${SURFACE_CARD} px-4 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400`}>
          농장 상점을 불러오는 중...
        </div>
      ) : farm ? (
        <div className="space-y-3">
          <FarmShopPanel
            items={shopItems}
            availableReputation={availableReputation}
            learnedSkillIds={learnedSkillIds}
            busyShopItemId={busyShopItemId}
            onBuy={(itemId) => void buyShopItem(itemId)}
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
      ) : (
        <div className={`${SURFACE_CARD} space-y-3 px-4 py-6 text-center text-sm`}>
          <p className="text-rose-600 dark:text-rose-300">
            {error ?? "농장 상점을 불러오지 못했습니다."}
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded-md border border-zinc-300 px-3 py-1.5 font-semibold dark:border-zinc-700"
          >
            다시 시도
          </button>
        </div>
      )}
    </section>
  );
}

export function FarmShopPanel({
  items,
  availableReputation,
  learnedSkillIds,
  busyShopItemId,
  onBuy,
}: {
  items: FarmShopItem[];
  availableReputation: number;
  learnedSkillIds: readonly string[];
  busyShopItemId: string | null;
  onBuy: (itemId: string) => void;
}) {
  return (
    <div className="rounded-md border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          <Sparkle size={17} weight="duotone" className="text-emerald-500" />
          농장 증표 상점
        </div>
        <span className="rounded bg-zinc-100 px-2 py-1 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          사용 가능 {availableReputation.toLocaleString("ko-KR")}
        </span>
      </div>
      <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
        할인된 씨앗 묶음 또는 필요한 씨앗 1개 단품을 선택합니다.
      </p>
      <div className="grid gap-2 lg:grid-cols-3">
        {items.map((item) => {
          const affordable = availableReputation >= item.costReputation;
          const locked = Boolean(
            item.requiredSkillId &&
              !learnedSkillIds.includes(item.requiredSkillId),
          );
          const busy = busyShopItemId === item.id;
          const previewCropId = firstSeedCropId(item.rewardSeeds);
          const previewItemId = previewCropId
            ? FARM_CROPS[previewCropId].itemId
            : null;
          return (
            <div
              key={item.id}
              className="flex min-h-[11rem] flex-col rounded-md border border-zinc-200 bg-white p-3 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <div className="flex items-start gap-3">
                {previewItemId ? (
                  <FarmItemImage
                    itemId={previewItemId}
                    alt={ITEM_LABELS[previewItemId]}
                    className="h-11 w-11"
                  />
                ) : null}
                <div className="min-w-0 font-bold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </div>
              </div>
              <p className="mt-1 min-h-[2.5rem] text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {item.note}
              </p>
              <div className="mt-3 rounded-md bg-zinc-50 px-2.5 py-2 text-xs dark:bg-zinc-900">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">비용</span>
                  <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                    증표 {item.costReputation}개
                  </span>
                </div>
                <div className="mt-1 flex justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">획득</span>
                  <span className="text-right font-semibold text-emerald-700 dark:text-emerald-300">
                    {formatSeedRewards(item.rewardSeeds)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onBuy(item.id)}
                disabled={locked || !affordable || busy}
                className="mt-auto rounded-md bg-emerald-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-zinc-800"
              >
                {busy
                  ? "구매 중..."
                  : locked
                    ? `${item.requiredSkillName ?? "농부 기술"} 필요`
                    : affordable
                      ? "구매하기"
                      : "증표 부족"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function InventoryPanel({
  inventory,
}: {
  inventory: Partial<Record<FarmItemId, number>>;
}) {
  const entries = Object.entries(inventory).filter(([, count]) => (count ?? 0) > 0) as [
    FarmItemId,
    number,
  ][];
  return (
    <div className="rounded-md border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        <Sparkle size={17} weight="duotone" className="text-emerald-500" />
        농장 보관함
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          아직 수확한 작물이 없습니다.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {entries.map(([itemId, count]) => (
            <div
              key={itemId}
              className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <FarmItemImage
                  itemId={itemId}
                  alt={ITEM_LABELS[itemId] ?? itemId}
                  className="h-9 w-9"
                />
                <span className="truncate font-medium text-zinc-800 dark:text-zinc-100">
                  {ITEM_LABELS[itemId] ?? itemId}
                </span>
              </span>
              <span className="font-bold text-emerald-700 dark:text-emerald-300">
                {count.toLocaleString("ko-KR")}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function firstSeedCropId(seeds: FarmSeedInventory): FarmCropId | null {
  return (
    (Object.entries(seeds).find(([, count]) => (count ?? 0) > 0)?.[0] as
      | FarmCropId
      | undefined) ?? null
  );
}
