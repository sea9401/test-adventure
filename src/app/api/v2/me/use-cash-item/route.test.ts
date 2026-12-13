import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) =>
      callback({}),
    ),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "cash-item-user"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/adventure/data/v2/coreLoopConfig", async (importActual) => {
  const actual =
    await importActual<typeof import("@/adventure/data/v2/coreLoopConfig")>();
  return { ...actual, V2_EQUIPMENT_LIBERATION: true };
});
vi.mock("@/lib/server/savesKv", () => ({
  // HP 성장 단계 재계산이 탑·성소·원정 저장을 한 번에 읽는다.
  readSaves: vi.fn(async (_tx, _userId, fallbacks: Record<string, unknown>) =>
    Object.fromEntries(Object.keys(fallbacks).map((key) => [key, mocks.store.has(key) ? mocks.store.get(key) : fallbacks[key]])),
  ),
  lockSaveForUpdate: vi.fn(
    async (_tx, _userId, key: string, fallback: unknown) =>
      mocks.store.has(key) ? mocks.store.get(key) : fallback,
  ),
  upsertSave: vi.fn(
    async (_tx, _userId, key: string, value: unknown) => {
      mocks.store.set(key, value);
    },
  ),
}));

import { POST } from "./route";
import {
  emptyProficiency,
  V2_CULTIVATION_RESET_GOLD_COST,
  type V2ProficiencyState,
} from "@/adventure/data/v2/proficiency";

function request(itemId = "cultivation_reset_potion") {
  return new Request("http://localhost/api/v2/me/use-cash-item", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ itemId }),
  });
}

type SavedAdventureSupportCharacter = {
  cashItems: Record<string, number>;
  adventureSupport: {
    activatedAt: number;
    premiumUntil: number;
    activeUntil: number;
  };
  stamina: { current: number; lastUpdatedAt: number };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.store.clear();
  mocks.store.set("character.v2", {
    class: "warrior",
    level: 100,
    exp: 888,
    gold: 123,
    bankedGold: 456,
    cashItems: { cultivation_reset_potion: 2 },
  });
  mocks.store.set("proficiency.v2", {
    ...emptyProficiency(),
    points: 60,
    caps: { str: 4, vit: 2, dex: 2 },
    grown: { str: 3, vit: 2, dex: 1 },
    growthRespecPoints: 5,
    cultivationPointsSpent: 40,
    cultivationResetCount: 7,
    lifeResourceGrowth: {
      version: 1,
      rolledLevel: 100,
      baseHp: 142,
      baseMp: 81,
      gainedHp: 999,
      gainedMp: 444,
    },
    liberationCycleGrowth: { hp: 90, mp: 20 },
  } satisfies V2ProficiencyState);
});

describe("POST /api/v2/me/use-cash-item — 수행 초기화 물약", () => {
  it("골드 없이 수행을 초기화해 레벨 1로 되돌리고 성공한 뒤에만 물약 한 개를 소모한다", async () => {
    const response = await POST(request());
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      itemId: "cultivation_reset_potion",
      cashItems: { cultivation_reset_potion: 1 },
      spentGold: 0,
      refundedPoints: 40,
      points: 100,
      capGains: 0,
      caps: {},
      growthRespecPoints: 0,
      level: 1,
      exp: 0,
      resetCount: 8,
      nextResetGoldCost: V2_CULTIVATION_RESET_GOLD_COST,
    });

    expect(mocks.store.get("character.v2")).toMatchObject({
      gold: 123,
      bankedGold: 456,
      level: 1,
      exp: 0,
      cashItems: { cultivation_reset_potion: 1 },
    });
    expect(mocks.store.get("proficiency.v2")).toMatchObject({
      caps: {},
      grown: {},
      growthRespecPoints: 0,
      cultivationPointsSpent: 0,
      cultivationResetCount: 8,
      lifeResourceGrowth: {
        version: 1,
        rolledLevel: 1,
        baseHp: 142,
        baseMp: 81,
        gainedHp: 0,
        gainedMp: 0,
      },
      liberationCycleGrowth: { hp: 90, mp: 20 },
    });
  });

  it("초기화할 수행이 없으면 물약을 소모하지 않는다", async () => {
    mocks.store.set("proficiency.v2", emptyProficiency());

    const response = await POST(request());
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toBe("nothing_to_reset");
    expect(mocks.store.get("character.v2")).toMatchObject({
      cashItems: { cultivation_reset_potion: 2 },
    });
  });

  it("물약이 없으면 수행 상태를 변경하지 않는다", async () => {
    mocks.store.set("character.v2", {
      class: "warrior",
      level: 100,
      cashItems: {},
    });
    const before = mocks.store.get("proficiency.v2");

    const response = await POST(request());
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json.error).toBe("not_owned");
    expect(mocks.store.get("proficiency.v2")).toBe(before);
  });
});

