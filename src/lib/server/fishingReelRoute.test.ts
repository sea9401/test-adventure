// 낚시 reel 라우트 통합 테스트 — savesKv/db 경계만 in-memory/mock 처리하고 라우트 본문은 REAL 코드로 검증.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  store,
  upsertFishingRecord,
  incrementGuildExplorationProgressForUser,
  grantTitleIfMissingInTx,
  rewardReferralTutorialTasks,
  recordCodexMasteryGameplayBatch,
  lockSavesForUpdate,
  upsertSaves,
} = vi.hoisted(() => {
  const store = new Map<string, unknown>();
  return {
    store,
    upsertFishingRecord: vi.fn(async () => {}),
    incrementGuildExplorationProgressForUser: vi.fn(async () => null),
  grantTitleIfMissingInTx: vi.fn(async () => true),
  rewardReferralTutorialTasks: vi.fn(async () => ({
    staminaPotions: 0,
    newlyCompletedTaskIds: [] as string[],
    completedTaskIds: [] as string[],
  })),
  recordCodexMasteryGameplayBatch: vi.fn(async (..._args: unknown[]) => []),
    lockSavesForUpdate: vi.fn(async (
      _tx,
      _uid,
      fallbacks: Record<string, unknown>,
    ) => Object.fromEntries(Object.entries(fallbacks).map(([key, fallback]) => [
      key,
      store.has(key) ? store.get(key) : fallback,
    ]))),
    upsertSaves: vi.fn(async (
      _tx,
      _uid,
      entries: Record<string, unknown>,
    ) => {
      for (const [key, value] of Object.entries(entries)) store.set(key, value);
    }),
  };
});

const { pickFishIdSpy } = vi.hoisted(() => ({ pickFishIdSpy: vi.fn() }));
const { masterProductNotify } = vi.hoisted(() => ({
  masterProductNotify: vi.fn(async () => undefined),
}));
vi.mock("@/lib/server/v2Notifications", () => ({
  insertNotificationWith: masterProductNotify,
}));
vi.mock("@/adventure/data/v2/fish", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/adventure/data/v2/fish")>();
  pickFishIdSpy.mockImplementation(actual.pickFishId);
  return { ...actual, pickFishId: pickFishIdSpy };
});
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u-test"),
}));
vi.mock("@/lib/server/serverFeed", () => ({
  insertFeedEntry: vi.fn(async () => {}),
}));
vi.mock("@/lib/server/fishing/records", () => ({
  upsertFishingRecord,
}));
vi.mock("@/lib/server/guildExplorationWeekly", () => ({
  incrementGuildExplorationProgressForUser,
}));
vi.mock("@/lib/server/grantTitle", () => ({
  grantTitleIfMissingInTx,
}));
vi.mock("@/lib/server/referrals", () => ({ rewardReferralTutorialTasks }));
vi.mock("@/lib/server/codexMasteryGameplay", () => ({
  recordCodexMasteryGameplayBatch,
}));
vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => {
      const query: Record<string, unknown> = {};
      query.from = () => query;
      query.where = () => query;
      query.for = () => query;
      query.limit = async () => [];
      query.then = (resolve: (rows: unknown[]) => unknown) =>
        Promise.resolve([]).then(resolve);
      return cb({ select: vi.fn(() => query) });
    }),
  },
}));
vi.mock("@/lib/server/savesKv", () => ({
  lockSavesForUpdate,
  lockSaveForUpdate: vi.fn(async (_tx, _uid, key: string, fallback: unknown) =>
    store.has(key) ? store.get(key) : fallback,
  ),
  readSave: vi.fn(async (_tx, _uid, key: string, fallback: unknown) =>
    store.has(key) ? store.get(key) : fallback,
  ),
  readSavesByName: vi.fn(
    async (_tx, _uid, keyByName: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(keyByName).map(([name, key]) => [
          name,
          store.get(key) ?? {},
        ]),
      ),
  ),
  upsertSave: vi.fn(async (_tx, _uid, key: string, value: unknown) => {
    store.set(key, value);
  }),
  upsertSaves,
}));

