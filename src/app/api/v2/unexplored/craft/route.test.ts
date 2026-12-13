import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  featureEnabled: true,
  userId: "crafter-1" as string | null,
  character: {} as Record<string, unknown>,
  writes: 0,
  transactionTail: Promise.resolve(),
  equipment: {} as Record<string, unknown>,
}));

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importActual) => {
  const actual =
    await importActual<typeof import("@/adventure/data/v2/coreLoopConfig")>();
  return {
    ...actual,
    get V2_UNEXPLORED() {
      return mocks.featureEnabled;
    },
    V2_EQUIPMENT_LIBERATION: true,
  };
});
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => mocks.userId),
}));
vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => {
      const run = mocks.transactionTail.then(() => callback({}));
      mocks.transactionTail = run.then(() => undefined, () => undefined);
      return run;
    }),
  },
}));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(async (_tx, _userId, key: string) =>
    structuredClone(key === "equipment.v2" ? mocks.equipment : mocks.character),
  ),
  upsertSave: vi.fn(async (_tx, _userId, _key, value: unknown) => {
    mocks.character = structuredClone(value as Record<string, unknown>);
    mocks.writes += 1;
  }),
}));

import { POST } from "./route";
import { SUMMON_SCROLL_MATERIAL_ID } from "@/adventure/data/v2/coopBosses";
import {
  UNEXPLORED_BOSSES,
  UNEXPLORED_SUMMON_STONE_SCROLL_COST,
} from "@/adventure/data/v2/unexploredBosses";
import { UNEXPLORED_SUMMON_STONE_GOLD_COST } from "@/lib/server/unexploredBossCraft";

function readyCharacter() {
  return {
    level: 100,
    gold: UNEXPLORED_SUMMON_STONE_GOLD_COST * 2,
    materials: {
      v2_unexplored_runaway_machines_material: 20,
      v2_unexplored_shadow_stalkers_material: 20,
      [SUMMON_SCROLL_MATERIAL_ID]:
        UNEXPLORED_SUMMON_STONE_SCROLL_COST * 2,
    },
    unexplored: {
      selectedNodeIds: ["start", "deep-boss"],
      traces: { runaway_machines: 1_000, shadow_stalkers: 1_000 },
    },
  };
}

function request(body: unknown) {
  return new Request("http://localhost/api/v2/unexplored/craft", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.featureEnabled = true;
  mocks.userId = "crafter-1";
  mocks.character = readyCharacter();
  mocks.writes = 0;
  mocks.transactionTail = Promise.resolve();
  mocks.equipment = {};
});

