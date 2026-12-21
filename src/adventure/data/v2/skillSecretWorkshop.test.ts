import { describe, expect, it } from "vitest";
import { parseSkillSecretSave, type SkillSecretItem, type SkillSecretSave } from "./skillSecretSave";
import { skillSecretKind } from "./skillSecrets";
import { secretBranchNodeId } from "./skillSecretBranch";
import {
  craftSkillSecret,
  dismantleSkillSecrets,
  mergeSkillSecrets,
  pickMergeMaterials,
} from "./skillSecretWorkshop";

const NOW = new Date("2026-12-10T00:00:00.000Z");

function item(iid: string, overrides: Partial<SkillSecretItem> = {}): SkillSecretItem {
  return {
    iid,
    kindId: "samchim",
    grade: "low",
    value: 27,
    bound: false,
    locked: false,
    obtainedAt: NOW.toISOString(),
    seen: true,
    ...overrides,
  };
}

/** extra의 branch는 예전 저장처럼 다섯 프리셋 모두에 들어간다. */
function save(items: SkillSecretItem[], extra: Record<string, unknown> = {}): SkillSecretSave {
  return parseSkillSecretSave({ items, ...extra });
}

function sequence(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

describe("룬 합성", () => {
  const three = [item("a"), item("b", { kindId: "baldok", value: 55 }), item("c", { kindId: "dokryu", value: 1 })];

  it("재료 조건을 확인한다", () => {
    expect(mergeSkillSecrets(save(three), ["a", "b"], () => 0, "n", NOW, 0)).toEqual({ ok: false, error: "need_three" });
    expect(mergeSkillSecrets(save(three), ["a", "a", "b"], () => 0, "n", NOW, 0)).toEqual({ ok: false, error: "need_three" });
    expect(mergeSkillSecrets(save(three), ["a", "b", "zz"], () => 0, "n", NOW, 0)).toEqual({ ok: false, error: "not_found" });
    expect(
      mergeSkillSecrets(save([...three.slice(0, 2), item("x", { kindId: "gyeolsa", value: 45 })]), ["a", "b", "x"], () => 0, "n", NOW, 0),
    ).toEqual({ ok: false, error: "mismatch" });
    expect(
      mergeSkillSecrets(save([...three.slice(0, 2), item("y", { grade: "mid", value: 44 })]), ["a", "b", "y"], () => 0, "n", NOW, 0),
    ).toEqual({ ok: false, error: "mismatch" });
    expect(
      mergeSkillSecrets(save([...three.slice(0, 2), item("c", { kindId: "dokryu", value: 1, locked: true })]), ["a", "b", "c"], () => 0, "n", NOW, 0),
    ).toEqual({ ok: false, error: "locked" });
    expect(
      mergeSkillSecrets(save(three, { slots: ["c", null, null] }), ["a", "b", "c"], () => 0, "n", NOW, 0),
    ).toEqual({ ok: false, error: "equipped" });
    const apex = [1, 2, 3].map((n) => item(`p${n}`, { grade: "apex", value: 95 }));
    expect(mergeSkillSecrets(save(apex), ["p1", "p2", "p3"], () => 0, "n", NOW, 0)).toEqual({ ok: false, error: "max_grade" });
  });

  it("하급은 20% 아래에서 성공해 같은 무리 중급 하나가 된다", () => {
    const result = mergeSkillSecrets(save(three), ["a", "b", "c"], sequence([0.19, 0, 0]), "new", NOW, 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.success).toBe(true);
    expect(result.poolId).toBe("venom_colony");
    expect(result.fromGrade).toBe("low");
    expect(result.save.items.map((entry) => entry.iid)).toEqual(["new"]);
    expect(result.item).toMatchObject({ iid: "new", grade: "mid", bound: false });
    expect(skillSecretKind(result.item!.kindId)?.poolId).toBe("venom_colony");
  });

  it("실패하면 재료만 사라진다", () => {
    const result = mergeSkillSecrets(save(three), ["a", "b", "c"], () => 0.2, "new", NOW, 0);
    expect(result).toMatchObject({ ok: true, success: false, item: null });
    if (result.ok) expect(result.save.items).toEqual([]);
  });

  it("중급 5%, 상급 1%가 경계다", () => {
    const mids = [1, 2, 3].map((n) => item(`m${n}`, { grade: "mid", value: 44 }));
    expect(mergeSkillSecrets(save(mids), ["m1", "m2", "m3"], sequence([0.0499, 0, 0]), "n", NOW, 0)).toMatchObject({ success: true });
    expect(mergeSkillSecrets(save(mids), ["m1", "m2", "m3"], () => 0.05, "n", NOW, 0)).toMatchObject({ success: false });
    const highs = [1, 2, 3].map((n) => item(`h${n}`, { grade: "high", value: 65 }));
    expect(mergeSkillSecrets(save(highs), ["h1", "h2", "h3"], sequence([0.0099, 0, 0]), "n", NOW, 0)).toMatchObject({ success: true, item: { grade: "apex" } });
    expect(mergeSkillSecrets(save(highs), ["h1", "h2", "h3"], () => 0.01, "n", NOW, 0)).toMatchObject({ success: false });
  });

  it("묶인 룬도 재료로 쓸 수 있다", () => {
    const bound = three.map((entry) => ({ ...entry, bound: true }));
    expect(mergeSkillSecrets(save(bound), ["a", "b", "c"], () => 0.5, "n", NOW, 0)).toMatchObject({ ok: true });
  });

  it("자동 채우기는 잠금·장착을 빼고 많은 종류부터, 낮은 수치부터 넣는다", () => {
    const items = [
      item("s1", { value: 30 }),
      item("s2", { value: 25 }),
      item("s3", { value: 26, locked: true }),
      item("s4", { value: 28 }),
      item("b1", { kindId: "baldok", value: 50 }),
      item("b2", { kindId: "baldok", value: 51 }),
      item("e1", { kindId: "baldok", value: 52 }),
      item("o1", { grade: "mid", value: 44 }),
      item("x1", { kindId: "gyeolsa", value: 45 }),
    ];
    const picked = pickMergeMaterials(save(items, { slots: ["e1", null, null] }), "venom_colony", "low");
    expect(picked).toEqual(["s2", "s4", "s1"]);
    expect(pickMergeMaterials(save([item("z1")]), "venom_colony", "low")).toEqual(["z1"]);
  });

});

describe("룬 분해와 제작", () => {
  it("분해하면 등급만큼 조각을 얻는다", () => {
    const result = dismantleSkillSecrets(
      save([item("a"), item("b", { bound: true }), item("c", { grade: "high", value: 65 })], { fragments: 3 }),
      ["a", "b", "c"],
      0,
    );
    expect(result).toMatchObject({ ok: true, fragmentsGained: 82 });
    if (result.ok) {
      expect(result.save.fragments).toBe(85);
      expect(result.save.items).toEqual([]);
    }
  });

  it("잠금·장착·없는 룬은 분해하지 않는다", () => {
    expect(dismantleSkillSecrets(save([item("a", { locked: true })]), ["a"], 0)).toEqual({ ok: false, error: "locked" });
    expect(dismantleSkillSecrets(save([item("a")], { slots: [null, "a", null] }), ["a"], 0)).toEqual({ ok: false, error: "equipped" });
    expect(dismantleSkillSecrets(save([item("a")]), ["a", "zz"], 0)).toEqual({ ok: false, error: "not_found" });
    expect(dismantleSkillSecrets(save([item("a")]), [], 0)).toEqual({ ok: false, error: "not_found" });
  });

  it("같은 iid를 두 번 넣어도 한 번만 센다", () => {
    expect(dismantleSkillSecrets(save([item("a")]), ["a", "a"], 0)).toMatchObject({ ok: true, fragmentsGained: 1 });
  });

  it("조각이 모자라면 제작하지 않고 넉넉하면 확정으로 만든다", () => {
    expect(craftSkillSecret(save([], { fragments: 39 }), "samchim", "low", () => 0, "n", NOW)).toEqual({ ok: false, error: "fragments" });
    const result = craftSkillSecret(save([], { fragments: 40 }), "samchim", "low", () => 0.999, "n", NOW);
    expect(result).toMatchObject({ ok: true, item: { iid: "n", kindId: "samchim", grade: "low", value: 35, bound: false } });
    if (result.ok) expect(result.save.fragments).toBe(0);
    expect(craftSkillSecret(save([], { fragments: 9999 }), "nope" as never, "low", () => 0, "n", NOW)).toEqual({ ok: false, error: "not_found" });
  });

  it("보유 500개면 제작을 막는다", () => {
    const full = save(Array.from({ length: 500 }, (_, index) => item(`i${index}`)), { fragments: 9999 });
    expect(craftSkillSecret(full, "samchim", "low", () => 0, "n", NOW)).toEqual({ ok: false, error: "cap" });
  });
});

describe("가지가 걸린 합성·분해", () => {
  const VENOM = "venom_colony";
  const lows = (count: number, overrides: Partial<SkillSecretItem> = {}) =>
    Array.from({ length: count }, (_, index) => item(`v${index}`, overrides));
  const branch = (...kinds: Parameters<typeof secretBranchNodeId>[1][]) => kinds.map((kind) => secretBranchNodeId(VENOM, kind));
  const never = () => {
    throw new Error("굴리지 않아야 한다");
  };

  it("회수를 찍은 무리의 룬을 분해하면 조각을 30% 더 얻는다", () => {
    const salvaging = save(lows(10), { mastery: 100, branch: branch("search", "salvage") });
    const result = dismantleSkillSecrets(salvaging, salvaging.items.map((entry) => entry.iid), 0, never);
    expect(result).toMatchObject({ ok: true, fragmentsGained: 13, salvageBonus: 3 });
    const high = save([item("h", { grade: "high", value: 65 })], { mastery: 100, branch: branch("search", "salvage") });
    expect(dismantleSkillSecrets(high, ["h"], 0, never)).toMatchObject({ ok: true, fragmentsGained: 104, salvageBonus: 24 });
  });

  it("소수는 확률로 올린다", () => {
    const one = save(lows(1), { mastery: 100, branch: branch("search", "salvage") });
    expect(dismantleSkillSecrets(one, ["v0"], 0, () => 0.29)).toMatchObject({ fragmentsGained: 2, salvageBonus: 1 });
    expect(dismantleSkillSecrets(one, ["v0"], 0, () => 0.3)).toMatchObject({ fragmentsGained: 1, salvageBonus: 0 });
  });

  it("회수를 찍지 않은 무리의 룬은 그대로다", () => {
    const mixed = save([...lows(10), item("iron", { kindId: "gyeolsa", grade: "mid", value: 45 })], {
      mastery: 100,
      branch: branch("search", "salvage"),
    });
    // 독 무리 하급 10개만 30%를 더 받는다(10 + 3). 철갑 무리 중급은 5 그대로다.
    expect(dismantleSkillSecrets(mixed, mixed.items.map((entry) => entry.iid), 0, never)).toMatchObject({ fragmentsGained: 18, salvageBonus: 3 });
    const plain = save(lows(10), { mastery: 100, branch: branch("search") });
    expect(dismantleSkillSecrets(plain, plain.items.map((entry) => entry.iid), 0, never)).toMatchObject({ fragmentsGained: 10, salvageBonus: 0 });
  });

  it("합성 결과는 표적 지정을 찍은 무리에서 표적 규칙을 쓴다", () => {
    const targets = { [VENOM]: "v2c_myriadvenom_mutation" };
    const draws = [0.19, 0, 0];
    const targeted = save(lows(3), { mastery: 100, branch: branch("search", "target"), targets });
    const hit = mergeSkillSecrets(targeted, ["v0", "v1", "v2"], sequence(draws), "new", NOW, 0);
    expect(hit).toMatchObject({ ok: true, success: true, item: { kindId: "baldok", grade: "mid" } });
    // 표적 지정 칸이 없으면 저장에 표적이 남아 있어도 무리 전체에서 고른다.
    const stale = save(lows(3), { mastery: 100, branch: branch("search"), targets });
    expect(mergeSkillSecrets(stale, ["v0", "v1", "v2"], sequence(draws), "new", NOW, 0)).toMatchObject({ item: { kindId: "samchim" } });
  });

  it("회수와 표적은 지정한 탐사망 프리셋의 가지를 따른다", () => {
    const targets = { [VENOM]: "v2c_myriadvenom_mutation" };
    const presets = { mastery: 100, targets, branchPresets: [branch("search", "salvage", "target"), branch("search")] };
    const tenLows = save(lows(10), presets);
    const ids = tenLows.items.map((entry) => entry.iid);
    expect(dismantleSkillSecrets(tenLows, ids, 0, never)).toMatchObject({ fragmentsGained: 13, salvageBonus: 3 });
    expect(dismantleSkillSecrets(tenLows, ids, 1, never)).toMatchObject({ fragmentsGained: 10, salvageBonus: 0 });
    const draws = [0.19, 0, 0];
    const three = save(lows(3), presets);
    expect(mergeSkillSecrets(three, ["v0", "v1", "v2"], sequence(draws), "new", NOW, 0)).toMatchObject({ item: { kindId: "baldok" } });
    expect(mergeSkillSecrets(three, ["v0", "v1", "v2"], sequence(draws), "new", NOW, 1)).toMatchObject({ item: { kindId: "samchim" } });
  });

  it("합성·제작·분해로는 숙련이 오르지 않고, 얻은 종류에는 든다", () => {
    const base = save(lows(3), { mastery: 7, fragments: 99_999, branch: branch("search", "salvage") });
    const merged = mergeSkillSecrets(base, ["v0", "v1", "v2"], sequence([0, 0.99, 0]), "m", NOW, 0);
    const crafted = craftSkillSecret(base, "myeongui", "apex", () => 0, "c", NOW);
    const dismantled = dismantleSkillSecrets(base, ["v0"], 0, () => 0);
    if (!merged.ok || !crafted.ok || !dismantled.ok) throw new Error("실패");
    expect([merged.save.mastery, crafted.save.mastery, dismantled.save.mastery]).toEqual([7, 7, 7]);
    expect(merged.save.discovered).toContain(merged.item!.kindId);
    expect(merged.item!.kindId).not.toBe("samchim");
    expect(crafted.save.discovered).toEqual(["samchim", "myeongui"]);
    // 분해해도 얻은 종류는 남는다.
    const gone = dismantleSkillSecrets(crafted.save, ["c"], 0, () => 0.99);
    expect(gone.ok && gone.save.discovered).toEqual(["samchim", "myeongui"]);
  });
});
