"use client";

import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ItemSearchInput } from "../ItemSearchInput";
import { SECRET_GROUP_LABEL, type SecretOwnedFilter } from "./skillSecretViewModel";

const SELECT = "min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-600 dark:bg-zinc-900";
const VIEWS = [
  { key: "equipped", label: "장착한 스킬" },
  { key: "all", label: "전체" },
] as const;
const GROUPS = Object.keys(SECRET_GROUP_LABEL) as SecretOwnedFilter["groupBy"][];

/** 가진 비결 거르기: 장착한 스킬만 또는 전체, 이름으로 찾기, 묶는 기준. */
export function SkillSecretFilterBar({
  filter,
  onFilter,
}: {
  filter: SecretOwnedFilter;
  onFilter: (next: SecretOwnedFilter) => void;
}) {
  return (
    <div className="space-y-2">
      <SegmentedControl ariaLabel="보기" value={filter.view} onChange={(view) => onFilter({ ...filter, view })} options={VIEWS} />
      <ItemSearchInput
        label="비결 찾기"
        placeholder="스킬 이름이나 비결 이름"
        value={filter.query}
        onChange={(query) => onFilter({ ...filter, query })}
      />
      <select
        aria-label="묶어 보기"
        className={SELECT}
        value={filter.groupBy}
        onChange={(event) => onFilter({ ...filter, groupBy: event.target.value as SecretOwnedFilter["groupBy"] })}
      >
        {GROUPS.map((key) => <option key={key} value={key}>{SECRET_GROUP_LABEL[key]} 묶어 보기</option>)}
      </select>
    </div>
  );
}
