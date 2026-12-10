"use client";

// v2 던전 사냥 결과 카드 — 간단 버전.
// 승/패 + EXP·골드·드랍. 사이즈 축소 — padding sm + 작은 font.
// 몬스터 그림·HP·턴 수는 넣지 않는다(전투 기록 화면에서만 본다). 2026-11-24 오너 결정으로
// 싸운 상대의 이름만 "방금 전투" 머리(HuntEncounter)에 한 줄로 적는다.

import type { ReactNode } from "react";
import { SkillSecretHuntRewards, type SkillSecretHuntDrop } from "./skillSecrets/SkillSecretHuntRewards";
import { Card } from "@/components/ui/Card";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { ChargeReadout } from "@/adventure/battle/BattleScene";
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
  V2_STAT_KEYS,
  V2_STAT_LABELS,
  type V2StatKey,
} from "@/adventure/data/v2/v2StatKeys";
import { itemNameClass } from "@/adventure/v2/V2ItemCard";
import { DiscoveryNotice } from "@/adventure/v2/DiscoveryNotice";
import { GameIcon } from "@/adventure/v2/GameIcon";
import { BattleOutcomeBadge } from "@/adventure/v2/BattleOutcomeBadge";
import { RewardNotice } from "@/adventure/v2/RewardNotice";
import { RareMapCountdownText } from "@/adventure/v2/RareMapCountdownText";

export type HuntResult = {
  floor: number;
  enemyName: string;
  won: boolean;
  expGained: number;
  expAfter?: number; // 사냥 후 현재 레벨의 경험치 잔액.
  proficiencyGained?: number; // 숙달 포인트 획득(승리·깊이별 +2~5).
  proficiencyPointsAfter?: number; // 사냥 후 사용 가능한 숙달 포인트 잔액.
  masteryGained?: number; // 직업 숙련도 획득(승리당 +1).
  masteryAfter?: number | null; // 사냥 후 현재 직업 숙련도.
  goldGained: number;
  goldAfter?: number; // 사냥 후 현재 보유 골드.
  goldGross?: number;
  hotTime?: {
    title: string;
    expBonus: number;
    goldBonus: number;
    expPct: number;
    goldPct: number;
  } | null;
  foodExpBuff?: {
    name: string;
    expPct: number;
    expBonus: number;
  } | null;
  // 길드·협회 식당 음식의 사냥 경험치 효과분. 요리 효과와 함께 걸린다.
  diningExpBuff?: {
    name: string;
    expPct: number;
    expBonus: number;
  } | null;
  goldTaxed?: number;
  // 세금 수취자 표기 — 점령 길드명/솔로 점령자/거점 금고. goldTaxed>0 일 때만 서버가 채움.
  taxOwnerLabel?: string;
  // 코어루프 패배 압류 — 패배 시 "마지막 패배 이후 번 골드"의 절반이 소실된 액수.
  //   서버가 패배 시에만 >0 으로 채운다(승리/flag off = 0/미설정). 점령세금(goldTaxed)과 별개.
  lossTax?: number;
  levelsGained: number;
  spMilestonesGained?: number; // 코어루프 — 이번 사냥에서 새로 넘은 SP 마일스톤(>0 일 때만 표기).
  statGains?: Partial<Record<V2StatKey, number>>; // 레벨업 랜덤 성장으로 오른 1차 스탯.
  hpGain?: number; // 레벨업으로 오른 maxHp (레벨 고정분 + VIT).
  mpGain?: number; // 레벨업으로 오른 maxMp (레벨 고정분 + INT).
  turns: number;
  hpBefore: number;
  hpAfter: number;
  maxHp: number;
  drops?: Partial<Record<V2MaterialId, number>>;
  droppedEquipment?: V2EquipmentId | null;
  droppedUnique?: V2EquipmentId | null;
  // 압축 희귀 탐사는 기존 여러 회차의 모든 장비 결과를 배열로 함께 돌려준다.
  droppedEquipments?: V2EquipmentId[];
  droppedUniques?: V2EquipmentId[];
  rewardRolls?: number;
  ejected?: { outpostId: string; byGuildId: number; at: number } | null;
  // 희귀 탐사 — 새 탐사 개방(kind id) / 입장 중 남은 판수.
  rareMapDrop?: RareMapKindId | null;
  // 새로 생성된 지도 개체 — 결과 화면에서 해당 지도 바로가기용.
  rareMapDropInstance?: RareMapInstance | null;
  rareMapRunsLeft?: number | null;
  // 전투 후 보유 레어맵 수(희귀 장소 포함) — 보유 한도 정지 조건용.
  rareMapCount?: number;
  // 도전(미정복) 구역 클리어 시 갱신된 최고 도달 깊이.
  maxDepth?: number;
};