import { POST } from "@/app/api/v2/fishing/reel/route";
import { resetUserRateLimitForTests } from "@/lib/server/userRateLimit";
import { POST as CAST } from "@/app/api/v2/fishing/cast/route";
import { FISHING_SESSION_KEY } from "@/adventure/v2/fishingSession";
import { FISHING_ANTI_MACRO_KEY } from "@/adventure/v2/fishingAntiMacro";
import { FISHING_CODEX_KEY } from "@/adventure/v2/fishingCodex";
import { FISHING_STREAK_KEY } from "@/adventure/v2/fishingStreak";
import { FISHING_STOCK_KEY } from "@/adventure/v2/fishingStock";
import { FISHING_WALLET_KEY } from "@/lib/server/fishing/coins";
import { FISHING_DAILY_KEY } from "@/adventure/data/v2/fishingDailyChallenges";
import { LIFE_WORKSHOP_SAVE_KEY } from "@/adventure/v2/lifeWorkshop";
import {
  FISHING_PROGRESS_KEY,
  emptyFishingProgression,
  fishingLevelXpThreshold,
} from "@/adventure/v2/fishingProgression";
import {
  ACTIVITY_GUARD_KEY,
  activityGuardView,
  parseActivityGuardState,
} from "@/lib/server/activityGuard";
import {
  kstDailyKey,
  kstWeeklyKey,
} from "@/adventure/data/v2/v2RepeatQuests";
import { REPEAT_QUESTS_KEY } from "@/lib/server/v2QuestContext";
import { MINING_AUTO_KEY } from "@/adventure/v2/autoGathering";
import { FISH } from "@/adventure/data/v2/fish";
import { MULTTAE_WINDOW_MS, multtaeAt } from "@/adventure/data/v2/multtae";
import { LIFE_MAJOR_SAVE_KEY, lifeMajorStageXp } from "@/adventure/v2/lifeMajor";

const { festivalBonus, inputProfileRules, abuseEvents } = vi.hoisted(() => ({
  festivalBonus: vi.fn(),
  inputProfileRules: { current: null as unknown },
  abuseEvents: [] as Array<{
    action: string;
    reason: string;
    detail?: Record<string, unknown> | null;
  }>,
}));
vi.mock("@/lib/server/opsSettings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/opsSettings")>();
  const { parseFishingInputProfileRules } = await import(
    "@/adventure/v2/fishingInputProfile"
  );
  return {
    ...actual,
    readFishingInputProfileRules: async () =>
      parseFishingInputProfileRules(inputProfileRules.current),
  };
});
vi.mock("@/lib/server/abuseLog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/abuseLog")>()),
  recordAbuseEventSoon: (entry: (typeof abuseEvents)[number]) => {
    abuseEvents.push(entry);
  },
}));
vi.mock("@/adventure/v2/lifeFestival", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/adventure/v2/lifeFestival")>()),
  lifeFestivalBonus: festivalBonus,
}));
beforeEach(() => {
  festivalBonus.mockReset();
  festivalBonus.mockReturnValue({ themeId: null, chancePct: 0, xpPct: 0 });
  inputProfileRules.current = null;
  abuseEvents.length = 0;
});

