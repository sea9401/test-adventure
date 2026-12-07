// Run the real route, combat, drops and save aggregation over an in-memory I/O boundary.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CodexMasteryGameplayEvent } from "@/lib/server/codexMasteryGameplay";
const { store, codexEvents, observedShape, explorationProgress } = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  codexEvents: [] as CodexMasteryGameplayEvent[],
  observedShape: vi.fn(),
  explorationProgress: vi.fn(),
}));

vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: async () => "u-specialty" }));
vi.mock("@/lib/server/v2EnsureSoloGuild", () => ({ getGuildId: async () => null }));
vi.mock("@/lib/server/requestShapeObserver", () => ({
  observeRequestShapeSoon: observedShape, noteRejectedClaimSoon: () => {},
}));
vi.mock("@/lib/server/guildExplorationWeekly", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/server/guildExplorationWeekly")>(),
  incrementGuildExplorationProgressForUser: async (_tx: unknown, _uid: string, metric: string, count: number) => {
    explorationProgress(metric, count);
    return null;
  },
}));
vi.mock("@/lib/server/serverFeed", () => ({
  insertFeedEntry: async () => {}, resolveUserDisplayName: async () => "모험가",
}));
vi.mock("@/lib/server/codexMasteryGameplay", () => ({
  recordCodexMasteryGameplayBatch: async (_tx: unknown, _uid: string, events: CodexMasteryGameplayEvent[]) => {
    codexEvents.push(...events);
    return [];
  },
}));
vi.mock("@/lib/server/battleReplayStore", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/server/battleReplayStore")>(),
  deferLongBattleReplays: async (_tx: unknown, _uid: string, payloads: unknown[]) => payloads,
}));
// Exercise the real engine with a one-HP enemy and a separate combat RNG stream.
// This isolates reward routing from late-game difficulty and near-zero dodges.
vi.mock("@/adventure/v2/combat/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/adventure/v2/combat/engine")>();
  return { ...actual, resolveBattle: (...args: Parameters<typeof actual.resolveBattle>) => {
    const dropRandom = Math.random;
    Math.random = () => 0.5;
    try { return actual.resolveBattle(args[0], { ...args[1], hp: 1 }, args[2], args[3]); }
    finally { Math.random = dropRandom; }
  } };
});
vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/adventure/data/v2/coreLoopConfig")>(),
  HUNT_COOLDOWN_MODE: false,
  V2_UNEXPLORED: true,
}));
vi.mock("@/db", () => {
  const chain: Record<string, unknown> = {};
  chain.from = () => chain;
  chain.where = () => chain;
  chain.orderBy = () => chain;
  chain.for = async () => [];
  chain.limit = async () => [];
  const tx = {
    select: () => chain,
    insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
  };
  return { db: { transaction: async (cb: (tx: unknown) => unknown) => cb(tx), select: () => chain } };
});
vi.mock("@/lib/server/savesKv", () => {
  const read = async (_tx: unknown, _uid: string, key: string, fallback: unknown) => store.has(key) ? store.get(key) : fallback;
  const readMany = async (_tx: unknown, _uid: string, fallbacks: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(fallbacks).map(([key, fallback]) => [key, store.has(key) ? store.get(key) : fallback]));
  return {
    readSave: read, lockSaveForUpdate: read, readSaves: readMany, lockSavesForUpdate: readMany,
    upsertSave: async (_tx: unknown, _uid: string, key: string, value: unknown) => { store.set(key, value); },
    upsertSaves: async (_tx: unknown, _uid: string, entries: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(entries)) store.set(key, value);
    },
  };
});

import { POST } from "./route";
import { resetUserRateLimitForTests } from "@/lib/server/userRateLimit";
import { RARE_MAP_CAP, newRareMapInstance } from "@/adventure/data/v2/rareMaps";
import type { V2EquipInstance } from "@/adventure/data/v2/v2Equipment";

const focused = { mode: "focused", poolId: "iron_legion" } as const;

