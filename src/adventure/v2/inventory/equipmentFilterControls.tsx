"use client";

import type { ReactNode } from "react";
import {
  V2_EQUIPMENT,
  isUnique,
  type V2EquipInstance,
} from "@/adventure/data/v2/v2Equipment";
import type { SortMode } from "../v2ItemListShared";

// 보유 장비 목록의 정렬·걸러 보기 부품. 인벤토리와 거래소 판매 탭이 같은 것을 쓴다(건의 #938).

export type EquipmentSortOption = { key: SortMode; label: string };

export const INVENTORY_SORT_OPTIONS: ReadonlyArray<EquipmentSortOption> = [
  { key: "default", label: "기본 · 종류별" },
  { key: "acquired", label: "최근 획득 · 최신부터" },
  { key: "tier", label: "티어 · 높은순" },
  { key: "roll", label: "품질 · 높은순" },
  { key: "power", label: "위력 · 높은순" },
  { key: "enhance", label: "강화 · 높은순" },
  { key: "locked", label: "잠금 우선 · 잠금부터" },
];

// 잠긴 장비는 팔 수 없어 판매 목록에 나오지 않는다. 잠금 기준만 뺀다.
export const SELLABLE_SORT_OPTIONS: ReadonlyArray<EquipmentSortOption> =
  INVENTORY_SORT_OPTIONS.filter((option) => option.key !== "locked");

export const FILTER_SELECT_CLASS =
  "min-h-9 shrink-0 rounded-full border border-zinc-300 bg-white py-1 pl-3 pr-7 text-[0.8125rem] font-medium text-zinc-700 [color-scheme:light] outline-none focus:ring-2 focus:ring-focus dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:[color-scheme:dark]";

export const FILTER_OPTION_CLASS =
  "bg-white text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100";

export function EquipmentSortSelect({
  value,
  onChange,
  options = INVENTORY_SORT_OPTIONS,
}: {
  value: SortMode;
  onChange: (next: SortMode) => void;
  options?: ReadonlyArray<EquipmentSortOption>;
}) {
  return (
    <select
      aria-label="장비 정렬 기준"
      value={value}
      onChange={(event) => onChange(event.currentTarget.value as SortMode)}
      className={`${FILTER_SELECT_CLASS} w-[8.75rem] sm:w-auto`}
    >
      {options.map((option) => (
        <option key={option.key} value={option.key} className={FILTER_OPTION_CLASS}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

// 걸러 보기 칩 — 누르면 목록이 바뀌는 상태 표시라, 일을 시키는 버튼(네모)과 모양을 달리해 둥글게 둔다.
export function FilterChip({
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

export function isUniqueInstance(instance: V2EquipInstance): boolean {
  const item = V2_EQUIPMENT[instance.id];
  return item !== undefined && isUnique(item);
}
