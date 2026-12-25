import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseSkillSecretSave, SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import { ARENA_LOADOUTS_KEY, CHARACTER_STATE_KEY } from "@/lib/storage-keys";

const mocks = vi.hoisted(() => ({
  saves: {} as Record<string, Record<string, unknown>>,
  derive: vi.fn(),
  tx: { select: vi.fn() },
}));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: async () => "viewer" }));
vi.mock("@/lib/server/isAdmin", () => ({ isCurrentUserAdmin: async () => false }));
vi.mock("@/lib/server/highCostRateLimit", () => ({ enforceHighCostRateLimit: () => null }));
vi.mock("@/lib/server/pvp/season", () => ({
  getOrCreateCurrentSeason: async () => ({ id: "s", startAt: new Date(0), endAt: new Date(Date.now() + 3 * 86_400_000) }),
}));
vi.mock("@/lib/server/arenaOpponentEligibility", () => ({
  filterArenaOpponentEligibleRows: (rows: unknown[]) => rows,
}));
vi.mock("@/lib/server/codexSpBonus", () => ({ readCodexSpBonus: async () => ({ total: 0 }) }));
vi.mock("@/lib/server/jobUnlockContext", () => ({ readJobUnlockContext: async () => undefined }));
vi.mock("@/lib/server/v2Skills", () => ({ sanitizeCombatLoadout: (skills: unknown) => skills }));
vi.mock("@/lib/server/growthLeapProgress", () => ({ recordGrowthLeapStaminaSpendInTx: vi.fn() }));
vi.mock("@/lib/server/battleReplayStore", () => ({ BATTLE_REPLAY_RETENTION_MS: 0, storeBattleReplay: vi.fn() }));
vi.mock("@/lib/server/derivePlayerCombatV2", () => ({ derivePlayerCombatV2: mocks.derive }));
vi.mock("@/lib/server/savesKv", () => {
  const read = async (_tx: unknown, userId: string, key: string, fallback: unknown) =>
    mocks.saves[userId]?.[key] ?? fallback;
  return { readSave: read, lockSaveForUpdate: read, upsertSave: vi.fn() };
});
vi.mock("@/db", () => ({
  db: { transaction: (run: (tx: unknown) => unknown) => run(mocks.tx) },
}));

import { POST } from "./route";

const runes = (slots: (string | null)[]) => ({
  items: [
    { iid: "saved", kindId: "samchim", grade: "low", value: 27 },
    { iid: "worn", kindId: "tamsik", grade: "low", value: 100 },
  ],
  slots,
});
const template = (skillSecrets?: (string | null)[]) => [
  { id: "arena-template", name: "t", savedAt: "", skills: [], pattern: null, equipment: {}, ...(skillSecrets ? { skillSecrets } : {}) },
];
const saves = (skillSecrets?: (string | null)[]) => ({
  [CHARACTER_STATE_KEY]: { level: 100, stamina: { current: 50, updatedAt: Date.now() } },
  [SKILL_SECRETS_SAVE_KEY]: runes(["worn", null, null]),
  [ARENA_LOADOUTS_KEY]: template(skillSecrets),
});

/** 매치를 상대의 전투 능력치를 만드는 데까지만 돌리고, 두 사람의 전투에 실린 룬 칸을 돌려준다. */
async function runeSlotsInMatch() {
  const stop = new Error("stop after opponent");
  mocks.derive.mockReset();
  mocks.derive.mockResolvedValueOnce({ player: {}, maxHp: 1 }).mockRejectedValueOnce(stop);
  const rowsOf = (userId: string) =>
    Object.entries(mocks.saves[userId] ?? {}).map(([key, value]) => ({ key, value }));
  mocks.tx.select.mockReset();
  mocks.tx.select
    .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [] }) }) })
    .mockReturnValueOnce({
      from: () => ({
        innerJoin: () => ({
          where: async () => [{ userId: "opponent", value: mocks.saves.opponent?.[CHARACTER_STATE_KEY] }],
        }),
      }),
    })
    .mockReturnValueOnce({ from: () => ({ where: async () => [] }) })
    .mockReturnValueOnce({ from: () => ({ where: async () => rowsOf("opponent") }) });
  await expect(
    POST(new Request("http://local/api/v2/arena/match", { method: "POST" })),
  ).rejects.toBe(stop);
  return mocks.derive.mock.calls.map(([userId, , input]) => [
    userId,
    parseSkillSecretSave(input.skillSecretsRaw).slots,
  ]);
}

describe("/api/v2/arena/match 전투 상태 (#1013)", () => {
  const lifeJob = {
    class: "survivor", specChoice: "legendaryminer", level: 1,
    stamina: { current: 50, updatedAt: Date.now() },
    arenaCombatBody: { class: "warrior", specChoice: "hegemon", level: 100, growth: { grown: { str: 77 } } },
  };
  const profOf = (growth: number) => ({ grown: { str: growth }, caps: { str: 500 } });

  it("생활 직업으로 공격해도, 생활 직업인 상대를 공격해도 보관한 Lv.100 전투 직업으로 싸운다", async () => {
    const side = () => ({ ...saves(), [CHARACTER_STATE_KEY]: lifeJob, "proficiency.v2": profOf(0) });
    mocks.saves = { viewer: side(), opponent: side() };
    await runeSlotsInMatch();
    expect(mocks.derive).toHaveBeenCalledTimes(2);
    for (const [, , input] of mocks.derive.mock.calls) {
      expect(input.character).toMatchObject({ class: "warrior", specChoice: "hegemon", level: 100 });
      expect(input.proficiencyRaw).toMatchObject({ grown: { str: 77 }, caps: { str: 500 } });
    }
  });

  it("지금 Lv.100이면 보관한 상태가 있어도 지금 상태로 싸운다", async () => {
    const side = () => ({ ...saves(), [CHARACTER_STATE_KEY]: { ...lifeJob, class: "mage", specChoice: null, level: 100 }, "proficiency.v2": profOf(5) });
    mocks.saves = { viewer: side(), opponent: side() };
    await runeSlotsInMatch();
    for (const [, , input] of mocks.derive.mock.calls) {
      expect(input.character).toMatchObject({ class: "mage", level: 100 });
      expect(input.proficiencyRaw).toEqual(profOf(5));
    }
  });
});

describe("/api/v2/arena/match 룬 (#970)", () => {
  beforeEach(() => {
    mocks.saves = {};
  });

  it("공격하는 쪽과 상대 모두 지금 낀 룬이 아니라 템플릿에 저장한 룬으로 싸운다", async () => {
    mocks.saves = { viewer: saves(["saved", null, null]), opponent: saves([null, "saved", null]) };
    expect(await runeSlotsInMatch()).toEqual([
      ["viewer", ["saved", null, null]],
      ["opponent", [null, "saved", null]],
    ]);
  });

  it("룬 저장 전에 만든 템플릿은 지금 낀 룬으로 싸운다", async () => {
    mocks.saves = { viewer: saves(), opponent: saves() };
    expect(await runeSlotsInMatch()).toEqual([
      ["viewer", ["worn", null, null]],
      ["opponent", ["worn", null, null]],
    ]);
  });
});
