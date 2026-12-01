import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  EXPLORATION_MAX_XP_POINTS,
  explorationGrade,
} from "@/adventure/data/v2/unexploredGrade";
import { parseDeepProgress } from "@/adventure/data/v2/dungeonDeepStage";
import { parseUnexploredSave } from "@/adventure/data/v2/unexploredState";
import {
  parseBossRiskRecord,
  totalBossRisk,
} from "@/adventure/data/v2/unexploredBossRisk";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  EMPTY_NEW_METRICS,
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

// 미개척지 탐사 등급 순위. 탐사 포인트 30개를 채운 계정만 읽고, 등급이 0보다 큰 계정만 올린다.
// 등급은 탐사 경험치에서 나오므로 경험치가 많은 순으로 세우면 같은 등급 안의 순서도 정해진다.
export async function fetchExplorationGradeRows(): Promise<RankRow[]> {
  const result = await db.execute(sql`
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, p.value->>'name') AS name,
      p.value->>'gender' AS avatar,
      c.value->'unexplored' AS unexplored_save
    FROM users u
    INNER JOIN saves_kv c ON c.user_id = u.id AND c.key = 'character.v2'
    LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
    WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
      AND jsonb_typeof(c.value->'unexplored'->'xpPoints') = 'number'
      AND (c.value->'unexplored'->'xpPoints')::numeric >= ${EXPLORATION_MAX_XP_POINTS}
      ${excludeAdminEmails()}
  `);
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    unexplored_save: unknown;
  };
  return filterRankingEligibleRows(result.rows as unknown as DbRow[])
    .map((r) => {
      const save = parseUnexploredSave(r.unexplored_save);
      return {
        userId: String(r.user_id),
        name: String(r.name),
        avatar: rankingAvatar(r.avatar),
        explorationXp: save.explorationXp,
        explorationGrade: explorationGrade(save),
      };
    })
    .filter((r) => r.explorationGrade > 0)
    .sort(
      (a, b) =>
        b.explorationXp - a.explorationXp || a.userId.localeCompare(b.userId),
    )
    .map((r, index) => ({
      userId: r.userId,
      name: r.name,
      avatar: r.avatar,
      level: 1,
      cumLevel: 0,
      paragonLevel: 0,
      fame: 0,
      combatPower: 0,
      ...EMPTY_NEW_METRICS,
      explorationGrade: r.explorationGrade,
      weekHighest: 0,
      challengeHighest: 0,
      rank: index + 1,
    }));
}

// 미개척지 개인 보스 위험도 순위. 보스별 최고 처치 위험도의 합계가 높은 순이다.
// 값은 심층 단계 탭과 같은 deepStage 칸에 싣는다.
export async function fetchBossRiskRows(): Promise<RankRow[]> {
  const result = await db.execute(sql`
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, p.value->>'name') AS name,
      p.value->>'gender' AS avatar,
      c.value->'unexplored' AS unexplored_save
    FROM users u
    INNER JOIN saves_kv c ON c.user_id = u.id AND c.key = 'character.v2'
    LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
    WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
      AND jsonb_typeof(c.value->'unexplored'->'bossRisk') = 'object'
      ${excludeAdminEmails()}
  `);
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    unexplored_save: unknown;
  };
  return filterRankingEligibleRows(result.rows as unknown as DbRow[])
    .map((r) => ({
      userId: String(r.user_id),
      name: String(r.name),
      avatar: rankingAvatar(r.avatar),
      total: totalBossRisk(
        parseBossRiskRecord((r.unexplored_save as { bossRisk?: unknown } | null)?.bossRisk),
      ),
    }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.userId.localeCompare(b.userId))
    .map((r, index) => ({
      userId: r.userId,
      name: r.name,
      avatar: r.avatar,
      level: 1,
      cumLevel: 0,
      paragonLevel: 0,
      fame: 0,
      combatPower: 0,
      ...EMPTY_NEW_METRICS,
      deepStage: r.total,
      weekHighest: 0,
      challengeHighest: 0,
      rank: index + 1,
    }));
}

// 던전 심층 단계 순위. 최고 완주 단계가 높은 순, 같으면 그 단계에 먼저 도달한 순이다.
export async function fetchDeepStageRows(saveKey: string): Promise<RankRow[]> {
  const result = await db.execute(sql`
    SELECT
      u.id AS user_id,
      u.banned_until AS "bannedUntil",
      COALESCE(u.game_name, p.value->>'name') AS name,
      p.value->>'gender' AS avatar,
      d.value AS dungeon_save
    FROM users u
    INNER JOIN saves_kv d ON d.user_id = u.id AND d.key = ${saveKey}
    LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
    WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
      AND jsonb_typeof(d.value->'deepBest') = 'number'
      ${excludeAdminEmails()}
  `);
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    dungeon_save: unknown;
  };
  return filterRankingEligibleRows(result.rows as unknown as DbRow[])
    .map((r) => ({
      userId: String(r.user_id),
      name: String(r.name),
      avatar: rankingAvatar(r.avatar),
      ...parseDeepProgress(r.dungeon_save),
    }))
    .filter((r) => r.deepBest > 0)
    .sort(
      (a, b) =>
        b.deepBest - a.deepBest ||
        a.deepBestAt - b.deepBestAt ||
        a.userId.localeCompare(b.userId),
    )
    .map((r, index) => ({
      userId: r.userId,
      name: r.name,
      avatar: r.avatar,
      level: 1,
      cumLevel: 0,
      paragonLevel: 0,
      fame: 0,
      combatPower: 0,
      ...EMPTY_NEW_METRICS,
      deepStage: r.deepBest,
      weekHighest: 0,
      challengeHighest: 0,
      rank: index + 1,
    }));
}