function seed(mode: unknown = { mode: "standard" }, depth = 80, rareMap = false) {
  store.clear();
  codexEvents.length = 0;
  resetUserRateLimitForTests();
  store.set("character.v2", {
    class: "warrior", level: 30, exp: 0, gold: 1_000, hp: 999_999,
    stamina: { current: 5_000, lastUpdatedAt: Date.now() }, frontierDepth: 84,
    unexploredHuntMode: mode,
    rareMaps: rareMap ? [newRareMapInstance("worn_map", depth, Date.now(), "map-test")] : [],
  });
  store.set("equipment.v2", {
    owned: [{ iid: "w1", id: "v2_storm_gale_bow" }], equipped: { weapon: "w1" },
  });
  store.set("proficiency.v2", {
    groups: { warrior: { tier: 1, points: 0, cumLevel: 30 } },
    grown: { str: 50_000, vit: 50_000, dex: 50_000, luk: 50_000 },
  });
  store.set("skills.v2", { learned: [], equipped: [] });
  store.set("inventory.v2", { hpCharges: 999_999, mpCharges: 999_999 });
  store.set("adventure-log.v2", { monsters: {}, battleLosses: 0 });
}

async function hunt(body: Record<string, unknown> = {}) {
  const response = await POST(new Request("http://t/api/v2/dungeon/hunt", {
    method: "POST", body: JSON.stringify({ floor: 80, ...body }),
  }));
  const result = await response.json();
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  expect(response.status).toBe(200);
  return result;
}

beforeEach(() => { seed(); });
afterEach(() => vi.restoreAllMocks());

describe("미개척지 특화 장비 지급 (#702)", () => {
  it.each([
    [1, false, 0.003999], [3, false, 0.003999], [1, true, 0.005999],
  ] as const)("count=%s focused=%s 사냥에서 특화 장비를 응답과 인벤토리에 보존한다", async (count, isFocused, roll) => {
    const character = store.get("character.v2") as Record<string, unknown>;
    store.set("character.v2", {
      ...character, level: 100,
      unexplored: { selectedNodeIds: ["start", "pool-iron_legion", ...(isFocused ? ["enh-iron_legion-focus"] : [])] },
    });
    store.set("proficiency.v2", {
      groups: { warrior: { tier: 4, points: 0, cumLevel: 100 } },
      grown: { str: 50_000, vit: 50_000, dex: 50_000, luk: 50_000 },
    });
    // First encounter picks the special pool; later batch encounters pick base monsters.
    vi.spyOn(Math, "random").mockReturnValue(roll).mockReturnValueOnce(0.9);
    const response = await hunt({ mode: "unexplored", count });
    if (count === 1) {
      expect(response.result).toMatchObject({ won: true, enemyName: "철갑 방패병" });
      expect(response.result.droppedEquipments).toContain("v2_unexplored_iron_line_armor");
    } else {
      expect(response.batch).toMatchObject({ completed: count, wins: count });
      expect(response.batch.droppedEquipments).toContain("v2_unexplored_iron_line_armor");
    }
    const equipment = store.get("equipment.v2") as { owned: V2EquipInstance[] };
    const dropped = equipment.owned.filter(item => item.id === "v2_unexplored_iron_line_armor");
    expect(dropped).toHaveLength(1);
    expect(dropped[0].iid).toBeTruthy();
    expect(dropped[0].roll).toBeDefined();

    // Owning the item does not deduplicate subsequent drops; mint a distinct instance.
    vi.mocked(Math.random).mockReturnValueOnce(0.9);
    await hunt({ mode: "unexplored" });
    const after = store.get("equipment.v2") as { owned: V2EquipInstance[] };
    const copies = after.owned.filter(item => item.id === "v2_unexplored_iron_line_armor");
    expect(copies).toHaveLength(2);
    expect(new Set(copies.map(item => item.iid)).size).toBe(2);
  });
});

