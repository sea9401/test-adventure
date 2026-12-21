import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userId: "viewer" as string | null,
  canAccess: true,
  postRows: [] as Array<{ name: string; buildShare: unknown }>,
  saves: new Map<string, unknown>(),
  writes: [] as string[],
}));

vi.mock("@/db", () => {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => mocks.postRows,
  };
  return {
    db: {
      select: () => chain,
      transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
    },
  };
});
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => mocks.userId),
}));
vi.mock("@/lib/server/bulletinAccess", () => ({
  canAccessBulletinPost: vi.fn(async () => mocks.canAccess),
}));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(
    async (_tx: object, _user: string, key: string, fallback: unknown) =>
      mocks.saves.get(key) ?? fallback,
  ),
  upsertSave: vi.fn(async (_tx: object, _user: string, key: string, value: unknown) => {
    mocks.writes.push(key);
    mocks.saves.set(key, value);
  }),
}));

import { PRESET_SLOTS } from "@/adventure/data/v2/v2LoadoutPresets";
import { V2_COMBAT_PATTERN_MAX_PRESETS } from "@/adventure/v2/combat/combatPattern";
import { POST } from "./route";

const STRIKE = "v2c_warrior_strike";
const MIGHT = "v2c_warrior_might";
const pattern = {
  blocks: [
    { condition: { kind: "always" }, action: { kind: "skill", skillId: MIGHT } },
    { condition: { kind: "always" }, action: { kind: "basic_attack" } },
  ],
};
const build = (overrides: Record<string, unknown> = {}) => ({
  v: 1,
  jobName: "방패병",
  level: 100,
  skills: [STRIKE, MIGHT],
  pattern,
  equipment: {},
  ...overrides,
});
const call = (id = "7") =>
  POST(new Request("http://localhost/", { method: "POST" }), {
    params: Promise.resolve({ id }),
  });
const savedSkills = () =>
  mocks.saves.get("skills.v2") as {
    equipped: string[];
    loadoutPresets?: { name: string; skills: string[] }[];
    presets?: { name: string }[];
  };

beforeEach(() => {
  mocks.userId = "viewer";
  mocks.canAccess = true;
  mocks.postRows = [{ name: "글쓴이", buildShare: build() }];
  mocks.writes.length = 0;
  mocks.saves.clear();
  mocks.saves.set("skills.v2", { learned: [STRIKE], equipped: [STRIKE] });
});

describe("POST /api/bulletin/[id]/build-save", () => {
  it("로그인하지 않으면 401이다", async () => {
    mocks.userId = null;
    expect((await call()).status).toBe(401);
    expect(mocks.writes).toEqual([]);
  });

  it("글 번호가 숫자가 아니면 400이다", async () => {
    expect((await call("abc")).status).toBe(400);
  });

  it("볼 수 없는 글(다른 길드 전용 글)은 404이고 저장하지 않는다", async () => {
    mocks.canAccess = false;
    expect((await call()).status).toBe(404);
    expect(mocks.writes).toEqual([]);
  });

  it("세팅이 붙지 않은 글은 404다", async () => {
    mocks.postRows = [{ name: "글쓴이", buildShare: null }];
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("no build");
  });

  it("스킬도 전투 패턴도 없는 세팅(장비만)은 400이다", async () => {
    mocks.postRows = [
      { name: "글쓴이", buildShare: build({ skills: [], pattern: null }) },
    ];
    const response = await call();
    expect(response.status).toBe(400);
    expect(await response.text()).toBe("nothing to save");
    expect(mocks.writes).toEqual([]);
  });

  it("스킬 프리셋과 패턴 프리셋에 글쓴이·직업 이름으로 저장한다", async () => {
    const response = await call();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      name: "글쓴이 방패병",
      skillPreset: { skillCount: 2, notLearned: 1 },
      patternPreset: { blockCount: 2, notLearned: 1 },
      skillPresetsFull: false,
      patternPresetsFull: false,
    });
    expect(savedSkills().loadoutPresets).toEqual([
      { name: "글쓴이 방패병", skills: [STRIKE, MIGHT] },
    ]);
    expect(savedSkills().presets?.map((preset) => preset.name)).toEqual([
      "글쓴이 방패병",
    ]);
    // 지금 장착한 스킬은 그대로다.
    expect(savedSkills().equipped).toEqual([STRIKE]);
  });

  it("두 프리셋 칸이 모두 가득 차면 409이고 아무것도 쓰지 않는다", async () => {
    mocks.saves.set("skills.v2", {
      learned: [STRIKE],
      equipped: [STRIKE],
      loadoutPresets: Array.from({ length: PRESET_SLOTS }, (_, index) => ({
        name: `스킬 ${index}`,
        skills: [STRIKE],
      })),
      presets: Array.from({ length: V2_COMBAT_PATTERN_MAX_PRESETS }, (_, index) => ({
        name: `패턴 ${index}`,
        pattern,
      })),
    });

    const response = await call();

    expect(response.status).toBe(409);
    expect(await response.text()).toBe("presets full");
    expect(mocks.writes).toEqual([]);
  });

  it("한쪽 칸만 가득 차면 나머지를 저장하고 알려 준다", async () => {
    mocks.saves.set("skills.v2", {
      learned: [STRIKE],
      equipped: [STRIKE],
      presets: Array.from({ length: V2_COMBAT_PATTERN_MAX_PRESETS }, (_, index) => ({
        name: `패턴 ${index}`,
        pattern,
      })),
    });

    const response = await call();
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body.patternPreset).toBeNull();
    expect(body.patternPresetsFull).toBe(true);
    expect(savedSkills().loadoutPresets).toHaveLength(1);
    expect(savedSkills().presets).toHaveLength(V2_COMBAT_PATTERN_MAX_PRESETS);
  });
});