function reelReq(body: Record<string, unknown>): Request {
  return new Request("http://t/api/v2/fishing/reel", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function seedFisherSession(now: number) {
  store.clear();
  upsertFishingRecord.mockClear();
  incrementGuildExplorationProgressForUser.mockClear();
  rewardReferralTutorialTasks.mockClear();
  recordCodexMasteryGameplayBatch.mockClear();
  lockSavesForUpdate.mockClear();
  upsertSaves.mockClear();
  store.set("character.v2", {
    class: "survivor",
    specChoice: "fisher",
  });
  store.set("proficiency.v2", {
    points: 123,
    groups: { survivor: { tier: 1, cumLevel: 10, cultivations: 0 } },
    grown: {},
    jobCumLevel: { fisher: 5 },
  });
  store.set(FISHING_SESSION_KEY, {
    castId: "cast-1",
    biteAt: now - 100,
    expiresAt: now + 10_000,
    fishId: "carp",
    size: 42,
  });
  store.set(FISHING_CODEX_KEY, { fish: {} });
  store.set(FISHING_WALLET_KEY, { coins: 0 });
  const baseline = {
    battleCount: 0,
    fishCaught: 0,
    enhanceAttempts: 0,
  };
  const date = new Date(now);
  store.set(REPEAT_QUESTS_KEY, {
    daily: {
      key: kstDailyKey(date),
      baseline,
      claimed: [],
    },
    weekly: {
      key: kstWeeklyKey(date),
      baseline,
      claimed: [],
    },
  });
}

describe("POST /api/v2/fishing/reel", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_014_400_000);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("자동 채광 중에는 캐스팅과 챔질을 모두 거부한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(MINING_AUTO_KEY, {
      session: {
        sessionId: "mining-auto",
        sourceId: "iron",
        sourceName: "철 광맥",
        materialId: "v2_iron_ore",
        startedAt: now,
        readyAt: now + 30 * 60_000,
        cycleDurationMs: 7_000,
        attempts: 200,
        successRate: 0.9,
        bonusMaterialRate: 0,
        baseXp: 10,
      },
    });

    const castResponse = await CAST(
      new Request("http://t/api/v2/fishing/cast", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    expect(castResponse.status).toBe(409);
    await expect(castResponse.json()).resolves.toMatchObject({
      error: "auto_active",
      activeAutoActivity: "mining",
    });

    const reelResponse = await POST(
      reelReq({ castId: "cast-1", reactionMs: 200 }),
    );
    expect(reelResponse.status).toBe(409);
    await expect(reelResponse.json()).resolves.toMatchObject({
      error: "auto_active",
      activeAutoActivity: "mining",
    });
    expect(store.get(FISHING_SESSION_KEY)).toMatchObject({ castId: "cast-1" });
    expect(recordCodexMasteryGameplayBatch).not.toHaveBeenCalled();
  });

  it("낚시 계열 직업은 성공한 챔질로 직업 숙련도가 오른다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    vi.mocked(Math.random).mockReturnValueOnce(0.05);

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      caught: boolean;
      masteryGained: number;
      masteryAfter: number | null;
      fishingXpGained: number;
      fishingLevel: number;
      fishingCatches: number;
      catchItem: { id: string; name: string; quantity: number; balance: number };
    };
    expect(json.ok).toBe(true);
    expect(json.caught).toBe(true);
    expect(json.fishingXpGained).toBe(4);
    expect(json.fishingLevel).toBe(1);
    expect(json.fishingCatches).toBe(1);
    expect(json.masteryGained).toBe(1);
    expect(json.masteryAfter).toBe(6);
    expect(recordCodexMasteryGameplayBatch).toHaveBeenCalledTimes(2);
    expect(recordCodexMasteryGameplayBatch.mock.calls[0]?.[4]).toBe(
      recordCodexMasteryGameplayBatch.mock.calls[1]?.[4],
    );
    expect(recordCodexMasteryGameplayBatch).toHaveBeenCalledWith(
      expect.anything(),
      "u-test",
      [
        {
          category: "fish",
          entryId: "carp",
          amount: 1,
          bestValue: 42,
          source: "fishing.catch",
        },
        {
          category: "job",
          entryId: "fisher",
          amount: 1,
          source: "job.activity",
        },
      ],
      new Date(now),
      expect.any(Object),
    );
    expect(json.catchItem).toEqual({
      id: "catch_fresh",
      name: "신선한 어획물",
      icon: "🐠",
      quantity: 1,
      balance: 1,
      dailyAwarded: 1,
      dailyCap: 35,
    });

    const prof = store.get("proficiency.v2") as {
      points: number;
      groups: { survivor?: { cumLevel?: number } };
      jobCumLevel?: Record<string, number>;
      jobHistory?: string[];
    };
    expect(prof.points).toBe(123);
    expect(prof.groups.survivor?.cumLevel).toBe(10);
    expect(prof.jobCumLevel?.fisher).toBe(6);
    expect(prof.jobHistory).toContain("fisher");
    expect(store.get(FISHING_PROGRESS_KEY)).toMatchObject({
      xp: 4,
      catches: 1,
      equippedRodId: "reed_rod",
      equippedLureId: "dough_lure",
    });
    expect(store.get(FISHING_SESSION_KEY)).toEqual({});
    expect(store.get(FISHING_STOCK_KEY)).toEqual({
      version: 1,
      items: { catch_fresh: 1 },
      daily: {
        date: kstDailyKey(new Date(now)),
        awarded: { catch_fresh: 1 },
      },
    });
    expect(upsertSaves).toHaveBeenCalledTimes(1);
    expect(Object.keys(upsertSaves.mock.calls[0]?.[2] ?? {}).sort()).toEqual([
      ACTIVITY_GUARD_KEY,
      FISHING_ANTI_MACRO_KEY,
      FISHING_CODEX_KEY,
      FISHING_DAILY_KEY,
      FISHING_PROGRESS_KEY,
      FISHING_SESSION_KEY,
      FISHING_STOCK_KEY,
      FISHING_STREAK_KEY,
      FISHING_WALLET_KEY,
      LIFE_WORKSHOP_SAVE_KEY,
      "proficiency.v2",
    ].sort());
    expect(upsertFishingRecord).toHaveBeenCalledOnce();
    expect(
      activityGuardView(
        parseActivityGuardState(store.get(ACTIVITY_GUARD_KEY)),
        "fishing",
      ).completedSinceVerification,
    ).toBe(1);
  });

  it("등록권을 추출했던 어종을 다시 낚으면 기록을 이어 쓰며 등록을 복구한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_CODEX_KEY, {
      fish: {
        carp: {
          registered: false,
          caughtEver: true,
          bestSize: 50,
          totalCaught: 7,
          firstCaughtAt: now - 100_000,
          bestCaughtAt: now - 100_000,
        },
      },
    });

    const response = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      caught: true,
      isNewSpecies: false,
      registrationRestored: true,
    });
    expect(store.get(FISHING_CODEX_KEY)).toMatchObject({
      fish: {
        carp: {
          registered: true,
          caughtEver: true,
          bestSize: 50,
          totalCaught: 8,
        },
      },
    });
  });

  it("잔잔한 수면에서 8% 확률 판정에 성공하면 낚시 경험치 2를 추가로 얻는다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_SESSION_KEY, {
      castId: "calm-26",
      biteAt: now - 100,
      expiresAt: now + 10_000,
      fishId: "carp",
      size: 42,
      lifeEnvironmentId: "fishing_calm_water",
    });

    const res = await POST(reelReq({ castId: "calm-26", reactionMs: 200 }));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      caught: true,
      fishingXpGained: 6,
      environmentXpGained: 2,
      lifeEnvironment: {
        id: "fishing_calm_water",
        effectLabel: "8% 확률로 낚시 경험치 +2",
      },
    });
  });

  it("잔잔한 수면에서 8% 확률 판정에 실패하면 추가 낚시 경험치를 주지 않는다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_SESSION_KEY, {
      castId: "calm-0",
      biteAt: now - 100,
      expiresAt: now + 10_000,
      fishId: "carp",
      size: 42,
      lifeEnvironmentId: "fishing_calm_water",
    });

    const res = await POST(reelReq({ castId: "calm-0", reactionMs: 200 }));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      caught: true,
      fishingXpGained: 4,
      environmentXpGained: 0,
    });
  });

  it("낚시 레벨 5에 도달하면 홍보 생활 단계를 확인한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_PROGRESS_KEY, {
      ...emptyFishingProgression(),
      xp: 556,
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));

    expect(res.status).toBe(200);
    expect(rewardReferralTutorialTasks).toHaveBeenCalledWith(
      expect.anything(),
      "u-test",
      "새 모험가",
      ["life_level_5"],
    );
  });

  it("어종별 크기 하위 25% 물고기를 낚으면 잔챙이 전문 히든 칭호를 지급한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_SESSION_KEY, {
      castId: "cast-1",
      biteAt: now - 100,
      expiresAt: now + 10_000,
      fishId: "carp",
      size: FISH.carp.minSize + (FISH.carp.maxSize - FISH.carp.minSize) * 0.25,
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));

    expect(res.status).toBe(200);
    expect(grantTitleIfMissingInTx).toHaveBeenCalledWith(
      expect.anything(),
      "u-test",
      "tiny_catch",
      now,
    );
  });

  it("다른 직업으로 낚시해도 전직한 최고 차수 낚시 직업의 숙련도가 오른다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set("character.v2", {
      class: "mage",
      specChoice: null,
    });
    store.set("proficiency.v2", {
      points: 123,
      groups: {
        mage: { tier: 1, cumLevel: 20, cultivations: 0 },
        survivor: { tier: 1, cumLevel: 10, cultivations: 0 },
      },
      grown: {},
      jobCumLevel: { fisher: 5, angler: 12, masterangler: 3 },
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      caught: boolean;
      masteryGained: number;
      masteryAfter: number | null;
    };
    expect(json).toMatchObject({
      ok: true,
      caught: true,
      masteryGained: 1,
      masteryAfter: 4,
    });

    const prof = store.get("proficiency.v2") as {
      points: number;
      groups: {
        mage?: { cumLevel?: number };
        survivor?: { cumLevel?: number };
      };
      jobCumLevel?: Record<string, number>;
    };
    expect(prof.points).toBe(123);
    expect(prof.groups.mage?.cumLevel).toBe(20);
    expect(prof.groups.survivor?.cumLevel).toBe(10);
    expect(prof.jobCumLevel?.fisher).toBe(5);
    expect(prof.jobCumLevel?.angler).toBe(12);
    expect(prof.jobCumLevel?.masterangler).toBe(4);
  });

  it("숙련도가 0이었던 낚시 직업도 전직 이력으로 인정한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set("character.v2", { class: "mage", specChoice: null });
    store.set("proficiency.v2", {
      points: 123,
      groups: { survivor: { tier: 1, cumLevel: 10, cultivations: 0 } },
      grown: {},
      jobCumLevel: { fisher: 5 },
      jobHistory: ["fisher", "fullcatchking"],
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      caught: true,
      masteryGained: 1,
      masteryAfter: 1,
    });

    const prof = store.get("proficiency.v2") as {
      jobCumLevel?: Record<string, number>;
    };
    expect(prof.jobCumLevel?.fisher).toBe(5);
    expect(prof.jobCumLevel?.fullcatchking).toBe(1);
  });

  it("낚시 직업 전직 이력이 없으면 어떤 직업 숙련도도 주지 않는다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set("character.v2", { class: "mage", specChoice: null });
    store.set("proficiency.v2", {
      points: 123,
      groups: {
        mage: { tier: 1, cumLevel: 20, cultivations: 0 },
        survivor: { tier: 1, cumLevel: 10, cultivations: 0 },
      },
      grown: {},
      jobCumLevel: {},
      jobHistory: ["mage"],
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      caught: true,
      masteryGained: 0,
      masteryAfter: null,
    });

    const prof = store.get("proficiency.v2") as {
      groups: Record<string, { cumLevel: number }>;
      jobCumLevel?: Record<string, number>;
    };
    expect(prof.groups.mage.cumLevel).toBe(20);
    expect(prof.groups.survivor.cumLevel).toBe(10);
    expect(prof.jobCumLevel).toEqual({});
  });

  it("자정 뒤 첫 낚시 전에 일일 퀘스트 기준값을 갱신한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_CODEX_KEY, {
      fish: {
        carp: {
          discovered: true,
          bestSize: 40,
          totalCaught: 7,
          firstCaughtAt: now - 100_000,
          bestCaughtAt: now - 100_000,
        },
      },
    });
    const repeat = store.get(REPEAT_QUESTS_KEY) as {
      daily: { key: string };
      weekly: unknown;
    };
    store.set(REPEAT_QUESTS_KEY, {
      ...repeat,
      daily: {
        key: kstDailyKey(new Date(now - 24 * 3600_000)),
        baseline: {
          battleCount: 0,
          fishCaught: 4,
          enhanceAttempts: 0,
        },
        claimed: ["d_fish"],
      },
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));

    expect(res.status).toBe(200);
    const rolled = store.get(REPEAT_QUESTS_KEY) as {
      daily: {
        key: string;
        baseline: { fishCaught: number };
        claimed: string[];
      };
    };
    expect(rolled.daily).toMatchObject({
      key: kstDailyKey(new Date(now)),
      baseline: { fishCaught: 7 },
      claimed: [],
    });
    expect(store.get(FISHING_CODEX_KEY)).toMatchObject({
      fish: { carp: { totalCaught: 8 } },
    });
  });

  it("5연속 성공부터 코인 보너스와 연속 버프를 적용한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_STREAK_KEY, { current: 4, best: 4 });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      caught: boolean;
      coinsGained: number;
      streak: {
        current: number;
        best: number;
        buffTier: number;
        coinBonus: number;
      };
    };
    expect(json.ok).toBe(true);
    expect(json.caught).toBe(true);
    expect(json.coinsGained).toBe(4); // 잉어(uncommon) 3 + 5연속 보너스 1
    expect(json.streak).toMatchObject({
      current: 5,
      best: 5,
      buffTier: 1,
      coinBonus: 1,
    });
    expect(store.get(FISHING_STREAK_KEY)).toEqual({ current: 5, best: 5 });
    expect(store.get(FISHING_WALLET_KEY)).toMatchObject({
      coins: 4,
      catchDay: { earned: 4 },
    });
  });

  it("별빛 물때에는 낚을 때마다 코인을 1개 더 준다", async () => {
    let now = Date.now();
    while (multtaeAt(now).condition.id !== "starlit") now += MULTTAE_WINDOW_MS;
    vi.mocked(Date.now).mockReturnValue(now);
    seedFisherSession(now);

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    const json = (await res.json()) as { coinsGained: number };

    expect(json.coinsGained).toBe(4); // 잉어(uncommon) 3 + 별빛 물때 1
    expect(store.get(FISHING_WALLET_KEY)).toMatchObject({ coins: 4 });
  });

  it("낚시 레벨업 보상 코인은 챔질 일일 상한과 별도로 지급한다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_PROGRESS_KEY, {
      ...emptyFishingProgression(),
      xp: 34,
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      caught: boolean;
      coinsGained: number;
      levelRewardCoins: number;
      fishingLevel: number;
      fishingLevelUp: boolean;
    };

    expect(json.ok).toBe(true);
    expect(json.caught).toBe(true);
    expect(json.fishingLevel).toBe(2);
    expect(json.fishingLevelUp).toBe(true);
    expect(json.coinsGained).toBe(3);
    expect(json.levelRewardCoins).toBe(40);
    expect(store.get(FISHING_WALLET_KEY)).toMatchObject({
      coins: 43,
      catchDay: { earned: 3 },
    });
  });

  it("구 초과 XP 환산 레벨은 이번 챔질의 레벨업 보상으로 세지 않는다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_PROGRESS_KEY, {
      ...emptyFishingProgression(),
      levelCurveVersion: undefined,
      xp: 999_999,
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.levelCurveMigrated).toBe(true);
    expect(json.levelRewardCoins).toBe(0);
    expect(store.get(FISHING_PROGRESS_KEY)).toMatchObject({
      levelCurveVersion: 2,
      xp: fishingLevelXpThreshold(60) + 4,
    });
  });

  it("성공 판정 실패는 연속 기록을 끊는다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_STREAK_KEY, { current: 7, best: 9 });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: -1 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      caught: boolean;
      reason: string;
    };
    expect(json).toEqual({
      ok: true,
      caught: false,
      reason: "too_early",
      nextActionAt: null,
    });
    expect(store.get(FISHING_STREAK_KEY)).toEqual({ current: 0, best: 9 });
    expect(upsertSaves).toHaveBeenCalledTimes(1);
    expect(Object.keys(upsertSaves.mock.calls[0]?.[2] ?? {}).sort()).toEqual([
      ACTIVITY_GUARD_KEY,
      FISHING_ANTI_MACRO_KEY,
      FISHING_SESSION_KEY,
      FISHING_STREAK_KEY,
    ].sort());
  });

  it("입질보다 300ms 이상 빠른 입력은 최근 다섯 번째부터 강신호로 승격한다", async () => {
    const now = Date.now();
    seedFisherSession(now);

    for (let index = 1; index <= 5; index += 1) {
      store.set(FISHING_SESSION_KEY, {
        castId: `cast-${index}`,
        biteAt: now + 300,
        expiresAt: now + 10_000,
        fishId: "carp",
        size: 42,
      });
      await POST(reelReq({ castId: `cast-${index}`, reactionMs: 0 }));
      const risk = activityGuardView(
        parseActivityGuardState(store.get(ACTIVITY_GUARD_KEY)),
        "fishing",
      ).riskScore;
      expect(risk).toBe(index < 5 ? 0 : 18);
    }

    expect(store.get(FISHING_ANTI_MACRO_KEY)).toMatchObject({
      recent: expect.arrayContaining([
        expect.objectContaining({ earlyByMs: 300 }),
      ]),
    });
  });

  it("던진 시각을 세션에 남기고 이어서 낚을 때 쉬는 시간을 표본에 적는다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));

    vi.spyOn(Date, "now").mockReturnValue(now + 2_040);
    const castRes = await CAST(
      new Request("http://t/api/v2/fishing/cast", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    const cast = (await castRes.json()) as { castId: string; biteDelayMs: number };
    expect(store.get(FISHING_SESSION_KEY)).toMatchObject({
      castId: cast.castId,
      castAt: now + 2_040,
    });

    vi.spyOn(Date, "now").mockReturnValue(now + 2_040 + cast.biteDelayMs + 400);
    await POST(reelReq({ castId: cast.castId, reactionMs: 320 }));

    const recent = (
      store.get(FISHING_ANTI_MACRO_KEY) as {
        recent: Array<{ restMs?: number }>;
      }
    ).recent;
    expect(recent).toHaveLength(2);
    expect(recent[0]).not.toHaveProperty("restMs");
    expect(recent[1].restMs).toBe(2_040);
    expect(abuseEvents.filter((e) => e.action === "v2:fishing:input-profile"))
      .toEqual([]);
  });

  it("운영 설정에 적힌 요청 표식은 하루에 한 번만 운영 기록으로 남기고 보상은 그대로 준다", async () => {
    inputProfileRules.current = { requestMarkers: ["x-sample-marker"] };
    const now = Date.now();
    seedFisherSession(now);
    const marked = (castId: string) =>
      new Request("http://t/api/v2/fishing/reel", {
        method: "POST",
        headers: { "X-Sample-Marker": "1" },
        body: JSON.stringify({ castId, reactionMs: 200 }),
      });

    const res = await POST(marked("cast-1"));
    expect(await res.json()).toMatchObject({ caught: true, fishId: "carp" });

    store.set(FISHING_SESSION_KEY, {
      castId: "cast-2",
      biteAt: now - 100,
      expiresAt: now + 10_000,
      fishId: "carp",
      size: 42,
    });
    const again = await POST(marked("cast-2"));
    expect(await again.json()).toMatchObject({ caught: true });

    expect(
      abuseEvents.filter((e) => e.action === "v2:fishing:input-profile"),
    ).toEqual([
      expect.objectContaining({
        reason: "request_marker",
        detail: { markers: ["x-sample-marker"] },
      }),
    ]);
    expect(store.get(FISHING_ANTI_MACRO_KEY)).toMatchObject({
      noted: {
        dayKey: kstDailyKey(new Date(now)),
        signals: ["request_marker"],
      },
    });
    expect(
      activityGuardView(
        parseActivityGuardState(store.get(ACTIVITY_GUARD_KEY)),
        "fishing",
      ).riskScore,
    ).toBe(0);
  });

  it("화면이 보낸 챔질 눌림 모양을 표본에 남기고 깨진 값은 버린다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    await POST(
      reelReq({
        castId: "cast-1",
        reactionMs: 200,
        press: { kind: "touch", x: 181.4, y: 402, holdMs: 84 },
      }),
    );
    store.set(FISHING_SESSION_KEY, {
      castId: "cast-2",
      biteAt: now - 100,
      expiresAt: now + 10_000,
      fishId: "carp",
      size: 42,
    });
    const again = await POST(
      reelReq({ castId: "cast-2", reactionMs: 200, press: { kind: "robot" } }),
    );
    expect(await again.json()).toMatchObject({ caught: true });

    const recent = (
      store.get(FISHING_ANTI_MACRO_KEY) as { recent: Array<{ press?: unknown }> }
    ).recent;
    expect(recent[0].press).toEqual({ kind: "touch", x: 181, y: 402, holdMs: 84 });
    expect(recent[1]).not.toHaveProperty("press");
    expect(
      abuseEvents.filter((e) => e.action === "v2:fishing:input-profile"),
    ).toEqual([]);
  });

  it("눌림 기록 없이 이어진 챔질은 규칙이 켜져 있을 때만 운영 기록으로 남기고 보상은 그대로 준다", async () => {
    inputProfileRules.current = { missingPress: { minSamples: 12 } };
    const now = Date.now();
    seedFisherSession(now);
    for (let index = 1; index <= 12; index += 1) {
      store.set(FISHING_SESSION_KEY, {
        castId: `cast-${index}`,
        biteAt: now - 100,
        expiresAt: now + 10_000,
        fishId: "carp",
        size: 42,
      });
      const res = await POST(
        reelReq({ castId: `cast-${index}`, reactionMs: 200 + index * 13 }),
      );
      expect(await res.json()).toMatchObject({ caught: true });
    }

    expect(
      abuseEvents.filter((e) => e.action === "v2:fishing:input-profile"),
    ).toEqual([
      expect.objectContaining({
        reason: "missing_press",
        detail: { samples: 12 },
      }),
    ]);
  });

  it("표식이 없는 요청은 규칙이 켜져 있어도 기록하지 않는다", async () => {
    inputProfileRules.current = { requestMarkers: ["x-sample-marker"] };
    const now = Date.now();
    seedFisherSession(now);
    await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    expect(
      abuseEvents.filter((e) => e.action === "v2:fishing:input-profile"),
    ).toEqual([]);
    expect(store.get(FISHING_ANTI_MACRO_KEY)).not.toHaveProperty("noted");
  });

  it("일일 활동량만 많으면 어획 보상을 유지하고 대기를 추가하지 않는다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.set(ACTIVITY_GUARD_KEY, {
      version: 3,
      activities: {},
      risk: {
        score: 0,
        updatedAt: now,
        dailyKey: kstDailyKey(new Date(now)),
        dailyCompleted: 1_499,
        dailyVolumeStage: 2,
      },
    });

    const res = await POST(reelReq({ castId: "cast-1", reactionMs: 200 }));
    const json = (await res.json()) as {
      caught: boolean;
      fishId: string;
      nextActionAt: number | null;
    };

    expect(json).toMatchObject({
      caught: true,
      fishId: "carp",
      nextActionAt: null,
    });
  });
  it("풍어제 주간에는 챔질 경험치가 25% 오른다", async () => {
    festivalBonus.mockReturnValue({ themeId: "fishing", chancePct: 2, xpPct: 25 });
    const now = Date.now();
    seedFisherSession(now);
    store.set(FISHING_SESSION_KEY, {
      castId: "calm-0",
      biteAt: now - 100,
      expiresAt: now + 10_000,
      fishId: "carp",
      size: 42,
      lifeEnvironmentId: "fishing_calm_water",
    });

    const res = await POST(reelReq({ castId: "calm-0", reactionMs: 200 }));

    expect(festivalBonus).toHaveBeenCalledWith("fishing", expect.any(Date));
    await expect(res.json()).resolves.toMatchObject({
      caught: true,
      fishingXpGained: 5,
    });
  });

  it("풍어제 주간에는 던질 때 특수 어종 가중치가 2%p 오른다", async () => {
    const now = Date.now();
    seedFisherSession(now);
    store.delete(FISHING_SESSION_KEY);
    const castReq = () =>
      new Request("http://t/api/v2/fishing/cast", {
        method: "POST",
        body: JSON.stringify({}),
      });
    const base = await CAST(castReq());
    expect(base.status).toBe(200);
    const baseWeight = pickFishIdSpy.mock.calls.at(-1)?.[2]?.specialWeightBonusPct;
    seedFisherSession(now);
    store.delete(FISHING_SESSION_KEY);
    resetUserRateLimitForTests();
    festivalBonus.mockReturnValue({ themeId: "fishing", chancePct: 2, xpPct: 25 });
    const boosted = await CAST(castReq());
    expect(boosted.status).toBe(200);
    expect(pickFishIdSpy.mock.calls.at(-1)?.[2]?.specialWeightBonusPct).toBe(
      (baseWeight ?? 0) + 2,
    );
  });

  describe("생활 전공", () => {
    const MAJOR = () => ({
      major: "fishing",
      masteryXp: { fishing: lifeMajorStageXp("fishing", 3) },
    });

    it("챔질 — Lv.100 주전공은 넘친 경험치를 쌓고 명장 어획을 받는다", async () => {
      const now = Date.now();
      seedFisherSession(now);
      store.set(FISHING_PROGRESS_KEY, {
        ...emptyFishingProgression(),
        levelCurveVersion: 2,
        xp: fishingLevelXpThreshold(100),
      });
      store.set(LIFE_MAJOR_SAVE_KEY, MAJOR());
      vi.spyOn(Math, "random").mockReturnValue(0.001);

      const json = await (await POST(reelReq({ castId: "cast-1", reactionMs: 200 }))).json();

      expect(json.caught).toBe(true);
      expect(json.lifeMajor).toEqual({
        masteryXpGained: json.fishingXpGained,
        masterProduct: { materialId: "v2_master_catch", name: "명장 어획", count: 1 },
      });
      expect(store.get("character.v2")).toMatchObject({ materials: { v2_master_catch: 1 } });
      expect(masterProductNotify).not.toHaveBeenCalled();
    });

    it("던질 때 주전공 단계만큼 특수 어종 가중치를 더한다", async () => {
      const now = Date.now();
      seedFisherSession(now);
      store.delete(FISHING_SESSION_KEY);
      const castReq = () =>
        new Request("http://t/api/v2/fishing/cast", { method: "POST", body: JSON.stringify({}) });
      expect((await CAST(castReq())).status).toBe(200);
      const baseWeight = pickFishIdSpy.mock.calls.at(-1)?.[2]?.specialWeightBonusPct ?? 0;
      seedFisherSession(now);
      store.delete(FISHING_SESSION_KEY);
      resetUserRateLimitForTests();
      store.set(LIFE_MAJOR_SAVE_KEY, MAJOR());
      expect((await CAST(castReq())).status).toBe(200);
      expect(pickFishIdSpy.mock.calls.at(-1)?.[2]?.specialWeightBonusPct).toBe(baseWeight + 3);
    });
  });

});