describe("길드 탐사 의뢰 사냥 승리 집계 (#919)", () => {
  beforeEach(() => {
    // 미개척지는 Lv.100 캐릭터만 들어간다. 일반 사냥 결과에는 영향이 없다.
    store.set("character.v2", {
      ...(store.get("character.v2") as Record<string, unknown>),
      level: 100,
      unexplored: { selectedNodeIds: ["start"] },
    });
    store.set("proficiency.v2", {
      groups: { warrior: { tier: 4, points: 0, cumLevel: 100 } },
      grown: { str: 50_000, vit: 50_000, dex: 50_000, luk: 50_000 },
    });
  });

  it.each([
    ["일반 사냥", { floor: 80 }],
    ["미개척지 사냥", { mode: "unexplored" }],
  ] as const)("%s 한 판 승리는 사냥 승리와 49층 이상 사냥 승리에 1회씩 더한다", async (_label, body) => {
    explorationProgress.mockClear();
    const response = await hunt(body);
    expect(response.result).toMatchObject({ won: true });
    expect(explorationProgress.mock.calls).toEqual([["huntWins", 1], ["deepHuntWins", 1]]);
  });

  it.each([
    ["일반 사냥", { floor: 80 }],
    ["미개척지 사냥", { mode: "unexplored" }],
  ] as const)("%s 묶음은 이긴 판수만큼 한 번에 더한다", async (_label, body) => {
    explorationProgress.mockClear();
    const response = await hunt({ ...body, count: 3 });
    expect(response.batch).toMatchObject({ completed: 3, wins: 3 });
    expect(explorationProgress.mock.calls).toEqual([["huntWins", 3], ["deepHuntWins", 3]]);
  });
});

describe("요청 모양 관찰", () => {
  it("사냥 요청을 계정과 함께 관찰 기록에 넘긴다", async () => {
    observedShape.mockClear();
    await hunt({ floor: 80 });
    expect(observedShape).toHaveBeenCalledTimes(1);
    expect(observedShape).toHaveBeenCalledWith(expect.any(Request), "u-specialty", "dungeon-hunt");
  });
});

describe("별의 무덤 일반 사냥 라우트", () => {
  it("ignores a legacy specialty mode saved on a normal Star Grave hunt", async () => {
    seed(focused);
    vi.spyOn(Math, "random").mockReturnValue(0);

    const { result } = await hunt({ floor: 80 });

    expect(result).toMatchObject({
      won: true,
      enemyName: "성해의 파수꾼",
    });
  });

  it("keeps standard hunts on the existing enemy pool", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.003999);
    const { result } = await hunt();
    expect(result).toMatchObject({ won: true, enemyName: "성해의 파수꾼" });
  });

  it.each([[78, false], [80, true]] as const)("ignores saved specialty mode and preserves RNG at depth=%s rareMap=%s", async (depth, rareMap) => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    seed({ mode: "standard" }, depth, rareMap);
    const body = { floor: depth, ...(rareMap ? { rareMap: "map-test" } : {}) };
    const standard = await hunt(body);
    const standardCalls = random.mock.calls.length;
    random.mockClear();
    seed(focused, depth, rareMap);
    const specialty = await hunt(body);
    if (rareMap) expect(specialty.result.rewardRolls).toBe(30);
    expect(specialty.result.enemyName).toBe(standard.result.enemyName);
    expect(random).toHaveBeenCalledTimes(standardCalls);
  });
});

describe("일괄 사냥 레어맵 보유 한도 정지", () => {
  function holdFullRareMaps() {
    seed();
    const character = store.get("character.v2") as Record<string, unknown>;
    const rareMaps = Array.from({ length: RARE_MAP_CAP }, (_, i) =>
      newRareMapInstance(i % 2 === 0 ? "rename_map" : "secret_shop_map", 1, Date.now(), `held-${i}`),
    );
    store.set("character.v2", { ...character, rareMaps });
  }

  it("개명 신전·비밀 상점을 포함해 보유 한도가 차 있으면 첫 판 뒤 멈춘다", async () => {
    holdFullRareMaps();
    const { batch } = await hunt({ count: 3, autoStopConfig: { rareMapFullEnabled: true } });
    expect(batch).toMatchObject({ completed: 1, stoppedReason: "rare_map_full", rareMapCount: RARE_MAP_CAP });
  });
});
