"use client";

import {
  CheckCircle,
  Diamond,
  Lock,
} from "@phosphor-icons/react";
import { EquipmentTypeIcon } from "../EquipmentTypeIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  V2_EQUIPMENT,
  equipmentPowerDisplayValue,
  effectiveStats,
  powerWithBonuses,
  v2EquipPowerLabel,
  v2EquipStatRows,
  v2ItemTypeLabel,
  type V2Equipment,
  type V2EquipInstance,
  type V2EquipRoll,
  type V2CraftQualityState,
} from "@/adventure/data/v2/v2Equipment";
import { rollQualityPct } from "@/adventure/data/v2/v2EquipVariance";
import { type V2EnhanceState } from "@/adventure/data/v2/v2Enhance";
import { V2_ELEMENT_LABEL } from "@/adventure/data/v2/elements";
import { equipmentProgressionLock } from "@/adventure/data/v2/equipmentProgression";
import {
  anchorOf,
  CraftOnlyBadge,
  CraftQualityBadge,
  EquipmentTierBadge,
  EnhanceLevelBadge,
  MasterworkBadge,
  powerNameClass,
  QualityPctText,
  UniqueBadge,
  type ItemCardAnchor,
} from "../V2ItemCard";
import { rollPctClass } from "../item-card/shared";
import { EquipmentCodexBadge } from "../EquipmentCodexBadge";
import { enchantmentStage } from "../liberation/equipmentLiberationViewModel";


// 카드 스탯 목록 — 개체 굴림 반영 기본 전투 스탯 + (무기만)속성 + 슬롯 고유 옵션(치명/회피/MP/HP/속도/
//   치명피해). 티어 숫자 표기는 제거(이름·전투 스탯·옵션으로 구분) — 옵션이 슬롯 정체성이라 노출.
//   한 줄 말줄임은 옵션을 가려(건의 2026-10-06) 옵션 단위로 줄바꿈해 모두 보여준다.
type CardStat = { label: string; value: string };

function cardStats(
  item: V2Equipment,
  roll?: V2EquipRoll,
  enhance?: V2EnhanceState,
  craftQuality?: V2CraftQualityState,
): CardStat[] {
  const eff = effectiveStats(item, roll);
  const powerLabel = v2EquipPowerLabel(item);
  const stats: CardStat[] = [
    {
      label: powerLabel,
      value: String(
        equipmentPowerDisplayValue(
          powerWithBonuses(eff.power, enhance, craftQuality),
        ),
      ),
    },
  ];
  if (item.slot === "weapon" && item.element && item.element !== "neutral") {
    stats.push({ label: V2_ELEMENT_LABEL[item.element], value: "" });
  }
  for (const row of v2EquipStatRows(item, roll, enhance, craftQuality)) {
    if (row.label === powerLabel || row.label === "무게") continue;
    stats.push({ label: row.label, value: String(row.value) });
  }
  return stats;
}

export type EquipmentCard = {
  inst: V2EquipInstance;
  isEquipped: boolean;
};

export type EquipmentSaleCardSelection = {
  active: boolean;
  selectedIids: ReadonlySet<string>;
  onToggle: (inst: V2EquipInstance) => void;
  // 기본은 판매 선택. 비교 선택은 잠금 장비도 고를 수 있고, 장착 장비는 기준 열로
  //   자동 포함되므로 고를 수 없다. 잠금 선택(건의 #859)은 잠금·장착 장비도 모두 고른다.
  purpose?: "sale" | "compare" | "lock";
  // 비교·잠금 선택 상한. 닿으면 고르지 않은 카드는 막는다.
  max?: number;
};

