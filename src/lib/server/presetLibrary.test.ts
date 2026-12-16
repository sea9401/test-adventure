import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saves: new Map<string, unknown>(),
  locks: [] as string[],
  writes: [] as string[],
}));

vi.mock("@/db", () => ({
  db: { transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})) },
}));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: vi.fn(async () => "user") }));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(async (_tx: object, _user: string, key: string, fallback: unknown) => {
    mocks.locks.push(key);
    return mocks.saves.get(key) ?? fallback;
  }),
  upsertSave: vi.fn(async (_tx: object, _user: string, key: string, value: unknown) => {
    mocks.writes.push(key);
    mocks.saves.set(key, value);
  }),
}));

import { POST as saveSkillPresets } from "@/app/api/v2/me/loadout-presets/route";
import { POST as savePatternPresets } from "@/app/api/v2/me/combat-pattern/presets/route";

const PRESETS = "combat-loadout-presets.v1";
const STRIKE = "v2c_warrior_strike";
const MIGHT = "v2c_warrior_might";
const blocks = (pct: number) => ({
  blocks: [
    {
      condition: { kind: "self_hp", op: "below", pct },
      action: { kind: "role", role: "heal" },
    },
  ],
});
const post = (body: unknown) =>
  new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) });
const combatPreset = (slot: number) =>
  (mocks.saves.get(PRESETS) as Array<Record<string, unknown> | null>)[slot];

beforeEach(() => {
  mocks.locks.length = 0;
  mocks.writes.length = 0;
  mocks.saves.clear();
  mocks.saves.set("skills.v2", {
    learned: [STRIKE, MIGHT],
    equipped: [STRIKE],
    pattern: blocks(10),
    loadoutPresets: [{ name: "사냥", skills: [STRIKE] }],
    presets: [{ name: "보스", pattern: blocks(50) }],
  });
  const base = { savedAt: "2026-12-16T00:00:00.000Z", equipment: { weapon: "w1" } };
  mocks.saves.set(PRESETS, [
    { ...base, name: "연결", skills: [STRIKE], pattern: blocks(50), links: { skills: "사냥", pattern: "보스" } },
    { ...base, name: "직접", skills: [STRIKE], pattern: blocks(50) },
  ]);
});

describe("스킬·패턴 프리셋 저장과 연결한 전투 프리셋", () => {
  it("스킬 프리셋을 덮어쓰면 연결한 전투 프리셋만 같이 바뀐다", async () => {
    const response = await saveSkillPresets(
      post({ action: "save", presets: [{ name: "사냥", skills: [MIGHT, STRIKE] }] }),
    );

    expect(await response.json()).toMatchObject({
      ok: true,
      presets: [{ name: "사냥", skills: [MIGHT, STRIKE] }],
      totalSlots: 10,
      linked: { updated: ["연결"], unlinked: [] },
    });
    expect(combatPreset(0)).toMatchObject({
      skills: [MIGHT, STRIKE],
      equipment: { weapon: "w1" },
      links: { skills: "사냥", pattern: "보스" },
    });
    expect(combatPreset(1)).toMatchObject({ skills: [STRIKE] });
    // 장착 중인 스킬은 전투 프리셋을 적용할 때 바뀐다.
    expect(mocks.saves.get("skills.v2")).toMatchObject({ equipped: [STRIKE] });
    // 전투 프리셋 API와 같은 순서로 잠근다.
    expect(mocks.locks).toEqual([PRESETS, "skills.v2"]);
  });

  it("패턴 프리셋을 덮어쓰면 패턴만 같이 바뀐다", async () => {
    const response = await savePatternPresets(
      post({ presets: [{ name: "보스", pattern: blocks(70) }] }),
    );

    expect(await response.json()).toEqual({
      ok: true,
      presets: [{ name: "보스", pattern: blocks(70) }],
      linked: { updated: ["연결"], unlinked: [] },
    });
    expect(combatPreset(0)).toMatchObject({ skills: [STRIKE], pattern: blocks(70) });
    expect(combatPreset(1)).toMatchObject({ pattern: blocks(50) });
    expect(mocks.saves.get("skills.v2")).toMatchObject({ pattern: blocks(10) });
    expect(mocks.locks).toEqual([PRESETS, "skills.v2"]);
  });

  it("프리셋을 지우면 전투 프리셋은 마지막 내용을 갖고 그 연결만 풀린다", async () => {
    const response = await savePatternPresets(post({ presets: [] }));

    expect(await response.json()).toMatchObject({ linked: { updated: [], unlinked: ["연결"] } });
    expect(combatPreset(0)).toMatchObject({ pattern: blocks(50), links: { skills: "사냥" } });
  });

  it("연결과 상관없는 저장은 전투 프리셋을 쓰지 않는다", async () => {
    await saveSkillPresets(
      post({
        action: "save",
        presets: [{ name: "사냥", skills: [STRIKE] }, { name: "새것", skills: [MIGHT] }],
      }),
    );
    expect(mocks.writes).toEqual(["skills.v2"]);
  });
});
