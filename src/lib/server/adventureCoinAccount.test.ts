import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/schema", () => ({
  adventureCoinAccounts: {},
  adventureCoinLedger: {},
  users: {},
}));

import {
  createAdventureCoinOperations,
  type AdventureCoinLedgerRecord,
  type AdventureCoinStore,
} from "./adventureCoinAccount";

function memoryStore(initial: Record<string, number> = {}) {
  const balances = new Map<string, number>(Object.entries(initial));
  const ledger: AdventureCoinLedgerRecord[] = [];
  const store: AdventureCoinStore = {
    async lockBalance(userId) {
      if (!balances.has(userId)) balances.set(userId, 0);
      return balances.get(userId) ?? 0;
    },
    async hasLedger(eventKey) {
      return ledger.some((row) => row.eventKey === eventKey);
    },
    async insertLedger(row) {
      ledger.push(row);
    },
    async updateBalance(userId, balance) {
      balances.set(userId, balance);
    },
  };
  return { store, balances, ledger };
}

describe("모험 주화 장부", () => {
  it("지급하면 잔액과 장부가 같이 늘어난다", async () => {
    const { store, balances, ledger } = memoryStore();
    const ops = createAdventureCoinOperations(store);

    const result = await ops.credit({
      userId: "u1",
      coins: 200,
      eventKey: "weekly:2027-01-04:raid:p1",
      kind: "weekly_participation",
      sourceId: "2027-01-04",
    });

    expect(result).toEqual({ balance: 200, duplicate: false });
    expect(balances.get("u1")).toBe(200);
    expect(ledger).toEqual([
      {
        eventKey: "u1:weekly:2027-01-04:raid:p1",
        userId: "u1",
        kind: "weekly_participation",
        sourceId: "2027-01-04",
        delta: 200,
        balanceAfter: 200,
        detail: null,
      },
    ]);
  });

  it("같은 사건 키는 한 번만 지급한다", async () => {
    const { store, balances, ledger } = memoryStore();
    const ops = createAdventureCoinOperations(store);
    const input = {
      userId: "u1",
      coins: 200,
      eventKey: "pass:s1:basic:3",
      kind: "pass_level" as const,
    };

    await ops.credit(input);
    const second = await ops.credit(input);

    expect(second).toEqual({ balance: 200, duplicate: true });
    expect(balances.get("u1")).toBe(200);
    expect(ledger).toHaveLength(1);
  });

  it("잔액이 모자라면 쓰지 않는다", async () => {
    const { store, balances, ledger } = memoryStore({ u1: 100 });
    const ops = createAdventureCoinOperations(store);

    const result = await ops.spend({
      userId: "u1",
      coins: 150,
      eventKey: "shop:req-00000001",
      kind: "shop_purchase",
    });

    expect(result).toEqual({
      ok: false,
      error: "insufficient_coins",
      balance: 100,
    });
    expect(balances.get("u1")).toBe(100);
    expect(ledger).toHaveLength(0);
  });

  it("같은 사건 키의 사용은 한 번만 뺀다", async () => {
    const { store, balances, ledger } = memoryStore({ u1: 500 });
    const ops = createAdventureCoinOperations(store);
    const input = {
      userId: "u1",
      coins: 200,
      eventKey: "shop:req-00000002",
      kind: "shop_purchase" as const,
      detail: { goodId: "scroll" },
    };

    const first = await ops.spend(input);
    const second = await ops.spend(input);

    expect(first).toEqual({ ok: true, balance: 300, duplicate: false });
    expect(second).toEqual({ ok: true, balance: 300, duplicate: true });
    expect(balances.get("u1")).toBe(300);
    expect(ledger).toEqual([
      expect.objectContaining({
        delta: -200,
        balanceAfter: 300,
        detail: { goodId: "scroll" },
      }),
    ]);
  });

  it("사건 키는 계정마다 따로 센다", async () => {
    const { store, balances, ledger } = memoryStore();
    const ops = createAdventureCoinOperations(store);
    const input = {
      coins: 200,
      eventKey: "weekly:2027-01-04:raid:p1",
      kind: "weekly_participation" as const,
    };

    await ops.credit({ ...input, userId: "u1" });
    const other = await ops.credit({ ...input, userId: "u2" });

    expect(other).toEqual({ balance: 200, duplicate: false });
    expect(balances.get("u1")).toBe(200);
    expect(balances.get("u2")).toBe(200);
    expect(ledger.map((row) => row.eventKey)).toEqual([
      "u1:weekly:2027-01-04:raid:p1",
      "u2:weekly:2027-01-04:raid:p1",
    ]);
  });

  it("0 이하나 정수가 아닌 양은 던진다", async () => {
    const { store } = memoryStore({ u1: 500 });
    const ops = createAdventureCoinOperations(store);
    const base = {
      userId: "u1",
      eventKey: "k",
      kind: "shop_purchase" as const,
    };

    await expect(ops.credit({ ...base, coins: 0 })).rejects.toThrow(
      "invalid_coin_amount",
    );
    await expect(ops.credit({ ...base, coins: 1.5 })).rejects.toThrow(
      "invalid_coin_amount",
    );
    await expect(ops.spend({ ...base, coins: -3 })).rejects.toThrow(
      "invalid_coin_amount",
    );
  });
});
