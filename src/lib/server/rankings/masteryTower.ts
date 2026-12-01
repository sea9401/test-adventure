import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  MASTERY_TOWER_MAX_FLOOR,
  MASTERY_TOWER_SAVE_KEY,
} from "@/adventure/data/v2/masteryTower";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

export async function fetchMasteryTowerRows(): Promise<RankRow[]> {
  const result = await db.execute(sql`
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, p.value->>'name') AS name,
      p.value->>'gender' AS avatar,
      tower.value AS tower_save,
      COALESCE(tower.updated_at, u.created_at) AS updated_at
    FROM users u
    INNER JOIN saves_kv tower ON tower.user_id = u.id AND tower.key = ${MASTERY_TOWER_SAVE_KEY}
    LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
    WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
      ${excludeAdminEmails()}
  `);
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    tower_save: unknown;
    updated_at: Date | string;
  };
  return filterRankingEligibleRows(result.rows as unknown as DbRow[])
    .map((r) => {
      const raw =
        r.tower_save && typeof r.tower_save === "object"
          ? (r.tower_save as Record<string, unknown>)
          : {};
      const masteryTowerFloor = Math.max(
        0,
        Math.min(
          MASTERY_TOWER_MAX_FLOOR,
          Math.floor(Number(raw.lifetimeBestFloor) || 0),
        ),
      );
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
        codexCollected: 0,
        codexTotal: 0,
        masteryTowerFloor,
        weekHighest: 0,
        challengeHighest: 0,
        rank: 0,
        updatedAtMs: new Date(r.updated_at).getTime(),
      };
    })
    .filter((r) => r.masteryTowerFloor > 0)
    .sort(
      (a, b) =>
        b.masteryTowerFloor - a.masteryTowerFloor ||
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
}

