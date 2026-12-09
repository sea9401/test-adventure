import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  milestones: [] as unknown[],
  failUpsertKey: null as string | null,
  mutex: Promise.resolve() as Promise<void>,
}));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u-tier7"),
}));
vi.mock("@/adventure/data/v2/coreLoopConfig", async (importActual) => {
  const actual =
    await importActual<typeof import("@/adventure/data/v2/coreLoopConfig")>();
  return { ...actual, V2_CORE_LOOP_V2: true };
});
vi.mock("@/lib/server/v2QuestContext", () => ({
  loadCompletedQuestIds: vi.fn(async () => [] as string[]),
}));
vi.mock("@/db", () => {
  function databaseChain(): Record<string, unknown> {
    const chain: Record<string, unknown> = {};
    chain.from = () => chain;
    chain.where = () => chain;
    chain.for = () => chain;
    chain.limit = async () => [];
    return chain;
  }

  return {
    db: {
      transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        const previous = harness.mutex;
        let release = () => {};
        harness.mutex = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        const local = new Map(harness.store);
        const localMilestones: unknown[] = [];
        const chain = databaseChain();
        const tx = {
          __saves: local,
          select: () => chain,
          insert: () => ({
            values: (value: unknown) => ({
              onConflictDoUpdate: async () => undefined,
              // 모험 이력 기록(character_milestones)
              onConflictDoNothing: async () => {
                localMilestones.push(value);
              },
            }),
          }),
        };
        try {
          const result = await callback(tx);
          harness.store.clear();
          for (const [key, value] of local) harness.store.set(key, value);
          harness.milestones.push(...localMilestones);
          return result;
        } finally {
          release();
        }
      }),
      select: () => databaseChain(),
    },
  };
});
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(
    async (
      tx: { __saves: Map<string, unknown> },
      _uid: string,
      key: string,
      fallback: unknown,
    ) => (tx.__saves.has(key) ? tx.__saves.get(key) : fallback),
  ),
  readSave: vi.fn(
    async (
      tx: { __saves: Map<string, unknown> },
      _uid: string,
      key: string,
      fallback: unknown,
    ) => (tx.__saves.has(key) ? tx.__saves.get(key) : fallback),
  ),
  readSaves: vi.fn(
    async (
      tx: { __saves: Map<string, unknown> },
      _uid: string,
      fallbacks: Record<string, unknown>,
    ) =>
      Object.fromEntries(
        Object.entries(fallbacks).map(([key, fallback]) => [
          key,
          tx.__saves.has(key) ? tx.__saves.get(key) : fallback,
        ]),
      ),
  ),
  upsertSave: vi.fn(
    async (
      tx: { __saves: Map<string, unknown> },
      _uid: string,
      key: string,
      value: unknown,
    ) => {
      if (harness.failUpsertKey === key) throw new Error("forced save failure");
      tx.__saves.set(key, value);
    },
  ),
}));

import { POST } from "@/app/api/v2/me/advance-class/route";
import { LEGACY_CLASS_SPEC_BY_JOB } from "@/adventure/data/v2/v2JobCatalog";

function advanceReq(targetJobId: string): Request {
  return new Request("http://t/api/v2/me/advance-class", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ targetJobId }),
  });
}

type CandidateOverride = {
  currentJobId?: string;
  level?: number;
  fragments?: number;
  jobCumLevel?: Record<string, number>;
  jobHistory?: string[];
};

function legacyForJob(jobId: string): { class: string; specChoice: string | null } {
  const legacy = LEGACY_CLASS_SPEC_BY_JOB[jobId];
  if (!legacy) throw new Error(`missing legacy bridge for ${jobId}`);
  return { class: legacy.class, specChoice: legacy.spec };
}

function seedCandidate(override: CandidateOverride = {}): void {
  harness.store.clear();
  const currentJobId = override.currentJobId ?? "swordsaint";
  harness.store.set("character.v2", {
    ...legacyForJob(currentJobId),
    level: override.level ?? 100,
    materials:
      override.fragments == null
        ? { v2_storm_origin_fragment: 30 }
        : override.fragments > 0
          ? { v2_storm_origin_fragment: override.fragments }
          : {},
  });
  harness.store.set("skills.v2", { learned: [], equipped: [] });
  harness.store.set("proficiency.v2", {
    points: 0,
    groups: { warrior: { cultivations: 0, tier: 1, cumLevel: 0 } },
    caps: {},
    grown: {},
    jobCumLevel: override.jobCumLevel ?? {
      swordsaint: 100_000,
      blackmoon: 100_000,
    },
    jobHistory: override.jobHistory ?? [],
  });
}

function character(): Record<string, unknown> {
  return harness.store.get("character.v2") as Record<string, unknown>;
}

function proficiency(): Record<string, unknown> {
  return harness.store.get("proficiency.v2") as Record<string, unknown>;
}

beforeEach(() => {
  harness.milestones = [];
  harness.failUpsertKey = null;
  harness.mutex = Promise.resolve();
  harness.store.clear();
});

