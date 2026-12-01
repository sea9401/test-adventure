import { mapWithCooperativeYield } from "@/lib/server/cooperativeYield";
import { profileAsyncStage } from "@/lib/server/runtimeProfiler/stages";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { FARM_SAVE_KEY } from "@/adventure/v2/farm";
import { COOKING_SAVE_KEY } from "@/adventure/v2/cooking/state";
import { LIFE_MAJOR_SAVE_KEY } from "@/adventure/v2/lifeMajor";
import { FISHING_PROGRESS_KEY } from "@/adventure/v2/fishingProgression";
import { MINING_LOG_KEY } from "@/adventure/v2/miningSession";
import { WOODCUTTING_LOG_KEY } from "@/adventure/v2/woodcuttingSession";
import { lifeMasteryRankingFromSaves } from "@/lib/server/rankingMetrics";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

export async function fetchLifeMasteryRows(): Promise<RankRow[]> {
  const result = await profileAsyncStage("ranking.lifeMastery.database", () => db.execute(sql`
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, p.value->>'name') AS name,
      p.value->>'gender' AS avatar,
      farm.value AS farm_save,
      wood.value AS woodcutting_save,
      mining.value AS mining_save,
      fishing.value AS fishing_save,
      cooking.value AS cooking_save,
      major.value AS life_major_save,
      GREATEST(
        COALESCE(farm.updated_at, u.created_at),
        COALESCE(wood.updated_at, u.created_at),
        COALESCE(mining.updated_at, u.created_at),
        COALESCE(fishing.updated_at, u.created_at),
        COALESCE(cooking.updated_at, u.created_at)
      ) AS updated_at
    FROM users u
    LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
    LEFT JOIN saves_kv farm ON farm.user_id = u.id AND farm.key = ${FARM_SAVE_KEY}
    LEFT JOIN saves_kv wood ON wood.user_id = u.id AND wood.key = ${WOODCUTTING_LOG_KEY}
    LEFT JOIN saves_kv mining ON mining.user_id = u.id AND mining.key = ${MINING_LOG_KEY}
    LEFT JOIN saves_kv fishing ON fishing.user_id = u.id AND fishing.key = ${FISHING_PROGRESS_KEY}
    LEFT JOIN saves_kv cooking ON cooking.user_id = u.id AND cooking.key = ${COOKING_SAVE_KEY}
    LEFT JOIN saves_kv major ON major.user_id = u.id AND major.key = ${LIFE_MAJOR_SAVE_KEY}
    WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
      ${excludeAdminEmails()}
  `));
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    life_major_save: unknown;
    farm_save: unknown;
    woodcutting_save: unknown;
    mining_save: unknown;
    fishing_save: unknown;
    cooking_save: unknown;
    updated_at: Date | string;
  };
  return profileAsyncStage("ranking.lifeMastery.compute", async () => {
    const scored = await mapWithCooperativeYield(filterRankingEligibleRows(result.rows as unknown as DbRow[]), (r) => {
      const mastery = lifeMasteryRankingFromSaves({
        farmRaw: r.farm_save,
        woodcuttingRaw: r.woodcutting_save,
        miningRaw: r.mining_save,
        fishingRaw: r.fishing_save,
        cookingRaw: r.cooking_save,
        lifeMajorRaw: r.life_major_save,
      });
      return {
        userId: String(r.user_id),
        name: String(r.name),
        avatar: rankingAvatar(r.avatar),
        level: 1,
        cumLevel: 0,
        paragonLevel: 0,
        fame: 0,
        combatPower: 0,
        lifeMastery: mastery.totalLevel,
        lifeGrandGrade: mastery.grandGradeTotal,
        codexCollected: 0,
        codexTotal: 0,
        masteryTowerFloor: 0,
        weekHighest: 0,
        challengeHighest: 0,
        rank: 0,
        totalXp: mastery.totalXp,
        updatedAtMs: new Date(r.updated_at).getTime(),
      };
    });
    return scored
      .sort(
        (a, b) =>
          b.lifeMastery - a.lifeMastery ||
          b.lifeGrandGrade - a.lifeGrandGrade ||
          b.totalXp - a.totalXp ||
          a.updatedAtMs - b.updatedAtMs ||
          a.userId.localeCompare(b.userId),
      )
      .map((r, index) => ({
        userId: r.userId,
        name: r.name,
        avatar: r.avatar,
        level: r.level,
        cumLevel: r.cumLevel,
        paragonLevel: r.paragonLevel,
        fame: r.fame,
        combatPower: r.combatPower,
        lifeMastery: r.lifeMastery,
        lifeGrandGrade: r.lifeGrandGrade,
        codexCollected: r.codexCollected,
        codexTotal: r.codexTotal,
        masteryTowerFloor: r.masteryTowerFloor,
        weekHighest: r.weekHighest,
        challengeHighest: r.challengeHighest,
        rank: index + 1,
      }));
  });
}

