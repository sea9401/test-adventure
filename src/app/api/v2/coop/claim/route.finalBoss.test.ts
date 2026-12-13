import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userId: "owner",
  session: {} as Record<string, unknown>,
  contributor: {} as Record<string, unknown>,
  saves: new Map<string, unknown>(),
  grantTitle: vi.fn(),
  appendEquipInstances: vi.fn(),
  economy: vi.fn(),
}));

function selectBuilder(rows: unknown[]) {
  const builder = {
    from: vi.fn(() => builder),
    where: vi.fn(() => builder),
    limit: vi.fn(async () => rows),
    for: vi.fn(async () => rows),
  };
  return builder;
}

vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: vi.fn(async () => mocks.userId) }));
vi.mock("@/lib/server/savesKv", () => {
  const read = (key: string, fallback: unknown) =>
    mocks.saves.has(key) ? structuredClone(mocks.saves.get(key)) : fallback;
  return {
    lockSaveForUpdate: vi.fn(async (_tx, _uid, key: string, fallback: unknown) => read(key, fallback)),
    readSave: vi.fn(async (_tx, _uid, key: string, fallback: unknown) => read(key, fallback)),
    readSaves: vi.fn(async (_tx, _uid, fallbacks: Record<string, unknown>) =>
      Object.fromEntries(Object.keys(fallbacks).map((key) => [key, read(key, fallbacks[key])])),
    ),
    upsertSave: vi.fn(async (_tx, _uid, key: string, value: unknown) => {
      mocks.saves.set(key, structuredClone(value));
    }),
  };
});
vi.mock("@/lib/server/equipGrant", () => ({ appendEquipInstances: mocks.appendEquipInstances }));
vi.mock("@/lib/server/codexMasteryGameplay", () => ({ recordCodexMasteryGameplayBatch: vi.fn(async () => undefined) }));
vi.mock("@/lib/server/grantTitle", () => ({ grantTitleIfMissingInTx: mocks.grantTitle }));
vi.mock("@/lib/server/economyLog", () => ({ recordEconomyEventSoon: mocks.economy, recordRewardFailureSoon: vi.fn() }));
vi.mock("@/lib/server/guildExplorationWeekly", () => ({ incrementGuildExplorationCoopProgress: vi.fn(async () => null) }));
vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: unknown) => unknown) => {
      let selectIndex = 0;
      const selectRows = [[mocks.session], [mocks.contributor]];
      return callback({
        select: vi.fn(() => selectBuilder(selectRows[selectIndex++] ?? [])),
        update: vi.fn(() => ({
          set: vi.fn((value: Record<string, unknown>) => {
            Object.assign(mocks.contributor, value);
            return { where: vi.fn(async () => undefined) };
          }),
        })),
      });
    }),
  },
}));

import { POST } from "./route";

const SIX = ["tracking_weapon", "toxic_blood_lord", "glacial_colossus", "invincible_fortress", "skyward_crystal_eye", "immortal_berserker"];

function claim() {
  return POST(new Request("http://localhost/api/v2/coop/claim", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId: "king-1" }),
  }));
}

const character = () => mocks.saves.get("character.v2") as {
  materials: Record<string, number>;
  unexplored: { finalBoss: { defeated: boolean; bestRisk: number; fruitPity: number }; achievementIds: string[]; bossRisk: Record<string, number> };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  mocks.userId = "owner";
  mocks.session = { id: "king-1", regionId: "unreached_king", hp: 0, maxHp: 63_180_000, defeatedAt: new Date(), summonerId: "owner", mechanicState: { riskTier: 3 } };
  mocks.contributor = { userId: "owner", damage: 1, claimedAt: null, claimedRewardSnapshot: null };
  mocks.saves = new Map<string, unknown>([
    ["character.v2", {
      materials: { v2_unexplored_boss_core: 4 },
      unexplored: { achievementIds: SIX.map((id) => `defeat_${id}`), bossRisk: { tracking_weapon: 2 }, finalBoss: { defeated: false, bestRisk: 0, fruitPity: 7 } },
    }],
    ["adventure-log.v2", { coopBossKinds: ["tracking_weapon"] }],
  ]);
  mocks.grantTitle.mockResolvedValue(true);
});

