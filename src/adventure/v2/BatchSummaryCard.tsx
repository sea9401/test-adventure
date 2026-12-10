"use client";

import { useState } from "react";
import { SkillSecretHuntRewards, type SkillSecretHuntDrop } from "./skillSecrets/SkillSecretHuntRewards";
import { Card } from "@/components/ui/Card";
import {
  V2_MATERIALS,
  type V2MaterialId,
} from "@/adventure/data/v2/dungeonDrops";
import {
  V2_EQUIPMENT,
  type V2EquipmentId,
} from "@/adventure/data/v2/v2Equipment";
import {
  RARE_MAP_KINDS,
  type RareMapInstance,
  type RareMapKindId,
} from "@/adventure/data/v2/rareMaps";
import {
  formatStatGains,
  formatHpMpGains,
  GoldLossNotice,
  HuntGainChips,
  RewardBalanceGrid,
  type RewardBalanceItem,
} from "@/adventure/v2/HuntResultCard";
import { itemNameClass } from "@/adventure/v2/V2ItemCard";
import type { V2StatKey } from "@/adventure/data/v2/v2StatKeys";
import type { ReplayPayload } from "@/adventure/data/v2/replayPayload";
import { DiscoveryNotice } from "@/adventure/v2/DiscoveryNotice";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { RewardNotice } from "@/adventure/v2/RewardNotice";
import {
  huntEndReasonText,
  type HuntEndReason,
} from "@/adventure/v2/huntEndNotice";
import { RareMapCountdownText } from "@/adventure/v2/RareMapCountdownText";
import { sortHuntRareMaps } from "@/adventure/v2/RareMapQuickEntry";

// N회 일괄 사냥의 합산 결과. EXP/골드/드랍/전적.

const VISIBLE_REPLAY_COUNT = 10;
// 접힌 상태에서도 덧붙여 보이는, 열 번째 뒤에서 진 전투의 최대 수(건의 #892).
const VISIBLE_LATER_LOSS_COUNT = 10;

/** 접힌 전투 기록: 앞의 열 개 + 그 뒤에서 진 전투(많으면 마지막 열 개). */
function collapsedReplays(replays: BatchReplayEntry[]): BatchReplayEntry[] {
  const laterLosses = replays
    .slice(VISIBLE_REPLAY_COUNT)
    .filter((entry) => !entry.won);
  return [
    ...replays.slice(0, VISIBLE_REPLAY_COUNT),
    ...laterLosses.slice(-VISIBLE_LATER_LOSS_COUNT),
  ];
}

export type BatchReplayEntry = {
  index: number;
  enemyName: string;
  won: boolean;
  turns: number;
  replay: ReplayPayload;
  startPlayerHp?: number;
  expForBar?: number;
  maxExpForBar?: number;
  hpCharges?: number;
  mpCharges?: number;
};

export type BatchSummary = {
  attempted: number;
  completed: number;
  wins: number;
  losses: number;
  totalExp: number;
  totalProficiency: number;
  proficiencyPointsAfter?: number | null;
  totalMastery?: number;
  proficiencyAfter?: number | null;
  totalGold: number;
  totalLossTax?: number;
  finalGoldAfter?: number | null;
  expAfter?: number | null;
  totalGoldGross?: number; // 세전 합산 — 세금 줄 표기용.
  totalGoldTaxed?: number;
  taxOwnerLabel?: string; // 세금 수취자 — 점령 길드명/솔로 점령자/거점 금고.
  levelsGained: number;
  spMilestonesGained?: number; // 코어루프 — 일괄 동안 새로 넘은 SP 마일스톤 합산(>0 일 때만 표기).
  statGains: Partial<Record<V2StatKey, number>>; // 일괄 사냥 동안 레벨업으로 오른 1차 스탯 합산.
  hpGained?: number; // 일괄 동안 레벨업으로 오른 maxHp 합산.
  mpGained?: number; // 일괄 동안 레벨업으로 오른 maxMp 합산.
  drops: Partial<Record<V2MaterialId, number>>;
  droppedEquipments: V2EquipmentId[];
  droppedUniques: V2EquipmentId[];
  rareMapDrops?: RareMapKindId[];
  rareMapDropInstances?: RareMapInstance[];
  stoppedReason?:
    | Exclude<HuntEndReason, "rare_map_exhausted" | "request_failed">
    | null;
  replays?: BatchReplayEntry[];
  /** 판마다 얻은 비결(미개척지)을 모두 모은 것. */
  skillSecretDrops?: SkillSecretHuntDrop[];
};

