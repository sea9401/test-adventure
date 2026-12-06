import { beforeEach, describe, expect, it, vi } from "vitest";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { jobDisplayName } from "@/adventure/data/v2/classes";
import { COMBAT_LOADOUT_PRESETS_KEY } from "@/lib/storage-keys";

const mocks = vi.hoisted(() => ({
  saves: new Map<string, unknown>(),
  readKeys: [] as string[],
}));

vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(
    async (_executor: unknown, _userId: string, key: string, fallback: unknown) => {
      mocks.readKeys.push(key);
      return mocks.saves.has(key) ? mocks.saves.get(key) : fallback;
    },
  ),
}));

import { captureBulletinBuildShareForUser } from "./bulletinBuildShare";

const attack = Object.values(V2_SKILLS).find((skill) => !skill.passive)!;
const executor = {} as never;

describe("captureBulletinBuildShareForUser", () => {
  beforeEach(() => {
    mocks.saves.clear();
    mocks.readKeys.length = 0;
    mocks.saves.set("skills.v2", {
      learned: [attack.id],
      equipped: [attack.id],
    });
    mocks.saves.set("character.v2", { level: 77, class: "warrior" });
  });

  it("현재 세팅이면 프리셋 세이브를 읽지 않는다", async () => {
    const result = await captureBulletinBuildShareForUser(
      executor,
      "user-1",
      { source: "current" },
    );

    expect(result.ok).toBe(true);
    expect(mocks.readKeys).not.toContain(COMBAT_LOADOUT_PRESETS_KEY);
  });

  it("레벨과 지금 직업 이름을 캐릭터 세이브에서 가져온다", async () => {
    const result = await captureBulletinBuildShareForUser(executor, "user-1", {
      source: "current",
    });
    if (!result.ok) throw new Error(result.error);

    expect(result.build.level).toBe(77);
    expect(result.build.jobName).toBe(jobDisplayName("warrior", null));
    expect(result.build.jobName).not.toBe("모험가");
    expect(result.build.skills).toEqual([attack.id]);
  });

  it("세이브의 옛 className 값은 직업 이름으로 쓰지 않는다", async () => {
    mocks.saves.set("character.v2", {
      level: 77,
      class: "mage",
      className: "광장지기",
    });

    const result = await captureBulletinBuildShareForUser(executor, "user-1", {
      source: "current",
    });
    if (!result.ok) throw new Error(result.error);

    expect(result.build.jobName).toBe(jobDisplayName("mage", null));
  });

  it("프리셋이면 프리셋 세이브에서 해당 칸을 읽는다", async () => {
    mocks.saves.set(COMBAT_LOADOUT_PRESETS_KEY, [
      {
        name: "보스용",
        savedAt: "",
        skills: [attack.id],
        pattern: null,
        equipment: {},
      },
    ]);

    const saved = await captureBulletinBuildShareForUser(
      executor,
      "user-1",
      { source: "preset", slot: 0 },
    );
    const empty = await captureBulletinBuildShareForUser(
      executor,
      "user-1",
      { source: "preset", slot: 1 },
    );

    expect(saved.ok).toBe(true);
    expect(empty).toEqual({ ok: false, error: "empty_preset" });
    expect(mocks.readKeys).toContain(COMBAT_LOADOUT_PRESETS_KEY);
  });
});
