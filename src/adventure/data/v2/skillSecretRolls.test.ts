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
  rollSkillSecretKind,
  rollSkillSecretValue,
} from "./skillSecretRolls";
import { SECRET_TARGET_SHARE, secretBranchNodeId, secretBranchState, type SecretBranchNodeKind } from "./skillSecretBranch";
import { skillSecretKindsForPool } from "./skillSecrets";
import { skillSecretTargetsForPool } from "./skillSecretTargets";
import type { UnexploredPoolId } from "./unexploredMonsterPools";

/** 가지를 찍은 상태. 포인트는 넉넉하게 둔다. */
function branchOf(
  nodes: Partial<Record<UnexploredPoolId, SecretBranchNodeKind[]>>,
  targets: Partial<Record<UnexploredPoolId, string>> = {},
) {
  const branch = Object.entries(nodes).flatMap(([poolId, kinds]) =>
    kinds.map((kind) => secretBranchNodeId(poolId as UnexploredPoolId, kind)),
  );
  return secretBranchState({ mastery: 3335, branchPresets: [branch], targets }, 0);
}
const VENOM_SEARCH = branchOf({ venom_colony: ["search"] });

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

describe("룬 드롭 굴림", () => {
  it("노드를 안 찍었으면 나오지 않는다", () => {
    expect(
      rollSkillSecretDrop(
        { monsterKind: "special", poolId: "venom_colony", branch: branchOf({}) },
        () => 0,
      ),
    ).toBeNull();
  });

  it("기본 몬스터와 다른 무리 몬스터에서는 나오지 않는다", () => {
    expect(
      rollSkillSecretDrop(
        { monsterKind: "base", poolId: null, branch: VENOM_SEARCH },
        () => 0,
      ),
    ).toBeNull();
    expect(
      rollSkillSecretDrop(
        { monsterKind: "special", poolId: "iron_legion", branch: VENOM_SEARCH },
        () => 0,
      ),
    ).toBeNull();
  });

  it("첫 굴림이 1/1500 아래일 때만 나온다", () => {
    const input = {
      monsterKind: "special" as const,
      poolId: "venom_colony" as const,
      branch: VENOM_SEARCH,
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
    expect([...decimals].sort()).toEqual([1.2, 1.3, 1.4]);
    expect([...integers].sort((a, b) => a - b)).toEqual([81, 82, 83, 84, 85, 86, 87]);
    expect(rollSkillSecretValue(gyeolsa, "apex", () => 0.999999)).toBe(87);
  });

  it("새 룬은 묶이지 않고 새로 얻음으로 표시된다", () => {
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

describe("표적 지정", () => {
  const kinds = skillSecretKindsForPool("venom_colony");
  // 무리의 첫 종류와 겹치지 않도록 둘째 대상을 표적으로 쓴다.
  const target = skillSecretTargetsForPool("venom_colony")[1];
  const targetKinds = kinds.filter((kind) => kind.targetId === target.id);

  it("표적이 없으면 무리의 종류를 고르게 고른다", () => {
    const rng = seededRng(11);
    const counts = new Map<string, number>();
    const trials = 10_000 * kinds.length;
    for (let index = 0; index < trials; index += 1) {
      const id = rollSkillSecretKind("venom_colony", rng).id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect(counts.size).toBe(kinds.length);
    for (const kind of kinds) expect(Math.abs(counts.get(kind.id)! / trials - 1 / kinds.length), kind.id).toBeLessThan(0.005);
  });

  it("표적이 있으면 60%가 표적 스킬의 두 종류이고 나머지는 무리 전체에서 고른다", () => {
    expect(targetKinds).toHaveLength(2);
    const rng = seededRng(12);
    const counts = new Map<string, number>();
    const trials = 10_000;
    for (let index = 0; index < trials; index += 1) {
      const id = rollSkillSecretKind("venom_colony", rng, target.id).id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const hit = targetKinds.reduce((sum, kind) => sum + (counts.get(kind.id) ?? 0), 0) / trials;
    const expected = SECRET_TARGET_SHARE + (1 - SECRET_TARGET_SHARE) * (2 / kinds.length);
    expect(Math.abs(hit - expected)).toBeLessThan(0.02);
    const [first, second] = targetKinds.map((kind) => counts.get(kind.id)! / trials);
    expect(Math.abs(first - second)).toBeLessThan(0.03);
    // 나머지 몫은 무리 전체에서 나오므로 다른 종류도 모두 나온다.
    expect(counts.size).toBe(kinds.length);
  });

  it("굴림 하나로 정한다: 0.6 아래는 표적, 그 위는 무리 전체", () => {
    const pick = (value: number) => rollSkillSecretKind("venom_colony", () => value, target.id).id;
    expect(pick(0)).toBe(targetKinds[0].id);
    expect(pick(0.29)).toBe(targetKinds[0].id);
    expect(pick(0.3)).toBe(targetKinds[1].id);
    expect(pick(0.5999)).toBe(targetKinds[1].id);
    expect(pick(0.6)).toBe(kinds[0].id);
    expect(pick(0.9999)).toBe(kinds.at(-1)!.id);
  });

  it("다른 무리의 대상과 없는 대상은 표적으로 치지 않는다", () => {
    const other = skillSecretTargetsForPool("iron_legion")[0].id;
    for (const targetId of [other, "nope"]) {
      expect(rollSkillSecretKind("venom_colony", () => 0, targetId).id).toBe(kinds[0].id);
    }
  });

  it("드롭은 표적 지정을 찍은 무리의 표적만 쓴다", () => {
    const draws = [0, 0, 0, 0];
    const input = { monsterKind: "special" as const, poolId: "venom_colony" as const };
    const targeted = branchOf({ venom_colony: ["search", "target"] }, { venom_colony: target.id });
    expect(rollSkillSecretDrop({ ...input, branch: targeted }, sequence(draws))?.kindId).toBe(targetKinds[0].id);
    // 표적은 저장에 남아 있어도 표적 지정 칸이 없으면 걸리지 않는다.
    const stale = branchOf({ venom_colony: ["search"] }, { venom_colony: target.id });
    expect(rollSkillSecretDrop({ ...input, branch: stale }, sequence(draws))?.kindId).toBe(kinds[0].id);
  });
});

describe("정련", () => {
  it("중급·상급 가중치가 1.5배가 된다(7,600 : 3,000 : 600 : 2)", () => {
    const rng = seededRng(43);
    const counts = { low: 0, mid: 0, high: 0, apex: 0 };
    const trials = 1_000_000;
    for (let index = 0; index < trials; index += 1) counts[rollSkillSecretGrade(rng, true)] += 1;
    const weights = { low: 7600, mid: 3000, high: 600, apex: 2 };
    for (const grade of SKILL_SECRET_GRADES) {
      expect(Math.abs(counts[grade] / trials - weights[grade] / 11_202), grade).toBeLessThan(0.003);
    }
  });

  it("경계: 같은 굴림이 정련을 찍으면 한 등급 위가 된다", () => {
    expect(rollSkillSecretGrade(() => 0.7)).toBe("low");
    expect(rollSkillSecretGrade(() => 0.7, true)).toBe("mid");
    expect(rollSkillSecretGrade(() => 7600 / 11_202 - 1e-9, true)).toBe("low");
    expect(rollSkillSecretGrade(() => 10_600 / 11_202, true)).toBe("high");
    expect(rollSkillSecretGrade(() => 0.99999, true)).toBe("apex");
  });

  it("드롭은 정련을 찍은 무리에서만 정련 가중치를 쓴다", () => {
    const input = { monsterKind: "special" as const, poolId: "venom_colony" as const };
    const draws = [0, 0.7, 0, 0];
    expect(rollSkillSecretDrop({ ...input, branch: VENOM_SEARCH }, sequence(draws))?.grade).toBe("low");
    const refined = branchOf({ venom_colony: ["search", "refine"] });
    expect(rollSkillSecretDrop({ ...input, branch: refined }, sequence(draws))?.grade).toBe("mid");
    const elsewhere = branchOf({ venom_colony: ["search"], iron_legion: ["search", "refine"] });
    expect(rollSkillSecretDrop({ ...input, branch: elsewhere }, sequence(draws))?.grade).toBe("low");
  });
});
