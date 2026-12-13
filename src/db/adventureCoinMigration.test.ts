import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("모험 주화 마이그레이션", () => {
  it("테이블 넷과 중복·음수 방지 제약을 만든다", async () => {
    const sql = await readFile(
      new URL("../../drizzle/0199_adventure_coin.sql", import.meta.url),
      "utf8",
    );

    for (const table of [
      "adventure_coin_accounts",
      "adventure_coin_ledger",
      "adventure_coin_weeks",
      "mastery_tower_weekly_bests",
    ]) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }
    expect(sql).toContain("adventure_coin_ledger_event_key_unique");
    expect(sql).toContain("adventure_coin_accounts_balance_nonnegative");
    expect(sql).toContain("adventure_coin_ledger_balance_nonnegative");
    expect(sql).toContain("mastery_tower_weekly_bests_week_rank_idx");
    // 기존 테이블을 건드리지 않는다.
    expect(sql).not.toMatch(/DROP |ALTER TABLE "(?!adventure_coin|mastery_tower_weekly)/);
  });
});
