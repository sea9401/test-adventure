import type { db as dbType } from "@/db";
import { guildActivityLog, guildContributionEvents } from "@/db/schema";
import type { GuildAlchemyChargeTarget } from "@/adventure/data/v2/guildAlchemy";
import { guildContributionForActivity } from "@/adventure/data/v2/guildContribution";
import { guildFacilityOperationAccrual } from "@/adventure/data/v2/guildFacilityOperations";
import { accrueGuildFacilityOperations } from "@/lib/server/guildFacilityOperations";

type Tx = Parameters<Parameters<typeof dbType.transaction>[0]>[0];

// 길드원 활동 내역 기록. 이벤트가 일어나는 라우트의 같은 tx 안에서 호출 — 행위가 롤백되면
// 로그도 함께 롤백(원자성). 이름은 저장 안 함(userId 만; 읽을 때 현재 닉네임으로 batch 해석).
// 원본은 ops-retention에서 길드당 최근 500행과 이번 주(KST 월 00:00 이후) 행만 유지한다.
// 잘리는 행은 같은 트랜잭션에서 guild_activity_rollups의 월별·누적 횟수/기여/입금 합계로
// 먼저 압축한다.
export type GuildActivityType =
  | "member_join"
  | "member_leave"
  | "member_kick"
  | "leadership_transfer"
  | "leadership_claim"
  | "role_change"
  | "gold_deposit"
  | "facility_material_donation"
  | "dining_ingredient_donation"
  | "trade_delivery"
  | "trade_shop_purchase"
  | "warehouse_deposit"
  | "warehouse_withdraw"
  | "warehouse_permission_change"
  | "workshop_weekly_claim"
  | "exploration_weekly_claim"
  | "exploration_expedition_dispatch"
  | "exploration_expedition_claim"
  | "exploration_event_resolve"
  | "workshop_delivery"
  | "workshop_craft_only"
  | "artisan_rank_reward"
  | "smithy_upgrade"
  | "building_upgrade"
  | "guild_level_upgrade"
  | "combat_supply_upgrade"
  | "combat_supply_funding"
  | "weekly_supplies_funding"
  | "training_drill_claim"
  | "alchemy_craft"
  | "emblem_change"
  | "dining_meal"
  | "trade_contract_complete"
  | "peddler_fame_purchase"
  | "nation_declare"
  | "guild_create";

export type GuildActivityMeta = {
  amount?: number; // gold_deposit | emblem_change
  quantity?: number; // 시설·식당·교역 재료 기부량
  donations?: Record<string, number>; // facility_material_donation 재료별 기부량
  contributionPoints?: number; // 해당 활동에서 확정한 길드 기여 점수
  role?: string; // role_change ("manager" | "member")
  nationName?: string; // nation_declare
  questTitle?: string; // workshop_weekly_claim | exploration_weekly_claim
  deliveryTitle?: string; // workshop_delivery
  itemName?: string; // workshop_delivery | workshop_craft_only | alchemy_craft | dining_meal | trade_contract_complete
  materialId?: string; // warehouse_deposit | warehouse_withdraw
  equipmentIid?: string; // warehouse_deposit | warehouse_withdraw
  itemKind?: "material" | "equipment"; // warehouse_deposit | warehouse_withdraw
  permissionEnabled?: boolean; // warehouse_permission_change
  tokenCost?: number; // trade_shop_purchase | peddler_fame_purchase
  remainingTokens?: number; // trade_shop_purchase
  recipientCount?: number; // trade_shop_purchase
  facilitySupport?: {
    buildingId: string;
    buildingName: string;
    targetLevel: number;
    // 없으면 기본 지원(통나무·철광석). advanced 는 편백나무·아다만타이트.
    supportKind?: "basic" | "advanced";
    crop: number;
    ore: number;
  }; // trade_shop_purchase
  smithyLevel?: number; // smithy_upgrade
  buildingName?: string; // building_upgrade
  buildingLevel?: number; // building_upgrade
  guildLevel?: number; // guild_level_upgrade
  goldCost?: number; // guild_level_upgrade
  supplyName?: string; // combat_supply_upgrade
  supplyLevel?: number; // combat_supply_upgrade
  fameCost?: number; // combat_supply_upgrade, combat_supply_funding(4·5단계)
  operationsTier?: number; // combat_supply_funding
  drillTitle?: string; // training_drill_claim
  rewardMastery?: number; // training_drill_claim
  chargeTarget?: GuildAlchemyChargeTarget; // alchemy_craft
  chargeAmount?: number; // alchemy_craft
  staminaPotions?: number; // alchemy_craft
  alchemyRewardName?: string; // alchemy_craft
  alchemyRewardAmount?: number; // alchemy_craft
  artisanXp?: number; // workshop_delivery
  artisanRank?: number; // artisan_rank_reward
  titleName?: string; // artisan_rank_reward
  rewardGold?: number; // workshop_weekly_claim | exploration_weekly_claim | workshop_delivery
  rewardFame?: number; // workshop_weekly_claim | exploration_weekly_claim | peddler_fame_purchase
  mapFragments?: number; // exploration_weekly_claim | exploration_expedition_claim
  memberRewardName?: string; // exploration_expedition_claim
};

export async function logGuildActivity(
  tx: Tx,
  entry: {
    guildId: number;
    type: GuildActivityType;
    actorUserId?: string | null;
    targetUserId?: string | null;
    meta?: GuildActivityMeta | null;
    // 시설 운영 실적 계산용 수량(식재료 공동 준비 점수·사용 연성력·납품 점수). 저장하지 않는다.
    operationAmount?: number;
  },
): Promise<void> {
  const activity = (
    await tx
      .insert(guildActivityLog)
      .values({
        guildId: entry.guildId,
        type: entry.type,
        actorUserId: entry.actorUserId ?? null,
        targetUserId: entry.targetUserId ?? null,
        meta: entry.meta ?? null,
      })
      .returning({ id: guildActivityLog.id, createdAt: guildActivityLog.createdAt })
  )[0];
  const operation = guildFacilityOperationAccrual(
    entry.type,
    entry.operationAmount,
  );
  if (operation) {
    await accrueGuildFacilityOperations(tx, {
      guildId: entry.guildId,
      buildingId: operation.buildingId,
      points: operation.points,
    });
  }
  const contribution = guildContributionForActivity(
    entry.type,
    entry.meta ?? null,
  );
  if (!activity || !entry.actorUserId || !contribution) return;
  await tx.insert(guildContributionEvents).values({
    guildId: entry.guildId,
    userId: entry.actorUserId,
    activityLogId: activity.id,
    source: entry.type,
    category: contribution.category,
    points: contribution.points,
    createdAt: activity.createdAt,
  });
}
