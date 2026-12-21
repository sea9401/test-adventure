import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { openSantaGiftSack } from "./santaGiftSackOpen";
import type { DbExecutor } from "./savesKv";
import { SANTA_GIFT_BONUS_TABLE, SANTA_GIFT_TITLE_ID } from "@/adventure/data/v2/santaGiftSack";

// santaRaid.integration.test.ts와 같은 전용 로컬 DB를 쓴다.
const url = process.env.SANTA_RAID_TEST_DATABASE_URL;
const USER = "santa-open";
const NOW = Date.parse("2026-12-25T12:00:00+09:00");

/** 표에서 kind(와 조건)에 맞는 보상이 뽑히는 굴림 값. */
function rollFor(match: (reward: (typeof SANTA_GIFT_BONUS_TABLE)[number]["reward"]) => boolean): number {
  let start = 0;
  for (const entry of SANTA_GIFT_BONUS_TABLE) {
    if (match(entry.reward)) return start;
    start += entry.weight;
  }
  throw new Error("reward not in table");
}

describe.skipIf(!url)("산타의 선물 주머니 열기", () => {
  const pool = new Pool({ connectionString: url });
  const database = drizzle(pool);
  const open = (roll: number) =>
    database.transaction((tx) =>
      openSantaGiftSack(tx as unknown as DbExecutor, USER, "santa_gift_sack", NOW, () => roll),
    );
  const save = async (key: string) =>
    (await pool.query("SELECT value FROM saves_kv WHERE user_id=$1 AND key=$2", [USER, key])).rows[0]?.value;

  beforeEach(async () => {
    if (!url || new URL(url).pathname !== "/santa_raid_test" || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
      throw new Error("dedicated local santa_raid_test database required");
    }
    await pool.query("DELETE FROM users WHERE id=$1", [USER]);
    await pool.query("INSERT INTO users(id,email) VALUES ($1,$2)", [USER, `${USER}@test.invalid`]);
    await pool.query("INSERT INTO saves_kv(user_id,key,value) VALUES ($1,'character.v2',$2)", [
      USER,
      { level: 10, cashItems: { santa_gift_sack: 9, emblem_box: 1 }, materials: { v2_coop_coin: 5 } },
    ]);
  });
  afterAll(async () => {
    await pool.end();
  });

  it("주머니가 없으면 아무것도 주지 않는다", async () => {
    await pool.query("UPDATE saves_kv SET value=$2 WHERE user_id=$1 AND key='character.v2'", [USER, { level: 10 }]);
    expect(await open(0)).toEqual({ status: 403, body: { ok: false, error: "not_owned" } });
    expect(await save("stamina-potions.v1")).toBeUndefined();
  });

  it("주머니 하나를 쓰고 귀속 회복약 10개와 마법부여서 2장을 준다", async () => {
    const result = await open(rollFor((reward) => reward.kind === "cash_item" && reward.itemId === "enchant_scroll"));
    expect(result.body).toMatchObject({
      ok: true,
      cashItems: { santa_gift_sack: 8, emblem_box: 1, enchant_scroll: 2 },
      santaGift: { potions: 10, labels: ["스태미나 회복약 10개", "마법부여서 2장"] },
    });
    expect((await save("character.v2")).cashItems).toEqual({ santa_gift_sack: 8, emblem_box: 1, enchant_scroll: 2 });
    expect(await save("stamina-potions.v1")).toMatchObject({ count: 10, boundCount: 10 });
  });

  it("문장 상자·협동 주화·보스 소환서는 캐릭터 저장에 더한다", async () => {
    await open(rollFor((reward) => reward.kind === "cash_item" && reward.itemId === "emblem_box"));
    await open(rollFor((reward) => reward.kind === "coop_coin"));
    await open(rollFor((reward) => reward.kind === "boss_summon_scroll"));
    const character = await save("character.v2");
    expect(character.cashItems).toEqual({ santa_gift_sack: 6, emblem_box: 3 });
    expect(character.materials).toEqual({ v2_coop_coin: 35, v2_boss_summon_scroll: 2 });
    expect(await save("stamina-potions.v1")).toMatchObject({ count: 30 });
  });

  it("추가 회복약은 확정분과 합쳐 한 줄로 알린다", async () => {
    const result = await open(rollFor((reward) => reward.kind === "stamina_potion"));
    expect(result.body).toMatchObject({ santaGift: { potions: 20, labels: ["스태미나 회복약 20개"] } });
    expect(await save("stamina-potions.v1")).toMatchObject({ count: 20, boundCount: 20 });
  });

  it("숙련 증서는 인벤토리 저장에 더한다", async () => {
    await pool.query("INSERT INTO saves_kv(user_id,key,value) VALUES ($1,'inventory.v2',$2)", [USER, { masteryCertificates: 7, other: 1 }]);
    await open(rollFor((reward) => reward.kind === "mastery_certificate"));
    expect(await save("inventory.v2")).toEqual({ masteryCertificates: 207, other: 1 });
  });

  it("모험 지원권은 남은 기간 뒤에 이어 붙인다", async () => {
    await open(rollFor((reward) => reward.kind === "adventure_support" && reward.days === 1));
    const first = (await save("character.v2")).adventureSupport;
    expect(first.activeUntil).toBe(NOW + 24 * 60 * 60 * 1000);
    await open(rollFor((reward) => reward.kind === "adventure_support" && reward.days === 3));
    expect((await save("character.v2")).adventureSupport.activeUntil).toBe(NOW + 4 * 24 * 60 * 60 * 1000);
  });

  it("칭호는 한 번만 나오고 그 뒤에는 다른 보상으로 바뀐다", async () => {
    const titleRoll = rollFor((reward) => reward.kind === "title");
    expect((await open(titleRoll)).body).toMatchObject({ santaGift: { bonus: { kind: "title" } } });
    expect(Object.keys((await save("adventure-log.v2")).titles)).toEqual([SANTA_GIFT_TITLE_ID]);
    // 칭호 몫이 빠진 표에서는 같은 굴림 값이 표의 마지막 보상(지원권 3일)으로 맞춰진다.
    const again = await open(titleRoll);
    expect(again.body).toMatchObject({ santaGift: { bonus: { kind: "adventure_support", days: 3 } } });
    expect(Object.keys((await save("adventure-log.v2")).titles)).toEqual([SANTA_GIFT_TITLE_ID]);
  });
});