describe("POST /api/v2/me/use-cash-item — 100레벨 달성의 비약", () => {
  it("비약 한 개를 소모하고 100레벨과 성장 상태를 함께 저장한다", async () => {
    mocks.store.set("character.v2", {
      class: "warrior",
      level: 70,
      exp: 321,
      cashItems: { level_100_elixir: 2 },
    });
    mocks.store.set("proficiency.v2", emptyProficiency());
    mocks.store.set("equipment.v2", {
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
    vi.spyOn(Math, "random").mockReturnValue(0.999999);

    const response = await POST(request("level_100_elixir"));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      itemId: "level_100_elixir",
      cashItems: { level_100_elixir: 1 },
      level: 100,
      levelsGained: 30,
      liberationHpGained: 900,
    });
    expect(mocks.store.get("character.v2")).toMatchObject({
      level: 100,
      exp: 0,
      cashItems: { level_100_elixir: 1 },
    });
    const proficiency = mocks.store.get("proficiency.v2") as V2ProficiencyState;
    expect(proficiency.groups).toEqual({});
    expect(proficiency.jobCumLevel).toEqual({});
    expect(proficiency.liberationCycleGrowth).toEqual({ hp: 900, mp: 0 });
    expect(
      Object.values(proficiency.grown).reduce(
        (sum, value) => sum + (value ?? 0),
        0,
      ),
    ).toBe(180); // 30레벨 × 6스탯 × 각 0~1 굴림의 최댓값.
  });

  it("이미 100레벨이면 비약을 소모하지 않는다", async () => {
    mocks.store.set("character.v2", {
      class: "warrior",
      level: 100,
      exp: 0,
      cashItems: { level_100_elixir: 1 },
    });
    const proficiencyBefore = mocks.store.get("proficiency.v2");

    const response = await POST(request("level_100_elixir"));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: "already_max_level",
    });
    expect(mocks.store.get("character.v2")).toMatchObject({
      level: 100,
      cashItems: { level_100_elixir: 1 },
    });
    expect(mocks.store.get("proficiency.v2")).toBe(proficiencyBefore);
  });

  it("비약을 보유하지 않았으면 캐릭터와 숙련도를 변경하지 않는다", async () => {
    mocks.store.set("character.v2", {
      class: "warrior",
      level: 70,
      exp: 321,
      cashItems: {},
    });
    const characterBefore = mocks.store.get("character.v2");
    const proficiencyBefore = mocks.store.get("proficiency.v2");

    const response = await POST(request("level_100_elixir"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: "not_owned",
    });
    expect(mocks.store.get("character.v2")).toBe(characterBefore);
    expect(mocks.store.get("proficiency.v2")).toBe(proficiencyBefore);
  });
});

