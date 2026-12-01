import { sql } from "drizzle-orm";
import { db } from "@/db";
import { pointsFromExp } from "@/lib/paragon";
import { filterRankingEligibleRows } from "@/lib/server/rankingEligibility";
import {
  EMPTY_NEW_METRICS,
  rankingAvatar,
  excludeAdminEmails,
  type RankRow,
} from "@/lib/server/rankings/rows";

// level(총 직업 숙련도)·fame 순위. 두 지표는 같은 조회에서 정렬 기준만 다르다.
export async function fetchLevelOrFameRows(
  metric: "level" | "fame",
): Promise<RankRow[]> {
  // metric 은 isMetric 으로 검증된 닫힌 enum — sql 템플릿에 안전하게 합성.
  // level 탭 = "총 직업 숙련도"(cum_level) 순. API metric 키는 호환을 위해 level 유지.
  // cumLevel 은 재전직으로 리셋되지 않는 직군 숙련도라 장기 성장 진행이 그대로 반영된다.
  // 동률은 현재 레벨 → 갱신시각 순.
  const orderBy =
    metric === "level"
      ? sql`cum_level DESC, level DESC, updated_at ASC`
      : sql`fame DESC, updated_at ASC`;

  // 닉네임은 users.game_name 우선, 없으면 character-profile.v2 의 name fallback.
  const result = await db.execute(sql`
    WITH stats AS (
      SELECT
        u.id AS user_id,
        u.banned_until AS "bannedUntil",
        COALESCE(u.game_name, p.value->>'name') AS name,
        p.value->>'gender' AS avatar,
        COALESCE((c.value->>'level')::int, 1) AS level,
        COALESCE((c.value->>'fame')::bigint, 0) AS fame,
        -- 총 직업 숙련도 — proficiency.v2.groups[*].cumLevel 합. 저장 필드명은 호환상 cumLevel 이지만
        -- 현재 적립 단위는 사냥 승리다. regex 가드로 비정수 1행이 쿼리를 터뜨리는 것 방지.
        COALESCE(
          (
            SELECT SUM((g.value->>'cumLevel')::int)
            FROM jsonb_each(pr.value->'groups') AS g
            WHERE (g.value->>'cumLevel') ~ '^[0-9]+$'
          ),
          0
        ) AS cum_level,
        -- 파라곤 적립 EXP. 큰 값(만렙 후 누적)이라 bigint. 포인트 환산은 JS(pointsFromExp).
        COALESCE((pg.value->>'paragonExp')::bigint, 0) AS paragon_exp,
        COALESCE(c.updated_at, u.created_at) AS updated_at
      FROM users u
      LEFT JOIN saves_kv c ON c.user_id = u.id AND c.key = 'character.v2'
      LEFT JOIN saves_kv p ON p.user_id = u.id AND p.key = 'character-profile.v2'
      LEFT JOIN saves_kv pg ON pg.user_id = u.id AND pg.key = 'paragon.v1'
      LEFT JOIN saves_kv pr ON pr.user_id = u.id AND pr.key = 'proficiency.v2'
      WHERE COALESCE(u.game_name, p.value->>'name') IS NOT NULL
        ${excludeAdminEmails()}
    ),
    ranked AS (
      SELECT *, ROW_NUMBER() OVER (ORDER BY ${orderBy})::int AS rank
      FROM stats
    )
    SELECT user_id, "bannedUntil", name, avatar, level, cum_level, paragon_exp, fame, rank
    FROM ranked
    ORDER BY rank
  `);

  type DbRow = {
    user_id: string;
    bannedUntil: Date | string | null;
    name: string;
    avatar: string | null;
    level: number;
    cum_level: number;
    // node-postgres 는 bigint(int8) 를 문자열로 반환할 수 있어 number|string 모두 수용.
    paragon_exp: number | string;
    fame: number;
    rank: number;
  };
  return filterRankingEligibleRows(result.rows as unknown as DbRow[]).map((r, index) => ({
    userId: String(r.user_id),
    name: String(r.name),
    avatar: rankingAvatar(r.avatar),
    level: Number(r.level),
    cumLevel: Number(r.cum_level),
    paragonLevel: pointsFromExp(Number(r.paragon_exp)),
    fame: Number(r.fame),
    combatPower: 0,
    ...EMPTY_NEW_METRICS,
    weekHighest: 0,
    challengeHighest: 0,
    rank: index + 1,
  }));
}
