import { mapWithCooperativeYield } from "@/lib/server/cooperativeYield";
import { profileAsyncStage } from "@/lib/server/runtimeProfiler/stages";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { FISHING_CODEX_KEY } from "@/adventure/v2/fishingCodex";
import { FARM_SAVE_KEY } from "@/adventure/v2/farm";
import { COOKING_SAVE_KEY } from "@/adventure/v2/cooking/state";
import { FISHING_PROGRESS_KEY } from "@/adventure/v2/fishingProgression";
import { MINING_LOG_KEY } from "@/adventure/v2/miningSession";
import { WOODCUTTING_LOG_KEY } from "@/adventure/v2/woodcuttingSession";
import { EQUIPMENT_CODEX_KEY } from "@/adventure/data/v2/equipmentCodex";
import { MASTERY_TOWER_SAVE_KEY } from "@/adventure/data/v2/masteryTower";
import { LIFE_WORKSHOP_SAVE_KEY } from "@/adventure/v2/lifeWorkshop";
import { GUIDE_QUESTS_KEY } from "@/lib/server/v2QuestContext";
import { buildQuestCtx, parseClaimed } from "@/lib/server/v2QuestContext";
import {
  achievementSummary,
  claimedUniqueEquipmentAcquisitionFloor,
} from "@/adventure/data/v2/v2Quests";
import { parseFishCodex } from "@/adventure/v2/fishingCodex";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

