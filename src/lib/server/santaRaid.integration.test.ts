import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createSantaRaidService } from "./santaRaid";
import { lockSaveForUpdate } from "./savesKv";
import type { GuildRaidBattleResult } from "./guildRaidBattle";
import { SANTA_RAID_ENDS_AT, SANTA_RAID_STARTS_AT } from "@/adventure/data/v2/santaRaid";

// 전용 로컬 DB에 마이그레이션을 적용한 뒤 실행한다(배포된 DB에서는 돌리지 않는다).
//   SANTA_RAID_TEST_DATABASE_URL=postgresql://USER@127.0.0.1:PORT/santa_raid_test npm test -- src/lib/server/santaRaid.integration.test.ts
const url = process.env.SANTA_RAID_TEST_DATABASE_URL;
const EOK = 100_000_000;
const USERS = ["santa-a", "santa-b", "santa-c"];

describe.skipIf(!url)("가짜 산타 토벌 PostgreSQL 트랜잭션", () => {
  const pool = new Pool({ connectionString: url });
  let now = SANTA_RAID_STARTS_AT;
  let damage = 30 * EOK;
  const service = createSantaRaidService({
    database: drizzle(pool) as never,
    now: () => now,
    simulate: async ({ tx, userId }) => {
      await lockSaveForUpdate(tx, userId, "character.v2", {});
      return { damageDealt: damage, replay: {}, playerName: userId, damageTaken: 0, diedEarly: false, turns: 10 } as GuildRaidBattleResult;
    },
  });
  const sackRows = async () =>
    (
      await pool.query(
        "SELECT user_id, SUM((payload->'cashItems'->0->>'count')::int)::int AS sacks, MIN(payload->'cashItems'->0->>'itemId') AS item FROM marketplace_inbox WHERE user_id = ANY($1) GROUP BY user_id ORDER BY user_id",
        [USERS],
      )
    ).rows;

  beforeEach(async () => {
    if (!url || new URL(url).pathname !== "/santa_raid_test" || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
      throw new Error("dedicated local santa_raid_test database required");
    }
    await pool.query("DELETE FROM chuseok_events WHERE id = 'xmas-santa-2026'");
    await pool.query("DELETE FROM users WHERE id = ANY($1)", [USERS]);
    for (const id of USERS) {
      await pool.query("INSERT INTO users(id,email) VALUES ($1,$2)", [id, `${id}@test.invalid`]);
      await pool.query(
        "INSERT INTO saves_kv(user_id,key,value) VALUES ($1,'character.v2','{}'),($1,'character-profile.v2', $2)",
        [id, { name: id, gender: "male1" }],
      );
    }
    now = SANTA_RAID_STARTS_AT;
    damage = 30 * EOK;
  });
  afterAll(async () => {
    await pool.end();
  });

  it("추석 기록과 다른 행을 쓰고 1단계 50억으로 연다", async () => {
    await pool.query(
      "INSERT INTO chuseok_events(id,starts_at,ends_at,stage,hp,max_hp) VALUES ('chuseok-2026',now(),now(),9,1,2) ON CONFLICT DO NOTHING",
    );
    expect((await service.read("santa-a")).raid).toMatchObject({
      stage: 1, hp: 50 * EOK, maxHp: 50 * EOK, myDamage: 0, attacksRemaining: 3, participantCount: 0, sacksEarned: 0,
    });
    expect((await pool.query("SELECT stage FROM chuseok_events WHERE id='chuseok-2026'")).rows).toEqual([{ stage: 9 }]);
    await pool.query("DELETE FROM chuseok_events WHERE id='chuseok-2026'");
  });

  it("동시 첫 공격의 피해를 합치고 공격한 사람 모두에게 주머니를 한 개씩 보낸다", async () => {
    const results = await Promise.all([service.attack("santa-a", "request-a"), service.attack("santa-b", "request-b")]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect((await service.read("santa-a")).raid).toMatchObject({
      stage: 2, hp: 90 * EOK, maxHp: 100 * EOK, myDamage: 30 * EOK, participantCount: 2, sacksEarned: 1,
    });
    expect(await sackRows()).toEqual([
      { user_id: "santa-a", sacks: 1, item: "santa_gift_sack" },
      { user_id: "santa-b", sacks: 1, item: "santa_gift_sack" },
    ]);
  });

  it("같은 공격 재시도는 피해·횟수·우편을 중복 반영하지 않는다", async () => {
    damage = 160 * EOK;
    const results = await Promise.all([service.attack("santa-a", "request-a"), service.attack("santa-a", "request-a")]);
    expect(results[0]).toEqual(results[1]);
    expect(results[0]).toMatchObject({ ok: true, stagesCleared: 2, sacksGranted: 2, stage: 3, hp: 140 * EOK });
    expect((await service.read("santa-a")).raid.attacksRemaining).toBe(2);
    expect(await sackRows()).toEqual([{ user_id: "santa-a", sacks: 2, item: "santa_gift_sack" }]);
  });

  it("늦게 참여해도 지난 단계 몫과 이번에 처치한 단계 몫을 모두 받는다", async () => {
    damage = 50 * EOK;
    await service.attack("santa-a", "request-a");
    damage = 100 * EOK;
    expect(await service.attack("santa-b", "request-b")).toMatchObject({ ok: true, stagesCleared: 1, sacksGranted: 2 });
    expect(await sackRows()).toEqual([
      { user_id: "santa-a", sacks: 2, item: "santa_gift_sack" },
      { user_id: "santa-b", sacks: 2, item: "santa_gift_sack" },
    ]);
    expect((await service.read("santa-c")).raid.sacksEarned).toBe(0);
  });

  it("새 처치 없는 동시 첫 참여와 재시도에도 지난 단계 몫을 한 번만 보낸다", async () => {
    damage = 150 * EOK;
    await service.attack("santa-a", "request-a");
    damage = 10;
    const results = await Promise.all([
      service.attack("santa-b", "request-b"),
      service.attack("santa-c", "request-c"),
      service.attack("santa-b", "request-b"),
    ]);
    expect(results.every((result) => result.ok && result.stagesCleared === 0)).toBe(true);
    expect(results[0]).toEqual(results[2]);
    expect(await sackRows()).toEqual([
      { user_id: "santa-a", sacks: 2, item: "santa_gift_sack" },
      { user_id: "santa-b", sacks: 2, item: "santa_gift_sack" },
      { user_id: "santa-c", sacks: 2, item: "santa_gift_sack" },
    ]);
  });

  it("우편 생성 실패는 체력·참여·공격 기록을 모두 되돌린다", async () => {
    await pool.query("ALTER TABLE marketplace_inbox ADD CONSTRAINT santa_test_fail_mail CHECK (user_id <> 'santa-a')");
    damage = 50 * EOK;
    try {
      await expect(service.attack("santa-a", "request-a")).rejects.toThrow();
      expect((await service.read("santa-a")).raid).toMatchObject({ stage: 1, hp: 50 * EOK, myDamage: 0, attacksRemaining: 3 });
      expect((await pool.query("SELECT 1 FROM chuseok_attacks WHERE event_id='xmas-santa-2026'")).rows).toHaveLength(0);
    } finally {
      await pool.query("ALTER TABLE marketplace_inbox DROP CONSTRAINT santa_test_fail_mail");
    }
  });

  it("하루 3회 제한을 지키고 한국 시간 자정에 다시 찬다", async () => {
    damage = 10;
    for (let index = 0; index < 3; index += 1) {
      expect(await service.attack("santa-a", `request-${index}`)).toMatchObject({ ok: true });
    }
    expect(await service.attack("santa-a", "request-4")).toEqual({ ok: false, error: "daily_limit" });
    now = Date.parse("2026-12-25T00:00:00+09:00");
    expect(await service.attack("santa-a", "request-5")).toMatchObject({ ok: true });
  });

  it("시작 전과 종료 뒤의 공격을 막는다", async () => {
    now = SANTA_RAID_STARTS_AT - 1;
    expect(await service.attack("santa-a", "request-a")).toEqual({ ok: false, error: "event_pending" });
    expect((await service.read("santa-a")).phase).toBe("pending");
    expect((await pool.query("SELECT 1 FROM chuseok_events WHERE id='xmas-santa-2026'")).rows).toHaveLength(0);
    now = SANTA_RAID_ENDS_AT;
    expect(await service.attack("santa-a", "request-b")).toEqual({ ok: false, error: "event_ended" });
    expect((await service.read("santa-a")).phase).toBe("ended");
  });

  it("캐릭터를 만들기 전에는 공격할 수 없다", async () => {
    await pool.query("DELETE FROM saves_kv WHERE user_id='santa-a' AND key='character-profile.v2'");
    expect(await service.attack("santa-a", "request-a")).toEqual({ ok: false, error: "no_character" });
  });

  it("실제 전투 계산으로 공격해도 캐릭터 HP·MP·스태미나를 쓰지 않는다", async () => {
    const live = createSantaRaidService({ database: drizzle(pool) as never, now: () => now });
    const character = { level: 1, hp: 5, mp: 3, stamina: { current: 100, lastUpdatedAt: now } };
    await pool.query("UPDATE saves_kv SET value=$1 WHERE user_id='santa-a' AND key='character.v2'", [character]);
    const result = await live.attack("santa-a", "request-live");
    if (!result.ok) throw new Error(result.error);
    expect(result.damageDealt).toBeGreaterThan(0);
    expect(result.replay.enemy.name).toBe("가짜 산타");
    expect((await pool.query("SELECT value FROM saves_kv WHERE user_id='santa-a' AND key='character.v2'")).rows[0].value).toEqual(character);
  });
});
