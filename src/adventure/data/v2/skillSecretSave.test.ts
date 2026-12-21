import { describe, expect, it } from "vitest";
import { SKILL_SECRET_LEGACY_RANGES } from "./skillSecretLegacyRanges";
import { skillSecretKind } from "./skillSecrets";
import {
  addSkillSecretItems,
  isSkillSecretEquipped,
  parseSkillSecretSave,
  storedSkillSecretValue,
  skillSecretCapReached,
  type SkillSecretItem,
} from "./skillSecretSave";

function item(iid: string, overrides: Partial<SkillSecretItem> = {}): SkillSecretItem {
  return {
    iid,
    kindId: "samchim",
    grade: "low",
    value: 33,
    bound: false,
    locked: false,
    obtainedAt: "2026-12-10T00:00:00.000Z",
    seen: true,
    ...overrides,
  };
}

describe("룬 저장 형식", () => {
  it("비어 있으면 빈 저장을 만든다", () => {
    expect(parseSkillSecretSave(undefined)).toEqual({
      items: [],
      fragments: 0,
      slots: [null, null, null],
      mastery: 0,
      branchPresets: [[], [], [], [], []],
      targets: {},
      discovered: [],
    });
  });

  it("모르는 종류·등급과 중복 iid를 버리고 범위 밖 수치를 자른다", () => {
    const save = parseSkillSecretSave({
      items: [
        item("a"),
        item("a", { value: 32 }),
        { ...item("b"), kindId: "nope" },
        { ...item("c"), grade: "legend" },
        item("d", { value: 999 }),
        item("e", { grade: "apex", value: 1 }),
        "junk",
      ],
      fragments: -5,
      slots: ["a", null, "zzz"],
    });
    expect(save.items.map((entry) => entry.iid)).toEqual(["a", "d", "e"]);
    expect(save.items[0].value).toBe(33);
    expect(save.items[1].value).toBe(35);
    expect(save.items[2].value).toBe(90);
    expect(save.fragments).toBe(0);
    expect(save.slots).toEqual(["a", null, null]);
  });

  it("조각 수가 숫자가 아니면 0이고 소수는 버린다", () => {
    expect(parseSkillSecretSave({ fragments: "x" }).fragments).toBe(0);
    expect(parseSkillSecretSave({ fragments: 12.7 }).fragments).toBe(12);
  });

  it("혈향 수치는 소수 첫째 자리로 맞춘다", () => {
    const save = parseSkillSecretSave({
      items: [item("h", { kindId: "hyeolhyang", grade: "high", value: 1.24 })],
    });
    expect(save.items[0].value).toBe(1.2);
  });

  it("같은 iid를 두 칸에 두면 뒤 칸을 비운다", () => {
    const save = parseSkillSecretSave({ items: [item("a")], slots: ["a", "a", null] });
    expect(save.slots).toEqual(["a", null, null]);
    expect(isSkillSecretEquipped(save, "a")).toBe(true);
  });

  it("드롭은 한도를 넘어도 받는다", () => {
    const full = parseSkillSecretSave({
      items: Array.from({ length: 500 }, (_, index) => item(`i${index}`)),
    });
    expect(full.items).toHaveLength(500);
    expect(skillSecretCapReached(full)).toBe(true);
    const next = addSkillSecretItems(full, [item("new")]);
    expect(next.items).toHaveLength(501);
    expect(skillSecretCapReached(next)).toBe(true);
    expect(full.items).toHaveLength(500);
  });

  it("499개면 한도 전이다", () => {
    const save = parseSkillSecretSave({
      items: Array.from({ length: 499 }, (_, index) => item(`i${index}`)),
    });
    expect(skillSecretCapReached(save)).toBe(false);
  });
});

describe("등급 범위를 올리기 전에 얻은 룬(2026-12-22)", () => {
  const stored = (kindId: string, grade: SkillSecretItem["grade"], value: number) =>
    storedSkillSecretValue(skillSecretKind(kindId)!, grade, value);

  it("옛 범위의 수치를 새 범위의 같은 자리로 옮긴다", () => {
    // 용력 하급: 12~13 → 14.5~15.5
    expect(stored("yongnyeok", "low", 12)).toBe(14.5);
    expect(stored("yongnyeok", "low", 12.7)).toBe(15.2);
    expect(stored("yongnyeok", "low", 13)).toBe(15.5);
  });

  it("이미 새 범위 안인 수치는 다시 옮기지 않는다", () => {
    expect(stored("yongnyeok", "low", 15.2)).toBe(15.2);
    expect(stored("yongnyeok", "low", stored("yongnyeok", "low", 12.7))).toBe(15.2);
  });

  it("옛 범위가 한 값뿐이던 등급은 새 범위의 가운데로 옮긴다", () => {
    const josik = skillSecretKind("josik")!;
    expect(SKILL_SECRET_LEGACY_RANGES.josik?.low).toEqual([2, 2]);
    const [min, max] = josik.ranges.low;
    expect(stored("josik", "low", 2)).toBe(Math.round((min + max) / 2));
  });

  it("범위가 그대로인 등급과 극의는 자르기만 한다", () => {
    expect(SKILL_SECRET_LEGACY_RANGES.yongnyeok?.apex).toBeUndefined();
    expect(stored("yongnyeok", "apex", 21)).toBe(21);
    expect(stored("yongnyeok", "apex", 1)).toBe(20.6);
    expect(SKILL_SECRET_LEGACY_RANGES.jaerim?.low).toBeUndefined();
    expect(stored("jaerim", "low", 33)).toBe(33);
  });

  it("저장을 읽을 때 옮긴다", () => {
    const save = parseSkillSecretSave({ items: [item("y", { kindId: "yongnyeok", grade: "low", value: 12.7 })] });
    expect(save.items[0].value).toBe(15.2);
  });

  it("옛 범위는 새 범위보다 아래에 있어 저장된 수치만으로 가릴 수 있다", () => {
    const entries = Object.entries(SKILL_SECRET_LEGACY_RANGES);
    expect(entries.length).toBeGreaterThan(200);
    for (const [kindId, grades] of entries) {
      const kind = skillSecretKind(kindId);
      expect(kind, kindId).toBeDefined();
      for (const [grade, range] of Object.entries(grades)) {
        const [oldMin, oldMax] = range;
        const [newMin, newMax] = kind!.ranges[grade as "low" | "mid" | "high"];
        expect(oldMin, `${kindId} ${grade}`).toBeLessThanOrEqual(oldMax);
        expect(oldMax, `${kindId} ${grade}`).toBeLessThan(newMin);
        expect(stored(kindId, grade as "low", oldMin), `${kindId} ${grade}`).toBeGreaterThanOrEqual(newMin);
        expect(stored(kindId, grade as "low", oldMax), `${kindId} ${grade}`).toBe(oldMin === oldMax ? stored(kindId, grade as "low", oldMin) : newMax);
      }
    }
  });
});
