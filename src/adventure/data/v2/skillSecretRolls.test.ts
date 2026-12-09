import { describe, expect, it } from "vitest";
import {
  SKILL_SECRET_DROP_CHANCE,
  SKILL_SECRET_GRADE_WEIGHTS,
  SKILL_SECRET_GRADES,
  skillSecretKind,
} from "./skillSecrets";
import {
  mintSkillSecretItem,
  rollSkillSecretDrop,
  rollSkillSecretGrade,
  rollSkillSecretValue,
} from "./skillSecretRolls";

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function sequence(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

describe("비결 드롭 굴림", () => {
  it("노드를 안 찍었으면 나오지 않는다", () => {
    expect(
      rollSkillSecretDrop(
        { monsterKind: "special", poolId: "venom_colony", secretPoolIds: [] },
        () => 0,
      ),
    ).toBeNull();
  });

  it("기본 몬스터와 다른 무리 몬스터에서는 나오지 않는다", () => {
    expect(
      rollSkillSecretDrop(
        { monsterKind: "base", poolId: null, secretPoolIds: ["venom_colony"] },
        () => 0,
      ),
    ).toBeNull();
    expect(
      rollSkillSecretDrop(
        { monsterKind: "special", poolId: "iron_legion", secretPoolIds: ["venom_colony"] },
        () => 0,
      ),
    ).toBeNull();
  });

  it("첫 굴림이 1/1500 아래일 때만 나온다", () => {
    const input = {
      monsterKind: "special" as const,
      poolId: "venom_colony" as const,
      secretPoolIds: ["venom_colony" as const],
    };
    expect(rollSkillSecretDrop(input, sequence([SKILL_SECRET_DROP_CHANCE, 0]))).toBeNull();
    const rolled = rollSkillSecretDrop(
      input,
      sequence([SKILL_SECRET_DROP_CHANCE - 1e-9, 0, 0, 0]),
    );
    expect(rolled).not.toBeNull();
    expect(skillSecretKind(rolled!.kindId)?.poolId).toBe("venom_colony");
    expect(rolled!.grade).toBe("low");
  });

  it("등급 비율이 가중치와 맞다", () => {
    const rng = seededRng(42);
    const counts = { low: 0, mid: 0, high: 0, apex: 0 };
    const trials = 1_000_000;
    for (let index = 0; index < trials; index += 1) counts[rollSkillSecretGrade(rng)] += 1;
    const total = SKILL_SECRET_GRADES.reduce(
      (sum, grade) => sum + SKILL_SECRET_GRADE_WEIGHTS[grade],
      0,
    );
    for (const grade of SKILL_SECRET_GRADES) {
      const expected = SKILL_SECRET_GRADE_WEIGHTS[grade] / total;
      expect(Math.abs(counts[grade] / trials - expected), grade).toBeLessThan(0.003);
    }
    expect(counts.apex).toBeGreaterThan(0);
  });

  it("수치는 범위 안 값을 고르게 낸다", () => {
    const rng = seededRng(7);
    const hyeolhyang = skillSecretKind("hyeolhyang")!;
    const gyeolsa = skillSecretKind("gyeolsa")!;
    const decimals = new Set<number>();
    const integers = new Set<number>();
    for (let index = 0; index < 2000; index += 1) {
      decimals.add(rollSkillSecretValue(hyeolhyang, "high", rng));
      integers.add(rollSkillSecretValue(gyeolsa, "apex", rng));
    }
    expect([...decimals].sort()).toEqual([1, 1.1]);
    expect([...integers].sort((a, b) => a - b)).toEqual([63, 64, 65, 66]);
    expect(rollSkillSecretValue(gyeolsa, "apex", () => 0.999999)).toBe(66);
  });

  it("새 비결은 묶이지 않고 새로 얻음으로 표시된다", () => {
    const item = mintSkillSecretItem(
      { kindId: "samchim", grade: "mid", value: 44 },
      "iid-1",
      new Date("2026-12-10T01:02:03.000Z"),
    );
    expect(item).toEqual({
      iid: "iid-1",
      kindId: "samchim",
      grade: "mid",
      value: 44,
      bound: false,
      locked: false,
      obtainedAt: "2026-12-10T01:02:03.000Z",
      seen: false,
    });
  });
});
