"use client";

import type { Dispatch, SetStateAction } from "react";
import { Card } from "@/components/ui/Card";
import { Pagination } from "@/components/ui/Pagination";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import {
  type V2EquipInstance,
  type V2EquipRoll,
  type V2CraftedBy,
  type V2CraftQualityState,
} from "@/adventure/data/v2/v2Equipment";
import type { V2EnhanceState } from "@/adventure/data/v2/v2Enhance";
import type { SortMode } from "../v2ItemListShared";
import {
  EquipmentSortSelect,
  FILTER_OPTION_CLASS,
  FILTER_SELECT_CLASS,
  FilterChip,
  SELLABLE_SORT_OPTIONS,
} from "../inventory/equipmentFilterControls";
import { EquipmentListingCard } from "./EquipmentListingCard";
import { comparableEquipmentPriceStat } from "./equipmentPriceIntelligence";
import {
  marketplacePriceKeyForEquipInstance,
  priceStatForKey,
  type MarketplacePager,
  type PriceStat,
} from "./marketplaceShared";

type SellCraftFilter = "all" | "crafted" | "quality" | "masterwork" | "craftOnly";

const SELL_CRAFT_FILTER_OPTIONS: [SellCraftFilter, string][] = [
  ["all", "제작 구분 · 전체"],
  ["crafted", "제작품"],
  ["quality", "★ 제작품"],
  ["masterwork", "명장"],
  ["craftOnly", "전용"],
];

// 판매 탭 — 장비 슬롯. 빈 목록 안내 / 정렬·걸러 보기(인벤토리와 같은 부품) + 장비 카드 목록 + 페이지네이션.
export function MarketplaceEquipmentTab({
  searchActive = false,
  items,
  pager,
  sellSort,
  setSellSort,
  uniqueOnly,
  setUniqueOnly,
  uniqueCount,
  craftFilter,
  setCraftFilter,
  prices,
  setPrices,
  priceRef,
  busy,
  onListEquip,
  onOpenCard,
}: {
  searchActive?: boolean;
  items: V2EquipInstance[];
  pager: MarketplacePager<V2EquipInstance>;
  sellSort: SortMode;
  setSellSort: Dispatch<SetStateAction<SortMode>>;
  uniqueOnly: boolean;
  setUniqueOnly: (next: boolean) => void;
  /** 이 부위에서 팔 수 있는 유니크 수(다른 조건과 무관). */
  uniqueCount: number;
  craftFilter: SellCraftFilter;
  setCraftFilter: Dispatch<SetStateAction<SellCraftFilter>>;
  prices: Record<string, string>;
  setPrices: Dispatch<SetStateAction<Record<string, string>>>;
  priceRef: Record<string, PriceStat>;
  busy: boolean;
  onListEquip: (inst: V2EquipInstance) => void;
  onOpenCard: (
    itemId: string,
    roll: V2EquipRoll | undefined,
    enhance: V2EnhanceState | undefined,
    craftQuality: V2CraftQualityState | undefined,
    craftedBy: V2CraftedBy | undefined,
    el: HTMLElement,
  ) => void;
}) {
  if (items.length === 0 && craftFilter === "all" && !uniqueOnly && !searchActive) {
    return (
      <Card padding="sm">
        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          팔 수 있는 장비가 없어요. (장착·잠금 장비는 제외)
        </div>
      </Card>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <EquipmentSortSelect
          value={sellSort}
          onChange={setSellSort}
          options={SELLABLE_SORT_OPTIONS}
        />
        <FilterChip pressed={uniqueOnly} onClick={() => setUniqueOnly(!uniqueOnly)}>
          {uniqueOnly ? `유니크만 ${uniqueCount}` : `유니크 ${uniqueCount}`}
        </FilterChip>
        <select
          aria-label="제작품 구분"
          value={craftFilter}
          onChange={(e) => setCraftFilter(e.target.value as SellCraftFilter)}
          className={FILTER_SELECT_CLASS}
        >
          {SELL_CRAFT_FILTER_OPTIONS.map(([value, label]) => (
            <option key={value} value={value} className={FILTER_OPTION_CLASS}>
              {label}
            </option>
          ))}
        </select>
        <span className="ml-auto text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {items.length.toLocaleString()}개
        </span>
      </div>
      <div className={`${SURFACE_INSET} px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-200`}>
        제작품은 ★ 품질, 명장 표식, 제작 전용 여부에 따라 실거래가가 크게
        갈릴 수 있어요. 필터로 같은 계열만 묶어서 가격을 잡는 편이 안전합니다.
      </div>
      {items.length === 0 ? (
        <Card padding="sm">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {searchActive ? "검색 결과가 없습니다. 검색어를 지우거나 다른 이름으로 검색해 주세요." : "선택한 조건에 맞는 판매 가능 장비가 없어요."}
          </div>
        </Card>
      ) : (
        <>
          {pager.pageItems.map((inst) => {
            const priceKey = marketplacePriceKeyForEquipInstance(inst);
            const comparablePriceStat = comparableEquipmentPriceStat(
              priceRef,
              inst,
            );
            return (
              <EquipmentListingCard
                key={inst.iid}
                inst={inst}
                priceValue={prices[inst.iid] ?? ""}
                onPriceChange={(v) =>
                  setPrices((p) => ({ ...p, [inst.iid]: v }))
                }
                priceStat={
                  comparablePriceStat ??
                  priceStatForKey(priceRef, inst.id, priceKey)
                }
                priceScoped={
                  comparablePriceStat != null ||
                  (priceKey !== inst.id && !!priceRef[priceKey])
                }
                busy={busy}
                onList={() => onListEquip(inst)}
                onOpenCard={onOpenCard}
              />
            );
          })}
          <Pagination
            page={pager.page}
            pageCount={pager.pageCount}
            setPage={pager.setPage}
          />
        </>
      )}
    </div>
  );
}
