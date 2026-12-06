import { PgDialect } from "drizzle-orm/pg-core";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  guildActivityArchiveQuery,
  guildActivityTrimBefore,
} from "./guildActivityRetention";

// 전용 로컬 DB만 사용한다. 모든 표는 세션 TEMP TABLE이라 다른 데이터에 닿지 않는다.
const databaseUrl = process.env.GUILD_ACTIVITY_RETENTION_TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("PostgreSQL 길드 활동 기록 정리", () => {
  let client: Client;

  // 건의 #917: 일요일 13:20 KST 정리. 이번 주는 2026-11-30 00:00 KST(UTC 11-29 15:00)부터.
  const sundayRun = new Date("2026-12-06T04:20:00.000Z");
  const weekStartsAtUtc = "2026-11-29 15:00:00";

  async function runTrim(now: Date): Promise<number> {
    const compiled = new PgDialect().sqlToQuery(
      guildActivityArchiveQuery({
        keepPerGuild: 3,
        batchSize: 100,
        trimBefore: guildActivityTrimBefore(now),
      }),
    );
    const result = await client.query(compiled.sql, compiled.params);
    return Number(result.rows[0]?.deleted ?? 0);
  }

  async function addActivity(
    guildId: number,
    createdAtUtc: string,
    points: number,
  ): Promise<void> {
    const activity = await client.query(
      `INSERT INTO guild_activity_log (guild_id, type, actor_user_id, meta, created_at)
       VALUES ($1, 'gold_deposit', 'user-a', $2::jsonb, $3::timestamp)
       RETURNING id`,
      [guildId, JSON.stringify({ amount: points * 10_000 }), createdAtUtc],
    );
    await client.query(
      `INSERT INTO guild_contribution_events
         (guild_id, user_id, activity_log_id, source, category, points, created_at)
       VALUES ($1, 'user-a', $2, 'gold_deposit', 'funding', $3, $4::timestamp)`,
      [guildId, activity.rows[0].id, points, createdAtUtc],
    );
  }

  async function weeklyPoints(guildId: number): Promise<number> {
    const result = await client.query(
      `SELECT coalesce(sum(points), 0)::int AS points
       FROM guild_contribution_events
       WHERE guild_id = $1 AND created_at >= $2::timestamp`,
      [guildId, weekStartsAtUtc],
    );
    return result.rows[0].points;
  }

  async function lifetimePoints(guildId: number): Promise<number> {
    const result = await client.query(
      `SELECT (
         (SELECT coalesce(sum(points), 0) FROM guild_contribution_events WHERE guild_id = $1)
         + (SELECT coalesce(sum(contribution_points), 0) FROM guild_activity_rollups
            WHERE guild_id = $1 AND period_key = 'lifetime')
       )::int AS points`,
      [guildId],
    );
    return result.rows[0].points;
  }

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    // 연결을 재사용하는 로컬 DB에서도 다시 돌릴 수 있게 임시 표(pg_temp)만 지운다.
    await client.query(`
      DROP TABLE IF EXISTS
        pg_temp.guild_activity_rollups,
        pg_temp.guild_contribution_events,
        pg_temp.guild_activity_log;
      CREATE TEMP TABLE guild_activity_log (
        id serial PRIMARY KEY,
        guild_id integer NOT NULL,
        type text NOT NULL,
        actor_user_id text,
        target_user_id text,
        meta jsonb,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TEMP TABLE guild_contribution_events (
        id serial PRIMARY KEY,
        guild_id integer NOT NULL,
        user_id text NOT NULL,
        activity_log_id integer NOT NULL
          REFERENCES guild_activity_log(id) ON DELETE CASCADE,
        source text NOT NULL,
        category text NOT NULL,
        points integer NOT NULL,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TEMP TABLE guild_activity_rollups (
        guild_id integer NOT NULL,
        user_id text NOT NULL,
        source text NOT NULL,
        category text NOT NULL DEFAULT '',
        period_key text NOT NULL,
        event_count integer NOT NULL DEFAULT 0,
        contribution_points numeric(30, 0) NOT NULL DEFAULT 0,
        gold_amount numeric(30, 0) NOT NULL DEFAULT 0,
        updated_at timestamp NOT NULL DEFAULT now(),
        PRIMARY KEY (guild_id, user_id, source, category, period_key)
      );
    `);
  });

  beforeEach(async () => {
    await client.query(
      "TRUNCATE guild_activity_rollups, guild_contribution_events, guild_activity_log",
    );
    // 지난주 2건 + 이번 주 5건. 보관 건수(3)를 이번 주 기록만으로도 넘긴다.
    await addActivity(1, "2026-11-28 10:00:00", 1_000);
    await addActivity(1, "2026-11-29 14:59:59", 10);
    await addActivity(1, "2026-11-29 15:00:00", 500_000);
    await addActivity(1, "2026-12-01 03:00:00", 100);
    await addActivity(1, "2026-12-03 03:00:00", 200);
    await addActivity(1, "2026-12-05 03:00:00", 300);
    await addActivity(1, "2026-12-06 03:00:00", 400);
    // 보관 건수 이하인 길드는 지난주 기록도 그대로 둔다.
    await addActivity(2, "2026-11-20 03:00:00", 70);
  });

  afterAll(async () => {
    await client?.end();
  });

  it("보관 건수를 넘겨도 이번 주 기록은 남겨 주간 기여 합계를 지킨다", async () => {
    expect(await weeklyPoints(1)).toBe(501_000);
    expect(await lifetimePoints(1)).toBe(502_010);

    expect(await runTrim(sundayRun)).toBe(2);

    expect(await weeklyPoints(1)).toBe(501_000);
    expect(await lifetimePoints(1)).toBe(502_010);
    const archived = await client.query(
      `SELECT period_key, event_count, contribution_points::int AS points, gold_amount::bigint AS gold
       FROM guild_activity_rollups WHERE guild_id = 1 ORDER BY period_key`,
    );
    expect(archived.rows).toEqual([
      { period_key: "2026-11", event_count: 2, points: 1_010, gold: "10100000" },
      { period_key: "lifetime", event_count: 2, points: 1_010, gold: "10100000" },
    ]);
    expect(await lifetimePoints(2)).toBe(70);
    expect(
      (await client.query("SELECT count(*)::int AS n FROM guild_activity_log WHERE guild_id = 2"))
        .rows[0].n,
    ).toBe(1);
  });

  it("주가 바뀌면 지난주 기록을 보관 건수까지 줄이고 누적 합계는 유지한다", async () => {
    await runTrim(sundayRun);

    // 월요일 13:20 KST 정리: 새 주 기록이 없으므로 최근 3건만 남는다.
    expect(await runTrim(new Date("2026-12-07T04:20:00.000Z"))).toBe(2);

    expect(
      (await client.query("SELECT count(*)::int AS n FROM guild_activity_log WHERE guild_id = 1"))
        .rows[0].n,
    ).toBe(3);
    expect(await lifetimePoints(1)).toBe(502_010);
  });
});