// 보유 장비 2열 카드 그리드 — 개체(instance) 단위. 슬롯 아이콘 + 장착 배지(✓/잠금) +
// 표시 위력색 이름 + 굴림 반영 스탯줄. 카드 탭 → 옵션/장착 팝오버(V2ItemCard).
export function EquipmentCardGrid({
  cards,
  onOpenCard,
  onRegisterCodex,
  codexBusyIid,
  selectedIid,
  saleSelection,
  recentlyAcquiredIid,
  newIids,
  frontierDepth,
  emptyState,
}: {
  cards: EquipmentCard[];
  onOpenCard: (inst: V2EquipInstance, anchor: ItemCardAnchor) => void;
  // 인벤토리에서만 전달. 미등록 배지를 누르면 해당 개체의 도감 등록을 시작한다.
  onRegisterCodex?: (inst: V2EquipInstance) => void;
  codexBusyIid?: string | null;
  // 선택 모드(강화/재련): selectedIid 를 넘기면 에메랄드 하이라이트는 "선택한 장비"를 뜻하고,
  // 착용 장비는 우상단 "착용중" 배지로만 표시한다. 미전달 시(인벤토리)는 착용 장비를
  // 에메랄드 하이라이트 + 체크로 강조하는 기존 동작을 유지한다.
  selectedIid?: string | null;
  // 인벤토리 선택 판매·비교 선택·잠금 선택 모드. 판매는 장착·잠금 카드를 서버 규칙과 동일하게
  //   선택할 수 없고, 비교는 장착 카드와 상한 초과만, 잠금은 상한 초과만 막는다.
  saleSelection?: EquipmentSaleCardSelection;
  // 획득순에서 첫 카드가 최신임을 즉시 알아볼 수 있도록 표시한다.
  recentlyAcquiredIid?: string;
  // 인벤토리에서만 전달. 마지막으로 이 분류를 본 뒤에 얻은 장비에 "새 장비"를 붙인다.
  newIids?: ReadonlySet<string>;
  // 인벤토리에서만 전달. 진행도 미달 장비는 보유·거래 가능하되 착용 잠금 배지를 표시한다.
  frontierDepth?: number;
  emptyState?: { title: string; message: string };
}) {
  const selectable = selectedIid !== undefined;
  const saleSelectionActive = saleSelection?.active === true;
  const purpose = saleSelection?.purpose ?? "sale";
  const comparing = purpose === "compare";
  const locking = purpose === "lock";
  // 판매(되돌릴 수 없음)만 장미색, 비교·잠금 선택은 선택 색(인디고)으로 표시한다.
  const neutralPick = comparing || locking;
  const selectionVerb = comparing ? "비교" : locking ? "잠금" : "판매";
  const selectionFull =
    neutralPick &&
    saleSelection?.max != null &&
    saleSelection.selectedIids.size >= saleSelection.max;
  if (cards.length === 0) {
    return (
      <EmptyState
        icon={<Diamond size={40} weight="duotone" />}
        title={emptyState?.title ?? "보유한 장비가 없습니다"}
        message={
          emptyState?.message ??
          "사냥터 드랍이나 거래소, 제작으로 모을 수 있습니다."
        }
      />
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      {cards.map(({ inst, isEquipped }) => {
        const item = V2_EQUIPMENT[inst.id];
        const pct = rollQualityPct(item, inst.roll);
        const isSelected = selectable && inst.iid === selectedIid;
        const isSaleSelected =
          saleSelectionActive && saleSelection.selectedIids.has(inst.iid);
        const overMaxReason =
          selectionFull && !isSaleSelected ? `최대 ${saleSelection?.max}개` : null;
        const saleBlockedReason = locking
          ? overMaxReason
          : isEquipped
            ? "장착 중"
            : comparing
              ? overMaxReason
              : inst.locked
                ? "잠금됨"
                : null;
        const highlighted = saleSelectionActive
          ? isSaleSelected
          : selectable
            ? isSelected
            : isEquipped;
        const isNew = !isEquipped && newIids?.has(inst.iid) === true;
        const progressionLock =
          frontierDepth == null
            ? null
            : equipmentProgressionLock(item, frontierDepth);
        return (
          <div
            key={inst.iid}
            className={`ui-equipment-card ui-item-rarity-t${item.tier} ui-game-card ui-lift-card relative flex min-h-11 flex-col gap-1 rounded-xl border px-2.5 py-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-zinc-950 ${
              isSaleSelected && neutralPick
                ? "is-active border-indigo-400 bg-indigo-50 ring-1 ring-indigo-200 dark:border-indigo-500 dark:bg-zinc-900 dark:ring-indigo-900/70"
                : isSaleSelected
                ? "is-active border-rose-400 bg-rose-50 ring-1 ring-rose-200 dark:border-rose-500 dark:bg-zinc-900 dark:ring-rose-900/70"
                : highlighted
                ? "is-active border-emerald-400 bg-emerald-50 ring-1 ring-emerald-200 dark:border-emerald-500 dark:bg-zinc-900 dark:ring-emerald-900/70"
                : isNew
                ? "border-rose-300 bg-zinc-50 hover:bg-zinc-100 dark:border-rose-700 dark:bg-zinc-900 dark:hover:bg-zinc-900"
                : "border-zinc-300 bg-zinc-50 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-900"
            }`}
          >
            <button
              type="button"
              onClick={(event) =>
                saleSelectionActive
                  ? saleSelection.onToggle(inst)
                  : onOpenCard(inst, anchorOf(event.currentTarget))
              }
              disabled={saleSelectionActive && saleBlockedReason !== null}
              aria-label={
                saleSelectionActive
                  ? saleBlockedReason
                    ? `${item.name} ${selectionVerb} 선택 불가: ${saleBlockedReason}`
                    : `${item.name} ${selectionVerb} ${isSaleSelected ? "선택됨" : "선택 안 됨"}`
                  : `${item.name} 정보`
              }
              aria-pressed={saleSelectionActive ? isSaleSelected : undefined}
              className="absolute inset-0 z-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
            />
            {/* 첫 줄: 종류 아이콘 + 이름 + 잠금·선택·장착 표시. 이름은 두 줄까지 보여 준다. */}
            <div className="pointer-events-none relative z-10 flex min-w-0 items-start gap-1.5">
              <span className="mt-px shrink-0">
                <EquipmentTypeIcon item={item} />
              </span>
              <span
                className={`line-clamp-2 min-w-0 flex-1 break-keep text-[0.9375rem] font-semibold leading-tight ${powerNameClass(item, inst.roll, inst.enhance, inst.craftQuality)}`}
              >
                {item.name}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {inst.locked && (
                  <Lock
                    size={14}
                    weight="fill"
                    className="text-amber-500"
                    aria-label="잠금됨"
                  />
                )}
                {isSaleSelected ? (
                  <CheckCircle
                    size={18}
                    weight="fill"
                    className={neutralPick ? "text-indigo-500" : "text-rose-500"}
                    aria-hidden
                  />
                ) : null}
                {isEquipped && (selectable || saleSelectionActive) ? (
                  <span className="rounded bg-zinc-200 px-1.5 py-px text-[10px] font-medium text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                    착용중
                  </span>
                ) : isEquipped ? (
                  <span
                    aria-label="장착됨"
                    className="rounded-full bg-emerald-600 px-1.5 py-px text-[10px] font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
                  >
                    장착 중
                  </span>
                ) : isNew ? (
                  <span
                    aria-label="새로 얻은 장비"
                    className="rounded-md bg-rose-600 px-1.5 py-px text-xs font-bold leading-4 text-white dark:bg-rose-500"
                  >
                    새 장비
                  </span>
                ) : null}
              </span>
            </div>
            {/* 둘째 줄: 티어와 종류는 상자 없이 글자로, 그 뒤에 상태 표식. */}
            <div className="pointer-events-none relative z-10 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
              <span className="inline-flex shrink-0 items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                <EquipmentTierBadge
                  tier={item.tier}
                  compact
                  className="!border-0 !bg-transparent !px-0 !py-0 !text-xs !shadow-none"
                />
                <span aria-hidden>·</span>
                {v2ItemTypeLabel(item)}
              </span>
              {inst.iid === recentlyAcquiredIid ? (
                <span
                  aria-label="가장 최근에 획득한 장비"
                  className="rounded-md border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-200"
                >
                  최신 획득
                </span>
              ) : null}
              {item.rarity === "unique" ? <UniqueBadge /> : null}
              <EquipmentCodexBadge
                itemId={item.id}
                onRegister={
                  onRegisterCodex ? () => onRegisterCodex(inst) : undefined
                }
                busy={codexBusyIid === inst.iid}
              />
              <EnhanceLevelBadge enhance={inst.enhance} />
              <CraftQualityBadge craftQuality={inst.craftQuality} />
              {inst.craftedBy?.masterwork ? <MasterworkBadge /> : null}
              {inst.liberation ? (
                <span
                  className="rounded bg-violet-100 px-1.5 py-px text-xs font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300"
                  title={`마법부여 ${enchantmentStage(inst.liberation.rank)}단계 · ${inst.liberation.lineCount}줄`}
                >
                  마법부여 {inst.liberation.lineCount}줄
                </span>
              ) : inst.bound ? (
                <span
                  className="rounded bg-sky-100 px-1.5 py-px text-xs font-semibold text-sky-700 dark:bg-sky-950 dark:text-sky-300"
                  title="귀속 장비: 거래소에 등록할 수 없습니다"
                >
                  귀속
                </span>
              ) : null}
              {inst.stormRefined ? (
                <span
                  className="rounded bg-violet-600 px-1.5 py-px text-[10px] font-semibold text-white"
                  title="특화 효과와 굴림 품질을 유지한 6T 위력 개량 장비"
                >
                  폭풍 개량
                </span>
              ) : null}
              {item.craftOnly ? <CraftOnlyBadge /> : null}
              {progressionLock ? (
                <span
                  className="rounded border border-amber-300 bg-amber-50 px-1.5 py-px text-[10px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  title={`착용 조건: ${progressionLock.label}`}
                >
                  진행 잠금
                </span>
              ) : null}
            </div>
            <ul
              aria-label="장비 옵션"
              className="pointer-events-none relative z-10 flex flex-wrap gap-x-2 gap-y-0.5 text-[0.8125rem] leading-snug text-zinc-500 dark:text-zinc-400"
            >
              {cardStats(item, inst.roll, inst.enhance, inst.craftQuality).map(
                (stat) => (
                  <li key={stat.label} className="whitespace-nowrap">
                    {stat.label}
                    {stat.value ? (
                      <>
                        {" "}
                        <span className="font-medium text-zinc-700 tabular-nums dark:text-zinc-200">
                          {stat.value}
                        </span>
                      </>
                    ) : null}
                  </li>
                ),
              )}
            </ul>
            {/* 품질(개체 굴림)은 숫자만 두지 않고 이름과 막대를 붙여 무엇의 숫자인지 알게 한다. */}
            {pct != null ? (
              <div
                title="품질"
                className="pointer-events-none relative z-10 mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400"
              >
                <span>품질</span>
                <span className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                  <span
                    className={`block h-full rounded-full bg-current ${
                      pct >= 100
                        ? "text-fuchsia-600 dark:text-fuchsia-300"
                        : rollPctClass(pct)
                    }`}
                    style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
                  />
                </span>
                <span className="font-semibold tabular-nums">
                  <QualityPctText pct={pct} />
                </span>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
