import { beforeEach, describe, expect, it, vi } from "vitest";
import { skillSecretKind, skillSecretKindSkillIds } from "@/adventure/data/v2/skillSecrets";
import { SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import { ARENA_LOADOUTS_KEY } from "@/lib/storage-keys";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  saves: {} as Record<string, unknown>,
}));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: mocks.user }));
vi.mock("@/db", () => ({
  db: { transaction: (run: (tx: unknown) => unknown) => run({}) },
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: async (_tx: unknown, _userId: string, key: string, fallback: unknown) =>
    mocks.saves[key] ?? fallback,
  readSaves: async (_tx: unknown, _userId: string, fallbacks: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(fallbacks).map(([key, fallback]) => [key, mocks.saves[key] ?? fallback]),
    ),
  lockSaveForUpdate: async (_tx: unknown, _userId: string, key: string, fallback: unknown) =>
    mocks.saves[key] ?? fallback,
  upsertSave: async (_tx: unknown, _userId: string, key: string, value: unknown) => {
    mocks.saves[key] = value;
  },
}));

import { GET, POST } from "./route";

const skillOf = (kindId: string) => skillSecretKindSkillIds(skillSecretKind(kindId)!)[0]!;
const samchimSkill = skillOf("samchim");
const tamsikSkill = skillOf("tamsik");

function template(skills: string[]) {
  return [
    {
      id: "arena-template",
      name: "아레나 템플릿",
      savedAt: "2026-12-16T00:00:00.000Z",
      skills,
      pattern: null,
      equipment: {},
    },
  ];
}

describe("/api/v2/arena/loadout 룬 (#970)", () => {
  beforeEach(() => {
    mocks.user.mockResolvedValue("viewer");
    mocks.saves = {
      [SKILL_SECRETS_SAVE_KEY]: {
        items: [
          { iid: "r1", kindId: "samchim", grade: "low", value: 27 },
          { iid: "r2", kindId: "tamsik", grade: "low", value: 100 },
        ],
        slots: ["r1", "r2", null],
      },
      "skills.v2": { learned: [samchimSkill, tamsikSkill], equipped: [tamsikSkill] },
    };
  });

  it("지금 장착한 스킬이 아니라 템플릿 스킬로 룬 적용 여부를 판정한다", async () => {
    mocks.saves[ARENA_LOADOUTS_KEY] = template([samchimSkill]);
    const body = await (await GET()).json();
    expect(body.loadout.summary.runes).toMatchObject([
      { kindId: "samchim", active: true },
      { kindId: "tamsik", active: false },
    ]);
  });

  it("템플릿에 있어도 더는 배우지 않은 스킬이면 룬이 적용되지 않는다", async () => {
    mocks.saves[ARENA_LOADOUTS_KEY] = template([samchimSkill]);
    mocks.saves["skills.v2"] = { learned: [tamsikSkill], equipped: [tamsikSkill] };
    const body = await (await GET()).json();
    expect(body.loadout.summary.runes[0]).toMatchObject({ kindId: "samchim", active: false });
  });

  it("저장 응답에도 끼운 룬을 담고, 템플릿 저장값에는 룬을 넣지 않는다", async () => {
    const response = await POST(
      new Request("http://local/api/v2/arena/loadout", {
        method: "POST",
        body: JSON.stringify({ action: "save" }),
      }),
    );
    const body = await response.json();
    expect(body.loadout.summary.runes).toMatchObject([
      { kindId: "samchim", active: false },
      { kindId: "tamsik", active: true },
    ]);
    expect(JSON.stringify(mocks.saves[ARENA_LOADOUTS_KEY])).not.toContain("samchim");
  });

  it("저장된 템플릿이 없으면 loadout은 null이다", async () => {
    expect(await (await GET()).json()).toMatchObject({ ok: true, loadout: null, loadouts: [] });
  });
});
