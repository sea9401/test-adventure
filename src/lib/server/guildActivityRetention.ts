import { sql, type SQL } from "drizzle-orm";
import { kstWeekMondayKey } from "@/lib/kst";

// 길드 활동 원본은 길드당 최근 N건만 남기되, 이번 주(KST 월 00:00 이후) 기록은 건수와
// 무관하게 남긴다. 주간 기여도는 원본 원장(guild_contribution_events)에서만 합산하므로
// 이번 주 기록을 압축으로 넘기면 주간 점수가 주중에 줄어든다(건의 #917).
export function guildActivityTrimBefore(now: Date = new Date()): Date {
  return new Date(`${kstWeekMondayKey(now)}T00:00:00+09:00`);
}

export function guildActivityArchiveQuery(args: {
  keepPerGuild: number;
  batchSize: number;
  trimBefore: Date;
}): SQL {
  return sql`
    WITH ranked AS (
      SELECT id,
             row_number() OVER (
               PARTITION BY guild_id
               ORDER BY created_at DESC, id DESC
             ) AS row_no
      FROM guild_activity_log
    ), due AS MATERIALIZED (
      SELECT activity.*
      FROM guild_activity_log AS activity
      INNER JOIN ranked USING (id)
      WHERE ranked.row_no > ${args.keepPerGuild}
        -- created_at은 UTC 벽시계 값이라 세션·프로세스 시간대와 무관하게 UTC로 비교한다.
        AND activity.created_at < (${args.trimBefore.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      ORDER BY activity.id
      LIMIT ${args.batchSize}
    ), source_rows AS MATERIALIZED (
      SELECT
        due.guild_id,
        due.actor_user_id AS user_id,
        due.type AS source,
        coalesce(contribution.category, '') AS category,
        due.created_at,
        1::int AS event_count,
        coalesce(contribution.points, 0)::numeric AS contribution_points,
        CASE
          WHEN due.type = 'gold_deposit'
           AND jsonb_typeof(due.meta->'amount') = 'number'
          THEN (due.meta->>'amount')::numeric
          ELSE 0::numeric
        END AS gold_amount
      FROM due
      LEFT JOIN guild_contribution_events AS contribution
        ON contribution.activity_log_id = due.id
      WHERE due.actor_user_id IS NOT NULL
    ), expanded AS MATERIALIZED (
      SELECT *, 'lifetime'::text AS period_key FROM source_rows
      UNION ALL
      SELECT *, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS period_key
      FROM source_rows
    ), rolled_up AS (
      INSERT INTO guild_activity_rollups (
        guild_id, user_id, source, category, period_key,
        event_count, contribution_points, gold_amount, updated_at
      )
      SELECT
        guild_id, user_id, source, category, period_key,
        sum(event_count)::int,
        sum(contribution_points),
        sum(gold_amount),
        now()
      FROM expanded
      GROUP BY guild_id, user_id, source, category, period_key
      ON CONFLICT (guild_id, user_id, source, category, period_key)
      DO UPDATE SET
        event_count = guild_activity_rollups.event_count + excluded.event_count,
        contribution_points = guild_activity_rollups.contribution_points + excluded.contribution_points,
        gold_amount = guild_activity_rollups.gold_amount + excluded.gold_amount,
        updated_at = now()
      RETURNING 1
    ), deleted AS (
      DELETE FROM guild_activity_log AS activity
      USING due
      WHERE activity.id = due.id
      RETURNING activity.id
    )
    SELECT count(*)::int AS deleted FROM deleted
  `;
}
