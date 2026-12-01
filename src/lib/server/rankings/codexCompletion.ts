import { mapWithCooperativeYield } from "@/lib/server/cooperativeYield";
import { profileAsyncStage } from "@/lib/server/runtimeProfiler/stages";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { FISHING_CODEX_KEY } from "@/adventure/v2/fishingCodex";
import { FARM_SAVE_KEY } from "@/adventure/v2/farm";
import { COOKING_SAVE_KEY } from "@/adventure/v2/cooking/state";
import { MINING_LOG_KEY } from "@/adventure/v2/miningSession";
import { WOODCUTTING_LOG_KEY } from "@/adventure/v2/woodcuttingSession";
import { EQUIPMENT_CODEX_KEY } from "@/adventure/data/v2/equipmentCodex";
import { GUIDE_QUESTS_KEY } from "@/lib/server/v2QuestContext";
import { codexCompletionRankingFromSaves } from "@/lib/server/rankingMetrics";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

export async function fetchCodexCompletionRows(): Promise<RankRow[]> {
  const result = await profileAsyncStage("ranking.codexCompletion.database", () => db.execute(sql`
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, p.value->>'name') AS name,
      p.value->>'gender' AS avatar,
      c.value AS character_save,
      pr.value AS proficiency_save,
      farm.value AS farm_save,
      cooking.value AS cooking_save,
      wood.value AS woodcutting_save,
      mining.value AS mining_save,
      quests.value AS quests_save,
      equipment_codex.value AS equipment_codex_save,
      fishing_codex.value AS fishing_codex_save,
      GREATEST(
        COALESCE(c.updated_at, u.created_at),
        COALESCE(pr.updated_at, u.created_at),
        COALESCE(farm.updated_at, u.created_at),
        COALESCE(cooking.updated_at, u.created_at),
        COALESCE(wood.updated_at, u.created_at),
        COALESCE(mining.updated_at, u.created_at),
        COALESCE(quests.updated_at, u.created_at),
        COALESCE(equipment_codex.updated_at, u.created_at),
        COALESCE(fishing_codex.updated_at, u.created_at)
      ) AS updated_at
    FROM users u
    LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
    LEFT JOIN saves_kv c ON c.user_id = u.id AND c.key = 'character.v2'
    LEFT JOIN saves_kv pr ON pr.user_id = u.id AND pr.key = 'proficiency.v2'
    LEFT JOIN saves_kv farm ON farm.user_id = u.id AND farm.key = ${FARM_SAVE_KEY}
    LEFT JOIN saves_kv cooking ON cooking.user_id = u.id AND cooking.key = ${COOKING_SAVE_KEY}
    LEFT JOIN saves_kv wood ON wood.user_id = u.id AND wood.key = ${WOODCUTTING_LOG_KEY}
    LEFT JOIN saves_kv mining ON mining.user_id = u.id AND mining.key = ${MINING_LOG_KEY}
    LEFT JOIN saves_kv quests ON quests.user_id = u.id AND quests.key = ${GUIDE_QUESTS_KEY}
    LEFT JOIN saves_kv equipment_codex ON equipment_codex.user_id = u.id AND equipment_codex.key = ${EQUIPMENT_CODEX_KEY}
    LEFT JOIN saves_kv fishing_codex ON fishing_codex.user_id = u.id AND fishing_codex.key = ${FISHING_CODEX_KEY}
    WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
      ${excludeAdminEmails()}
  `));
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    character_save: unknown;
    proficiency_save: unknown;
    farm_save: unknown;
    cooking_save: unknown;
    woodcutting_save: unknown;
    mining_save: unknown;
    quests_save: unknown;
    equipment_codex_save: unknown;
    fishing_codex_save: unknown;
    updated_at: Date | string;
  };
  return profileAsyncStage("ranking.codexCompletion.compute", async () => {
    const scored = await mapWithCooperativeYield(filterRankingEligibleRows(result.rows as unknown as DbRow[]), (r) => {
      const codex = codexCompletionRankingFromSaves({
        characterRaw: r.character_save,
        proficiencyRaw: r.proficiency_save,
        farmRaw: r.farm_save,
        cookingRaw: r.cooking_save,
        woodcuttingRaw: r.woodcutting_save,
        miningRaw: r.mining_save,
        questsRaw: r.quests_save,
        equipmentCodexRaw: r.equipment_codex_save,
        fishingCodexRaw: r.fishing_codex_save,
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
        lifeMastery: 0,
        codexCollected: codex.collected,
        codexTotal: codex.total,
        masteryTowerFloor: 0,
        weekHighest: 0,
        challengeHighest: 0,
        rank: 0,
        updatedAtMs: new Date(r.updated_at).getTime(),
      };
    });
    return scored
      .sort(
        (a, b) =>
          b.codexCollected - a.codexCollected ||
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
        codexCollected: r.codexCollected,
        codexTotal: r.codexTotal,
        masteryTowerFloor: r.masteryTowerFloor,
        weekHighest: r.weekHighest,
        challengeHighest: r.challengeHighest,
        rank: index + 1,
      }));
  });
}