describe("advance-class tier 7 first unlock", () => {
  it.each(["fortressknight", "vajraarhat"])("%s에서 드레드노트를 해금하고 파편 30개를 소비한다", async currentJobId => {
    seedCandidate({ currentJobId, fragments: 35, jobCumLevel: { fortressknight: 100_000, vajraarhat: 100_000 } });
    const response = await POST(advanceReq("dreadnought"));
    expect(response.status).toBe(200);
    expect(character()).toMatchObject({ class: "warrior", specChoice: "dreadnought", level: 1, materials: { v2_storm_origin_fragment: 5 } });
    expect(proficiency().jobHistory).toContain("dreadnought");
});
  it.each([
    ["aegis", "fortressknight", "lawguardian", "warrior"],
    ["seraphim", "savior", "dawnpaladin", "mage"],
    ["dragonlord", "dragonsovereign", "infernomancer", "warrior"],
    ["tempest", "stormbringer", "frostsovereign", "mage"],
    ["titan", "tectomancer", "eternal", "mage"],
    ["runelord", "lawweaver", "archmage", "mage"],
    ["bloodheaven", "blooddemon", "absolute", "warrior"],
    ["behemoth", "primalpredator", "celestialdragon", "mutant"],
    ["abaddon", "myriadvenom", "doomprophet", "rogue"],
    ["thunderblade", "spellswordemperor", "thundersovereign", "warrior"],
  ])("%s는 어느 선행 직업에서도 최초 전직하고 재전직 때 중복 소비하지 않는다", async (id, first, second, cls) => {
    for (const currentJobId of [first, second]) {
      seedCandidate({ currentJobId, jobCumLevel: { [first]: 100_000, [second]: 100_000 } });
      expect((await POST(advanceReq(id))).status).toBe(200);
      expect(character()).toMatchObject({ class: cls, specChoice: id, level: 1, materials: {} });
      expect(proficiency().jobHistory).toContain(id);
    }
    seedCandidate({ currentJobId: "swordsaint", fragments: 0, jobCumLevel: {}, jobHistory: [id] });
    expect((await POST(advanceReq(id))).status).toBe(200);
    expect(character()).toMatchObject({ class: cls, specChoice: id, level: 1, materials: {} });
  });

  it("consumes 30 fragments and records the first unlock atomically", async () => {
    seedCandidate({ fragments: 35 });

    const response = await POST(advanceReq("shadowblade"));

    expect(response.status).toBe(200);
    expect(character()).toMatchObject({
      class: "warrior",
      specChoice: "shadowblade",
      level: 1,
      materials: { v2_storm_origin_fragment: 5 },
    });
    expect(proficiency().jobHistory).toContain("shadowblade");
  });

  it.each([
    [
      "mastery",
      { jobCumLevel: { swordsaint: 100_000, blackmoon: 99_999 } },
      "tier7_prerequisite_proficiency",
      30,
    ],
    ["current job", { currentJobId: "warrior" }, "tier7_current_job", 30],
    ["level", { level: 99 }, "level_too_low", 30],
    ["material", { fragments: 29 }, "tier7_material_shortage", 29],
  ] as const)(
    "rejects a missing %s requirement without spending materials",
    async (_label, override, expectedError, expectedFragments) => {
      seedCandidate(override);

      const response = await POST(advanceReq("shadowblade"));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: expectedError });
      expect(
        (character().materials as Record<string, number>)
          .v2_storm_origin_fragment,
      ).toBe(expectedFragments);
    },
  );

  it("rolls back the debit and class change when a later save fails", async () => {
    seedCandidate({ fragments: 30 });
    harness.failUpsertKey = "skills.v2";

    await expect(POST(advanceReq("shadowblade"))).rejects.toThrow(
      "forced save failure",
    );

    expect(character()).toMatchObject({
      class: "warrior",
      specChoice: "swordsaint",
      materials: { v2_storm_origin_fragment: 30 },
    });
    expect((proficiency().jobHistory as string[]) ?? []).not.toContain(
      "shadowblade",
    );
  });

  it("serializes duplicate first-unlock requests and charges once", async () => {
    seedCandidate({ fragments: 60 });

    const responses = await Promise.all([
      POST(advanceReq("shadowblade")),
      POST(advanceReq("shadowblade")),
    ]);

    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    expect(character().materials).toEqual({ v2_storm_origin_fragment: 30 });
  });

  it("does not charge a permanently unlocked revisit", async () => {
    seedCandidate({
      currentJobId: "warrior",
      level: 100,
      fragments: 0,
      jobCumLevel: {},
      jobHistory: ["shadowblade"],
    });

    const response = await POST(advanceReq("shadowblade"));

    expect(response.status).toBe(200);
    expect(character().materials).toEqual({});
    expect(character()).toMatchObject({ class: "warrior", specChoice: "shadowblade" });
  });
});

describe("advance-class 모험 이력 기록", () => {
  it("7차 직업으로 처음 전직하면 그 직업을 기록한다", async () => {
    seedCandidate({ fragments: 35 });
    expect((await POST(advanceReq("shadowblade"))).status).toBe(200);
    expect(harness.milestones).toEqual([
      { userId: "u-tier7", kind: "tier7_job", ref: "shadowblade" },
    ]);
  });

  it("이미 해 본 7차 직업으로 다시 전직하면 기록하지 않는다", async () => {
    seedCandidate({ fragments: 0, jobCumLevel: {}, jobHistory: ["shadowblade"] });
    expect((await POST(advanceReq("shadowblade"))).status).toBe(200);
    expect(harness.milestones).toEqual([]);
  });

  it("6차 이하로 전직하면 기록하지 않는다", async () => {
    seedCandidate({ currentJobId: "shadowblade", jobHistory: ["shadowblade"] });
    expect((await POST(advanceReq("warrior"))).status).toBe(200);
    expect(harness.milestones).toEqual([]);
  });
});
