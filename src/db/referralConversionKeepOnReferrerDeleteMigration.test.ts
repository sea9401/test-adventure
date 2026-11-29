import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.REFERRAL_CONVERSION_MIGRATION_TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("referral conversion keep-on-referrer-delete migration", () => {
  const schema = `referral_keep_${randomUUID().replaceAll("-", "")}`;
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    // 0194까지의 관련 테이블 모양(추천인·코드 FK가 ON DELETE CASCADE).
    await client.query(`
      CREATE TABLE users (id text PRIMARY KEY);
      CREATE TABLE referral_codes (
        code text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE TABLE referral_conversions (
        id serial PRIMARY KEY,
        referred_user_id text UNIQUE,
        referrer_user_id text NOT NULL,
        referral_code text NOT NULL,
        referred_name text NOT NULL,
        completed_tutorial_task_ids text[] NOT NULL DEFAULT ARRAY[]::text[],
        CONSTRAINT referral_conversions_referred_user_id_users_id_fk
          FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT referral_conversions_referrer_user_id_users_id_fk
          FOREIGN KEY (referrer_user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT referral_conversions_referral_code_referral_codes_code_fk
          FOREIGN KEY (referral_code) REFERENCES referral_codes(code) ON DELETE CASCADE,
        CONSTRAINT referral_conversions_not_self_check
          CHECK (referred_user_id <> referrer_user_id)
      );
      INSERT INTO users (id) VALUES ('referrer'), ('referred'), ('other-referrer'), ('other-referred');
      INSERT INTO referral_codes (code, user_id) VALUES
        ('aaaaaaaaaaaaaaaa', 'referrer'),
        ('bbbbbbbbbbbbbbbb', 'other-referrer');
      INSERT INTO referral_conversions
        (referred_user_id, referrer_user_id, referral_code, referred_name, completed_tutorial_task_ids)
      VALUES
        ('referred', 'referrer', 'aaaaaaaaaaaaaaaa', '새싹', ARRAY['hunt_depth_24']),
        ('other-referred', 'other-referrer', 'bbbbbbbbbbbbbbbb', '이웃', ARRAY[]::text[]);
    `);
    const migration = await readFile(
      new URL(
        "../../drizzle/0195_referral_conversion_keep_on_referrer_delete.sql",
        import.meta.url,
      ),
      "utf8",
    );
    // 격리 스키마의 테이블을 참조하도록 스키마 한정자만 뺀다.
    await client.query(migration.replaceAll('"public".', ""));
  });

  afterAll(async () => {
    if (!client) return;
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  });

  async function rows() {
    const result = await client.query<{
      referred_user_id: string | null;
      referrer_user_id: string | null;
      referral_code: string | null;
      completed_tutorial_task_ids: string[];
    }>(
      "SELECT referred_user_id, referrer_user_id, referral_code, completed_tutorial_task_ids FROM referral_conversions ORDER BY id",
    );
    return result.rows;
  }

  it("기존 추천 기록은 그대로 둔다", async () => {
    expect(await rows()).toEqual([
      {
        referred_user_id: "referred",
        referrer_user_id: "referrer",
        referral_code: "aaaaaaaaaaaaaaaa",
        completed_tutorial_task_ids: ["hunt_depth_24"],
      },
      {
        referred_user_id: "other-referred",
        referrer_user_id: "other-referrer",
        referral_code: "bbbbbbbbbbbbbbbb",
        completed_tutorial_task_ids: [],
      },
    ]);
  });

  it("추천인을 삭제해도 추천받은 계정의 기록과 진척도는 남기고 참조만 비운다", async () => {
    await client.query("DELETE FROM users WHERE id = 'referrer'");

    expect(await rows()).toEqual([
      {
        referred_user_id: "referred",
        referrer_user_id: null,
        referral_code: null,
        completed_tutorial_task_ids: ["hunt_depth_24"],
      },
      {
        referred_user_id: "other-referred",
        referrer_user_id: "other-referrer",
        referral_code: "bbbbbbbbbbbbbbbb",
        completed_tutorial_task_ids: [],
      },
    ]);
  });
});
