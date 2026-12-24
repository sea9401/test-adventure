import { beforeEach, describe, expect, it, vi } from "vitest";
import { secretBranchNodeId, type SecretBranchNodeKind } from "@/adventure/data/v2/skillSecretBranch";
import { parseSkillSecretSave, type SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import { SKILL_SECRET_DROP_CHANCE } from "@/adventure/data/v2/skillSecrets";
import {
  apexSkillSecretDrops,
  grantHuntSkillSecrets,
  grantUnexploredSkillSecret,
  mergeUnexploredSummaries,
} from "./skillSecretDrops";

const mocks = vi.hoisted(() => ({ lockSaveForUpdate: vi.fn(), upsertSave: vi.fn(async () => undefined) }));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: mocks.lockSaveForUpdate,
  upsertSave: mocks.upsertSave,
}));

const venomBranch = (...kinds: SecretBranchNodeKind[]) => kinds.map((kind) => secretBranchNodeId("venom_colony", kind));
function sequence(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

const NOW = new Date("2026-12-10T00:00:00.000Z");

function filled(count: number, kinds: SecretBranchNodeKind[] = ["search"]) {
  return parseSkillSecretSave({
    mastery: 100,
    branch: venomBranch(...kinds),
    items: Array.from({ length: count }, (_, index): SkillSecretItem => ({
      iid: `i${index}`,
      kindId: "samchim",
      grade: "low",
      value: 27,
      bound: false,
      locked: false,
      obtainedAt: NOW.toISOString(),
      seen: true,
    })),
  });
}

describe("미개척지 룬 드롭", () => {
  it("탐색을 찍은 무리 특화 몬스터를 이기면 새로 얻음으로 들어간다", () => {
    const result = grantUnexploredSkillSecret({
      save: filled(0),
      presetIndex: 0,
      runtime: { kind: "special", poolId: "venom_colony" },
      rng: () => 0,
      now: NOW,
      newIid: () => "drop-1",
    });
    expect(result.item).toMatchObject({ iid: "drop-1", grade: "low", seen: false, bound: false });
    expect(result.save.items.map((entry) => entry.iid)).toEqual(["drop-1"]);
    expect(result.save.discovered).toEqual([result.item!.kindId]);
  });

  it("탐색을 찍지 않은 무리에서는 나오지 않는다", () => {
    const save = filled(0, []);
    const result = grantUnexploredSkillSecret({
      save,
      presetIndex: 0,
      runtime: { kind: "special", poolId: "venom_colony" },
      rng: () => 0,
      now: NOW,
      newIid: () => "x",
    });
    expect(result.item).toBeNull();
    expect(result.save).toBe(save);
  });

  it("드롭한 룬의 등급만큼 탐색 숙련이 오른다", () => {
    const grant = (kinds: SecretBranchNodeKind[], draws: number[]) =>
      grantUnexploredSkillSecret({
        save: filled(0, kinds),
        presetIndex: 0,
        runtime: { kind: "special", poolId: "venom_colony" },
        rng: sequence(draws),
        now: NOW,
        newIid: () => "d",
      });
    expect(grant(["search"], [0, 0, 0, 0]).save.mastery).toBe(101);
    // 같은 굴림이 정련을 찍으면 중급이 된다(숙련 3).
    expect(grant(["search"], [0, 0.7, 0, 0]).save.mastery).toBe(101);
    const refined = grant(["search", "refine"], [0, 0.7, 0, 0]);
    expect(refined.item?.grade).toBe("mid");
    expect(refined.save.mastery).toBe(103);
    expect(grant(["search"], [0, 0.99999, 0, 0]).save.mastery).toBe(150);
  });

  it("보유 500개여도 받는다", () => {
    const result = grantUnexploredSkillSecret({
      save: filled(500),
      presetIndex: 0,
      runtime: { kind: "special", poolId: "venom_colony" },
      rng: () => 0,
      now: NOW,
      newIid: () => "drop-501",
    });
    expect(result.save.items).toHaveLength(501);
  });

  it("기본 몬스터와 다른 무리면 저장을 바꾸지 않는다", () => {
    const save = filled(1);
    for (const runtime of [
      { kind: "base" as const, poolId: null },
      { kind: "special" as const, poolId: "iron_legion" as const },
    ]) {
      const result = grantUnexploredSkillSecret({
        save,
        presetIndex: 0,
        runtime,
          rng: () => 0,
        now: NOW,
        newIid: () => "x",
      });
      expect(result.item).toBeNull();
      expect(result.save).toBe(save);
    }
  });
});

describe("사냥 한 판의 룬 드롭(저장)", () => {
  const tx = {} as never;
  const hunt = { runtime: { kind: "special" as const, poolId: "venom_colony" as const }, save: { activePresetIndex: 0 } };
  const stored = (kinds: SecretBranchNodeKind[]) => ({ mastery: 4, branch: venomBranch(...kinds), items: [], fragments: 2 });
  beforeEach(() => {
    mocks.lockSaveForUpdate.mockReset();
    mocks.upsertSave.mockClear();
  });

  it("확률에 들지 않으면 룬 저장을 읽지 않는다", async () => {
    expect(await grantHuntSkillSecrets(tx, "u1", hunt as never, () => SKILL_SECRET_DROP_CHANCE)).toEqual([]);
    expect(await grantHuntSkillSecrets(tx, "u1", null, () => 0)).toEqual([]);
    expect(await grantHuntSkillSecrets(tx, "u1", { ...hunt, runtime: { kind: "base", poolId: null } } as never, () => 0)).toEqual([]);
    expect(mocks.lockSaveForUpdate).not.toHaveBeenCalled();
  });

  it("확률에 들어도 탐색을 찍지 않은 무리면 쓰지 않는다", async () => {
    mocks.lockSaveForUpdate.mockResolvedValue(stored([]));
    expect(await grantHuntSkillSecrets(tx, "u1", hunt as never, () => 0)).toEqual([]);
    expect(mocks.lockSaveForUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.upsertSave).not.toHaveBeenCalled();
  });

  it("탐색을 찍은 무리면 룬과 숙련을 함께 적는다", async () => {
    mocks.lockSaveForUpdate.mockResolvedValue(stored(["search", "refine"]));
    const drops = await grantHuntSkillSecrets(tx, "u1", hunt as never, sequence([0, 0.7, 0, 0]));
    expect(drops).toEqual([{ kindId: "samchim", grade: "mid", value: 49, pointsGained: 1 }]);
    expect(mocks.upsertSave).toHaveBeenCalledTimes(1);
    const written = mocks.upsertSave.mock.calls[0] as unknown as [unknown, string, string, ReturnType<typeof parseSkillSecretSave>];
    expect(written.slice(1, 3)).toEqual(["u1", "skill-secrets.v1"]);
    expect(written[3]).toMatchObject({ mastery: 7, fragments: 2, discovered: ["samchim"] });
    expect(written[3].items).toHaveLength(1);
  });

  it("숙련이 올라 탐색 포인트를 얻은 판에만 얻은 수를 싣는다", async () => {
    // 숙련 4에서 하급(1)을 얻으면 5가 되어 세 번째 포인트를 얻는다.
    mocks.lockSaveForUpdate.mockResolvedValue(stored(["search"]));
    expect(await grantHuntSkillSecrets(tx, "u1", hunt as never, () => 0)).toMatchObject([{ grade: "low", pointsGained: 1 }]);
    mocks.lockSaveForUpdate.mockResolvedValue({ ...stored(["search"]), mastery: 5 });
    expect((await grantHuntSkillSecrets(tx, "u1", hunt as never, () => 0))[0]).not.toHaveProperty("pointsGained");
  });

  it("사냥한 탐사망 프리셋의 가지만 본다", async () => {
    const venom = venomBranch("search");
    mocks.lockSaveForUpdate.mockResolvedValue({ mastery: 4, branchPresets: [[], venom], items: [] });
    const onPreset = (activePresetIndex: number) => ({ ...hunt, save: { activePresetIndex } });
    expect(await grantHuntSkillSecrets(tx, "u1", onPreset(0) as never, () => 0)).toEqual([]);
    expect(mocks.upsertSave).not.toHaveBeenCalled();
    expect(await grantHuntSkillSecrets(tx, "u1", onPreset(1) as never, () => 0)).toHaveLength(1);
  });
});

describe("일괄 사냥 결과 합치기", () => {
  it("앞 판에서 얻은 룬을 잃지 않는다", () => {
    const first = mergeUnexploredSummaries(null, {
      difficulty: 120,
      skillSecrets: [{ kindId: "samchim", grade: "low", value: 27 }],
    });
    const second = mergeUnexploredSummaries(first, { difficulty: 121 });
    const third = mergeUnexploredSummaries(second, {
      difficulty: 122,
      skillSecrets: [{ kindId: "baldok", grade: "apex", value: 130 }],
    });
    expect(third).toEqual({
      difficulty: 122,
      skillSecrets: [
        { kindId: "samchim", grade: "low", value: 27 },
        { kindId: "baldok", grade: "apex", value: 130 },
      ],
    });
    expect(mergeUnexploredSummaries(null, { difficulty: 1 })).toEqual({ difficulty: 1 });
  });

  it("단판·일괄 응답에서 극의만 골라 소식으로 보낸다", () => {
    const secrets = [
      { kindId: "samchim", grade: "high", value: 65 },
      { kindId: "baldok", grade: "apex", value: 130 },
    ];
    expect(apexSkillSecretDrops({ result: { unexploredSummary: { skillSecrets: secrets } } })).toEqual([
      { kindId: "baldok", grade: "apex", value: 130 },
    ]);
    expect(apexSkillSecretDrops({ batch: { unexploredSummary: { skillSecrets: secrets } } })).toHaveLength(1);
    expect(apexSkillSecretDrops({ result: {} })).toEqual([]);
  });
});
