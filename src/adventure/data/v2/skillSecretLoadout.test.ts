import { describe, expect, it } from "vitest";
import { parseSkillSecretSave, type SkillSecretItem } from "./skillSecretSave";
import {
  activeSkillSecretEffects,
  applyPresetSkillSecrets,
  equipSkillSecret,
  markSkillSecretsSeen,
  setSkillSecretLocked,
  skillSecretSlotStatus,
  unequipSkillSecret,
} from "./skillSecretLoadout";

function item(iid: string, overrides: Partial<SkillSecretItem> = {}): SkillSecretItem {
  return {
    iid,
    kindId: "samchim",
    grade: "low",
    value: 27,
    bound: false,
    locked: false,
    obtainedAt: "2026-12-10T00:00:00.000Z",
    seen: false,
    ...overrides,
  };
}

const base = parseSkillSecretSave({
  items: [
    item("poison1"),
    item("poison2", { value: 30 }),
    item("feast", { kindId: "tamsik", value: 71 }),
    item("insight", { kindId: "ganpa", value: 3 }),
  ],
});

describe("비결 칸", () => {
  it("처음 끼면 묶이고, 다시 끼면 새로 묶이지 않는다", () => {
    const first = equipSkillSecret(base, 0, "poison1");
    expect(first).toMatchObject({ ok: true, newlyBound: true });
    if (!first.ok) return;
    expect(first.save.slots).toEqual(["poison1", null, null]);
    expect(first.save.items.find((entry) => entry.iid === "poison1")?.bound).toBe(true);
    const again = equipSkillSecret(unequipSkillSecret(first.save, 0), 1, "poison1");
    expect(again).toMatchObject({ ok: true, newlyBound: false });
  });

  it("같은 스킬 비결은 다른 칸에 낄 수 없고 같은 칸에서는 바꿀 수 있다", () => {
    const first = equipSkillSecret(base, 0, "poison1");
    if (!first.ok) throw new Error("equip failed");
    expect(equipSkillSecret(first.save, 1, "poison2")).toEqual({ ok: false, error: "same_target" });
    expect(equipSkillSecret(first.save, 0, "poison2")).toMatchObject({ ok: true });
  });

  it("이미 낀 비결을 다른 칸으로 옮긴다", () => {
    const first = equipSkillSecret(base, 0, "poison1");
    if (!first.ok) throw new Error("equip failed");
    const moved = equipSkillSecret(first.save, 2, "poison1");
    expect(moved.ok && moved.save.slots).toEqual([null, null, "poison1"]);
  });

  it("없는 비결과 잘못된 칸은 거부한다", () => {
    expect(equipSkillSecret(base, 0, "zz")).toEqual({ ok: false, error: "not_found" });
    expect(equipSkillSecret(base, 3 as never, "poison1")).toEqual({ ok: false, error: "slot" });
  });

  it("대상 스킬을 장착하지 않으면 효과가 없고 안내를 보인다", () => {
    const equipped = equipSkillSecret(base, 0, "poison1");
    if (!equipped.ok) throw new Error("equip failed");
    const withInsight = equipSkillSecret(equipped.save, 1, "insight");
    if (!withInsight.ok) throw new Error("equip failed");
    expect(activeSkillSecretEffects(withInsight.save, ["v2c_rogue_poison"])).toEqual([
      { kindId: "samchim", value: 27, skillId: "v2c_rogue_poison" },
    ]);
    expect(activeSkillSecretEffects(withInsight.save, [])).toEqual([]);
    expect(skillSecretSlotStatus(withInsight.save, [])).toEqual([
      { iid: "poison1", active: false, inactiveReason: "독침을 장착해야 효과가 있습니다" },
      { iid: "insight", active: false, inactiveReason: "갑주 간파 계열을 장착해야 효과가 있습니다" },
      { iid: null, active: false, inactiveReason: null },
    ]);
    expect(skillSecretSlotStatus(withInsight.save, ["v2c_rogue_poison"])[0]).toEqual({
      iid: "poison1",
      active: true,
      inactiveReason: null,
    });
  });

  it("받침 없는 스킬 이름에는 '를'을, 계열에는 '을'을 붙인다", () => {
    const save = parseSkillSecretSave({
      items: [item("dance", { kindId: "yeongnin", value: 30 }), item("omen", { kindId: "heungeum", value: 1 })],
    });
    const first = equipSkillSecret(save, 0, "dance");
    if (!first.ok) throw new Error("equip failed");
    const second = equipSkillSecret(first.save, 1, "omen");
    if (!second.ok) throw new Error("equip failed");
    const status = skillSecretSlotStatus(second.save, []);
    expect(status[0].inactiveReason).toBe("천룡난무를 장착해야 효과가 있습니다");
    expect(status[1].inactiveReason).toBe("흉조 계열을 장착해야 효과가 있습니다");
  });

  it("프리셋은 없는 비결과 스킬이 겹치는 칸만 비운다", () => {
    const applied = applyPresetSkillSecrets(base, ["gone", "poison1", "poison2"]);
    expect(applied.slots).toEqual([null, "poison1", null]);
    expect(applied.items.find((entry) => entry.iid === "poison1")?.bound).toBe(true);
    expect(applied.items.find((entry) => entry.iid === "poison2")?.bound).toBe(false);
  });

  it("잠금과 읽음 표시를 바꾼다", () => {
    expect(setSkillSecretLocked(base, "poison1", true)?.items[0].locked).toBe(true);
    expect(setSkillSecretLocked(base, "zz", true)).toBeNull();
    const seen = markSkillSecretsSeen(base, ["poison1", "feast"]);
    expect(seen.items.filter((entry) => entry.seen).map((entry) => entry.iid)).toEqual(["poison1", "feast"]);
  });
});
