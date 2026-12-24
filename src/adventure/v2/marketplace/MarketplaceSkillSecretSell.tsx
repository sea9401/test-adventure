"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Scroll } from "@phosphor-icons/react";
import {
  SKILL_SECRET_GRADES,
  SKILL_SECRET_GRADE_LABEL,
  skillSecretDisplayName,
  skillSecretKind,
  skillSecretKindTargetName,
} from "@/adventure/data/v2/skillSecrets";
import { skillSecretMatchesSearch } from "@/adventure/v2/skillSecrets/skillSecretSearch";
import { SKILL_SECRET_GRADE_TONE } from "@/adventure/v2/skillSecrets/skillSecretViewModel";
import type { SkillSecretItem, SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { PriceInput } from "./marketplaceShared";

/** 거래소에 올릴 수 있는 룬: 묶이지 않고, 잠기지 않고, 칸에 끼지 않은 것. 높은 등급, 높은 수치 순. */
export function sellableSkillSecrets(save: SkillSecretSave): SkillSecretItem[] {
  const slotted = new Set(save.slots.filter((iid): iid is string => iid !== null));
  return save.items
    .filter((item) => !item.bound && !item.locked && !slotted.has(item.iid))
    .sort((a, b) =>
      SKILL_SECRET_GRADES.indexOf(b.grade) - SKILL_SECRET_GRADES.indexOf(a.grade) ||
      a.kindId.localeCompare(b.kindId) ||
      b.value - a.value,
    );
}

/** 거래소 판매 분류에서 쓸 내 룬. 켜질 때 한 번 읽고, 등록한 뒤 다시 읽는다. */
export function useOwnedSkillSecrets(enabled: boolean): { save: SkillSecretSave | null; reload: () => Promise<void> } {
  const [save, setSave] = useState<SkillSecretSave | null>(null);
  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/v2/skill-secrets", { cache: "no-store" });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; save?: SkillSecretSave } | null;
      if (data?.ok && data.save && Array.isArray(data.save.items)) setSave(data.save);
    } catch {
      // 못 읽으면 빈 목록 안내가 남는다. 다시 분류를 열면 또 읽는다.
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 판매 분류를 열 때 서버의 룬 저장을 읽는다
    if (enabled) void reload();
  }, [enabled, reload]);
  return { save, reload };
}

export function MarketplaceSkillSecretSell({
  save,
  search = "",
  prices,
  setPrices,
  busy,
  onList,
}: {
  save: SkillSecretSave | null;
  /** 판매 화면 검색어. 거래소 경매의 룬 찾기처럼 룬 이름과 대상 스킬 이름으로 거른다. */
  search?: string;
  prices: Record<string, string>;
  setPrices: Dispatch<SetStateAction<Record<string, string>>>;
  busy: boolean;
  onList: (item: SkillSecretItem) => void;
}) {
  const sellable = save ? sellableSkillSecrets(save) : [];
  if (sellable.length === 0) {
    return (
      <EmptyState
        icon={<Scroll size={32} aria-hidden />}
        title="거래소에 올릴 수 있는 룬이 없습니다"
        message="한 번도 끼지 않았고 잠그지 않은 룬만 올릴 수 있습니다."
      />
    );
  }
  const items = sellable.filter((item) => {
    const kind = skillSecretKind(item.kindId);
    return kind ? skillSecretMatchesSearch(kind, search) : !search.trim();
  });
  if (items.length === 0) {
    return (
      <Card padding="sm">
        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          검색 결과가 없습니다. 검색어를 지우거나 다른 이름으로 검색해 주세요.
        </div>
      </Card>
    );
  }
  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const kind = skillSecretKind(item.kindId);
        const name = skillSecretDisplayName(item.kindId, item.grade);
        return (
          <Card key={item.iid} as="li" padding="sm" aria-label={name}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className={`${SURFACE_INSET} flex size-9 shrink-0 items-center justify-center text-violet-700 dark:text-violet-300`}>
                  <Scroll size={20} weight="duotone" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="truncate font-medium">{skillSecretDisplayName(item.kindId)}</span>
                    <span className={`text-xs font-bold ${SKILL_SECRET_GRADE_TONE[item.grade]}`}>{SKILL_SECRET_GRADE_LABEL[item.grade]}</span>
                    {kind && <span className="truncate text-xs text-zinc-600 dark:text-zinc-300">{skillSecretKindTargetName(kind)}</span>}
                  </span>
                  <span className="block break-words text-xs text-zinc-600 dark:text-zinc-300">
                    {kind ? kind.effectText(item.value) : item.kindId}
                  </span>
                </span>
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <PriceInput
                  value={prices[item.iid] ?? ""}
                  onChange={(value) => setPrices((current) => ({ ...current, [item.iid]: value }))}
                  placeholder="시작 입찰가"
                  ariaLabel={`${name} 시작 입찰가`}
                />
                <Button size="sm" disabled={busy} aria-label={`${name} 등록`} onClick={() => onList(item)}>
                  등록
                </Button>
              </div>
            </div>
          </Card>
        );
      })}
    </ul>
  );
}
