import { describe, expect, it } from "vitest";
import {
  addSkillSecretItems,
  isSkillSecretEquipped,
  parseSkillSecretSave,
  skillSecretCapReached,
  type SkillSecretItem,
} from "./skillSecretSave";

function item(iid: string, overrides: Partial<SkillSecretItem> = {}): SkillSecretItem {
  return {
    iid,
    kindId: "samchim",
    grade: "low",
    value: 27,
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
        item("a", { value: 26 }),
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
    expect(save.items[0].value).toBe(27);
    expect(save.items[1].value).toBe(30);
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
      items: [item("h", { kindId: "hyeolhyang", grade: "high", value: 0.84 })],
    });
    expect(save.items[0].value).toBe(0.8);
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
