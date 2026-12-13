import { describe, expect, it, vi } from "vitest";
import { HP_PER_VIT } from "@/lib/server/v2CombatCoefficients";
import {
  EMBLEM_FUSION_CHANCE, EMBLEM_GROWTH_MAX, EMBLEM_KINDS, emblemChanceLabel, emblemMixedFusionChance, mutateEmblems, parseEmblemState, rollEmblemBox, rollEmblemDrop, rollEmblemDrops, rollEmblemGrowth,
  type Emblem, type EmblemState,
} from "./emblems";

const item = (iid: string, kind: Emblem["kind"] = "hp", grade: Emblem["grade"] = 1): Emblem => ({ iid, kind, grade });
const state = (owned: Emblem[], slots: (string | null)[] = []): EmblemState =>
  parseEmblemState({ owned, slots, revision: 0 });

describe("emblem equipment and fusion", () => {
  it("allows duplicate kinds but only one slot per owned instance", () => {
    let s = state([item("a"), item("b")]);
    s = mutateEmblems(s, { action: "equip", iid: "a", slot: 0, expectedRevision: 0 }).state;
    s = mutateEmblems(s, { action: "equip", iid: "b", slot: 1, expectedRevision: 1 }).state;
    expect(s.slots).toEqual(["a", "b", null, null]);
    s = mutateEmblems(s, { action: "equip", iid: "a", slot: 2, expectedRevision: 2 }).state;
    expect(s.slots).toEqual([null, "b", "a", null]);
    expect(() => mutateEmblems(s, { action: "equip", iid: "missing", slot: 0, expectedRevision: 3 })).toThrow("not_owned");
    expect(() => mutateEmblems(s, { action: "equip", iid: "a", slot: 4, expectedRevision: 3 })).toThrow("invalid_slot");
  });
  it("a failed fusion consumes only the material and keeps the target equipped", () => {
    const before = state([item("target", "hp", 4), item("material", "hp", 4)], ["target"]);
    const result = mutateEmblems(before, { action: "fuse", iid: "target", materialIid: "material", expectedRevision: 0 }, () => 0.02);
    expect(result.success).toBe(false);
    expect(result.state.owned).toEqual([item("target", "hp", 4)]);
    expect(result.state.slots).toEqual(["target", null, null, null]);
    expect(before.owned).toHaveLength(2);
  });
  it("successful fusion upgrades the target and rejects replayed requests", () => {
    const before = state([item("a"), item("b")], ["a"]);
    const request = { action: "fuse", iid: "a", materialIid: "b", expectedRevision: 0 } as const;
    const result = mutateEmblems(before, request, () => 0.349);
    expect(result.success).toBe(true);
    expect(result.state.owned).toEqual([item("a", "hp", 2)]);
    expect(() => mutateEmblems(result.state, request)).toThrow("stale_state");
  });
  it.each([
    [item("a"), item("b", "mp"), [], "invalid_material"],
    [item("a"), item("b", "hp", 2), [], "invalid_material"],
    [item("a"), item("b"), ["b"], "material_equipped"],
    [item("a", "hp", 5), item("b", "hp", 5), [], "max_grade"],
  ] as const)("rejects invalid fusion without consuming or rolling", (a, b, slots, error) => {
    const before = state([a, b], [...slots]);
    const rng = vi.fn();
    expect(() => mutateEmblems(before, { action: "fuse", iid: "a", materialIid: "b", expectedRevision: 0 }, rng)).toThrow(error);
    expect(rng).not.toHaveBeenCalled();
    expect(before.owned).toEqual([a, b]);
  });
  it("rejects using the target as its own material and missing revision", () => {
    const s = state([item("a")]);
    expect(() => mutateEmblems(s, { action: "fuse", iid: "a", materialIid: "a", expectedRevision: 0 })).toThrow("invalid_material");
    expect(() => mutateEmblems(s, { action: "unequip", slot: 0 })).toThrow("stale_state");
  });
  it("normalizes old or malformed state without duplicating items or slots", () => {
    expect(parseEmblemState(null)).toEqual({ owned: [], slots: [null, null, null, null], revision: 0 });
    const s = parseEmblemState({ owned: [item("a"), item("a"), { iid: "b", kind: "hp", grade: 9 }], slots: ["a", "a", "unknown", null, "a"] });
    expect(s.owned).toEqual([item("a")]);
    expect(s.slots).toEqual(["a", null, null, null]);
  });
});

