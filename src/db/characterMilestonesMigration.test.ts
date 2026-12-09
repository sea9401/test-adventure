import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recordCharacterMilestone } from "@/lib/server/characterMilestones";
import type { DbExecutor } from "@/lib/server/savesKv";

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
      CREATE TABLE users (id text PRIMARY KEY);
      CREATE TABLE server_feed (
        id serial PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        actor_name text NOT NULL,
        type text NOT NULL,
        payload jsonb NOT NULL,
        created_at timestamp DEFAULT now() NOT NULL
      );
      INSERT INTO users (id) VALUES ('newbie'), ('veteran');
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

  it("탈퇴하면 기록도 함께 지워진다", async () => {
    await client.query(`DELETE FROM users WHERE id = 'veteran'`);
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM character_milestones WHERE user_id = 'veteran'`,
    );
    expect(rows[0].n).toBe(0);
  });
});