export async function fetchAchievementRows(): Promise<RankRow[]> {
  const result = await profileAsyncStage("ranking.achievementScore.database", () => db.execute(sql`
    WITH pvp AS (
      SELECT user_id,
        COALESCE(SUM(wins), 0)::bigint AS wins,
        COALESCE(SUM(wins + losses + draws), 0)::bigint AS matches
      FROM pvp_ratings GROUP BY user_id
    ), guild_activity AS (
      SELECT actor_user_id AS user_id,
        COUNT(*) FILTER (WHERE type = 'dining_meal')::bigint AS dining_meals,
        COUNT(*) FILTER (WHERE type = 'training_drill_claim')::bigint AS training_drills,
        COUNT(*) FILTER (WHERE type = 'exploration_expedition_claim')::bigint AS expeditions,
        COUNT(*) FILTER (WHERE type = 'workshop_delivery')::bigint AS workshop_deliveries,
        COUNT(*) FILTER (WHERE type = 'alchemy_craft')::bigint AS alchemy_crafts,
        COUNT(*) FILTER (WHERE type = 'trade_contract_complete')::bigint AS trade_contracts
      FROM guild_activity_log
      WHERE actor_user_id IS NOT NULL
      GROUP BY actor_user_id
    ), guild_activity_archived AS (
      SELECT user_id,
        COALESCE(SUM(event_count) FILTER (WHERE source = 'dining_meal'), 0)::bigint AS dining_meals,
        COALESCE(SUM(event_count) FILTER (WHERE source = 'training_drill_claim'), 0)::bigint AS training_drills,
        COALESCE(SUM(event_count) FILTER (WHERE source = 'exploration_expedition_claim'), 0)::bigint AS expeditions,
        COALESCE(SUM(event_count) FILTER (WHERE source = 'workshop_delivery'), 0)::bigint AS workshop_deliveries,
        COALESCE(SUM(event_count) FILTER (WHERE source = 'alchemy_craft'), 0)::bigint AS alchemy_crafts,
        COALESCE(SUM(event_count) FILTER (WHERE source = 'trade_contract_complete'), 0)::bigint AS trade_contracts
      FROM guild_activity_rollups
      WHERE period_key = 'lifetime'
      GROUP BY user_id
    ), referrals AS (
      SELECT referrer_user_id AS user_id, COUNT(*)::bigint AS referral_count
      FROM referral_conversions
      GROUP BY referrer_user_id
    ), enchant_gold AS (
      SELECT user_id, COALESCE(SUM((response->>'spentGold')::bigint), 0)::bigint AS spent
      FROM equipment_liberation_requests
      GROUP BY user_id
    )
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, profile.value->>'name') AS name,
      profile.value->>'gender' AS avatar,
      character.value AS character_save,
      proficiency.value AS proficiency_save,
      adventure.value AS adventure_save,
      equipment.value AS equipment_save,
      skills.value AS skills_save,
      crafting.value AS crafting_save,
      farm.value AS farm_save,
      wood.value AS woodcutting_save,
      mining.value AS mining_save,
      fishing.value AS fishing_save,
      equipment_codex.value AS equipment_codex_save,
      tower.value AS tower_save,
      cooking.value AS cooking_save,
      life_workshop.value AS life_workshop_save,
      quests.value AS quests_save,
      fishing_codex.value AS fishing_codex_save,
      COALESCE(pvp.wins, 0)::bigint AS arena_wins,
      COALESCE(pvp.matches, 0)::bigint AS arena_matches,
      COALESCE(referrals.referral_count, 0)::bigint AS referral_count,
      (COALESCE(guild_activity.dining_meals, 0) + COALESCE(guild_activity_archived.dining_meals, 0))::bigint AS guild_dining_meals,
      (COALESCE(guild_activity.training_drills, 0) + COALESCE(guild_activity_archived.training_drills, 0))::bigint AS guild_training_drills,
      (COALESCE(guild_activity.expeditions, 0) + COALESCE(guild_activity_archived.expeditions, 0))::bigint AS guild_expeditions,
      (COALESCE(guild_activity.workshop_deliveries, 0) + COALESCE(guild_activity_archived.workshop_deliveries, 0))::bigint AS guild_workshop_deliveries,
      (COALESCE(guild_activity.alchemy_crafts, 0) + COALESCE(guild_activity_archived.alchemy_crafts, 0))::bigint AS guild_alchemy_crafts,
      (COALESCE(guild_activity.trade_contracts, 0) + COALESCE(guild_activity_archived.trade_contracts, 0))::bigint AS guild_trade_contracts,
      COALESCE(enchant_gold.spent, 0)::bigint AS enchant_gold_spent,
      EXISTS (SELECT 1 FROM guild_members gm WHERE gm.user_id = u.id) AS has_guild,
      EXISTS (
        SELECT 1 FROM marketplace_listings_v2 ml
        WHERE ml.status = 'sold' AND (ml.seller_id = u.id OR ml.buyer_id = u.id)
      ) OR EXISTS (
        SELECT 1 FROM marketplace_user_trade_totals mt
        WHERE mt.user_id = u.id AND mt.purchases + mt.sales > 0
      ) AS has_traded,
      COALESCE(quests.updated_at, u.created_at) AS updated_at
    FROM users u
    LEFT JOIN saves_kv profile ON profile.user_id = u.id AND profile.key = 'character-profile.v2'
    LEFT JOIN saves_kv character ON character.user_id = u.id AND character.key = 'character.v2'
    LEFT JOIN saves_kv proficiency ON proficiency.user_id = u.id AND proficiency.key = 'proficiency.v2'
    LEFT JOIN saves_kv adventure ON adventure.user_id = u.id AND adventure.key = 'adventure-log.v2'
    LEFT JOIN saves_kv equipment ON equipment.user_id = u.id AND equipment.key = 'equipment.v2'
    LEFT JOIN saves_kv skills ON skills.user_id = u.id AND skills.key = 'skills.v2'
    LEFT JOIN saves_kv crafting ON crafting.user_id = u.id AND crafting.key = 'crafting.v2'
    LEFT JOIN saves_kv farm ON farm.user_id = u.id AND farm.key = ${FARM_SAVE_KEY}
    LEFT JOIN saves_kv wood ON wood.user_id = u.id AND wood.key = ${WOODCUTTING_LOG_KEY}
    LEFT JOIN saves_kv mining ON mining.user_id = u.id AND mining.key = ${MINING_LOG_KEY}
    LEFT JOIN saves_kv fishing ON fishing.user_id = u.id AND fishing.key = ${FISHING_PROGRESS_KEY}
    LEFT JOIN saves_kv equipment_codex ON equipment_codex.user_id = u.id AND equipment_codex.key = ${EQUIPMENT_CODEX_KEY}
    LEFT JOIN saves_kv tower ON tower.user_id = u.id AND tower.key = ${MASTERY_TOWER_SAVE_KEY}
    LEFT JOIN saves_kv cooking ON cooking.user_id = u.id AND cooking.key = ${COOKING_SAVE_KEY}
    LEFT JOIN saves_kv life_workshop ON life_workshop.user_id = u.id AND life_workshop.key = ${LIFE_WORKSHOP_SAVE_KEY}
    LEFT JOIN saves_kv quests ON quests.user_id = u.id AND quests.key = ${GUIDE_QUESTS_KEY}
    LEFT JOIN saves_kv fishing_codex ON fishing_codex.user_id = u.id AND fishing_codex.key = ${FISHING_CODEX_KEY}
    LEFT JOIN pvp ON pvp.user_id = u.id
    LEFT JOIN referrals ON referrals.user_id = u.id
    LEFT JOIN guild_activity ON guild_activity.user_id = u.id
    LEFT JOIN guild_activity_archived ON guild_activity_archived.user_id = u.id
    LEFT JOIN enchant_gold ON enchant_gold.user_id = u.id
    WHERE COALESCE(u.game_name, profile.value->>'name') IS NOT NULL
      ${excludeAdminEmails()}
  `));
  type DbRow = {
    user_id: string; name: string; avatar: string | null;
    bannedUntil: Date | string | null;
    character_save: unknown; proficiency_save: unknown; adventure_save: unknown;
    equipment_save: unknown; skills_save: unknown; crafting_save: unknown;
    farm_save: unknown; woodcutting_save: unknown; mining_save: unknown;
    fishing_save: unknown; equipment_codex_save: unknown; tower_save: unknown;
    cooking_save: unknown; life_workshop_save: unknown; quests_save: unknown; fishing_codex_save: unknown;
    arena_wins: number | string; arena_matches: number | string;
    referral_count: number | string;
    guild_dining_meals: number | string;
    guild_training_drills: number | string;
    guild_expeditions: number | string;
    guild_workshop_deliveries: number | string;
    guild_alchemy_crafts: number | string;
    guild_trade_contracts: number | string;
    enchant_gold_spent: number | string;
    has_guild: boolean; has_traded: boolean;
    updated_at: Date | string;
  };
  return profileAsyncStage("ranking.achievementScore.compute", async () => {
    const scored = await mapWithCooperativeYield(filterRankingEligibleRows(result.rows as unknown as DbRow[]), (r) => {
      const fishCodex = parseFishCodex(r.fishing_codex_save);
      const claimed = parseClaimed(r.quests_save);
      const fishCaught = Object.values(fishCodex.fish).reduce(
        (sum, entry) => sum + Math.max(0, entry.totalCaught ?? 0),
        0,
      );
      const ctx = buildQuestCtx({
        charRaw: r.character_save,
        proficiencyRaw: r.proficiency_save,
        advLogRaw: r.adventure_save,
        equipmentRaw: r.equipment_save,
        skillsRaw: r.skills_save,
        craftingRaw: r.crafting_save,
        farmRaw: r.farm_save,
        woodcuttingRaw: r.woodcutting_save,
        miningRaw: r.mining_save,
        fishingProgressRaw: r.fishing_save,
        equipmentCodexRaw: r.equipment_codex_save,
        uniqueAcquiredFloor: claimedUniqueEquipmentAcquisitionFloor(claimed),
        masteryTowerRaw: r.tower_save,
        cookingRaw: r.cooking_save,
        lifeWorkshopRaw: r.life_workshop_save,
        extras: {
          hasGuild: r.has_guild,
          hasTraded: r.has_traded,
          arenaPlayed: Number(r.arena_matches) > 0,
          arenaWins: Number(r.arena_wins),
          referralCount: Number(r.referral_count ?? 0),
          fishSpecies: Object.keys(fishCodex.fish).length,
          fishCaught,
          arenaTimes: [],
          guildDiningMeals: Number(r.guild_dining_meals ?? 0),
          guildTrainingDrills: Number(r.guild_training_drills ?? 0),
          guildExpeditions: Number(r.guild_expeditions ?? 0),
          guildWorkshopDeliveries: Number(r.guild_workshop_deliveries ?? 0),
          guildAlchemyCrafts: Number(r.guild_alchemy_crafts ?? 0),
          guildTradeContracts: Number(r.guild_trade_contracts ?? 0),
          enchantGoldSpent: Number(r.enchant_gold_spent ?? 0),
        },
      });
      const summary = achievementSummary(ctx, claimed);
      return {
        userId: String(r.user_id), name: String(r.name), avatar: rankingAvatar(r.avatar),
        level: 1, cumLevel: 0, paragonLevel: 0, fame: 0, combatPower: 0,
        lifeMastery: 0, codexCollected: 0, codexTotal: 0, masteryTowerFloor: 0,
        achievementScore: summary.score,
        achievementCompleted: summary.completed,
        weekHighest: 0, challengeHighest: 0, rank: 0,
        updatedAtMs: new Date(r.updated_at).getTime(),
      };
    });
    return scored
    .sort((a, b) =>
      b.achievementScore - a.achievementScore ||
      b.achievementCompleted - a.achievementCompleted ||
      a.updatedAtMs - b.updatedAtMs ||
      a.userId.localeCompare(b.userId),
    )
    .map(({ updatedAtMs: _updatedAtMs, ...r }, index) => ({ ...r, rank: index + 1 }));
  });
}