describe("서로 다른 종류의 문장 합성", () => {
  const mixed = { action: "fuse_mixed", iid: "a", materialIid: "b", expectedRevision: 0 } as const;

  it("성공률은 모든 등급에서 같은 종류 합성의 절반이다", () => {
    for (const grade of [1, 2, 3, 4, 5] as const) {
      expect(emblemMixedFusionChance(grade)).toBeCloseTo(EMBLEM_FUSION_CHANCE[grade] / 2, 10);
    }
    expect(emblemMixedFusionChance(1)).toBeCloseTo(0.175, 10);
  });

  it("성공률은 소수 첫째 자리까지 적는다", () => {
    expect([1, 2, 3, 4].map((grade) => emblemChanceLabel(emblemMixedFusionChance(grade as 1 | 2 | 3 | 4)))).toEqual(["17.5%", "10%", "4%", "1%"]);
    expect(emblemChanceLabel(EMBLEM_FUSION_CHANCE[1])).toBe("35%");
  });

  it("실패하면 재료 둘을 없애고 같은 등급의 무작위 종류 문장 하나를 준다", () => {
    const before = state([item("a", "hp", 3), item("b", "spi", 3), item("c", "dex", 3)], ["c"]);
    const rng = vi.fn().mockReturnValueOnce(0.04).mockReturnValueOnce(2 / 8);
    const result = mutateEmblems(before, mixed, rng, () => "new");
    expect(result.success).toBe(false);
    expect(result.result).toEqual(item("new", "str", 3));
    expect(result.state.owned).toEqual([item("c", "dex", 3), item("new", "str", 3)]);
    expect(result.state.slots).toEqual(["c", null, null, null]);
    expect(result.state.revision).toBe(1);
    expect(before.owned).toHaveLength(3);
  });

  it("성공하면 한 등급 위의 무작위 종류 문장 하나를 준다", () => {
    const before = state([item("a", "hp", 3), item("b", "spi", 3)]);
    const rng = vi.fn().mockReturnValueOnce(0.0399).mockReturnValueOnce(0.999);
    const result = mutateEmblems(before, mixed, rng, () => "new");
    expect(result.success).toBe(true);
    expect(result.result).toEqual(item("new", "luk", 4));
    expect(result.state.owned).toEqual([item("new", "luk", 4)]);
  });

  it("결과 종류는 재료 종류를 포함한 8종에서 같은 확률로 정해진다", () => {
    const kinds = EMBLEM_KINDS.map((_, index) => {
      const rng = vi.fn().mockReturnValueOnce(0.999).mockReturnValueOnce(index / 8);
      return mutateEmblems(state([item("a", "hp", 1), item("b", "mp", 1)]), mixed, rng, () => "new").result?.kind;
    });
    expect(kinds).toEqual([...EMBLEM_KINDS]);
  });

  it.each([
    [item("a", "hp", 2), item("b", "hp", 2), [], "invalid_material"],
    [item("a", "hp", 2), item("b", "mp", 3), [], "invalid_material"],
    [item("a", "hp", 2), item("b", "mp", 2), ["a"], "material_equipped"],
    [item("a", "hp", 2), item("b", "mp", 2), ["b"], "material_equipped"],
    [item("a", "hp", 5), item("b", "mp", 5), [], "max_grade"],
    [item("a", "hp", 2), item("other", "mp", 2), [], "invalid_material"],
    [item("other", "hp", 2), item("b", "mp", 2), [], "not_owned"],
  ] as const)("조건에 맞지 않으면 굴리지도 소모하지도 않는다 (%#)", (a, b, slots, error) => {
    const before = state([a, b], [...slots]);
    const rng = vi.fn();
    const nextIid = vi.fn(() => "new");
    expect(() => mutateEmblems(before, mixed, rng, nextIid)).toThrow(error);
    expect(rng).not.toHaveBeenCalled();
    expect(nextIid).not.toHaveBeenCalled();
    expect(before.owned).toEqual([a, b]);
  });
});

