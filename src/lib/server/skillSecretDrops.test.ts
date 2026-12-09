import { describe, expect, it } from "vitest";
import { parseSkillSecretSave, type SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import {
  apexSkillSecretDrops,
  grantUnexploredSkillSecret,
  mergeUnexploredSummaries,
} from "./skillSecretDrops";

const NOW = new Date("2026-12-10T00:00:00.000Z");

function filled(count: number) {
  return parseSkillSecretSave({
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

const secretVenom = { secretPoolIds: ["venom_colony" as const] };

describe("미개척지 비결 드롭", () => {
  it("노드를 찍은 무리 특화 몬스터를 이기면 새로 얻음으로 들어간다", () => {
    const result = grantUnexploredSkillSecret({
      save: filled(0),
      runtime: { kind: "special", poolId: "venom_colony" },
      effects: secretVenom,
      rng: () => 0,
      now: NOW,
      newIid: () => "drop-1",
    });
    expect(result.item).toMatchObject({ iid: "drop-1", grade: "low", seen: false, bound: false });
    expect(result.save.items.map((entry) => entry.iid)).toEqual(["drop-1"]);
  });

  it("보유 500개여도 받는다", () => {
    const result = grantUnexploredSkillSecret({
      save: filled(500),
      runtime: { kind: "special", poolId: "venom_colony" },
      effects: secretVenom,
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
        runtime,
        effects: secretVenom,
        rng: () => 0,
        now: NOW,
        newIid: () => "x",
      });
      expect(result.item).toBeNull();
      expect(result.save).toBe(save);
    }
  });
});

describe("일괄 사냥 결과 합치기", () => {
  it("앞 판에서 얻은 비결을 잃지 않는다", () => {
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
