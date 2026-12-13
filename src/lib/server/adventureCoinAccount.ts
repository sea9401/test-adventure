import "server-only";

import { and, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { adventureCoinAccounts, adventureCoinLedger } from "@/db/schema";
import type { DbExecutor, DbTransactionExecutor } from "./savesKv";

/** 장부에 남는 증감 종류. 얻은 양 집계와 운영 조회가 이 값으로 가른다. */
export type AdventureCoinKind =
  | "coin_purchase"
  | "pass_level"
  | "weekly_participation"
  | "weekly_rank"
  | "shop_purchase"
  | "shop_refresh";

/** 게임 안에서 번 주화(무슨 코인으로 산 것 제외). */
export const ADVENTURE_COIN_EARNED_KINDS = [
  "pass_level",
  "weekly_participation",
  "weekly_rank",
] as const satisfies readonly AdventureCoinKind[];

export type AdventureCoinLedgerRecord = {
  eventKey: string;
  userId: string;
  kind: AdventureCoinKind;
  sourceId: string | null;
  delta: number;
  balanceAfter: number;
  detail: Record<string, unknown> | null;
};

export type AdventureCoinStore = {
  /** 계정 행을 (없으면 만들어) 잠그고 잔액을 돌려준다. */
  lockBalance(userId: string): Promise<number>;
  hasLedger(eventKey: string): Promise<boolean>;
  insertLedger(row: AdventureCoinLedgerRecord): Promise<void>;
  updateBalance(userId: string, balance: number): Promise<void>;
};

export type AdventureCoinChange = {
  userId: string;
  coins: number;
  /**
   * 같은 지급·사용을 가리는 키. 다시 오면 잔액을 바꾸지 않고 duplicate 로 돌려준다.
   * 장부에는 계정 번호를 앞에 붙여 적으므로 계정 안에서만 겹치지 않으면 된다.
   */
  eventKey: string;
  kind: AdventureCoinKind;
  sourceId?: string | null;
  detail?: Record<string, unknown> | null;
};

export type AdventureCoinCreditResult = { balance: number; duplicate: boolean };

export type AdventureCoinSpendResult =
  | { ok: true; balance: number; duplicate: boolean }
  | { ok: false; error: "insufficient_coins"; balance: number };

function assertCoinAmount(coins: number): void {
  if (!Number.isSafeInteger(coins) || coins <= 0) {
    throw new Error("invalid_coin_amount");
  }
}

export function createAdventureCoinOperations(store: AdventureCoinStore) {
  // 계정 행을 먼저 잠근 뒤 장부를 찾는다 — 같은 요청이 동시에 두 번 와도 둘째는 첫째가
  // 남긴 장부를 본다.
  async function lockAndFindDuplicate(input: AdventureCoinChange) {
    assertCoinAmount(input.coins);
    const eventKey = `${input.userId}:${input.eventKey}`;
    const balance = await store.lockBalance(input.userId);
    const duplicate = await store.hasLedger(eventKey);
    return { balance, duplicate, eventKey };
  }

  async function apply(
    input: AdventureCoinChange,
    eventKey: string,
    delta: number,
    next: number,
  ) {
    await store.insertLedger({
      eventKey,
      userId: input.userId,
      kind: input.kind,
      sourceId: input.sourceId ?? null,
      delta,
      balanceAfter: next,
      detail: input.detail ?? null,
    });
    await store.updateBalance(input.userId, next);
  }

  return {
    async credit(input: AdventureCoinChange): Promise<AdventureCoinCreditResult> {
      const { balance, duplicate, eventKey } = await lockAndFindDuplicate(input);
      if (duplicate) return { balance, duplicate: true };
      const next = balance + input.coins;
      await apply(input, eventKey, input.coins, next);
      return { balance: next, duplicate: false };
    },

    async spend(input: AdventureCoinChange): Promise<AdventureCoinSpendResult> {
      const { balance, duplicate, eventKey } = await lockAndFindDuplicate(input);
      if (duplicate) return { ok: true, balance, duplicate: true };
      if (balance < input.coins) {
        return { ok: false, error: "insufficient_coins", balance };
      }
      const next = balance - input.coins;
      await apply(input, eventKey, -input.coins, next);
      return { ok: true, balance: next, duplicate: false };
    },
  };
}

export function createDrizzleAdventureCoinStore(
  tx: DbTransactionExecutor,
): AdventureCoinStore {
  return {
    async lockBalance(userId) {
      await tx
        .insert(adventureCoinAccounts)
        .values({ userId, balance: 0 })
        .onConflictDoNothing();
      const row = (
        await tx
          .select({ balance: adventureCoinAccounts.balance })
          .from(adventureCoinAccounts)
          .where(eq(adventureCoinAccounts.userId, userId))
          .for("update")
          .limit(1)
      )[0];
      if (!row) throw new Error("adventure_coin_account_missing");
      return row.balance;
    },
    async hasLedger(eventKey) {
      const row = (
        await tx
          .select({ id: adventureCoinLedger.id })
          .from(adventureCoinLedger)
          .where(eq(adventureCoinLedger.eventKey, eventKey))
          .limit(1)
      )[0];
      return row !== undefined;
    },
    async insertLedger(row) {
      await tx.insert(adventureCoinLedger).values(row);
    },
    async updateBalance(userId, balance) {
      await tx
        .update(adventureCoinAccounts)
        .set({ balance, updatedAt: new Date() })
        .where(eq(adventureCoinAccounts.userId, userId));
    },
  };
}

export function creditAdventureCoins(
  tx: DbTransactionExecutor,
  input: AdventureCoinChange,
): Promise<AdventureCoinCreditResult> {
  return createAdventureCoinOperations(
    createDrizzleAdventureCoinStore(tx),
  ).credit(input);
}

export function spendAdventureCoins(
  tx: DbTransactionExecutor,
  input: AdventureCoinChange,
): Promise<AdventureCoinSpendResult> {
  return createAdventureCoinOperations(
    createDrizzleAdventureCoinStore(tx),
  ).spend(input);
}

/** 잠그지 않고 읽는 잔액. 계정 행이 없으면 0. */
export async function getAdventureCoinBalance(
  executor: DbExecutor,
  userId: string,
): Promise<number> {
  const row = (
    await executor
      .select({ balance: adventureCoinAccounts.balance })
      .from(adventureCoinAccounts)
      .where(eq(adventureCoinAccounts.userId, userId))
      .limit(1)
  )[0];
  return row?.balance ?? 0;
}

/** [from, to) 사이에 들어온 주화의 합. kinds 를 주면 그 종류만 센다. */
export async function adventureCoinsEarnedBetween(
  executor: DbExecutor,
  userId: string,
  from: Date,
  to: Date,
  kinds: readonly AdventureCoinKind[] = ADVENTURE_COIN_EARNED_KINDS,
): Promise<number> {
  if (kinds.length === 0) return 0;
  const row = (
    await executor
      .select({
        total: sql<number>`coalesce(sum(${adventureCoinLedger.delta}), 0)::int`,
      })
      .from(adventureCoinLedger)
      .where(
        and(
          eq(adventureCoinLedger.userId, userId),
          gt(adventureCoinLedger.delta, 0),
          inArray(adventureCoinLedger.kind, [...kinds]),
          gte(adventureCoinLedger.createdAt, from),
          lt(adventureCoinLedger.createdAt, to),
        ),
      )
  )[0];
  return row?.total ?? 0;
}