describe("emblem level growth", () => {
  it("HP 문장은 모든 등급에서 같은 등급 활력 문장의 환산 HP보다 많이 성장한다", () => {
    expect(EMBLEM_GROWTH_MAX.hp).toEqual([0, 5, 11, 20, 32, 53]);
    for (const grade of [1, 2, 3, 4, 5] as const) {
      expect(EMBLEM_GROWTH_MAX.hp[grade]).toBeGreaterThan(EMBLEM_GROWTH_MAX.stat[grade] * HP_PER_VIT);
    }
  });

  it("rolls independently per equipped instance and actual level, including zero", () => {
    const s = state([item("a", "hp", 5), item("b", "hp", 5), item("c", "mp", 5), item("d", "str", 5)], ["a", "b", "c", "d"]);
    const rng = vi.fn().mockReturnValueOnce(0).mockReturnValueOnce(0.999).mockReturnValueOnce(0.999).mockReturnValueOnce(0.999).mockReturnValue(0);
    expect(rollEmblemGrowth(s, 2, rng)).toEqual({ hp: 53, mp: 18, str: 9, dex: 0, vit: 0, int: 0, spi: 0, luk: 0 });
    expect(rng).toHaveBeenCalledTimes(8);
  });
  it("never rolls for past levels, unequipped inventory, or no actual level-up", () => {
    const s = state([item("a", "hp", 5)], ["a"]);
    const rng = vi.fn(() => 0.999);
    expect(rollEmblemGrowth(s, 0, rng).hp).toBe(0);
    const unequipped = mutateEmblems(s, { action: "unequip", slot: 0, expectedRevision: 0 }).state;
    expect(rollEmblemGrowth(unequipped, 3, rng).hp).toBe(0);
    expect(rng).not.toHaveBeenCalled();
  });
});

describe("emblem rewards", () => {
  it.each([["early_trash", 0.05], ["late_trash", 0.05], ["elite", 0.15], ["guardian", 0.15]] as const)("rolls %s rewards only below its threshold", (kind, threshold) => {
    expect(rollEmblemDrop(kind, "drop", () => threshold)).toBeNull();
    const rng = vi.fn().mockReturnValueOnce(threshold - 0.001).mockReturnValue(0);
    expect(rollEmblemDrop(kind, "drop", rng)).toEqual(item("drop"));
  });
  it.each([[0, 1], [0.88999, 1], [0.89, 2], [0.98999, 2], [0.99, 3], [0.99999, 3]] as const)("guarantees a boss drop and uses grade boundary %s", (roll, grade) => {
    const rng = vi.fn().mockReturnValueOnce(roll).mockReturnValueOnce(0.999);
    expect(rollEmblemDrop("final_boss", "boss", rng)).toEqual(item("boss", "luk", grade));
  });
});

describe("hard emblem rewards", () => {
  it.each([["early_trash", 0.10], ["late_trash", 0.10], ["elite", 0.30], ["guardian", 0.30]] as const)("rolls hard %s rewards only below its threshold", (kind, threshold) => {
    expect(rollEmblemDrop(kind, "drop", () => threshold, "hard")).toBeNull();
    const rng = vi.fn().mockReturnValueOnce(threshold - 0.001).mockReturnValue(0);
    expect(rollEmblemDrop(kind, "drop", rng, "hard")).toEqual(item("drop"));
  });
  it.each([[0, 1], [0.69999, 1], [0.7, 2], [0.94999, 2], [0.95, 3], [0.99999, 3]] as const)("uses hard grade boundary %s", (roll, grade) => {
    const rng = vi.fn().mockReturnValueOnce(roll).mockReturnValueOnce(0.999);
    expect(rollEmblemDrop("final_boss", "boss", rng, "hard")).toEqual(item("boss", "luk", grade));
  });
  it("guarantees one boss emblem on normal and two on hard", () => {
    let n = 0;
    const nextIid = () => `e${n++}`;
    expect(rollEmblemDrops("final_boss", "normal", nextIid, () => 0.5)).toHaveLength(1);
    expect(rollEmblemDrops("final_boss", "hard", nextIid, () => 0.5).map((emblem) => emblem.iid)).toEqual(["e1", "e2"]);
    expect(rollEmblemDrops("elite", "hard", nextIid, () => 0)).toHaveLength(1);
    expect(rollEmblemDrops("elite", "hard", nextIid, () => 0.5)).toEqual([]);
  });
});

describe("emblem box", () => {
  it.each([[0, 1], [0.88999, 1], [0.89, 2], [0.98999, 2], [0.99, 3], [0.99999, 3]] as const)("uses the normal sanctuary grade boundary %s", (roll, grade) => {
    const rng = vi.fn().mockReturnValueOnce(roll).mockReturnValueOnce(0.999);
    expect(rollEmblemBox("box", rng)).toEqual(item("box", "luk", grade));
  });
  it("draws every kind with equal chance and never skips the draw", () => {
    const kinds = Array.from({ length: 8 }, (_, index) => {
      const rng = vi.fn().mockReturnValueOnce(0).mockReturnValueOnce(index / 8);
      return rollEmblemBox(`box-${index}`, rng).kind;
    });
    expect(kinds).toEqual(["hp", "mp", "str", "dex", "vit", "int", "spi", "luk"]);
  });
});