// 드랍 배너용 — 재료(×N)와 장비 이름들을 자연스러운 한국어 문장으로 합친다.
// "돌멩이 ×2를 획득했다!" / "돌멩이 ×2, 철광석 ×1, 철검을 획득했다!"
function formatDropBanner(
  drops: Array<[string, number]>,
  equipNames: string[],
): string | null {
  const parts: string[] = [];
  for (const [id, amount] of drops) {
    const mat = V2_MATERIALS[id as V2MaterialId];
    parts.push(`${mat?.name ?? id} ×${amount}`);
  }
  parts.push(...equipNames);
  if (parts.length === 0) return null;
  return `${parts.join(", ")}을(를) 획득했다!`;
}

// 레벨업 스탯 성장 — "힘 +3 · 행운 +2" 식으로 1차 스탯 순서대로 합친다.
export function formatStatGains(
  statGains: Partial<Record<V2StatKey, number>> | undefined,
): string | null {
  if (!statGains) return null;
  const parts = V2_STAT_KEYS.filter((k) => (statGains[k] ?? 0) > 0).map(
    (k) => `${V2_STAT_LABELS[k]} +${statGains[k]}`,
  );
  return parts.length ? parts.join(" · ") : null;
}

// 레벨업 HP/MP 성장 — "HP +17 · MP +6". 0 이하면 생략(레벨업이면 둘 다 양수).
export function formatHpMpGains(
  hpGain: number | undefined,
  mpGain: number | undefined,
): string | null {
  const parts: string[] = [];
  if ((hpGain ?? 0) > 0) parts.push(`HP +${hpGain}`);
  if ((mpGain ?? 0) > 0) parts.push(`MP +${mpGain}`);
  return parts.length ? parts.join(" · ") : null;
}

export type RewardBalanceItem = {
  label: string;
  current: number | null | undefined;
  gained: number;
  lost?: number;
  currentClassName: string;
  gainedClassName: string;
};

