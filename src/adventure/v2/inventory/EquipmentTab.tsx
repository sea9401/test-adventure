"use client";

import {
  useId,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { createPortal } from "react-dom";
import { CaretDown } from "@phosphor-icons/react";
import { Pagination } from "@/components/ui/Pagination";
import { Button } from "@/components/ui/Button";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { usePagination } from "@/lib/usePagination";
import {
  V2_EQUIPMENT,
  isUnique,
  type V2EquipInstance,
  type V2EquipSlot,
} from "@/adventure/data/v2/v2Equipment";
import {
  selectBulkSell,
  type BulkSellOpts,
} from "@/adventure/data/v2/v2EquipVariance";
import { type ItemCardAnchor } from "../V2ItemCard";
import {
  V2_ITEM_TABS,
  sortEquipInstances,
  type SortMode,
} from "../v2ItemListShared";
import { EquipmentCardGrid } from "./EquipmentCardGrid";
import { matchesEquipmentSearch } from "../itemSearch";

export type EquipmentLockFilter = "all" | "locked" | "unlocked";

// 버튼을 누를 때마다 전체 → 잠금만 → 미잠금만 → 전체 순서로 바뀐다.
const NEXT_LOCK_FILTER: Record<EquipmentLockFilter, EquipmentLockFilter> = {
  all: "locked",
  locked: "unlocked",
  unlocked: "all",
};

// 인벤토리·대장간 공용 잠금 보기 버튼.
export function EquipmentLockFilterButton({
  value,
  onChange,
  totalCount,
  lockedCount,
}: {
  value: EquipmentLockFilter;
  onChange: (next: EquipmentLockFilter) => void;
  totalCount: number;
  lockedCount: number;
}) {
  return (
    <Button
      type="button"
      onClick={() => onChange(NEXT_LOCK_FILTER[value])}
      aria-pressed={value !== "all"}
      variant={value !== "all" ? "primary" : "secondary"}
      size="sm"
      className="shrink-0"
    >
      {value === "unlocked"
        ? `미잠금만 보기 (${totalCount - lockedCount})`
        : `잠금만 보기 (${lockedCount})`}
    </Button>
  );
}

// 걸러 보기 칩 — 누르면 목록이 바뀌는 상태 표시라, 일을 시키는 버튼(네모)과 모양을 달리해 둥글게 둔다.
function FilterChip({
  pressed,
  onClick,
  tone = "default",
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  /** new = 새 장비 칩. 눈에 띄도록 붉은 계열을 쓴다. */
  tone?: "default" | "new";
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-[0.8125rem] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
        tone === "new"
          ? pressed
            ? "border-rose-600 bg-rose-600 font-bold text-white"
            : "border-rose-300 bg-rose-50 font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200 dark:hover:bg-rose-900"
          : pressed
          ? "border-primary-border bg-primary text-on-primary"
          : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}

function isUniqueInstance(instance: V2EquipInstance): boolean {
  const item = V2_EQUIPMENT[instance.id];
  return item !== undefined && isUnique(item);
}

export type EquipmentSaleSelection = {
  active: boolean;
  selectedIids: ReadonlySet<string>;
  selectedCount: number;
  selectedGold: number;
  onStart: () => void;
  onCancel: () => void;
  onToggle: (inst: V2EquipInstance) => void;
  onConfirm: () => void;
};

// 같은 부위 장비를 골라 한 표로 비교한다(건의 #792). 장착 장비는 기준으로 자동 포함.
export type EquipmentCompareSelection = {
  active: boolean;
  selectedIids: ReadonlySet<string>;
  max: number;
  onStart: () => void;
  onCancel: () => void;
  onToggle: (inst: V2EquipInstance) => void;
  onConfirm: () => void;
};

// 여러 장비를 골라 한 번에 잠그거나 푼다(건의 #859). 잠긴 장비와 장착 장비도 고를 수 있다.
export type EquipmentLockSelection = {
  active: boolean;
  selectedIids: ReadonlySet<string>;
  max: number;
  onStart: () => void;
  onCancel: () => void;
  onToggle: (inst: V2EquipInstance) => void;
  onApply: (locked: boolean) => void;
};

const INVENTORY_SORT_OPTIONS: ReadonlyArray<{
  key: SortMode;
  label: string;
}> = [
  { key: "default", label: "기본 · 종류별" },
  { key: "acquired", label: "최근 획득 · 최신부터" },
  { key: "tier", label: "티어 · 높은순" },
  { key: "roll", label: "품질 · 높은순" },
  { key: "power", label: "위력 · 높은순" },
  { key: "locked", label: "잠금 우선 · 잠금부터" },
];

// 장비 슬롯 탭(무기/갑옷/장갑/신발/반지/목걸이) — 일괄 판매 컨트롤 + 정렬 버튼 +
// 보유 장비 카드 그리드 + 페이지네이션. 정렬·일괄판매 임계값 상태는 코디네이터(부모)가
// 보유하고, 탭-로컬 정렬/페이지네이션만 여기서 파생한다(거동 불변).
export function EquipmentTab({
  search = "",
  actionSlot,
  slot,
  instances,
  equippedIid,
  busy,
  sortMode,
  setSortMode,
  lockFilter,
  setLockFilter,
  uniqueOnly = false,
  setUniqueOnly,
  newIids,
  newOnly = false,
  setNewOnly,
  sellQualityPct,
  setSellQualityPct,
  pageSize,
  frontierDepth,
  onBulkSell,
  onOpenCard,
  onRegisterCodex,
  codexBulk,
  selection,
  compare,
  lockSelection,
  onLockUniques,
}: {
  search?: string;
  /**
   * 작업 버튼을 끼워 넣을 자리(인벤토리의 검색 칸 옆). 화면이 자리를 만들면 그 요소를,
   * 아직 준비 전이면 null 을 준다. 주지 않으면 버튼을 이 부품 안에 직접 그린다.
   */
  actionSlot?: HTMLElement | null;
  slot: V2EquipSlot;
  instances: V2EquipInstance[];
  equippedIid: string | null;
  busy: string | null;
  sortMode: SortMode;
  setSortMode: Dispatch<SetStateAction<SortMode>>;
  lockFilter: EquipmentLockFilter;
  setLockFilter: (next: EquipmentLockFilter) => void;
  /** 유니크만 보기(건의 #821) — 잠금 필터·검색과 함께 적용된다. */
  uniqueOnly?: boolean;
  setUniqueOnly?: (next: boolean) => void;
  /** 마지막으로 이 분류를 본 뒤에 얻은 장비(장착 중인 것은 빼고 넘긴다). 주지 않으면 새 장비 표시를 하지 않는다. */
  newIids?: ReadonlySet<string>;
  newOnly?: boolean;
  setNewOnly?: (next: boolean) => void;
  sellQualityPct: number;
  setSellQualityPct: Dispatch<SetStateAction<number>>;
  pageSize: number;
  frontierDepth: number;
  onBulkSell: (opts: BulkSellOpts, label: string) => void;
  onOpenCard: (inst: V2EquipInstance, anchor: ItemCardAnchor) => void;
  onRegisterCodex: (inst: V2EquipInstance) => void;
  codexBulk?: {
    registerableCount: number;
    onStart: () => void;
  };
  selection: EquipmentSaleSelection;
  compare?: EquipmentCompareSelection;
  lockSelection?: EquipmentLockSelection;
  /** 유니크 전부 잠금(건의 #859). 이 부위의 잠기지 않은 유니크 개체 iid 를 넘긴다. */
  onLockUniques?: (iids: string[]) => void;
}) {
  const tabLabel = V2_ITEM_TABS.find((t) => t.key === slot)?.label ?? "";
  const [bulkOpen, setBulkOpen] = useState(false);
  const bulkPanelId = useId();

  const sortedInstances: V2EquipInstance[] = useMemo(
    () => sortEquipInstances(instances, sortMode),
    [instances, sortMode],
  );
  const newCount = newIids?.size ?? 0;
  // 새 장비가 없어지면(분류를 떠났다 돌아옴) 칩이 사라지므로 걸러 보기도 함께 풀린 것으로 본다.
  const showNewOnly = newOnly && newCount > 0;
  const tabInstances = useMemo(
    () =>
      sortedInstances.filter((instance) =>
        (lockFilter === "all" || (instance.locked === true) === (lockFilter === "locked")) &&
        (!uniqueOnly || isUniqueInstance(instance)) &&
        (!showNewOnly || newIids?.has(instance.iid) === true) &&
        matchesEquipmentSearch(instance.id, search),
      ),
    [lockFilter, uniqueOnly, showNewOnly, newIids, sortedInstances, search],
  );
  const comparing = compare?.active === true;
  const compareCount = compare?.selectedIids.size ?? 0;
  // 장착 장비가 기준 열로 들어가므로 후보 1개면 충분하다. 없으면 2개부터.
  const compareReady = compareCount >= (equippedIid ? 1 : 2);
  const lockedCount = useMemo(
    () => instances.filter((instance) => instance.locked === true).length,
    [instances],
  );
  const uniqueCount = useMemo(
    () => instances.filter(isUniqueInstance).length,
    [instances],
  );
  const locking = lockSelection?.active === true;
  const lockPickCount = lockSelection?.selectedIids.size ?? 0;
  const unlockedUniqueIids = useMemo(
    () =>
      instances
        .filter((instance) => instance.locked !== true && isUniqueInstance(instance))
        .map((instance) => instance.iid),
    [instances],
  );

  // 목록이 길어지면 페이지로 나눈다(한 페이지 20개). 탭(슬롯)·정렬을 바꾸면 1페이지로 리셋
  //   (resetKey).
  const equipPager = usePagination(
    tabInstances,
    pageSize,
    `${slot}:${sortMode}:${lockFilter}:${uniqueOnly}:${showNewOnly}:${search}`,
  );
  const qualitySellCount = useMemo(
    () =>
      selectBulkSell(
        instances,
        equippedIid ? { [slot]: equippedIid } : {},
        { slot, belowPct: sellQualityPct },
      ).count,
    [equippedIid, instances, sellQualityPct, slot],
  );

  const picking = selection.active || comparing || locking;

  // 일괄 작업·비교 선택을 여는 버튼. 인벤토리에서는 검색 칸 옆 자리에 끼워 넣는다.
  const actionsButton =
    instances.length > 0 && !picking ? (
      <Button
        variant="secondary"
        size="sm"
        aria-label="일괄 작업"
        aria-expanded={bulkOpen}
        aria-controls={bulkPanelId}
        onClick={() => setBulkOpen((open) => !open)}
        className="shrink-0"
      >
        작업
        <CaretDown
          size={14}
          aria-hidden
          className={`transition-transform ${bulkOpen ? "rotate-180" : ""}`}
        />
      </Button>
    ) : null;

  return (
    <>
      {actionSlot === undefined ? (
        actionsButton ? (
          <div className="flex justify-end">{actionsButton}</div>
        ) : null
      ) : actionSlot ? (
        createPortal(actionsButton, actionSlot)
      ) : null}
      {instances.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="장비 정렬 기준"
              value={sortMode}
              onChange={(event) =>
                setSortMode(event.currentTarget.value as SortMode)
              }
              className="min-h-9 w-[8.75rem] shrink-0 rounded-full border border-zinc-300 bg-white py-1 pl-3 pr-7 text-[0.8125rem] font-medium text-zinc-700 [color-scheme:light] outline-none focus:ring-2 focus:ring-focus sm:w-auto dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:[color-scheme:dark]"
            >
              {INVENTORY_SORT_OPTIONS.map((option) => (
                <option
                  key={option.key}
                  value={option.key}
                  className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {option.label}
                </option>
              ))}
            </select>
            <FilterChip
              pressed={lockFilter !== "all"}
              onClick={() => setLockFilter(NEXT_LOCK_FILTER[lockFilter])}
            >
              {lockFilter === "unlocked"
                ? `미잠금만 ${instances.length - lockedCount}`
                : lockFilter === "locked"
                  ? `잠금만 ${lockedCount}`
                  : `잠금 ${lockedCount}`}
            </FilterChip>
            {setUniqueOnly ? (
              <FilterChip
                pressed={uniqueOnly}
                onClick={() => setUniqueOnly(!uniqueOnly)}
              >
                {uniqueOnly ? `유니크만 ${uniqueCount}` : `유니크 ${uniqueCount}`}
              </FilterChip>
            ) : null}
            {newCount > 0 && setNewOnly ? (
              <FilterChip
                tone="new"
                pressed={showNewOnly}
                onClick={() => setNewOnly(!showNewOnly)}
              >
                {showNewOnly ? `새 장비만 ${newCount}` : `새 장비 ${newCount}`}
              </FilterChip>
            ) : null}
            <span className="ml-auto text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {tabInstances.length.toLocaleString()}개
            </span>
          </div>
          {showNewOnly ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              마지막으로 {tabLabel} 분류를 본 뒤에 얻은 장비입니다. 이 분류를 떠나면 표시가 지워집니다.
            </p>
          ) : null}
          {selection.active ? (
            <p className="text-sm font-medium text-rose-600 dark:text-rose-300">
              판매할 장비를 선택하세요
            </p>
          ) : comparing ? (
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              비교할 장비를 최대 {compare.max}개 고르세요.
              {equippedIid ? " 장착 중인 장비는 자동으로 함께 비교됩니다." : ""}
            </p>
          ) : locking ? (
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              잠그거나 잠금을 풀 장비를 고르세요.
            </p>
          ) : null}
          {/* 일괄 작업 — 현재 탭 부위 전체 대상, 장착·잠금 장비는 제외(전 장비 판매 가능) */}
          {bulkOpen && !picking ? (
            <section
              id={bulkPanelId}
              aria-label="일괄 작업"
              className={`${SURFACE_INSET} space-y-3 p-3 text-sm`}
            >
              {search.trim() ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  일괄 판매·도감 일괄 등록·유니크 전부 잠금은 검색 결과와 관계없이 현재 부위 전체에
                  적용됩니다. 찾은 장비만 팔거나 잠그려면 선택 판매·선택 잠금을 이용해 주세요.
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {compare ? (
                  <Button
                    onClick={() => {
                      setBulkOpen(false);
                      compare.onStart();
                    }}
                    disabled={busy !== null}
                    size="sm"
                  >
                    비교 선택
                  </Button>
                ) : null}
                {codexBulk ? (
                  <Button
                    onClick={codexBulk.onStart}
                    disabled={busy !== null || codexBulk.registerableCount === 0}
                    size="sm"
                  >
                    도감 일괄 등록 ({codexBulk.registerableCount})
                  </Button>
                ) : null}
                <Button onClick={selection.onStart} disabled={busy !== null} size="sm">
                  선택 판매
                </Button>
                {lockSelection ? (
                  <Button
                    onClick={() => {
                      setBulkOpen(false);
                      lockSelection.onStart();
                    }}
                    disabled={busy !== null}
                    size="sm"
                  >
                    선택 잠금
                  </Button>
                ) : null}
                {onLockUniques ? (
                  <Button
                    onClick={() => onLockUniques(unlockedUniqueIids)}
                    disabled={busy !== null || unlockedUniqueIids.length === 0}
                    size="sm"
                  >
                    유니크 전부 잠금 ({unlockedUniqueIids.length})
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
                {/* 품질 임계값 직접 설정(0~100). 이 값 이하 품질만 일괄 판매. */}
                <label className="flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300">
                  품질
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    value={sellQualityPct}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => {
                      const value = Number(event.currentTarget.value);
                      setSellQualityPct(
                        Number.isFinite(value)
                          ? Math.max(0, Math.min(100, Math.floor(value)))
                          : 0,
                      );
                    }}
                    aria-label="일괄 판매 품질 임계값(%)"
                    className="min-h-10 w-14 rounded-lg border border-zinc-300 bg-white px-2 text-right text-sm tabular-nums text-zinc-700 [appearance:textfield] sm:min-h-9 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200"
                  />
                  %
                </label>
                <Button
                  onClick={() =>
                    onBulkSell(
                      { slot, belowPct: sellQualityPct },
                      `${tabLabel} 품질 ${sellQualityPct}% 이하`,
                    )
                  }
                  disabled={busy !== null || qualitySellCount === 0}
                  variant="danger"
                  size="sm"
                >
                  이하 판매 ({qualitySellCount})
                </Button>
                <Button
                  onClick={() =>
                    onBulkSell({ slot }, `${tabLabel} 미장착 전부`)
                  }
                  disabled={busy !== null}
                  variant="danger"
                  size="sm"
                >
                  미장착 전부 판매
                </Button>
              </div>
            </section>
          ) : null}
        </div>
      )}
      <EquipmentCardGrid
        cards={equipPager.pageItems.map((inst) => ({
          inst,
          isEquipped: equippedIid === inst.iid,
        }))}
        onOpenCard={onOpenCard}
        onRegisterCodex={onRegisterCodex}
        codexBusyIid={busy}
        saleSelection={
          comparing
            ? {
                active: true,
                selectedIids: compare.selectedIids,
                onToggle: compare.onToggle,
                purpose: "compare",
                max: compare.max,
              }
            : locking
              ? {
                  active: true,
                  selectedIids: lockSelection.selectedIids,
                  onToggle: lockSelection.onToggle,
                  purpose: "lock",
                  max: lockSelection.max,
                }
              : {
                  active: selection.active,
                  selectedIids: selection.selectedIids,
                  onToggle: selection.onToggle,
                }
        }
        recentlyAcquiredIid={
          sortMode === "acquired" ? tabInstances[0]?.iid : undefined
        }
        newIids={newIids}
        frontierDepth={frontierDepth}
        emptyState={
          search.trim()
            ? { title: "검색 결과가 없습니다", message: "다른 이름으로 검색하거나 검색어를 지워 주세요." }
            : uniqueOnly
            ? {
                title: "유니크 장비가 없습니다",
                message: "조건에 맞는 유니크 장비가 이 부위에 없습니다.",
              }
            : lockFilter === "locked"
            ? {
                title: "잠근 장비가 없습니다",
                message:
                  "장비 상세나 일괄 작업의 선택 잠금으로 잠그면 여기에 모아 볼 수 있습니다.",
              }
            : lockFilter === "unlocked"
            ? { title: "잠그지 않은 장비가 없습니다", message: "이 부위의 장비는 모두 잠겨 있습니다." }
            : undefined
        }
      />
      {selection.active ? (
        <div
          className={`${SURFACE_CARD} sticky bottom-[calc(env(safe-area-inset-bottom)+0.5rem+var(--game-bottom-nav,0px))] z-20 flex flex-wrap items-center justify-between gap-2 p-2.5`}
          aria-live="polite"
        >
          <div className="text-sm text-zinc-700 dark:text-zinc-200">
            <span className="font-semibold">선택 {selection.selectedCount}개</span>
            <span className="mx-1.5 text-zinc-400">·</span>
            예상 <span className="font-semibold tabular-nums">{selection.selectedGold.toLocaleString()}골드</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              onClick={selection.onCancel}
              disabled={busy !== null}
              variant="secondary"
              size="sm"
            >
              취소
            </Button>
            <Button
              onClick={selection.onConfirm}
              disabled={busy !== null || selection.selectedCount === 0}
              variant="danger"
              size="sm"
            >
              {busy === "selected-sell" ? "판매 중…" : "선택 판매"}
            </Button>
          </div>
        </div>
      ) : null}
      {comparing ? (
        <div
          className={`${SURFACE_CARD} sticky bottom-[calc(env(safe-area-inset-bottom)+0.5rem+var(--game-bottom-nav,0px))] z-20 flex flex-wrap items-center justify-between gap-2 p-2.5`}
          aria-live="polite"
        >
          <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
            선택 {compareCount}/{compare.max}개
          </span>
          <div className="flex items-center gap-1.5">
            <Button onClick={compare.onCancel} variant="secondary" size="sm">
              취소
            </Button>
            <Button
              onClick={compare.onConfirm}
              disabled={!compareReady}
              variant="primary"
              size="sm"
            >
              비교하기
            </Button>
          </div>
        </div>
      ) : null}
      {locking ? (
        <div
          className={`${SURFACE_CARD} sticky bottom-[calc(env(safe-area-inset-bottom)+0.5rem+var(--game-bottom-nav,0px))] z-20 flex flex-wrap items-center justify-between gap-2 p-2.5`}
          aria-live="polite"
        >
          <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
            선택 {lockPickCount}개
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              onClick={lockSelection.onCancel}
              disabled={busy !== null}
              variant="secondary"
              size="sm"
            >
              취소
            </Button>
            <Button
              onClick={() => lockSelection.onApply(false)}
              disabled={busy !== null || lockPickCount === 0}
              variant="secondary"
              size="sm"
            >
              잠금 해제
            </Button>
            <Button
              onClick={() => lockSelection.onApply(true)}
              disabled={busy !== null || lockPickCount === 0}
              variant="primary"
              size="sm"
            >
              잠금
            </Button>
          </div>
        </div>
      ) : null}
      <Pagination
        page={equipPager.page}
        pageCount={equipPager.pageCount}
        setPage={equipPager.setPage}
      />
    </>
  );
}
