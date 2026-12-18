"use client";

import { useMemo } from "react";
import { Pagination } from "@/components/ui/Pagination";
import { PersonThumb } from "@/components/ui/PersonThumb";
import type { Avatar } from "@/adventure/profile/avatars";
import type { ProfileBorderId } from "@/adventure/data/v2/museunCosmetics";
import { usePagination } from "@/lib/usePagination";
import {
  GUILD_FACILITY_SUPPORT_RESOURCES,
  type GuildFacilitySupportKind,
} from "@/adventure/data/v2/guildFacilitySupport";

// 길드원 활동 내역 — 최근 가입·임명·금고 입금·국가 선포·창단. 길드 정보 탭 하단.
//   서버(/api/v2/guild/activity)가 type·actorName·targetName·meta·createdAt 을 내려준다.

export type GuildActivity = {
  id: number;
  type: string;
  actorName: string | null;
  targetName: string | null;
  /** 줄 머리 프사로 보여 줄 그 줄의 주인공. 예전 응답에는 없을 수 있다. */
  person?: {
    name: string;
    avatar: Avatar;
    profileBorder: ProfileBorderId | null;
  } | null;
  meta: {
    amount?: number;
    quantity?: number;
    contributionPoints?: number;
    role?: string;
    nationName?: string;
    questTitle?: string;
    deliveryTitle?: string;
    itemName?: string;
    materialId?: string;
    equipmentIid?: string;
    itemKind?: "material" | "equipment";
    permissionEnabled?: boolean;
    tokenCost?: number;
    remainingTokens?: number;
    recipientCount?: number;
    facilitySupport?: {
      buildingId: string;
      buildingName: string;
      targetLevel: number;
      supportKind?: GuildFacilitySupportKind;
      crop: number;
      ore: number;
    };
    smithyLevel?: number;
    buildingName?: string;
    buildingLevel?: number;
    guildLevel?: number;
    goldCost?: number;
    supplyName?: string;
    supplyLevel?: number;
    fameCost?: number;
    operationsTier?: number;
    drillTitle?: string;
    rewardMastery?: number;
    artisanXp?: number;
    artisanRank?: number;
    titleName?: string;
    rewardGold?: number;
    rewardFame?: number;
    mapFragments?: number;
    memberRewardName?: string;
    chargeTarget?: "hp" | "mp" | "balanced";
    chargeAmount?: number;
    staminaPotions?: number;
    alchemyRewardName?: string;
    alchemyRewardAmount?: number;
  } | null;
  createdAt: string;
};

const ROLE_NAME: Record<string, string> = {
  vice_master: "관리자",
  manager: "관리자",
  member: "일반",
};

function relTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const sec = Math.floor((Date.now() - t) / 1000);
  if (sec < 60) return "방금";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}분 전`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}시간 전`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}일 전`;
  return `${Math.floor(day / 30)}달 전`;
}

function describe(a: GuildActivity): string {
  const actor = a.actorName ?? "누군가";
  const target = a.targetName ?? "길드원";
  switch (a.type) {
    case "leadership_claim":
      return `${actor} 님이 장기 미접속 중인 ${target} 님의 길드장 자리를 승계했어요`;
    case "guild_create":
      return `${actor} 님이 길드를 창단했어요`;
    case "member_join":
      return `${target} 님이 길드에 합류했어요`;
    case "role_change": {
      const role = a.meta?.role ?? "";
      if (role === "member") return `${actor} 님이 ${target} 님의 직책을 해제했어요`;
      return `${actor} 님이 ${target} 님을 ${ROLE_NAME[role] ?? role}로 임명했어요`;
    }
    case "gold_deposit":
      return `${actor} 님이 금고에 ${(a.meta?.amount ?? 0).toLocaleString()} G 입금했어요${contributionText(a)}`;
    case "facility_material_donation":
      return `${actor} 님이 ${a.meta?.buildingName ?? "길드 시설"}에 재료 ${(a.meta?.quantity ?? 0).toLocaleString()}개를 기부했어요${contributionText(a)}`;
    case "dining_ingredient_donation":
      return `${actor} 님이 식당에 ${a.meta?.itemName ?? "식재료"} ${(a.meta?.quantity ?? 0).toLocaleString()}개를 기부했어요${contributionText(a)}`;
    case "trade_delivery":
      return `${actor} 님이 교역소에 ${a.meta?.itemName ?? "물품"} ${(a.meta?.quantity ?? 0).toLocaleString()}개를 납품했어요${contributionText(a)}`;
    case "trade_shop_purchase":
      return a.meta?.facilitySupport
        ? `${actor} 님이 교역소에서 ${a.meta.itemName ?? "시설 지원 물자"}을 선택해 ${a.meta.facilitySupport.buildingName} Lv.${a.meta.facilitySupport.targetLevel}에 ${GUILD_FACILITY_SUPPORT_RESOURCES[a.meta.facilitySupport.supportKind ?? "basic"].labels[0]} ${a.meta.facilitySupport.crop.toLocaleString()}개·${GUILD_FACILITY_SUPPORT_RESOURCES[a.meta.facilitySupport.supportKind ?? "basic"].labels[1]} ${a.meta.facilitySupport.ore.toLocaleString()}개를 지원했어요 · 공동 토큰 -${(a.meta.tokenCost ?? 0).toLocaleString()} · 잔액 ${(a.meta.remainingTokens ?? 0).toLocaleString()}`
        : a.meta?.recipientCount != null
        ? `${actor} 님이 교역소에서 ${a.meta?.itemName ?? "품목"}을 선택해 길드원 ${a.meta.recipientCount.toLocaleString()}명에게 ${(a.meta?.quantity ?? 0).toLocaleString()}개씩 지급했어요 · 공동 토큰 -${(a.meta?.tokenCost ?? 0).toLocaleString()} · 잔액 ${(a.meta?.remainingTokens ?? 0).toLocaleString()}`
        : `${actor} 님이 교역소에서 ${a.meta?.itemName ?? "품목"}을 선택해 길드 공용 보상으로 적용했어요 · 공동 토큰 -${(a.meta?.tokenCost ?? 0).toLocaleString()} · 잔액 ${(a.meta?.remainingTokens ?? 0).toLocaleString()}`;
    case "warehouse_deposit":
      return a.meta?.itemKind === "equipment"
        ? `${actor} 님이 길드 창고에 ${a.meta?.itemName ?? "장비"} 입고를 완료했어요`
        : `${actor} 님이 길드 창고에 ${a.meta?.itemName ?? "재료"} ${(a.meta?.quantity ?? 0).toLocaleString()}개를 입고했어요`;
    case "warehouse_withdraw":
      return a.meta?.itemKind === "equipment"
        ? `${actor} 님이 길드 창고에서 ${a.meta?.itemName ?? "장비"} 출고를 완료했어요`
        : `${actor} 님이 길드 창고에서 ${a.meta?.itemName ?? "재료"} ${(a.meta?.quantity ?? 0).toLocaleString()}개를 출고했어요`;
    case "warehouse_permission_change":
      return `${actor} 님이 ${target} 님의 창고 입출고 권한을 ${a.meta?.permissionEnabled ? "부여" : "회수"}했어요`;
    case "workshop_weekly_claim":
      return `${actor} 님이 ${a.meta?.questTitle ?? "제작 의뢰"} 보상을 수령했어요`;
    case "exploration_weekly_claim":
      return `${actor} 님이 ${a.meta?.questTitle ?? "탐사 의뢰"} 보상을 수령했어요${
        a.meta?.mapFragments
          ? ` · 지도 조각 +${a.meta.mapFragments.toLocaleString()}`
          : ""
      }`;
    case "exploration_expedition_dispatch":
      return `${actor} 님이 ${a.meta?.questTitle ?? "원정대"}를 파견했어요`;
    case "exploration_expedition_claim":
      return `${actor} 님이 ${a.meta?.questTitle ?? "원정대"} 보상을 회수했어요${
        a.meta?.mapFragments
          ? ` · 지도 조각 +${a.meta.mapFragments.toLocaleString()}`
          : ""
      }${a.meta?.memberRewardName ? ` · 길드원 전원 ${a.meta.memberRewardName}` : ""}`;
    case "exploration_event_resolve":
      return `${actor} 님이 ${a.meta?.questTitle ?? "탐사 사건"}에서 ${a.meta?.deliveryTitle ?? "선택지"}을 선택했어요`;
    case "workshop_delivery":
      return `${actor} 님이 ${a.meta?.deliveryTitle ?? "제작품 납품"}을 완료했어요`;
    case "workshop_craft_only":
      return `${actor} 님이 ${a.meta?.itemName ?? "제작 전용 장비"} 제작에 성공했어요`;
    case "artisan_rank_reward":
      return `${actor} 님이 장인 랭킹 ${a.meta?.artisanRank ?? "?"}위 보상${a.meta?.titleName ? ` (${a.meta.titleName})` : ""}을 수령했어요${
        a.meta?.rewardFame ? ` · 명성 +${a.meta.rewardFame.toLocaleString()}` : ""
      }`;
    case "smithy_upgrade":
      return `${actor} 님이 제작소를 Lv ${a.meta?.smithyLevel ?? "?"}로 업그레이드했어요`;
    case "building_upgrade":
      return `${actor} 님이 ${a.meta?.buildingName ?? "영지 건물"}을 Lv ${a.meta?.buildingLevel ?? "?"}로 업그레이드했어요`;
    case "guild_level_upgrade":
      return `${actor} 님이 길드를 Lv.${a.meta?.guildLevel ?? "?"}로 승급했어요 · 명성 -${(a.meta?.fameCost ?? 0).toLocaleString()} · 길드 자금 -${(a.meta?.goldCost ?? 0).toLocaleString()} G`;
    case "combat_supply_upgrade":
      return `${actor} 님이 ${a.meta?.supplyName ?? "전투보급"}을 Lv ${a.meta?.supplyLevel ?? "?"}로 업그레이드했어요${
        a.meta?.fameCost ? ` · 명성 -${a.meta.fameCost.toLocaleString()}` : ""
      }`;
    case "combat_supply_funding":
      return `${actor} 님이 주간 전투보급 운용을 Lv ${a.meta?.operationsTier ?? "?"}로 강화했어요 · ${
        a.meta?.fameCost
          ? `명성 -${a.meta.fameCost.toLocaleString()}`
          : `길드 자금 -${(a.meta?.goldCost ?? 0).toLocaleString()} G`
      }`;
    case "weekly_supplies_funding":
      return `${actor} 님이 길드원 ${(a.meta?.recipientCount ?? 0).toLocaleString()}명에게 주간 지원품을 보냈어요 · 길드 자금 -${(a.meta?.goldCost ?? 0).toLocaleString()} G`;
    case "training_drill_claim":
      return `${actor} 님이 ${a.meta?.drillTitle ?? "훈련"}을 완료했어요${
        a.meta?.rewardMastery
          ? ` · 숙련도 +${a.meta.rewardMastery.toLocaleString()}`
          : ""
      }`;
    case "alchemy_craft":
      return a.meta?.staminaPotions
        ? `${actor} 님이 ${a.meta?.itemName ?? "활력 영약"}을 조제했어요 · 스태미나 회복약 +${a.meta.staminaPotions.toLocaleString()}개`
        : a.meta?.alchemyRewardAmount
          ? `${actor} 님이 ${a.meta?.itemName ?? "연성 재료"}을 조제했어요 · ${a.meta.alchemyRewardName ?? "연성 재료"} +${a.meta.alchemyRewardAmount.toLocaleString()}개`
        : `${actor} 님이 ${a.meta?.itemName ?? "충전액"}을 조제했어요 · ${alchemyTargetLabel(a.meta?.chargeTarget)} +${(a.meta?.chargeAmount ?? 0).toLocaleString()}`;
    case "emblem_change":
      return a.meta?.amount
        ? `${actor} 님이 길드 엠블럼을 변경했어요 · 길드 자금 -${a.meta.amount.toLocaleString()} G`
        : `${actor} 님이 길드 엠블럼을 제거했어요`;
    case "dining_meal":
      return `${actor} 님이 길드 식당에서 ${a.meta?.itemName ?? "식사"}을 주문했어요`;
    case "trade_contract_complete":
      return `${actor} 님의 납품으로 ${a.meta?.itemName ?? "교역 계약"}을 완료했어요${
        a.meta?.rewardGold
          ? ` · 길드 자금 +${a.meta.rewardGold.toLocaleString()} G`
          : ""
      }${
        a.meta?.rewardFame
          ? ` · 명성 +${a.meta.rewardFame.toLocaleString()}`
          : ""
      }`;
    case "peddler_fame_purchase":
      return `${actor} 님이 행상 증표 ${(a.meta?.tokenCost ?? 0).toLocaleString()}개로 길드 명성 +${(a.meta?.rewardFame ?? 0).toLocaleString()}을 보탰어요`;
    case "nation_declare":
      return `${actor} 님이 ${a.meta?.nationName ?? "국가"} 국가를 선포했어요`;
    default:
      return `${actor} 님의 활동`;
  }
}

function contributionText(a: GuildActivity): string {
  return a.meta?.contributionPoints
    ? ` · 기여 +${a.meta.contributionPoints.toLocaleString()}점`
    : "";
}

function alchemyTargetLabel(target?: "hp" | "mp" | "balanced"): string {
  if (target === "hp") return "HP 충전";
  if (target === "mp") return "MP 충전";
  return "HP·MP 충전";
}

// 타입별 좌측 점 색 — 프사 정보가 없는 줄에만 쓰는 가벼운 시각 구분.
const DOT_CLASS: Record<string, string> = {
  guild_create: "bg-amber-500",
  alchemy_craft: "bg-violet-500",
  dining_meal: "bg-amber-500",
  trade_contract_complete: "bg-cyan-500",
  member_join: "bg-emerald-500",
  role_change: "bg-sky-500",
  gold_deposit: "bg-yellow-500",
  facility_material_donation: "bg-orange-500",
  dining_ingredient_donation: "bg-amber-500",
  trade_delivery: "bg-cyan-500",
  trade_shop_purchase: "bg-cyan-500",
  peddler_fame_purchase: "bg-cyan-500",
  warehouse_deposit: "bg-blue-500",
  warehouse_withdraw: "bg-indigo-500",
  warehouse_permission_change: "bg-sky-500",
  workshop_weekly_claim: "bg-emerald-500",
  exploration_weekly_claim: "bg-cyan-500",
  exploration_expedition_dispatch: "bg-cyan-500",
  exploration_expedition_claim: "bg-emerald-500",
  exploration_event_resolve: "bg-violet-500",
  workshop_delivery: "bg-teal-500",
  workshop_craft_only: "bg-emerald-500",
  artisan_rank_reward: "bg-amber-500",
  smithy_upgrade: "bg-orange-500",
  building_upgrade: "bg-orange-500",
  guild_level_upgrade: "bg-sky-500",
  combat_supply_upgrade: "bg-rose-500",
  combat_supply_funding: "bg-amber-500",
  weekly_supplies_funding: "bg-amber-500",
  training_drill_claim: "bg-emerald-500",
  emblem_change: "bg-fuchsia-500",
  nation_declare: "bg-indigo-500",
};

const ACTIVITY_PAGE_SIZE = 10;

type GroupedGuildActivity = {
  activity: GuildActivity;
  description: string;
  repeatCount: number;
};

function groupRepeatedActivity(
  activity: GuildActivity[],
): GroupedGuildActivity[] {
  const grouped: GroupedGuildActivity[] = [];

  for (const item of activity) {
    const description = describe(item);
    const previous = grouped.at(-1);
    if (previous?.description === description) {
      previous.repeatCount += 1;
      continue;
    }
    grouped.push({ activity: item, description, repeatCount: 1 });
  }

  return grouped;
}

export function GuildActivityList({
  activity,
  loading,
}: {
  activity: GuildActivity[];
  loading?: boolean;
}) {
  const groupedActivity = useMemo(
    () => groupRepeatedActivity(activity),
    [activity],
  );
  const pager = usePagination(
    groupedActivity,
    ACTIVITY_PAGE_SIZE,
    activity[0]?.id ?? "empty",
  );

  return (
    <div className="rounded-md border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="border-b border-zinc-200 px-3 py-2 text-xs font-medium uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
        활동 내역
      </div>
      {activity.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
          {loading ? "불러오는 중…" : "아직 활동 내역이 없어요."}
        </div>
      ) : (
        <>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {pager.pageItems.map(({ activity: a, description, repeatCount }) => (
              <li
                key={a.id}
                className="flex items-center gap-2 px-3 py-2 text-xs"
              >
                {a.person ? (
                  <PersonThumb
                    avatar={a.person.avatar}
                    name={a.person.name}
                    profileBorder={a.person.profileBorder}
                  />
                ) : (
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[a.type] ?? "bg-zinc-400"}`}
                  />
                )}
                <span className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-200">
                  {description}
                  {repeatCount > 1 ? ` · ${repeatCount.toLocaleString()}회` : ""}
                </span>
                <span className="shrink-0 tabular-nums text-zinc-600 dark:text-zinc-400">
                  {relTime(a.createdAt)}
                </span>
              </li>
            ))}
          </ul>
          <Pagination
            page={pager.page}
            pageCount={pager.pageCount}
            setPage={pager.setPage}
            className="px-3 pb-3"
          />
        </>
      )}
    </div>
  );
}
