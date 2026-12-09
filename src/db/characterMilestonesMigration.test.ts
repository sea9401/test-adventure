import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { recordCharacterMilestone } from "@/lib/server/characterMilestones";
import type { DbExecutor } from "@/lib/server/savesKv";
import { loadProfileHistorySources } from "@/lib/server/profileHistorySources";

// loadProfileHistorySources 는 공용 db 를 쓴다 — 이 테스트의 스키마에 붙은 연결로 바꿔 끼운다.
const testDb = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return testDb.current;
  },
}));

const databaseUrl = process.env.CHARACTER_MILESTONES_MIGRATION_TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("character milestones migration", () => {
  const schema = `milestones_${randomUUID().replaceAll("-", "")}`;
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    // 0197까지의 관련 테이블 모양.
    await client.query(`
      CREATE TABLE users (
        id text PRIMARY KEY,
        created_at timestamp DEFAULT now() NOT NULL
      );
      CREATE TABLE server_feed (
        id serial PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        actor_name text NOT NULL,
        type text NOT NULL,
        payload jsonb NOT NULL,
        created_at timestamp DEFAULT now() NOT NULL
      );
      INSERT INTO users (id, created_at) VALUES
        ('newbie', '2026-11-20 01:59:00'),
        ('veteran', '2026-06-27 04:44:00');
      INSERT INTO server_feed (user_id, actor_name, type, payload, created_at) VALUES
        ('newbie', '새싹', 'newcomer', '{"newcomer":true}', '2026-11-20 03:00:00'),
        ('newbie', '새싹', 'newcomer', '{"newcomer":true}', '2026-11-20 02:00:00'),
        ('veteran', '고참', 'unique_drop', '{}', '2026-11-21 05:00:00');
    `);
    const migration = await readFile(
      new URL("../../drizzle/0198_character_milestones.sql", import.meta.url),
      "utf8",
    );
    for (const statement of migration.split("--> statement-breakpoint")) {
      await client.query(statement.replaceAll('"public".', ""));
    }
    testDb.current = drizzle(client);
  });

  afterAll(async () => {
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  });

  it("남아 있는 새 모험가 소식의 가장 이른 시각을 캐릭터 생성으로 채운다", async () => {
    const { rows } = await client.query(
      `SELECT user_id, kind, ref, occurred_at::text AS at FROM character_milestones ORDER BY user_id`,
    );
    expect(rows).toEqual([
      { user_id: "newbie", kind: "character_created", ref: "", at: "2026-11-20 02:00:00" },
    ]);
  });

  it("같은 사용자·종류·대상은 한 번만 남는다", async () => {
    await client.query(
      `INSERT INTO character_milestones (user_id, kind, ref) VALUES ('veteran', 'tier7_job', 'aegis')`,
    );
    await expect(
      client.query(
        `INSERT INTO character_milestones (user_id, kind, ref) VALUES ('veteran', 'tier7_job', 'aegis')`,
      ),
    ).rejects.toThrow(/character_milestones_user_kind_ref_uq/);
  });

  it("정해진 세 종류 밖은 넣을 수 없다", async () => {
    await expect(
      client.query(
        `INSERT INTO character_milestones (user_id, kind) VALUES ('veteran', 'tier6_job')`,
      ),
    ).rejects.toThrow(/character_milestones_kind_check/);
  });

  it("기록 함수는 같은 사건을 두 번 불러도 한 행만 남긴다", async () => {
    // 운영은 Pool 위의 drizzle 이지만 이 함수가 쓰는 insert 는 같다.
    const tx = drizzle(client) as unknown as DbExecutor;
    await recordCharacterMilestone(tx, "newbie", "tier7_job", "shadowblade");
    await recordCharacterMilestone(tx, "newbie", "tier7_job", "shadowblade");
    await recordCharacterMilestone(tx, "newbie", "mastery_tower_100");
    const { rows } = await client.query(
      `SELECT kind, ref FROM character_milestones WHERE user_id = 'newbie' ORDER BY kind, ref`,
    );
    expect(rows).toEqual([
      { kind: "character_created", ref: "" },
      { kind: "mastery_tower_100", ref: "" },
      { kind: "tier7_job", ref: "shadowblade" },
    ]);
  });

  it("모험 이력 원본을 원래 자리에서 UTC 시각으로 읽는다", async () => {
    await client.query(`
      CREATE TABLE saves_kv (
        user_id text NOT NULL, key text NOT NULL, value jsonb NOT NULL,
        PRIMARY KEY (user_id, key)
      );
      CREATE TABLE codex_trophy_history (
        user_id text NOT NULL, trophy_id text NOT NULL, trophy_kind text NOT NULL,
        current_tier text NOT NULL, tier_achieved_at jsonb NOT NULL,
        catalog_version integer NOT NULL DEFAULT 1
      );
      CREATE TABLE pvp_tournaments (
        season_id text PRIMARY KEY, bracket jsonb NOT NULL, completed_at timestamp
      );
      INSERT INTO saves_kv (user_id, key, value) VALUES
        ('veteran', 'adventure-log.v2', '{"titles":{"winter_finisher":{"obtainedAt":1765162800000}}}'),
        ('veteran', 'proficiency.v2', '{"jobHistory":["swordsaint","shadowblade"]}'),
        ('veteran', 'mastery-tower.v1', '{"lifetimeBestFloor":100}');
      INSERT INTO codex_trophy_history VALUES
        ('veteran', 'mastery:overall', 'mastery_overall', 'legendary',
         '{"bronze":"2026-10-01T00:00:00.000Z","silver":"2026-10-02T00:00:00.000Z",
           "gold":"2026-10-03T00:00:00.000Z","platinum":"2026-10-04T00:00:00.000Z",
           "diamond":"2026-10-05T00:00:00.000Z","legendary":"2026-11-10T05:00:00.000Z"}', 1);
      INSERT INTO pvp_tournaments VALUES
        ('s1', '{"rewards":[{"userId":"veteran","placement":"2위","coins":300},{"userId":"other","placement":"1위","coins":600}]}', '2026-09-30 12:00:00'),
        ('s2', '{"rewards":[{"userId":"veteran","placement":"1위","coins":600}]}', NULL);
    `);
    await client.query(
      `INSERT INTO character_milestones (user_id, kind, ref, occurred_at)
       VALUES ('veteran', 'tier7_job', 'shadowblade', '2026-12-21 01:00:00')`,
    );

    const sources = await loadProfileHistorySources("veteran");
    sources?.milestones.sort((a, b) => a.ref.localeCompare(b.ref));
    expect(sources).toEqual({
      userCreatedAt: new Date("2026-06-27T04:44:00Z"),
      milestones: [
        { kind: "tier7_job", ref: "aegis", occurredAt: expect.any(Date) },
        { kind: "tier7_job", ref: "shadowblade", occurredAt: new Date("2026-12-21T01:00:00Z") },
      ],
      titles: { winter_finisher: { obtainedAt: 1765162800000 } },
      jobHistory: ["swordsaint", "shadowblade"],
      towerLifetimeBestFloor: 100,
      trophies: [{ trophyId: "mastery:overall", legendaryAt: "2026-11-10T05:00:00.000Z" }],
      arena: [{ placement: "2위", completedAt: new Date("2026-09-30T12:00:00Z") }],
    });
    expect(await loadProfileHistorySources("nobody")).toBeNull();
  });

  it("탈퇴하면 기록도 함께 지워진다", async () => {
    await client.query(`DELETE FROM users WHERE id = 'veteran'`);
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM character_milestones WHERE user_id = 'veteran'`,
    );
    expect(rows[0].n).toBe(0);
  });
});
