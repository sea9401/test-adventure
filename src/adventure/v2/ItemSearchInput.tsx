"use client";

import { MagnifyingGlass, X } from "@phosphor-icons/react";

export function ItemSearchInput({
  value,
  onChange,
  label,
  placeholder = "현재 분류에서 아이템 이름 검색",
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
}) {
  // 테두리와 여백은 입력칸이 직접 가진다. 바깥 상자에 두면 테두리 바로 안쪽과 돋보기 자리가
  // 눌러도 입력이 시작되지 않는 빈 자리가 된다. 상자는 label이라 남는 자리도 입력칸으로 이어진다.
  return (
    <label className="relative block">
      <MagnifyingGlass
        size={18}
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        className="w-full rounded-lg border border-zinc-300 bg-white py-2 pl-9.5 pr-9 text-sm text-zinc-900 outline-none [&::-webkit-search-cancel-button]:appearance-none focus:border-focus focus:ring-2 focus:ring-inset focus:ring-focus dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
      />
      {value && (
        <button
          type="button"
          aria-label={`${label} 초기화`}
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 focus:ring-2 focus:ring-focus dark:text-zinc-400"
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </label>
  );
}