describe("POST /api/v2/unexplored/craft", () => {
  it("현재 착용 반지 할인과 실제 지불 비용을 응답·영수증에 고정한다", async () => {
    mocks.equipment = {
      owned: [
        {
          iid: "discount-ring",
          id: "v2_storm_sanctuary_ring",
          liberation: {
            rank: 1,
            lineCount: 1,
            revision: 1,
            options: [
              { id: "personal_craft_gold_discount_pct", level: 20 },
            ],
          },
        },
      ],
      equipped: { ring: "discount-ring" },
    };

    const response = await POST(
      request({ bossId: "tracking_weapon", requestId: "discounted" }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      baseGoldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      goldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST * 0.9,
      liberationDiscountPct: 10,
      receipt: { goldCost: UNEXPLORED_SUMMON_STONE_GOLD_COST * 0.9 },
    });
  });

  it("불멸의 광전왕 소환석은 두 흔적 500·두 재료 10·소환서 30·500만 골드를 소모한다", async () => {
    const boss = UNEXPLORED_BOSSES.immortal_berserker;
    mocks.character = {
      level: 100,
      gold: UNEXPLORED_SUMMON_STONE_GOLD_COST,
      materials: {
        v2_unexplored_regenerating_swarm_material: 10,
        v2_unexplored_red_berserkers_material: 10,
        [SUMMON_SCROLL_MATERIAL_ID]: UNEXPLORED_SUMMON_STONE_SCROLL_COST,
      },
      unexplored: {
        selectedNodeIds: ["start", "deep-boss"],
        traces: { regenerating_swarm: 500, red_berserkers: 500 },
      },
    };

    const response = await POST(
      request({ bossId: "immortal_berserker", requestId: "immortal" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      goldCost: 5_000_000,
      receipt: { bossId: "immortal_berserker", goldCost: 5_000_000 },
    });
    expect(mocks.character).toMatchObject({
      gold: 0,
      materials: { [boss.summonMaterialId]: 1 },
      unexplored: {
        traces: {},
      },
    });

    const retry = await POST(
      request({ bossId: "immortal_berserker", requestId: "immortal" }),
    );
    expect(retry.status).toBe(200);
    await expect(retry.json()).resolves.toMatchObject({ idempotent: true });
    expect(mocks.writes).toBe(1);
  });

  it("인증·기능 플래그·본문을 검증한다", async () => {
    mocks.userId = null;
    expect((await POST(request({}))).status).toBe(401);
    mocks.userId = "crafter-1";
    mocks.featureEnabled = false;
    expect((await POST(request({}))).status).toBe(404);
    mocks.featureEnabled = true;
    expect((await POST(request({ bossId: "bad", requestId: "x" }))).status).toBe(400);
  });

  it("같은 requestId 재시도는 저장을 다시 쓰지 않고 최초 스냅샷을 돌려준다", async () => {
    const first = await POST(request({ bossId: "tracking_weapon", requestId: "same" }));
    const retry = await POST(request({ bossId: "tracking_weapon", requestId: "same" }));
    expect(first.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ ok: true, idempotent: true });
    expect(mocks.writes).toBe(1);
  });

  it("같은 requestId를 다른 보스에 쓰면 409를 반환한다", async () => {
    await POST(request({ bossId: "tracking_weapon", requestId: "conflict" }));
    const response = await POST(
      request({ bossId: "toxic_blood_lord", requestId: "conflict" }),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: "request_conflict",
    });
  });

  it("동시 두 요청은 잠금 뒤 순서대로 처리되어 보유량만큼만 성공한다", async () => {
    mocks.character = readyCharacter();
    (mocks.character as { gold: number }).gold = UNEXPLORED_SUMMON_STONE_GOLD_COST;
    const materials = (mocks.character as { materials: Record<string, number> }).materials;
    materials.v2_unexplored_runaway_machines_material = 10;
    materials.v2_unexplored_shadow_stalkers_material = 10;
    materials[SUMMON_SCROLL_MATERIAL_ID] =
      UNEXPLORED_SUMMON_STONE_SCROLL_COST;
    const unexplored = mocks.character.unexplored as {
      traces: Record<string, number>;
    };
    unexplored.traces = { runaway_machines: 500, shadow_stalkers: 500 };

    const responses = await Promise.all([
      POST(request({ bossId: "tracking_weapon", requestId: "concurrent-a" })),
      POST(request({ bossId: "tracking_weapon", requestId: "concurrent-b" })),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const outputId = UNEXPLORED_BOSSES.tracking_weapon.summonMaterialId;
    expect(
      (mocks.character.materials as Record<string, number>)[outputId],
    ).toBe(1);
  });
});

describe("POST /api/v2/unexplored/craft: 미답의 왕 소환석", () => {
  const CORE = "v2_unexplored_boss_core";
  const STONE = "v2_unexplored_unreached_king_summon_stone";

  it("핵 30개와 골드 1,000만으로 만들고 응답에 비용을 돌려준다", async () => {
    mocks.character = { level: 100, gold: 12_000_000, materials: { [CORE]: 30 }, unexplored: {} };
    const response = await POST(request({ bossId: "unreached_king", requestId: "king-1" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true, idempotent: false, bossId: "unreached_king",
      baseGoldCost: 10_000_000, goldCost: 10_000_000, gold: 2_000_000, materials: { [STONE]: 1 },
    });
    expect(mocks.writes).toBe(1);

    const retry = await POST(request({ bossId: "unreached_king", requestId: "king-1" }));
    expect(await retry.json()).toMatchObject({ ok: true, idempotent: true });
    expect(mocks.writes).toBe(1);
  });

  it("핵이 모자라면 409이고 저장하지 않는다", async () => {
    mocks.character = { level: 100, gold: 12_000_000, materials: { [CORE]: 29 }, unexplored: {} };
    const response = await POST(request({ bossId: "unreached_king", requestId: "king-2" }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: "insufficient_material" });
    expect(mocks.writes).toBe(0);
  });
});

