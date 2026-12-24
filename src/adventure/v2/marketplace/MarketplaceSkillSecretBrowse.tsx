"use client";

import { useState } from "react";
import { Scroll } from "@phosphor-icons/react";
import {
  SKILL_SECRET_GRADES,
  SKILL_SECRET_GRADE_LABEL,
  formatSkillSecretValue,
  isSkillSecretGrade,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKind,
  skillSecretKindTargetName,
} from "@/adventure/data/v2/skillSecrets";
import { storedSkillSecretValue } from "@/adventure/data/v2/skillSecretSave";
import { UNEXPLORED_MONSTER_POOLS, UNEXPLORED_POOL_BY_ID, type UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import { ItemSearchInput } from "@/adventure/v2/ItemSearchInput";
import { skillSecretMatchesSearch } from "@/adventure/v2/skillSecrets/skillSecretSearch";
import { SKILL_SECRET_GRADE_TONE } from "@/adventure/v2/skillSecrets/skillSecretViewModel";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { remainingLabel } from "./listingPresentation";
import type { Listing } from "./marketplaceShared";

const PREFIX = "skill_secret:";
const SELECT = "min-h-10 min-w-[8rem] flex-1 rounded-lg border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-600 dark:bg-zinc-900";

type SecretListing = { listing: Listing; kind: SkillSecretKind; grade: SkillSecretGrade; value: number | null };

/** 매물 품목 ID(`skill_secret:<종류>:<등급>`)와 물품 수치를 읽는다. 룬 매물이 아니면 null. */
export function readSkillSecretListing(listing: Listing): SecretListing | null {
  if (!listing.itemId.startsWith(PREFIX)) return null;
  const [kindId, grade] = listing.itemId.slice(PREFIX.length).split(":");
  const kind = skillSecretKind(kindId ?? "");
  if (!kind || !isSkillSecretGrade(grade)) return null;
  const payload = listing.instancePayload as { value?: unknown } | null;
  // 낙찰 때 받는 수치와 같게 읽는다(범위를 올리기 전에 올린 매물은 새 범위의 같은 자리).
  return { listing, kind, grade, value: typeof payload?.value === "number" ? storedSkillSecretValue(kind, grade, payload.value) : null };
}

type Filter = { poolId: UnexploredPoolId | "all"; grade: SkillSecretGrade | "all"; query: string };

/** 거래소 룬 분류: 무리·등급으로 거르고 스킬·룬 이름으로 찾는다. 종류·등급으로 묶어 물품마다 수치를 보인다. */
export function MarketplaceSkillSecretBrowse({
  listings,
  clockMs,
  busy,
  onBid,
}: {
  listings: readonly Listing[];
  clockMs: number;
  busy: boolean;
  onBid: (listing: Listing) => void;
}) {
  const [filter, setFilter] = useState<Filter>({ poolId: "all", grade: "all", query: "" });
  const all = listings.map(readSkillSecretListing).filter((entry): entry is SecretListing => entry !== null);
  const shown = all.filter((entry) =>
    (filter.poolId === "all" || entry.kind.poolId === filter.poolId) &&
    (filter.grade === "all" || entry.grade === filter.grade) &&
    skillSecretMatchesSearch(entry.kind, filter.query),
  );
  const groups = new Map<string, SecretListing[]>();
  for (const entry of shown) {
    const key = `${entry.kind.id}:${entry.grade}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return (
    <div className="space-y-2">
      <ItemSearchInput
        value={filter.query}
        onChange={(query) => setFilter({ ...filter, query })}
        label="스킬이나 룬 이름으로 찾기"
        placeholder="스킬이나 룬 이름으로 찾기"
      />
      <div className="flex flex-wrap gap-2">
        <select aria-label="무리" className={SELECT} value={filter.poolId} onChange={(event) => setFilter({ ...filter, poolId: event.target.value as Filter["poolId"] })}>
          <option value="all">무리 전체</option>
          {UNEXPLORED_MONSTER_POOLS.map((pool) => <option key={pool.id} value={pool.id}>{pool.name}</option>)}
        </select>
        <select aria-label="등급" className={SELECT} value={filter.grade} onChange={(event) => setFilter({ ...filter, grade: event.target.value as Filter["grade"] })}>
          <option value="all">등급 전체</option>
          {SKILL_SECRET_GRADES.map((grade) => <option key={grade} value={grade}>{SKILL_SECRET_GRADE_LABEL[grade]}</option>)}
        </select>
      </div>
      {groups.size === 0 ? (
        all.length === 0
          ? <EmptyState icon={<Scroll size={32} aria-hidden />} title="올라온 룬이 없습니다" message="한 번도 끼지 않은 룬만 거래소에 올릴 수 있습니다." />
          : <EmptyState icon={<Scroll size={32} aria-hidden />} title="찾는 룬이 없습니다" message="무리와 등급을 전체로 바꾸거나 다른 이름으로 찾아 보세요." />
      ) : (
        [...groups.values()].map((entries) => {
          const { kind, grade } = entries[0];
          const sorted = [...entries].sort((a, b) => a.listing.price - b.listing.price);
          return (
            <Card key={`${kind.id}:${grade}`} as="section" padding="none" aria-label={`${kind.name} 룬 ${SKILL_SECRET_GRADE_LABEL[grade]} 매물`}>
              <div className="flex items-center gap-3 p-3 sm:p-4">
                <div className={`${SURFACE_INSET} flex size-11 shrink-0 items-center justify-center text-violet-700 dark:text-violet-300`}>
                  <Scroll size={23} weight="duotone" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <strong className="truncate">{kind.name} 룬</strong>
                    <span className={`text-xs font-bold ${SKILL_SECRET_GRADE_TONE[grade]}`}>{SKILL_SECRET_GRADE_LABEL[grade]}</span>
                  </p>
                  <p className="break-words text-xs text-zinc-600 dark:text-zinc-300">
                    {skillSecretKindTargetName(kind)} · {UNEXPLORED_POOL_BY_ID[kind.poolId].name} · 매물 {entries.length}
                  </p>
                </div>
              </div>
              <ul className="divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-700 dark:border-zinc-700">
                {sorted.map(({ listing, value }) => (
                  <li key={listing.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2 sm:px-4">
                    <div className="min-w-0 text-sm">
                      <p className="break-words">{value === null ? kind.name : kind.effectText(value)}</p>
                      <p className="text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
                        수치 {value === null ? "?" : formatSkillSecretValue(value, kind.step)} · 입찰 {listing.bidCount} · {remainingLabel(listing.bidEndsAt, clockMs)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums text-yellow-700 dark:text-yellow-300">{(listing.highestBid ?? listing.price).toLocaleString("ko-KR")}</span>
                      <Button size="sm" disabled={busy || listing.isMine} onClick={() => onBid(listing)}>입찰</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })
      )}
    </div>
  );
}
