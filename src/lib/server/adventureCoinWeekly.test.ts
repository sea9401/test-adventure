import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/db/schema", () => ({}));
vi.mock("./adventureCoinAccount", () => ({
  adventureCoinsEarnedBetween: vi.fn(),
  creditAdventureCoins: vi.fn(),
}));
vi.mock("./savesKv", () => ({ readSave: vi.fn() }));

import {
  createAdventureCoinWeekService,
  type AdventureCoinWeekStore,
  type WeeklyCoinCredit,
} from "./adventureCoinWeekly";
import type { WeeklyCoinSources } from "./adventureCoinWeeklyStandings";
import {
  EMPTY_WEEKLY_COIN_PROGRESS,
  type WeeklyCoinProgress,
} from "@/adventure/data/v2/adventureCoinWeekly";

const WEEK = "2027-01-04";
const NOW = new Date("2027-01-11T00:07:00+09:00");
const at = (minute: number) => new Date(Date.UTC(2027, 0, 6, 0, minute));

function memoryStore(sources: WeeklyCoinSources) {
  const ledger = new Map<string, WeeklyCoinCredit>();
  const settled = new Map<string, { participants: number; totalCoins: number }>();
  const store: AdventureCoinWeekStore = {
    async isSettled(weekId) {
      return settled.has(weekId);
    },
    async loadSources() {
      return sources;
    },
    async grantedParticipationKeys(userId, weekId) {
      const prefix = `${userId}:weekly:${weekId}:`;
      return new Set(
        [...ledger.entries()]
          .filter(([key, credit]) => key.startsWith(prefix) && credit.kind === "weekly_participation")
          .map(([key]) => key.slice(prefix.length)),
      );
    },
    async credit(userId, _weekId, credits) {
      let total = 0;
      for (const credit of credits) {
        const key = `${userId}:${credit.eventKey}`;
        if (ledger.has(key)) continue;
        ledger.set(key, credit);
        total += credit.coins;
      }
      return total;
    },
    async markSettled(weekId, _now, participants, totalCoins) {
      settled.set(weekId, { participants, totalCoins });
    },
  };
  const paid = (userId: string) =>
    [...ledger.entries()]
      .filter(([key]) => key.startsWith(`${userId}:`))
      .reduce((sum, [, credit]) => sum + credit.coins, 0);
  return { store, ledger, settled, paid };
}

const empty: WeeklyCoinSources = {
  raid: { scores: [], participants: [] },
  arena: [],
  tower: [],
  festival: [],
};

const progress = (patch: Partial<WeeklyCoinProgress>): WeeklyCoinProgress => ({
  ...structuredClone(EMPTY_WEEKLY_COIN_PROGRESS),
  ...patch,
});

describe("이번 주 참여 보상 넣기", () => {
  it("채운 단계만 넣고 다시 불러도 더 넣지 않는다", async () => {
    const { store, ledger } = memoryStore(empty);
    const service = createAdventureCoinWeekService(store);
    const three = progress({ raid: { value: 3, rank: 4 } });

    expect(await service.syncParticipation("u1", WEEK, three)).toBe(200);
    expect(await service.syncParticipation("u1", WEEK, three)).toBe(0);
    expect([...ledger.keys()]).toEqual(["u1:weekly:2027-01-04:raid:p1"]);

    const five = progress({ raid: { value: 5, rank: 4 } });
    expect(await service.syncParticipation("u1", WEEK, five)).toBe(50);
    expect([...ledger.keys()]).toEqual([
      "u1:weekly:2027-01-04:raid:p1",
      "u1:weekly:2027-01-04:raid:p2",
    ]);
  });

  it("순위 보너스는 주중에 넣지 않는다", async () => {
    const { store, ledger } = memoryStore(empty);
    const service = createAdventureCoinWeekService(store);

    await service.syncParticipation(
      "u1",
      WEEK,
      progress({ arena: { value: 20, rank: 1 } }),
    );

    expect([...ledger.values()].every((credit) => credit.kind === "weekly_participation")).toBe(true);
  });

  it("아무것도 하지 않은 계정에는 넣을 것이 없다", async () => {
    const { store, ledger } = memoryStore(empty);
    const service = createAdventureCoinWeekService(store);

    expect(
      await service.syncParticipation("u1", WEEK, structuredClone(EMPTY_WEEKLY_COIN_PROGRESS)),
    ).toBe(0);
    expect(ledger.size).toBe(0);
  });
});

