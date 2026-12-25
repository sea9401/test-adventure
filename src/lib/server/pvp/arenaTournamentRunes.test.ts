import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseSkillSecretSave, SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import { ARENA_LOADOUTS_KEY, CHARACTER_STATE_KEY } from "@/lib/storage-keys";
import type { ArenaTournamentBracket } from "./arenaTournament";

const mocks = vi.hoisted(() => ({ select: vi.fn(), transaction: vi.fn(), derive: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/db", () => ({ db: { select: mocks.select, transaction: mocks.transaction } }));
vi.mock("./season", () => ({ getOrCreateCurrentSeason: vi.fn() }));
vi.mock("@/lib/server/codexSpBonus", () => ({ readCodexSpBonus: async () => ({ total: 0 }) }));
vi.mock("@/lib/server/jobUnlockContext", () => ({ readJobUnlockContext: async () => undefined }));
vi.mock("@/lib/server/v2Skills", () => ({ sanitizeCombatLoadout: (skills: unknown) => skills }));
vi.mock("@/lib/server/derivePlayerCombatV2", () => ({ derivePlayerCombatV2: mocks.derive }));
import { ensureArenaTournament } from "./arenaTournamentService";

// 일요일 20:00 KST: 본선 세팅을 확정하는 12:00이 지났다.
const now = new Date("2026-09-06T11:00:00Z");
const season = {
  id: "2026-W36", startAt: new Date("2026-08-30T15:00:00Z"), endAt: new Date("2026-09-06T15:00:00Z"),
  status: "active", closedAt: null, rewardsGrantedAt: null,
} as unknown as NonNullable<Parameters<typeof ensureArenaTournament>[1]>;
const bracket = {
  version: 2, seasonId: season.id, bracketSize: 8, minimumMatches: 10,
  generatedAt: now.toISOString(), startsAt: now.toISOString(), status: "scheduled",
  participants: [{ userId: "p1", name: "p1", avatar: "male1", level: 100, qualifyingRank: 1, rating: 1000, matches: 10 }],
  matches: [], championUserId: null, rewards: [],
} as unknown as ArenaTournamentBracket;

async function frozenRuneSlots(
  skillSecrets?: (string | null)[],
  character: Record<string, unknown> = { level: 100 },
) {
  const row = { seasonId: season.id, bracket, snapshots: {}, rewardsGrantedAt: null };
  const saves = {
    [CHARACTER_STATE_KEY]: character,
    "proficiency.v2": { grown: { str: 1 } },
    [SKILL_SECRETS_SAVE_KEY]: {
      items: [
        { iid: "saved", kindId: "samchim", grade: "low", value: 27 },
        { iid: "worn", kindId: "tamsik", grade: "low", value: 100 },
      ],
      slots: ["worn", null, null],
    },
    [ARENA_LOADOUTS_KEY]: [
      { id: "arena-template", name: "t", savedAt: "", skills: [], pattern: null, equipment: {}, ...(skillSecrets ? { skillSecrets } : {}) },
    ],
  };
  mocks.select.mockReturnValue({ from: () => ({ where: () => ({ limit: async () => [{ bracket }] }) }) });
  const select = vi.fn()
    .mockReturnValueOnce({ from: () => ({ where: () => ({ for: async () => [] }) }) })
    .mockReturnValueOnce({ from: () => ({ where: () => ({ for: () => ({ limit: async () => [row] }) }) }) })
    .mockReturnValueOnce({
      from: () => ({
        where: async () => Object.entries(saves).map(([key, value]) => ({ userId: "p1", key, value })),
      }),
    });
  const update = () => ({ set: () => ({ where: async () => undefined }) });
  mocks.transaction.mockImplementation(async (run) => run({ select, update }));
  mocks.derive.mockResolvedValue(null);
  await ensureArenaTournament(now, season);
  expect(mocks.derive).toHaveBeenCalledTimes(1);
  return parseSkillSecretSave(mocks.derive.mock.calls[0]![2].skillSecretsRaw).slots;
}

describe("본선 세팅 확정의 룬 (#970)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("지금 낀 룬이 아니라 템플릿에 저장한 룬으로 확정한다", async () => {
    expect(await frozenRuneSlots(["saved", null, null])).toEqual(["saved", null, null]);
  });

  it("룬 저장 전에 만든 템플릿은 확정할 때 낀 룬을 쓴다", async () => {
    expect(await frozenRuneSlots()).toEqual(["worn", null, null]);
  });
});

describe("본선 세팅 확정의 전투 상태 (#1013)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("확정할 때 생활 직업이면 보관한 Lv.100 전투 직업으로 확정한다", async () => {
    await frozenRuneSlots(undefined, {
      class: "survivor", specChoice: "legendaryminer", level: 1,
      arenaCombatBody: { class: "warrior", specChoice: "hegemon", level: 100, growth: { grown: { str: 77 } } },
    });
    const input = mocks.derive.mock.calls[0]![2];
    expect(input.character).toMatchObject({ class: "warrior", specChoice: "hegemon", level: 100 });
    expect(input.proficiencyRaw.grown).toEqual({ str: 77 });
  });
});