describe("POST /api/v2/coop/claim: 미답의 왕", () => {
  it("열매가 나오면 SP 열매 VII 1개를 주고 천장 횟수를 0으로 돌린다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.01);
    const response = await claim();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      alreadyClaimed: false,
      explorationProgressed: false,
      reward: {
        rewardMode: "unexplored_personal", final: true, riskTier: 3,
        spFruit: 1, spFruitMaterialId: "sp_fruit_7", spFruitName: "SP 열매 VII", fruitPity: 0,
        titleId: "v2_unexplored_unreached_king",
        ladderFragments: 90, ladderTiers: [1, 2, 3], ladderTitleNames: [],
      },
    });
    expect(character().materials).toEqual({ v2_unexplored_boss_core: 4, sp_fruit_7: 1 });
    expect(character().unexplored.finalBoss).toEqual({ defeated: true, bestRisk: 3, fruitPity: 0 });
  });

  it("열매가 안 나오면 천장 횟수만 1 늘고 핵·무리 재료·고유 장비는 주지 않는다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const body = await (await claim()).json();
    expect(body.reward).toMatchObject({ final: true, spFruit: 0, fruitPity: 8 });
    expect(character().materials).toEqual({ v2_unexplored_boss_core: 4 });
    expect(character().unexplored.finalBoss).toEqual({ defeated: true, bestRisk: 3, fruitPity: 8 });
    expect(mocks.appendEquipInstances).not.toHaveBeenCalled();
  });

  it("스물다섯 번 연속으로 못 얻었으면 확정이다", async () => {
    const save = mocks.saves.get("character.v2") as { unexplored: { finalBoss: { fruitPity: number } } };
    save.unexplored.finalBoss.fruitPity = 25;
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    expect((await (await claim()).json()).reward).toMatchObject({ spFruit: 1, fruitPity: 0 });
  });

  it("칭호를 주고 처치 기록을 남기되 여섯 보스의 업적과 위험도 기록은 건드리지 않는다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const before = structuredClone(character().unexplored);
    await claim();
    expect(mocks.grantTitle).toHaveBeenCalledTimes(1);
    expect(mocks.grantTitle).toHaveBeenCalledWith(expect.anything(), "owner", "v2_unexplored_unreached_king", expect.any(Number));
    expect(mocks.saves.get("adventure-log.v2")).toEqual({ coopBossKinds: ["tracking_weapon", "unreached_king"] });
    expect(character().unexplored.achievementIds).toEqual(before.achievementIds);
    expect(character().unexplored.bossRisk).toEqual(before.bossRisk);
  });

  it("더 낮은 위험도로 잡아도 최고 위험도 기록은 내려가지 않는다", async () => {
    const save = mocks.saves.get("character.v2") as { unexplored: { finalBoss: { defeated: boolean; bestRisk: number } } };
    save.unexplored.finalBoss.defeated = true;
    save.unexplored.finalBoss.bestRisk = 9;
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    await claim();
    expect(character().unexplored.finalBoss.bestRisk).toBe(9);
  });

  it("위험도를 처음 넘으면 룬 조각을 룬 저장에 더하고, 다시 잡을 때는 주지 않는다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const save = mocks.saves.get("character.v2") as { unexplored: { finalBoss: { defeated: boolean; bestRisk: number } } };
    save.unexplored.finalBoss.defeated = true;
    save.unexplored.finalBoss.bestRisk = 2;
    mocks.saves.set("skill-secrets.v1", { items: [], fragments: 7, slots: [null, null, null] });
    const first = await (await claim()).json();
    expect(first.reward).toMatchObject({ ladderFragments: 30, ladderTiers: [3], ladderTitleNames: [] });
    expect(mocks.saves.get("skill-secrets.v1")).toMatchObject({ fragments: 37 });

    mocks.contributor = { userId: "owner", damage: 1, claimedAt: null, claimedRewardSnapshot: null };
    const again = await (await claim()).json();
    expect(again.reward).toMatchObject({ ladderFragments: 0, ladderTiers: [], ladderTitleNames: [] });
    expect(mocks.saves.get("skill-secrets.v1")).toMatchObject({ fragments: 37 });
  });

  it("위험도 10을 처음 넘으면 칭호를 하나 더 준다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const save = mocks.saves.get("character.v2") as { unexplored: { finalBoss: { defeated: boolean; bestRisk: number } } };
    save.unexplored.finalBoss.defeated = true;
    save.unexplored.finalBoss.bestRisk = 9;
    mocks.session.mechanicState = { riskTier: 10 };
    const body = await (await claim()).json();
    expect(body.reward).toMatchObject({ ladderFragments: 220, ladderTiers: [10], ladderTitleNames: ["왕좌를 흔든 자"] });
    expect(mocks.grantTitle).toHaveBeenCalledWith(expect.anything(), "owner", "v2_unexplored_king_risk_10", expect.any(Number));
    expect(mocks.saves.get("skill-secrets.v1")).toMatchObject({ fragments: 220 });
  });

  it("수령 뒤 HP 성장 다섯째 단계가 열린다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    await claim();
    expect(mocks.saves.get("hp-growth-stages.v1")).toMatchObject({ unlocked: ["personal_boss", "final_boss"] });
  });

  it("같은 세션을 다시 수령하면 저장된 보상을 돌려주고 재료와 천장 횟수가 그대로다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.01);
    const first = await (await claim()).json();
    const savedCharacter = structuredClone(mocks.saves.get("character.v2"));
    expect(mocks.contributor.claimedAt).toBeInstanceOf(Date);
    const second = await (await claim()).json();
    expect(second).toEqual({ ok: true, alreadyClaimed: true, reward: first.reward });
    expect(mocks.saves.get("character.v2")).toEqual(savedCharacter);
    expect(mocks.grantTitle).toHaveBeenCalledTimes(1);
  });

  it("소환자가 아닌 계정은 403이다", async () => {
    mocks.session.summonerId = "someone-else";
    const response = await claim();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false, error: "no_permission" });
    expect(character().unexplored.finalBoss.defeated).toBe(false);
  });

  it("경제 기록에 열매 여부와 위험도를 남긴다", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.01);
    await claim();
    expect(mocks.economy).toHaveBeenCalledWith(expect.objectContaining({
      eventType: "reward.unexplored.boss_claim",
      detail: expect.objectContaining({ sessionId: "king-1", final: true, riskTier: 3, spFruitCount: 1, spFruitMaterialId: "sp_fruit_7" }),
    }));
  });
});