// 전투 결과의 핵심 재화 — 큰 숫자는 전투 후 현재 보유량, 작은 숫자는 이번 획득/손실이다.
export function RewardBalanceGrid({ items }: { items: RewardBalanceItem[] }) {
  return (
    <div
      className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"
      aria-label="전투 후 보유량과 이번 변동"
    >
      {items.map((item) => {
        const gained = Math.max(0, item.gained);
        const lost = Math.max(0, item.lost ?? 0);
        return (
          <div
            key={item.label}
            className={`${SURFACE_INSET} min-w-0 px-2 py-2 text-center`}
          >
            <div className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {item.label}
            </div>
            <div
              className={`mt-0.5 truncate text-base font-semibold tabular-nums ${item.currentClassName}`}
              title={
                item.current == null
                  ? undefined
                  : item.current.toLocaleString("ko-KR")
              }
            >
              {item.current == null
                ? "—"
                : item.current.toLocaleString("ko-KR")}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1 text-xs font-semibold tabular-nums">
              {(gained > 0 || lost === 0) && (
                <span className={item.gainedClassName}>
                  +{gained.toLocaleString("ko-KR")}
                </span>
              )}
              {lost > 0 && (
                <span className="text-rose-700 dark:text-rose-300">
                  −{lost.toLocaleString("ko-KR")}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function GoldLossNotice({
  loss,
  goldAfter,
}: {
  loss: number;
  goldAfter?: number | null;
}) {
  const normalizedLoss = Number.isFinite(loss)
    ? Math.max(0, Math.floor(loss))
    : 0;
  const normalizedAfter =
    goldAfter == null || !Number.isFinite(goldAfter)
      ? null
      : Math.max(0, Math.floor(goldAfter));

  return (
    <StatusBanner
      tone="error"
      role="alert"
      className="mt-2 py-3 text-center"
    >
      {normalizedLoss > 0 ? (
        <>
          <div className="text-sm font-bold tabular-nums">
            패배 페널티 · 골드 −{normalizedLoss.toLocaleString("ko-KR")} G
          </div>
          {normalizedAfter != null && (
            <div className="mt-1 tabular-nums">
              보유 골드 {(normalizedAfter + normalizedLoss).toLocaleString("ko-KR")} G
              {" → "}
              {normalizedAfter.toLocaleString("ko-KR")} G
            </div>
          )}
        </>
      ) : (
        <div className="text-sm font-semibold">이번 패배로 잃은 골드는 없습니다.</div>
      )}
    </StatusBanner>
  );
}

/**
 * 이번에 얻은 것을 칩으로, 그 아래에 보유량을 작은 칸으로 — "방금 전투" 머리가 있는 결과 카드에서 보유량 네 칸 대신 쓴다.
 * 숫자 색은 보유량 칸과 같은 뜻이다: 골드 노랑, 숙련도 하늘, 숙달 포인트 보라, 경험치 초록.
 * 한 번 사냥과 여러 번 사냥(합계)이 같은 모양을 쓴다.
 */
/**
 * 얻은 양 칩 아래에 붙이는 보유량. 은행에 맡길 때와 수행할 때를 결과 화면에서 알 수 있게 한다(건의 #884).
 * 골드는 억 단위, 숙달 포인트는 백만 단위까지 가므로 한 줄로 이으면 줄이 꺾인다. 항목마다 칸을 나눠
 * 숫자가 길어져도 자리가 밀리지 않게 한다. 경험치는 경험치 막대가 따로 있어 넣지 않는다.
 */
export function HuntHoldingsLine({ items }: { items: RewardBalanceItem[] }) {
  const held = items.filter((item) => item.label !== "경험치" && item.current != null);
  if (held.length === 0) return null;
  return (
    <dl
      aria-label="전투 후 보유량"
      className="grid gap-x-2 border-t border-dashed border-zinc-200 pt-1.5 dark:border-zinc-700"
      style={{ gridTemplateColumns: `repeat(${held.length}, minmax(0, 1fr))` }}
    >
      {held.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">보유 {item.label}</dt>
          <dd
            className={`truncate text-[13px] font-semibold tabular-nums ${item.currentClassName}`}
            title={item.current!.toLocaleString("ko-KR")}
          >
            {item.current!.toLocaleString("ko-KR")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function HuntGainChips({
  items,
  levelsGained,
  detail,
}: {
  items: RewardBalanceItem[];
  levelsGained: number;
  /** 레벨 업으로 오른 능력치 등 칩 아래에 한 줄로 붙일 설명. */
  detail?: string;
}) {
  return (
    <div className="mt-3 space-y-1.5 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <div className="flex flex-wrap gap-1.5" aria-label="이번 전투에서 얻은 것">
        {items
          .filter((item) => item.gained > 0)
          .map((item) => (
            <span
              key={item.label}
              className="rounded-md bg-zinc-100 px-2.5 py-1 text-sm text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              {item.label}{" "}
              <b className={`font-bold tabular-nums ${item.currentClassName}`}>
                +{item.gained.toLocaleString()}
              </b>
            </span>
          ))}
        {levelsGained > 0 && (
          <span className="ui-reward-flash rounded-md bg-amber-100 px-2.5 py-1 text-sm font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            레벨 업 +{levelsGained}
          </span>
        )}
      </div>
      {detail ? (
        <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {detail}
        </p>
      ) : null}
      <HuntHoldingsLine items={items} />
    </div>
  );
}

export function HuntResultCard({
  result,
  hpCharges,
  mpCharges,
  hasMp,
  onEnterRareMap,
  encounter,
  skillSecretDrops = [],
}: {
  /**
   * 싸운 상대와 승패를 보여 주는 머리. 주면 "전투 결과" 한 줄을 대신하고, 보상은 보유량 큰 칸
   * 대신 이번에 얻은 양을 적은 칩과 그 아래 작은 보유량 칸으로 줄인다.
   */
  encounter?: ReactNode;
  result: HuntResult;
  // HP/MP 충전약 잔량 — 전투 결과 하단에 표기(전투 화면에서 이리로 이관). 미전달 시 미표시.
  hpCharges?: number;
  mpCharges?: number;
  hasMp?: boolean;
  onEnterRareMap?: (map: RareMapInstance) => void;
  /** 이번 판에 얻은 비결(미개척지). */
  skillSecretDrops?: readonly SkillSecretHuntDrop[];
}) {
  const won = result.won;
  const drops = result.drops
    ? Object.entries(result.drops).filter(([, n]) => (n ?? 0) > 0)
    : [];
  const droppedEquipments = (
    result.droppedEquipments ??
    (result.droppedEquipment ? [result.droppedEquipment] : [])
  )
    .map((id) => V2_EQUIPMENT[id])
    .filter((item) => item != null);
  const droppedUniques = (
    result.droppedUniques ??
    (result.droppedUnique ? [result.droppedUnique] : [])
  )
    .map((id) => V2_EQUIPMENT[id])
    .filter((item) => item != null);
  const droppedSets = droppedEquipments.filter(
    (item) => item.setId || (item.setTags?.length ?? 0) > 0,
  );
  const droppedRegulars = droppedEquipments.filter(
    (item) => !item.setId && (item.setTags?.length ?? 0) === 0,
  );
  // 드랍 알림 배너 — 매 사냥마다 (드랍 있을 때만). 1회성 storyFlags 폐기 (사용자
  // 요청 2026-05-28): 매번 어떤 아이템 받았는지 명시적 알림이 후크에 더 효과적.
  const dropBannerText = formatDropBanner(
    drops as Array<[string, number]>,
    droppedRegulars.map((item) => item.name),
  );
  const rareMapDropDef = result.rareMapDrop
    ? RARE_MAP_KINDS[result.rareMapDrop]
    : null;
  const statGainsText = formatStatGains(result.statGains);
  const hpMpGainsText = formatHpMpGains(result.hpGain, result.mpGain);
  const rewardBalances: RewardBalanceItem[] = [
    {
      label: "골드",
      current: result.goldAfter,
      gained: result.goldGained,
      lost: result.lossTax,
      currentClassName: "text-yellow-700 dark:text-yellow-300",
      gainedClassName: "text-yellow-600 dark:text-yellow-400",
    },
    {
      label: "직업 숙련도",
      current: result.masteryAfter,
      gained: result.masteryGained ?? 0,
      currentClassName: "text-sky-700 dark:text-sky-300",
      gainedClassName: "text-sky-600 dark:text-sky-400",
    },
    {
      label: "숙달 포인트",
      current: result.proficiencyPointsAfter,
      gained: result.proficiencyGained ?? 0,
      currentClassName: "text-violet-700 dark:text-violet-300",
      gainedClassName: "text-violet-600 dark:text-violet-400",
    },
    {
      label: "경험치",
      current: result.expAfter,
      gained: result.expGained,
      currentClassName: "text-emerald-700 dark:text-emerald-300",
      gainedClassName: "text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <Card
      padding="sm"
      // 패배 카드는 붉은 링으로 승리 카드와 확연히 구분 — "졌는지 모르고 계속 사냥" 방지.
      className={won ? undefined : "ring-2 ring-rose-400 dark:ring-rose-600"}
    >
      {(result.rewardRolls ?? 1) > 1 && (
        <StatusBanner tone="info" className="mb-2 py-1.5 text-center">
          보상 {result.rewardRolls}회분 일괄 정산
        </StatusBanner>
      )}
      {rareMapDropDef && (
        <DiscoveryNotice
          kind={rareMapDropDef.category}
          className="mb-2"
          action={
            result.rareMapDropInstance &&
            rareMapDropDef.category !== "utility" &&
            onEnterRareMap ? (
              <button
                type="button"
                onClick={() => onEnterRareMap(result.rareMapDropInstance!)}
                className="ui-game-button shrink-0 rounded-md border border-sky-500 bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
              >
                바로가기
              </button>
            ) : undefined
          }
        >
          {rareMapDropDef.category === "hunt" ? (
            <>
              희귀 탐사 「{rareMapDropDef.name}」 개방! · 30분 동안 개방
              {result.rareMapDropInstance ? (
                <>
                  {" · "}
                  <RareMapCountdownText
                    key={result.rareMapDropInstance.iid}
                    foundAt={result.rareMapDropInstance.foundAt}
                    serverNow={result.rareMapDropInstance.foundAt}
                  />
                </>
              ) : (
                " 전투 탭 > 사냥터에서 입장하세요"
              )}
            </>
          ) : rareMapDropDef.category === "location" ? (
            `희귀 장소 「${rareMapDropDef.name}」 개방!${result.rareMapDropInstance ? "" : " 전투 탭 > 사냥터에서 입장하세요"}`
          ) : (
            `「${rareMapDropDef.name}」 획득! 가방 소모품에서 사용하세요`
          )}
        </DiscoveryNotice>
      )}
      <SkillSecretHuntRewards drops={skillSecretDrops} />
      {droppedUniques.length > 0 && (
        <div className="ui-reward-flash mb-2 flex items-center justify-center gap-1.5 rounded-md border border-violet-400 bg-violet-50 px-2 py-1.5 text-center text-xs font-semibold text-violet-800 dark:border-violet-600 dark:bg-violet-950 dark:text-violet-200">
          <GameIcon name="Sparkle" size={15} className="shrink-0" />
          <span>
            {droppedUniques.length === 1 ? (
              <>
                {droppedUniques[0].setId ? "유니크 세트 「" : "유니크 「"}
                <span className={itemNameClass(droppedUniques[0])}>
                  {droppedUniques[0].name}
                </span>
                」 획득!
              </>
            ) : (
              <>
                유니크 획득 ·{" "}
                {droppedUniques.map((item, index) => (
                  <span key={`${item.id}-${index}`}>
                    {index > 0 && ", "}
                    <span className={itemNameClass(item)}>{item.name}</span>
                  </span>
                ))}
              </>
            )}
          </span>
        </div>
      )}
      {droppedSets.length > 0 && (
        <div className="ui-reward-flash mb-2 flex items-center justify-center gap-1.5 rounded-md border border-emerald-400 bg-emerald-50 px-2 py-1.5 text-center text-xs font-semibold text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-200">
          <GameIcon name="Sparkle" size={15} className="shrink-0" />
          <span>
            {droppedSets.length === 1
              ? `세트 「${droppedSets[0].name}」 획득!`
              : `세트 획득 · ${droppedSets.map((item) => item.name).join(", ")}`}
          </span>
        </div>
      )}
      {dropBannerText && (
        <RewardNotice className="mb-2">
          {dropBannerText}
        </RewardNotice>
      )}
      {encounter ? (
        encounter
      ) : won ? (
        <div className="flex items-baseline justify-center gap-2">
          <span className="text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            전투 결과
          </span>
          <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
            승리
          </span>
        </div>
      ) : (
        // 패배는 작은 글씨 대신 눈에 띄는 배지로 — 승리 카드와 한눈에 구분되게.
        <StatusBanner tone="error" className="py-1.5 text-center">
          <BattleOutcomeBadge outcome="lose" />
        </StatusBanner>
      )}

      {!won && (
        <GoldLossNotice
          loss={result.lossTax ?? 0}
          goldAfter={result.goldAfter}
        />
      )}

      {encounter ? (
        <HuntGainChips
          items={rewardBalances}
          levelsGained={result.levelsGained}
          detail={[statGainsText, hpMpGainsText].filter(Boolean).join(" · ")}
        />
      ) : (
        <RewardBalanceGrid items={rewardBalances} />
      )}

      <div className="mt-2 space-y-1 text-center text-sm">
        {result.hotTime && (result.hotTime.expBonus > 0 || result.hotTime.goldBonus > 0) && (
          <div className="text-[11px] font-medium tabular-nums text-amber-600 dark:text-amber-300">
            핫타임 {result.hotTime.title || "이벤트"} · EXP +
            {result.hotTime.expBonus} · 골드 +{result.hotTime.goldBonus}
          </div>
        )}
        {[result.foodExpBuff, result.diningExpBuff].map((buff) =>
          buff && buff.expBonus > 0 ? (
            <div
              key={buff.name}
              className="text-[11px] font-medium tabular-nums text-emerald-600 dark:text-emerald-300"
            >
              {buff.name} · 사냥 경험치 +{buff.expPct}% (EXP +{buff.expBonus})
            </div>
          ) : null,
        )}
        {(result.goldTaxed ?? 0) > 0 && (
          <div className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            세금 −{result.goldTaxed} G → {result.taxOwnerLabel ?? "점령자"}
          </div>
        )}
      </div>

      {!encounter && result.levelsGained > 0 && (
        <div className="ui-reward-flash mt-2 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-center dark:border-amber-700 dark:bg-amber-950">
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            레벨 업! +{result.levelsGained}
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

      {(result.spMilestonesGained ?? 0) > 0 && (
        <div className="ui-reward-flash mt-2 rounded-md border border-violet-300 bg-violet-50 px-2 py-1.5 text-center dark:border-violet-700 dark:bg-violet-950">
          <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            스킬포인트 +{result.spMilestonesGained} 획득!
          </span>
        </div>
      )}

      {/* HP/MP 충전약 잔량 — 전투 화면에서 이리로 이관. */}
      {!encounter && hpCharges != null && (
        <div className="mt-2 flex flex-wrap items-baseline justify-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
          <ChargeReadout
            iconName="Flask"
            label="HP 충전약"
            value={hpCharges}
            activeText="text-rose-500"
          />
          {hasMp && (
            <ChargeReadout
              iconName="Diamond"
              label="MP 충전약"
              value={mpCharges ?? 0}
              activeText="text-blue-500"
            />
          )}
        </div>
      )}
    </Card>
  );
}
