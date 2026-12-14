import { mapWithCooperativeYield } from "@/lib/server/cooperativeYield";
import { profileAsyncStage } from "@/lib/server/runtimeProfiler/stages";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { derivePowerScore } from "@/adventure/data/v2/power";
import { powerInputFromPlayer } from "@/lib/server/playerPowerInput";
import {
  derivePlayerCombatV2FromSaves,
  type SavedCharacterV2,
} from "@/lib/server/derivePlayerCombatV2";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  EMPTY_NEW_METRICS,
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

export async function fetchCombatPowerRows(): Promise<RankRow[]> {
  const result = await profileAsyncStage("ranking.combatPower.database", () => db.execute(sql`
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, p.value->>'name') AS name,
      p.value->>'gender' AS avatar,
      c.value AS character_save,
      e.value AS equipment_save,
      pr.value AS proficiency_save,
      sk.value AS skills_save,
      ss.value AS skill_secrets_save,
      GREATEST(
        COALESCE(c.updated_at, u.created_at),
        COALESCE(e.updated_at, u.created_at),
        COALESCE(pr.updated_at, u.created_at),
        COALESCE(sk.updated_at, u.created_at),
        COALESCE(ss.updated_at, u.created_at)
      ) AS updated_at
    FROM users u
    LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
    LEFT JOIN saves_kv c ON c.user_id = u.id AND c.key = 'character.v2'
    LEFT JOIN saves_kv e ON e.user_id = u.id AND e.key = 'equipment.v2'
    LEFT JOIN saves_kv pr ON pr.user_id = u.id AND pr.key = 'proficiency.v2'
    LEFT JOIN saves_kv sk ON sk.user_id = u.id AND sk.key = 'skills.v2'
    LEFT JOIN saves_kv ss ON ss.user_id = u.id AND ss.key = 'skill-secrets.v1'
    WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
      ${excludeAdminEmails()}
  `));
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    character_save: unknown;
    equipment_save: unknown;
    proficiency_save: unknown;
    skills_save: unknown;
    skill_secrets_save: unknown;
    updated_at: Date | string;
  };
  return profileAsyncStage("ranking.combatPower.compute", async () => {
    const scored = await mapWithCooperativeYield(filterRankingEligibleRows(result.rows as unknown as DbRow[]), (r) => {
      const combat = derivePlayerCombatV2FromSaves({
        character: r.character_save as SavedCharacterV2 | undefined,
        equipmentSave: r.equipment_save,
        proficiencyRaw: r.proficiency_save,
        skillsRaw: r.skills_save,
        skillSecretsRaw: r.skill_secrets_save,
        includeCookingBuff: false,
      });
      if (!combat) return [];
      const combatPower = derivePowerScore(
        powerInputFromPlayer(
          combat.player,
          combat.maxHp,
          combat.player.maxMp ?? 0,
        ),
      );
      const character = r.character_save as SavedCharacterV2;
      return [{
        userId: String(r.user_id),
        name: String(r.name),
        avatar: rankingAvatar(r.avatar),
        level: Math.max(1, Number(character.level) || 1),
        cumLevel: 0,
        paragonLevel: 0,
        fame: 0,
        combatPower,
        ...EMPTY_NEW_METRICS,
        weekHighest: 0,
        challengeHighest: 0,
        rank: 0,
        updatedAtMs: new Date(r.updated_at).getTime(),
      }];
    });
    return scored.flat()
    .sort(
      (a, b) =>
        b.combatPower - a.combatPower ||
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

