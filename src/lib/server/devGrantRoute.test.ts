import { describe, expect, it, vi, beforeEach } from "vitest";

const { store, adminGate } = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  adminGate: { response: null as Response | null },
}));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u-test"),
}));
vi.mock("@/lib/server/isAdmin", () => ({
  requireAdminRole: vi.fn(async () => adminGate.response),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({})),
  },
}));

vi.mock("@/lib/server/savesKv", () => ({
  // HP 성장 단계 재계산이 탑·성소·원정 저장을 한 번에 읽는다.
  readSaves: vi.fn(async (_tx, _uid, fallbacks: Record<string, unknown>) =>
    Object.fromEntries(Object.keys(fallbacks).map((key) => [key, store.has(key) ? store.get(key) : fallbacks[key]])),
  ),
  lockSaveForUpdate: vi.fn(async (_tx, _uid, key: string, fallback: unknown) =>
    store.has(key) ? store.get(key) : fallback,
  ),
  upsertSave: vi.fn(async (_tx, _uid, key: string, value: unknown) => {
    store.set(key, value);
  }),
}));

import { POST } from "@/app/api/v2/dev/grant/route";
import { parseProficiency } from "@/adventure/data/v2/proficiency";

function req(body: unknown): Request {
  return new Request("http://t/api/v2/dev/grant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/v2/dev/grant", () => {
  beforeEach(() => {
    adminGate.response = null;
    store.clear();
    store.set("character.v2", {
      class: "warrior",
      specChoice: null,
      level: 10,
      exp: 0,
      gold: 0,
    });
    store.set("proficiency.v2", {
      points: 100,
      groups: { warrior: { tier: 1, cultivations: 0, cumLevel: 30 } },
      jobCumLevel: { warrior: 5 },
      masteryScaleVersion: 2,
    });
  });

  it("mastery 지급은 현재 직업의 직군/직업별 숙련도를 같이 올린다", async () => {
    const res = await POST(req({ mastery: 7 }));
    const json = (await res.json()) as {
      ok?: boolean;
      masteryEarned?: number;
    };

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.masteryEarned).toBe(37);

    const prof = parseProficiency(store.get("proficiency.v2"));
    expect(prof.groups.warrior?.cumLevel).toBe(37);
    expect(prof.jobCumLevel?.warrior).toBe(12);
    expect(prof.points).toBe(100);
  });

  it("숙련도 지급 없이 레벨만 올려도 스탯과 생애 자원을 함께 성장시킨다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999999);
    store.set("proficiency.v2", {
      lifeResourceGrowth: {
        version: 1,
        rolledLevel: 10,
        baseHp: 120,
        baseMp: 65,
        gainedHp: 72,
        gainedMp: 27,
      },
    });

    const res = await POST(req({ setLevel: 12 }));
    const json = await res.json();

    expect(json).toMatchObject({ levelsGained: 2, hpGain: 24, mpGain: 10 });
    const prof = parseProficiency(store.get("proficiency.v2"));
    expect(prof.lifeResourceGrowth).toMatchObject({
      rolledLevel: 12,
      gainedHp: 96,
      gainedMp: 37,
    });
    expect(Object.values(prof.grown).reduce((sum, value) => sum + value, 0)).toBe(
      12,
    );
  });

  it("최고 관리자 권한이 없으면 지급하지 않는다", async () => {
    adminGate.response = new Response("forbidden", { status: 403 });
    const before = structuredClone(store.get("character.v2"));

    const res = await POST(req({ gold: 1_000_000 }));

    expect(res.status).toBe(403);
    expect(store.get("character.v2")).toEqual(before);
  });

  it("관리자 레벨 직접 지급은 장비 해방 주기 성장을 발동하지 않는다", async () => {
    store.set("proficiency.v2", {
      ...parseProficiency(store.get("proficiency.v2")),
      liberationCycleGrowth: { hp: 70, mp: 12 },
    });
    store.set("equipment.v2", {
      owned: [
        {
          iid: "growth-armor",
          id: "v2_storm_wreckage_armor",
          liberation: {
            rank: 1,
            lineCount: 1,
            revision: 1,
            options: [{ id: "level_up_max_hp_growth", level: 20 }],
          },
        },
      ],
      equipped: { armor: "growth-armor" },
    });

    const response = await POST(req({ level: 20 }));

    expect(response.status).toBe(200);
    expect(parseProficiency(store.get("proficiency.v2")).liberationCycleGrowth)
      .toEqual({ hp: 70, mp: 12 });
  });
});