describe("POST /api/v2/me/use-cash-item — 프리미엄 모험 지원권", () => {
  it("프리미엄 기간과 꾸미기 연장권을 지급하고 즉시 스태미나는 지급하지 않는다", async () => {
    const now = Date.UTC(2026, 7, 30);
    const dateNow = vi.spyOn(Date, "now").mockReturnValue(now);
    mocks.store.set("character.v2", {
      class: "warrior",
      cashItems: {
        adventure_support_premium_30d: 1,
        cosmetic_extension_30d: 1,
      },
      stamina: { current: 1_500, lastUpdatedAt: now },
    });

    const response = await POST(request("adventure_support_premium_30d"));
    const json = await response.json();
    const saved = mocks.store.get(
      "character.v2",
    ) as SavedAdventureSupportCharacter;

    expect(response.status).toBe(200);
    expect(saved.cashItems).toEqual({ cosmetic_extension_30d: 3 });
    expect(saved.adventureSupport).toEqual({
      activatedAt: now,
      premiumUntil: now + 30 * 86_400_000,
      activeUntil: now + 30 * 86_400_000,
    });
    expect(saved.stamina).toEqual({ current: 1_500, lastUpdatedAt: now });
    expect(json).toMatchObject({
      ok: true,
      itemId: "adventure_support_premium_30d",
      tier: "premium",
      cashItems: { cosmetic_extension_30d: 3 },
      stamina: { current: 1_500, lastUpdatedAt: now },
      premiumUntil: now + 30 * 86_400_000,
      activeUntil: now + 30 * 86_400_000,
    });
    dateNow.mockRestore();
  });

  it("일반 지원권 잔여 기간을 프리미엄 종료 뒤에 보존한다", async () => {
    const now = Date.UTC(2026, 7, 30);
    const dateNow = vi.spyOn(Date, "now").mockReturnValue(now);
    mocks.store.set("character.v2", {
      cashItems: { adventure_support_premium_30d: 1 },
      adventureSupport: {
        activatedAt: now - 20 * 86_400_000,
        activeUntil: now + 10 * 86_400_000,
      },
      stamina: { current: 4_900, lastUpdatedAt: now },
    });

    const response = await POST(request("adventure_support_premium_30d"));
    const saved = mocks.store.get(
      "character.v2",
    ) as SavedAdventureSupportCharacter;

    expect(response.status).toBe(200);
    expect(saved.adventureSupport.premiumUntil).toBe(now + 30 * 86_400_000);
    expect(saved.adventureSupport.activeUntil).toBe(now + 40 * 86_400_000);
    expect(saved.stamina.current).toBe(4_900);
    dateNow.mockRestore();
  });

  it.each(["adventure_support_30d", "adventure_support_premium_30d"])(
    "%s 최초 사용 시 현재 스태미나를 추가 지급하지 않는다",
    async (itemId) => {
      const now = Date.UTC(2026, 7, 30);
      const dateNow = vi.spyOn(Date, "now").mockReturnValue(now);
      mocks.store.set("character.v2", {
        cashItems: { [itemId]: 1 },
        stamina: { current: 500, lastUpdatedAt: now },
      });
      const response = await POST(request(itemId));
      expect(response.status).toBe(200);
      const saved = mocks.store.get("character.v2") as SavedAdventureSupportCharacter;
      expect(saved.stamina).toEqual({ current: 500, lastUpdatedAt: now });
      dateNow.mockRestore();
    },
  );

  it("프리미엄 재사용 시 초과 보유 스태미나를 보존한다", async () => {
    const now = Date.UTC(2026, 7, 30);
    const dateNow = vi.spyOn(Date, "now").mockReturnValue(now);
    mocks.store.set("character.v2", {
      cashItems: { adventure_support_premium_30d: 1 },
      adventureSupport: {
        activatedAt: now - 1000,
        premiumUntil: now + 86_400_000,
        activeUntil: now + 86_400_000,
      },
      stamina: { current: 6000, lastUpdatedAt: now },
    });
    const response = await POST(request("adventure_support_premium_30d"));
    expect(response.status).toBe(200);
    const saved = mocks.store.get("character.v2") as SavedAdventureSupportCharacter;
    expect(saved.stamina).toEqual({ current: 6000, lastUpdatedAt: now });
    dateNow.mockRestore();
  });

  it("아이템이 없으면 지원권 상태와 보상을 변경하지 않는다", async () => {
    const character = {
      cashItems: {},
      stamina: { current: 1_500, lastUpdatedAt: 100 },
    };
    mocks.store.set("character.v2", character);

    const response = await POST(request("adventure_support_premium_30d"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: "not_owned",
    });
    expect(mocks.store.get("character.v2")).toBe(character);
  });
});

describe("POST /api/v2/me/use-cash-item — 문장 상자", () => {
  it("상자 한 개를 소모하고 문장 하나를 기존 문장 뒤에 추가한다", async () => {
    mocks.store.set("character.v2", {
      class: "warrior",
      cashItems: { emblem_box: 2 },
      emblems: {
        owned: [{ iid: "old", kind: "hp", grade: 1 }],
        slots: ["old", null, null, null],
        revision: 4,
      },
    });
    const random = vi
      .spyOn(Math, "random")
      .mockReturnValueOnce(0.95)
      .mockReturnValueOnce(2 / 8);

    const response = await POST(request("emblem_box"));
    random.mockRestore();

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      cashItems: Record<string, number>;
      emblem: { iid: string; kind: string; grade: number };
    };
    expect(body).toMatchObject({
      ok: true,
      cashItems: { emblem_box: 1 },
      emblem: { kind: "str", grade: 2 },
    });
    const saved = mocks.store.get("character.v2") as {
      cashItems: Record<string, number>;
      emblems: { owned: { iid: string }[]; slots: unknown[]; revision: number };
    };
    expect(saved.cashItems).toEqual({ emblem_box: 1 });
    expect(saved.emblems.owned.map((entry) => entry.iid)).toEqual([
      "old",
      body.emblem.iid,
    ]);
    expect(saved.emblems.slots).toEqual(["old", null, null, null]);
    expect(saved.emblems.revision).toBe(5);
  });

  it("상자가 없으면 문장을 추가하지 않는다", async () => {
    const character = { class: "warrior", cashItems: {} };
    mocks.store.set("character.v2", character);

    const response = await POST(request("emblem_box"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ ok: false, error: "not_owned" });
    expect(mocks.store.get("character.v2")).toBe(character);
  });

  it("마법부여서는 가방에서 바로 쓰지 않고 마법부여 작업대에서 쓴다", async () => {
    const character = { class: "warrior", cashItems: { enchant_scroll: 1 } };
    mocks.store.set("character.v2", character);

    const response = await POST(request("enchant_scroll"));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: "use_at_enchant_workbench",
    });
    expect(mocks.store.get("character.v2")).toBe(character);
  });
});
