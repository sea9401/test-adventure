import { sql } from "drizzle-orm";
import { db } from "@/db";
import { kstWeekStartKey } from "@/adventure/tower/weeklyTypes";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  EMPTY_NEW_METRICS,
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

// 주간 최고층 랭킹 — tower-weekly.v1 의 weekStartedAt 가 현재 KST 주와 같은 행만 노출.
// 이전 주 잔여 기록(아직 새 주에 참여 안 한 유저)은 자연 제외 → 리스트는 항상 "이번 주" 만.
export async function fetchTowerWeekRows(): Promise<RankRow[]> {
  const thisWeek = kstWeekStartKey();
  const result = await db.execute(sql`
    WITH stats AS (
      SELECT
        u.id AS user_id,
        u.banned_until AS "bannedUntil",
        COALESCE(u.game_name, p.value->>'name') AS name,
        p.value->>'gender' AS avatar,
        COALESCE((c.value->>'level')::int, 1) AS level,
        COALESCE((c.value->>'fame')::bigint, 0) AS fame,
        COALESCE((w.value->>'weekHighest')::int, 0) AS week_highest,
        COALESCE(w.updated_at, u.created_at) AS updated_at
      FROM users u
      INNER JOIN saves_kv w ON w.user_id = u.id AND w.key = 'tower-weekly.v1'
      LEFT JOIN saves_kv c ON c.user_id = u.id AND c.key = 'character.v2'
      LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
      WHERE w.value->>'weekStartedAt' = ${thisWeek}
        AND COALESCE((w.value->>'weekHighest')::int, 0) > 0
        AND COALESCE(u.game_name, p.value->>'name') IS NOT NULL
        ${excludeAdminEmails()}
    ),
    ranked AS (
      SELECT *, ROW_NUMBER() OVER (ORDER BY week_highest DESC, updated_at ASC)::int AS rank
      FROM stats
    )
    SELECT user_id, "bannedUntil", name, avatar, level, fame, week_highest, rank
    FROM ranked
    ORDER BY rank
  `);
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    level: number;
    fame: number;
    week_highest: number;
    rank: number;
  };
  return filterRankingEligibleRows(result.rows as unknown as DbRow[]).map((r, index) => ({
    userId: String(r.user_id),
    name: String(r.name),
    avatar: rankingAvatar(r.avatar),
    level: Number(r.level),
    cumLevel: 0, // 고탑 탭은 숙련도 미사용.
    paragonLevel: 0, // 고탑(주간) 탭은 층(F.) 표시 — 파라곤 미사용.
    fame: Number(r.fame),
    combatPower: 0,
    ...EMPTY_NEW_METRICS,
    weekHighest: Number(r.week_highest),
    challengeHighest: 0,
    rank: index + 1,
  }));
}

// 도전 모드 영구 최고층 랭킹 — tower-challenge.v1.progress.highestFloor.
// 시즌 개념 없이 누적이라 한 번 F50 찍은 자는 계속 노출. 0 인 유저는 제외.
export async function fetchTowerChallengeRows(): Promise<RankRow[]> {
  const result = await db.execute(sql`
    WITH stats AS (
      SELECT
        u.id AS user_id,
        u.banned_until AS "bannedUntil",
        COALESCE(u.game_name, p.value->>'name') AS name,
        p.value->>'gender' AS avatar,
        COALESCE((c.value->>'level')::int, 1) AS level,
        COALESCE((c.value->>'fame')::bigint, 0) AS fame,
        COALESCE((ch.value->'progress'->>'highestFloor')::int, 0) AS challenge_highest,
        COALESCE(ch.updated_at, u.created_at) AS updated_at
      FROM users u
      INNER JOIN saves_kv ch ON ch.user_id = u.id AND ch.key = 'tower-challenge.v1'
      LEFT JOIN saves_kv c ON c.user_id = u.id AND c.key = 'character.v2'
      LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
      WHERE COALESCE((ch.value->'progress'->>'highestFloor')::int, 0) > 0
        AND COALESCE(u.game_name, p.value->>'name') IS NOT NULL
        ${excludeAdminEmails()}
    ),
    ranked AS (
      SELECT *, ROW_NUMBER() OVER (ORDER BY challenge_highest DESC, updated_at ASC)::int AS rank
      FROM stats
    )
    SELECT user_id, "bannedUntil", name, avatar, level, fame, challenge_highest, rank
    FROM ranked
    ORDER BY rank
  `);
  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    level: number;
    fame: number;
    challenge_highest: number;
    rank: number;
  };
  return filterRankingEligibleRows(result.rows as unknown as DbRow[]).map((r, index) => ({
    userId: String(r.user_id),
    name: String(r.name),
    avatar: rankingAvatar(r.avatar),
    level: Number(r.level),
    cumLevel: 0, // 고탑 탭은 숙련도 미사용.
    paragonLevel: 0, // 고탑(도전) 탭은 층(F.) 표시 — 파라곤 미사용.
    fame: Number(r.fame),
    combatPower: 0,
    ...EMPTY_NEW_METRICS,
    weekHighest: 0,
    challengeHighest: Number(r.challenge_highest),
    rank: index + 1,
  }));
}