describe("주간 정산", () => {
  const sources: WeeklyCoinSources = {
    raid: {
      scores: [
        { guildId: 1, damage: 900, bossKind: "a", finalRank: 1 },
        { guildId: 2, damage: 100, bossKind: "a", finalRank: 2 },
      ],
      participants: [
        { userId: "u1", guildId: 1, attackCount: 5, bannedUntil: null },
        { userId: "u2", guildId: 2, attackCount: 1, bannedUntil: null },
        { userId: "banned", guildId: 1, attackCount: 5, bannedUntil: new Date("2027-03-01T00:00:00Z") },
      ],
    },
    arena: [
      { userId: "u1", rating: 1500, wins: 20, losses: 0, draws: 0, updatedAt: at(1), bannedUntil: null },
      { userId: "u2", rating: 1100, wins: 2, losses: 1, draws: 0, updatedAt: at(2), bannedUntil: null },
    ],
    tower: [{ userId: "u1", bestFloor: 60, bestFloorTicks: 1_500, reachedAt: at(3), bannedUntil: null }],
    festival: [
      { userId: "u1", score: 500, deliveries: 10, updatedAt: at(4), bannedUntil: null },
    ],
  };

  it("못 받은 참여 보상과 순위 보너스를 넣고 주차 표식을 남긴다", async () => {
    const { store, settled, paid } = memoryStore(sources);
    const service = createAdventureCoinWeekService(store);

    const result = await service.settleWeek(WEEK, NOW);

    // u1: 참여 1,000 + 토벌전 길드 1위 150 + 아레나·탑·축제 1위 250씩 = 1,900
    expect(paid("u1")).toBe(1900);
    // u2: 토벌전 200(공격 1회) + 길드 2위 100 + 아레나 2위 150(3판이라 참여 보상은 없음)
    expect(paid("u2")).toBe(450);
    expect(paid("banned")).toBe(0);
    expect(result).toEqual({ kind: "ok", weekId: WEEK, participants: 2, totalCoins: 2350 });
    expect(settled.get(WEEK)).toEqual({ participants: 2, totalCoins: 2350 });
  });

  it("주중에 이미 받은 참여 보상은 다시 주지 않는다", async () => {
    const { store, paid } = memoryStore(sources);
    const service = createAdventureCoinWeekService(store);
    await service.syncParticipation(
      "u1",
      WEEK,
      progress({
        raid: { value: 5, rank: 1 },
        arena: { value: 20, rank: 1 },
      }),
    );
    expect(paid("u1")).toBe(500);

    const result = await service.settleWeek(WEEK, NOW);

    expect(paid("u1")).toBe(1900);
    expect(result).toMatchObject({ participants: 2, totalCoins: 1400 + 450 });
  });

  it("같은 주를 두 번 돌리면 두 번째는 건너뛴다", async () => {
    const { store, paid } = memoryStore(sources);
    const service = createAdventureCoinWeekService(store);

    await service.settleWeek(WEEK, NOW);
    const again = await service.settleWeek(WEEK, NOW);

    expect(again).toEqual({ kind: "already", weekId: WEEK });
    expect(paid("u1")).toBe(1900);
  });

  it("표식을 남기기 전에 끊겨 다시 돌려도 두 번 들어가지 않는다", async () => {
    const { store, paid, settled } = memoryStore(sources);
    const failing: AdventureCoinWeekStore = {
      ...store,
      markSettled: async () => {
        throw new Error("끊김");
      },
    };
    await expect(
      createAdventureCoinWeekService(failing).settleWeek(WEEK, NOW),
    ).rejects.toThrow("끊김");
    expect(settled.has(WEEK)).toBe(false);

    const retry = await createAdventureCoinWeekService(store).settleWeek(WEEK, NOW);

    expect(paid("u1")).toBe(1900);
    expect(paid("u2")).toBe(450);
    expect(retry).toEqual({ kind: "ok", weekId: WEEK, participants: 0, totalCoins: 0 });
  });

  it("아무도 참여하지 않은 주도 표식을 남긴다", async () => {
    const { store, settled } = memoryStore(empty);

    const result = await createAdventureCoinWeekService(store).settleWeek(WEEK, NOW);

    expect(result).toEqual({ kind: "ok", weekId: WEEK, participants: 0, totalCoins: 0 });
    expect(settled.has(WEEK)).toBe(true);
  });
});
