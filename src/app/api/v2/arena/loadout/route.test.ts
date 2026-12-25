import { beforeEach, describe, expect, it, vi } from "vitest";
import { skillSecretKind, skillSecretKindSkillIds } from "@/adventure/data/v2/skillSecrets";
import { SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import { ARENA_LOADOUTS_KEY, CHARACTER_STATE_KEY } from "@/lib/storage-keys";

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

function template(skills: string[], skillSecrets?: (string | null)[]) {
  return [
    {
      id: "arena-template",
      name: "아레나 템플릿",
      savedAt: "2026-12-16T00:00:00.000Z",
      skills,
      pattern: null,
      equipment: {},
      ...(skillSecrets ? { skillSecrets } : {}),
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
    mocks.saves[ARENA_LOADOUTS_KEY] = template([samchimSkill], ["r2", "r1", null]);
    const body = await (await GET()).json();
    expect(body.loadout.summary.runes).toMatchObject({
      saved: true,
      items: [
        { kindId: "tamsik", active: false },
        { kindId: "samchim", active: true },
      ],
    });
  });

  it("템플릿에 있어도 더는 배우지 않은 스킬이면 룬이 적용되지 않는다", async () => {
    mocks.saves[ARENA_LOADOUTS_KEY] = template([samchimSkill], ["r1", null, null]);
    mocks.saves["skills.v2"] = { learned: [tamsikSkill], equipped: [tamsikSkill] };
    const body = await (await GET()).json();
    expect(body.loadout.summary.runes.items).toMatchObject([{ kindId: "samchim", active: false }]);
  });

  it("룬 저장 전에 만든 템플릿은 지금 낀 룬을 보여 주고 저장되지 않았다고 알린다", async () => {
    mocks.saves[ARENA_LOADOUTS_KEY] = template([samchimSkill]);
    const body = await (await GET()).json();
    expect(body.loadout.summary.runes).toMatchObject({
      saved: false,
      items: [{ kindId: "samchim" }, { kindId: "tamsik" }],
    });
  });

  it("저장하면 지금 낀 룬이 템플릿에 남고, 나중에 룬을 바꿔 끼워도 그대로다", async () => {
    const response = await POST(
      new Request("http://local/api/v2/arena/loadout", {
        method: "POST",
        body: JSON.stringify({ action: "save" }),
      }),
    );
    expect((await response.json()).loadout.summary.runes).toMatchObject({
      saved: true,
      items: [
        { kindId: "samchim", active: false },
        { kindId: "tamsik", active: true },
      ],
    });
    expect(mocks.saves[ARENA_LOADOUTS_KEY]).toMatchObject([{ skillSecrets: ["r1", "r2", null] }]);

    mocks.saves[SKILL_SECRETS_SAVE_KEY] = {
      ...(mocks.saves[SKILL_SECRETS_SAVE_KEY] as object),
      slots: [null, null, null],
    };
    const body = await (await GET()).json();
    expect(body.loadout.summary.runes.items).toHaveLength(2);
  });

  it("Lv.100보다 낮으면 어떤 전투 직업 상태로 싸우는지 알려 준다 (#1013)", async () => {
    const character = { class: "survivor", specChoice: "legendaryminer", level: 1 };
    mocks.saves[CHARACTER_STATE_KEY] = character;
    expect((await (await GET()).json()).combatBody).toEqual({ level: 1, storedJobName: null });
    mocks.saves[CHARACTER_STATE_KEY] = {
      ...character,
      arenaCombatBody: { class: "warrior", specChoice: null, level: 100, growth: {} },
    };
    expect((await (await GET()).json()).combatBody).toEqual({ level: 1, storedJobName: "견습 병사" });
    mocks.saves[CHARACTER_STATE_KEY] = { class: "warrior", level: 100 };
    expect((await (await GET()).json()).combatBody).toBeNull();
  });

  it("저장된 템플릿이 없으면 loadout은 null이다", async () => {
    expect(await (await GET()).json()).toMatchObject({ ok: true, loadout: null, loadouts: [] });
  });
});