export function BatchSummaryCard({
  summary,
  remainingStamina,
  potionThreshold = 0,
  onSelectReplay,
  onEnterRareMap,
  gainChips = false,
}: {
  /** 보상을 보유량 네 칸 대신 한 번 사냥과 같은 칩(합계)으로 보여 준다. 사냥 화면에서 쓴다. */
  gainChips?: boolean;
  summary: BatchSummary;
  remainingStamina?: number;
  potionThreshold?: number;
  onSelectReplay?: (entry: BatchReplayEntry) => void;
  onEnterRareMap?: (map: RareMapInstance) => void;
}) {
  // 50회·100회 사냥에서 기록 버튼이 화면을 길게 차지하지 않게 앞의 몇 개만 먼저 보인다.
  const [replaysExpanded, setReplaysExpanded] = useState(false);
  const allReplays = summary.replays ?? [];
  const shownReplays = replaysExpanded ? allReplays : collapsedReplays(allReplays);
  const dropEntries = Object.entries(summary.drops).filter(
    ([, n]) => (n ?? 0) > 0,
  ) as Array<[V2MaterialId, number]>;
  const equipmentItems = summary.droppedEquipments.map((id) => ({
    id,
    item: V2_EQUIPMENT[id],
  }));
  const eqNames = equipmentItems
    .filter(({ item }) => !item?.setId && (item?.setTags?.length ?? 0) === 0)
    .map(({ id, item }) => item?.name ?? id);
  const setItems = equipmentItems
    .map(({ item }) => item)
    .filter(
      (item): item is NonNullable<typeof item> =>
        Boolean(item?.setId || (item?.setTags?.length ?? 0) > 0),
    );
  const uniqueItems = summary.droppedUniques
    .map((id) => V2_EQUIPMENT[id])
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const rareMapDrops = summary.rareMapDrops ?? [];
  const rareMapDropInstances = summary.rareMapDropInstances ?? [];
  const huntRareMapInstances = sortHuntRareMaps(rareMapDropInstances);
  const otherRareMapInstances = rareMapDropInstances.filter(
    (map) => RARE_MAP_KINDS[map.kind]?.category !== "hunt",
  );
  const huntRareMapNames = rareMapDrops
    .filter((k) => RARE_MAP_KINDS[k]?.category === "hunt")
    .map((k) => RARE_MAP_KINDS[k]?.name ?? k);
  const locationMapNames = rareMapDrops
    .filter((k) => RARE_MAP_KINDS[k]?.category === "location")
    .map((k) => RARE_MAP_KINDS[k]?.name ?? k);
  const utilityMapNames = rareMapDrops
    .filter((k) => RARE_MAP_KINDS[k]?.category === "utility")
    .map((k) => RARE_MAP_KINDS[k]?.name ?? k);

  // 드랍 배너 — 재료 + 장비 합쳐 한 줄.
  const dropParts: string[] = [];
  for (const [id, n] of dropEntries) {
    dropParts.push(`${V2_MATERIALS[id]?.name ?? id} ×${n}`);
  }
  for (const name of eqNames) {
    dropParts.push(name);
  }

  const statGainsText = formatStatGains(summary.statGains);
  const hpMpGainsText = formatHpMpGains(summary.hpGained, summary.mpGained);
  const rewardBalances: RewardBalanceItem[] = [
    {
      label: "골드",
      current: summary.finalGoldAfter,
      gained: summary.totalGold,
      lost: summary.totalLossTax,
      currentClassName: "text-yellow-700 dark:text-yellow-300",
      gainedClassName: "text-yellow-600 dark:text-yellow-400",
    },
    {
      label: "직업 숙련도",
      current: summary.proficiencyAfter,
      gained: summary.totalMastery ?? 0,
      currentClassName: "text-sky-700 dark:text-sky-300",
      gainedClassName: "text-sky-600 dark:text-sky-400",
    },
    {
      label: "숙달 포인트",
      current: summary.proficiencyPointsAfter,
      gained: summary.totalProficiency,
      currentClassName: "text-violet-700 dark:text-violet-300",
      gainedClassName: "text-violet-600 dark:text-violet-400",
    },
    {
      label: "경험치",
      current: summary.expAfter,
      gained: summary.totalExp,
      currentClassName: "text-emerald-700 dark:text-emerald-300",
      gainedClassName: "text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <Card padding="sm">
      {huntRareMapInstances.length > 0 && (() => {
        const primary = huntRareMapInstances[0];
        const primaryDef = RARE_MAP_KINDS[primary.kind];
        const names = huntRareMapInstances.map(
          (map) => RARE_MAP_KINDS[map.kind].name,
        );
        return (
          <DiscoveryNotice
            kind="hunt"
            className="mb-2"
            action={
              onEnterRareMap ? (
                <button
                  type="button"
                  onClick={() => onEnterRareMap(primary)}
                  className="ui-game-button shrink-0 rounded-md border border-sky-500 bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                >
                  바로가기
                </button>
              ) : undefined
            }
          >
            {huntRareMapInstances.length === 1
              ? `희귀 탐사 「${primaryDef.name}」 개방!`
              : `희귀 탐사 ${huntRareMapInstances.length}개 발견! · ${names.join(", ")}`}
            {" · 30분 동안 개방 · "}
            <RareMapCountdownText
              foundAt={primary.foundAt}
              serverNow={primary.foundAt}
            />
          </DiscoveryNotice>
        );
      })()}
      {otherRareMapInstances.map((map) => {
        const def = RARE_MAP_KINDS[map.kind];
        return (
          <DiscoveryNotice
            key={map.iid}
            kind={def.category}
            className="mb-2"
            action={
              def.category !== "utility" && onEnterRareMap ? (
                <button
                  type="button"
                  onClick={() => onEnterRareMap(map)}
                  className="ui-game-button shrink-0 rounded-md border border-sky-500 bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                >
                  바로가기
                </button>
              ) : undefined
            }
          >
            {def.category === "location" ? (
              `희귀 장소 「${def.name}」 개방!`
            ) : (
              `「${def.name}」 획득! 가방 소모품에서 사용하세요`
            )}
          </DiscoveryNotice>
        );
      })}
      {rareMapDropInstances.length === 0 && huntRareMapNames.length > 0 && (
        <DiscoveryNotice kind="hunt" className="mb-2">
          희귀 탐사 {huntRareMapNames.join(", ")} 개방! 30분 동안 열립니다. 전투
          탭 &gt; 사냥터에서 입장하세요
        </DiscoveryNotice>
      )}
      {rareMapDropInstances.length === 0 && locationMapNames.length > 0 && (
        <DiscoveryNotice kind="location" className="mb-2">
          희귀 장소 {locationMapNames.join(", ")} 개방! 전투 탭 &gt;
          사냥터에서 입장하세요
        </DiscoveryNotice>
      )}
      {rareMapDropInstances.length === 0 && utilityMapNames.length > 0 && (
        <DiscoveryNotice kind="utility" className="mb-2">
          {utilityMapNames.join(", ")} 획득! 가방 소모품에서 사용하세요
        </DiscoveryNotice>
      )}
      <SkillSecretHuntRewards drops={summary.skillSecretDrops ?? []} />
      {uniqueItems.length > 0 && (
        <div className="ui-reward-flash mb-2 flex items-center justify-center gap-1.5 rounded-md border border-violet-400 bg-violet-50 px-2 py-1.5 text-center text-xs font-semibold text-violet-800 dark:border-violet-600 dark:bg-violet-950 dark:text-violet-200">
          <GameIcon name="Sparkle" size={15} className="shrink-0" />
          <span>
            유니크{" "}
            {uniqueItems.map((item, idx) => (
              <span key={`${item.id}-${idx}`}>
                {idx > 0 ? ", " : ""}
                {item.setId ? "세트 " : ""}「
                <span className={itemNameClass(item)}>{item.name}</span>
                」
              </span>
            ))}{" "}
            획득!
          </span>
        </div>
      )}
      {setItems.length > 0 && (
        <div className="ui-reward-flash mb-2 flex items-center justify-center gap-1.5 rounded-md border border-emerald-400 bg-emerald-50 px-2 py-1.5 text-center text-xs font-semibold text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-200">
          <GameIcon name="Sparkle" size={15} className="shrink-0" />
          <span>
            세트{" "}
            {setItems.map((item, idx) => (
              <span key={`${item.id}-${idx}`}>
                {idx > 0 ? ", " : ""}「{item.name}」
              </span>
            ))}{" "}
            획득!
          </span>
        </div>
      )}
      {dropParts.length > 0 && (
        <RewardNotice className="mb-2">
          {dropParts.join(", ")}을(를) 획득했다!
        </RewardNotice>
      )}
      <div className="flex items-baseline justify-center gap-2">
        <span className="text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {summary.attempted}회 사냥
        </span>
        <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
          {summary.wins}승
        </span>
        {summary.losses > 0 && (
          <span className="text-sm font-semibold text-rose-600 dark:text-rose-400">
            {summary.losses}패
          </span>
        )}
      </div>
      {remainingStamina != null && (
        <p className="mt-1 text-center text-xs font-medium tabular-nums text-zinc-600 dark:text-zinc-300">
          전투 종료 · 남은 스태미너 {remainingStamina.toLocaleString()}
        </p>
      )}
      {summary.losses > 0 && (
        <GoldLossNotice
          loss={summary.totalLossTax ?? 0}
          goldAfter={summary.finalGoldAfter}
        />
      )}
      {gainChips ? (
        <HuntGainChips
          items={rewardBalances}
          levelsGained={summary.levelsGained}
          detail={[statGainsText, hpMpGainsText].filter(Boolean).join(" · ")}
        />
      ) : (
        <RewardBalanceGrid items={rewardBalances} />
      )}

      <div className="mt-2 space-y-1 text-center text-sm">
        {(summary.spMilestonesGained ?? 0) > 0 && (
          <div className="text-xs font-medium text-violet-600 dark:text-violet-400">
            스킬포인트 +{summary.spMilestonesGained}
          </div>
        )}
        {(summary.totalGoldTaxed ?? 0) > 0 && (
          <div className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
            세금 −{(summary.totalGoldTaxed ?? 0).toLocaleString()} G →{" "}
            {summary.taxOwnerLabel ?? "점령자"}
          </div>
        )}
      </div>

      {!gainChips && summary.levelsGained > 0 && (
        <div className="ui-reward-flash mt-2 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-center dark:border-amber-700 dark:bg-amber-950">
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            레벨 업! +{summary.levelsGained}
          </span>
          {statGainsText && (
            <div className="mt-0.5 text-xs font-medium tabular-nums text-amber-800 dark:text-amber-200">
              {statGainsText}
            </div>
          )}
          {hpMpGainsText && (
            <div className="mt-0.5 text-xs font-medium tabular-nums text-amber-800 dark:text-amber-200">
              {hpMpGainsText}
            </div>
          )}
        </div>
      )}
      {summary.stoppedReason && summary.stoppedReason !== null && (
        <p className="mt-2 text-center text-xs text-amber-600 dark:text-amber-400">
          예정보다 일찍 중단 ·{" "}
          {huntEndReasonText(summary.stoppedReason, potionThreshold)} (
          {summary.completed}/{summary.attempted}회)
        </p>
      )}
      {allReplays.length > 0 && onSelectReplay && (
        <div className="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <div className="mb-2 text-center text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            전투 기록
          </div>
          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            {shownReplays.map((entry) => (
              <button
                key={entry.index}
                type="button"
                onClick={() => onSelectReplay(entry)}
                aria-label={entry.won ? undefined : `${entry.index}회 패배`}
                className={`ui-game-button rounded-md border px-2 py-1.5 text-xs font-medium tabular-nums transition ${
                  entry.won
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950"
                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950"
                }`}
                title={`${entry.index}회차 · ${entry.enemyName} · ${entry.turns}행동`}
              >
                {entry.index}회
              </button>
            ))}
          </div>
          {(replaysExpanded
            ? allReplays.length > VISIBLE_REPLAY_COUNT
            : allReplays.length > shownReplays.length) && (
            <button
              type="button"
              aria-expanded={replaysExpanded}
              onClick={() => setReplaysExpanded((open) => !open)}
              className="mt-1 flex min-h-10 w-full items-center justify-center text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {replaysExpanded
                ? "기록 접기"
                : `나머지 ${allReplays.length - shownReplays.length}개 보기`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
