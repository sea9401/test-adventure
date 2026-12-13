import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  TIER_6_POWER_SCALE_VERSION,
  V2_EQUIPMENT,
  V2_EQUIP_OPTION_KEYS,
  parseEquipmentSave,
  type V2Equipment,
  type V2EquipRoll,
} from "@/adventure/data/v2/v2Equipment";
import {
  equipStatRange,
  rollQualityPct,
} from "@/adventure/data/v2/v2EquipVariance";

const mocks = vi.hoisted(() => ({ economy: vi.fn() }));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u1"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/economyLog", () => ({
  recordEconomyEventSoon: mocks.economy,
}));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(),
  upsertSave: vi.fn(),
}));

import { ensureUser } from "@/lib/server/ensureUser";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";
import { POST } from "./route";

const ALL = Object.values(V2_EQUIPMENT) as V2Equipment[];
const TOP_TIER = Math.max(...ALL.map((item) => item.tier));
const ITEM = ALL.find(
  (item) =>
    item.tier === TOP_TIER &&
    equipStatRange(item.power, 1) !== null &&
    Object.keys(item.options ?? {}).length > 0,
)!;

function rollAt(position: number): V2EquipRoll {
  const at = (base: number) => {
    const range = equipStatRange(base, 1);
    return range ? Math.round(range.lo + (range.hi - range.lo) * position) : base;
  };
  const options: Record<string, number> = {};
  for (const key of V2_EQUIP_OPTION_KEYS) {
    const base = ITEM.options?.[key];
    if (base != null) options[key] = at(base);
  }
  return {
    power: at(ITEM.power),
    weight: 0,
    options,
    // 저장을 읽을 때 옛 굴림으로 보고 위력을 보정하지 않게, 드랍 굴림과 같은 표시를 둔다.
    ...(ITEM.tier === 16 ? { powerScaleVersion: TIER_6_POWER_SCALE_VERSION } : {}),
  };
}

const saves = new Map<string, unknown>();
type Owned = { iid: string; id: string; roll?: V2EquipRoll; [key: string]: unknown };
const owned = () => (saves.get("equipment.v2") as { owned: Owned[] }).owned;
const tickets = () =>
  (saves.get("character.v2") as { cashItems?: Record<string, number> }).cashItems
    ?.quality_reroll_ticket ?? 0;

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/v2/me/quality-reroll", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  saves.clear();
  saves.set("character.v2", {
    gold: 500,
    cashItems: { quality_reroll_ticket: 2, enchant_scroll: 1 },
  });
  saves.set("equipment.v2", {
    owned: [
      {
        iid: "eq_half",
        id: ITEM.id,
        roll: rollAt(0.5),
        locked: true,
        enhance: { level: 7, bonusPct: 21 },
      },
      { iid: "eq_max", id: ITEM.id, roll: rollAt(1) },
      { iid: "eq_plain", id: ITEM.id },
    ],
    equipped: { weapon: "eq_half" },
  });
  vi.mocked(ensureUser).mockResolvedValue("u1");
  vi.mocked(lockSaveForUpdate).mockImplementation(
    async (_tx, _userId, key, fallback) => (saves.get(key) ?? fallback) as never,
  );
  vi.mocked(upsertSave).mockImplementation(async (_tx, _userId, key, value) => {
    saves.set(key, value);
  });
});

describe("품질 재굴림권 사용", () => {
  it("로그인하지 않으면 401", async () => {
    vi.mocked(ensureUser).mockResolvedValue(null);
    expect((await post({ iid: "eq_half" })).status).toBe(401);
  });

  it("권 1장을 쓰고 장비의 굴림을 지금 품질 이상으로 바꾼다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999999);
    const before = rollQualityPct(ITEM, rollAt(0.5))!;
    // 저장을 읽은 모양 그대로의 처음 상태(강화 표기 등은 읽을 때 정리된다).
    const initial = parseEquipmentSave(saves.get("equipment.v2"));
    const initialHalf = initial.owned.find((entry) => entry.iid === "eq_half")!;
    expect(initialHalf.enhance).toBeTruthy();

    const res = await post({ iid: "eq_half" });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      itemId: ITEM.id,
      before,
      after: 100,
      improved: true,
      tickets: 1,
    });
    expect(tickets()).toBe(1);
    const item = owned().find((entry) => entry.iid === "eq_half")!;
    expect(item.roll).toEqual(body.roll);
    expect(rollQualityPct(ITEM, item.roll)).toBe(100);
    // 강화, 잠금, 장착, 다른 장비와 다른 아이템은 그대로다.
    expect({ ...item, roll: undefined }).toEqual({ ...initialHalf, roll: undefined });
    expect(item.locked).toBe(true);
    expect(owned().filter((entry) => entry.iid !== "eq_half")).toEqual(
      initial.owned.filter((entry) => entry.iid !== "eq_half"),
    );
    expect((saves.get("equipment.v2") as { equipped: unknown }).equipped).toEqual(
      initial.equipped,
    );
    expect(saves.get("character.v2")).toMatchObject({
      gold: 500,
      cashItems: { enchant_scroll: 1 },
    });
    expect(mocks.economy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u1",
        eventType: "sink.quality_reroll",
        itemId: ITEM.id,
        detail: { before, after: 100 },
      }),
    );
  });

  it("품질이 그대로여도 권은 쓴다(결과는 지금 품질 이상)", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const before = rollQualityPct(ITEM, rollAt(0.5))!;

    const body = await (await post({ iid: "eq_half" })).json();

    expect(body.after).toBeGreaterThanOrEqual(before);
    expect(body.improved).toBe(body.after > before);
    expect(tickets()).toBe(1);
  });

  it("권이 없으면 굴리지 않는다", async () => {
    saves.set("character.v2", { cashItems: { enchant_scroll: 1 } });

    const res = await post({ iid: "eq_half" });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: "no_ticket" });
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("품질 100% 장비에는 쓸 수 없고 권을 쓰지 않는다", async () => {
    const res = await post({ iid: "eq_max" });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: "max_quality" });
    expect(tickets()).toBe(2);
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("굴림이 없는 장비에는 쓸 수 없고 권을 쓰지 않는다", async () => {
    const res = await post({ iid: "eq_plain" });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: "no_quality" });
    expect(tickets()).toBe(2);
  });

  it("가지고 있지 않은 장비와 틀린 요청은 거절한다", async () => {
    const missing = await post({ iid: "eq_none" });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: "not_owned" });

    expect((await post({})).status).toBe(400);
    expect(await (await post("{")).json()).toMatchObject({ error: "invalid_json" });
    expect(upsertSave).not.toHaveBeenCalled();
  });
});
