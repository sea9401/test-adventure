import { describe, expect, it } from "vitest";
import type { V2EquipInstance } from "./v2Equipment";
import {
  COMBAT_LOADOUT_PRESET_SLOTS,
  COMBAT_LOADOUT_PRESET_STORED_SLOTS,
  combatLoadoutPresetMatches,
  combatLoadoutPresetSlotLimit,
  eligiblePresetEquipment,
  eligiblePresetSkills,
  moveCombatLoadoutPreset,
  parseCombatLoadoutPresets,
  type CombatLoadoutPreset,
} from "./combatLoadoutPresets";

const STRIKE = "v2c_warrior_strike";

const preset: CombatLoadoutPreset = {
  name: "사냥",
  savedAt: "2026-08-12T00:00:00.000Z",
  skills: [STRIKE],
  pattern: {
    blocks: [
      {
        condition: { kind: "always" },
        action: { kind: "skill", skillId: STRIKE },
      },
    ],
  },
  equipment: { weapon: "w-1" },
};

describe("통합 전투 프리셋 파싱", () => {
  it("손상된 값은 비우고 슬롯 위치를 유지하며 저장 칸 수를 넘기지 않는다", () => {
    const parsed = parseCombatLoadoutPresets([
      null,
      {
        name: "  사냥  ",
        savedAt: "2026-08-12T00:00:00.000Z",
        skills: [STRIKE, STRIKE, 7],
        pattern: { blocks: [] },
        equipment: { weapon: "w-1", bogus: "x" },
      },
      "broken",
      null,
      null,
      { name: "sixth", skills: [] },
    ]);

    expect(parsed).toHaveLength(COMBAT_LOADOUT_PRESET_STORED_SLOTS);
    expect(parsed[0]).toBeNull();
    expect(parsed[1]).toMatchObject({
      name: "사냥",
      skills: [STRIKE],
      equipment: { weapon: "w-1" },
    });
    expect(parsed[2]).toBeNull();
    expect(parsed[5]).toMatchObject({ name: "sixth" });
  });

  it("기본 칸은 스킬 프리셋과 같은 열 칸이고 지원권 이용 중에는 스무 칸이다", () => {
    expect(COMBAT_LOADOUT_PRESET_SLOTS).toBe(10);
    expect(combatLoadoutPresetSlotLimit("none")).toBe(10);
    expect(combatLoadoutPresetSlotLimit("standard")).toBe(20);
    expect(combatLoadoutPresetSlotLimit("premium")).toBe(20);
  });

  it("저장값은 지원권 유무와 상관없이 스무 칸을 모두 담는다", () => {
    expect(COMBAT_LOADOUT_PRESET_STORED_SLOTS).toBe(20);
    const raw = Array.from({ length: 25 }, (_, index) => ({
      ...preset,
      name: `칸 ${index + 1}`,
    }));
    const parsed = parseCombatLoadoutPresets(raw);

    expect(parsed).toHaveLength(20);
    expect(parsed[19]?.name).toBe("칸 20");
  });

  it("배열이 아닌 저장값은 빈 칸으로 복구한다", () => {
    expect(parseCombatLoadoutPresets({ bad: true })).toEqual(
      Array.from({ length: COMBAT_LOADOUT_PRESET_STORED_SLOTS }, () => null),
    );
  });

  it("빈 이름은 슬롯 번호 기본 이름으로 바꾸고 이름 길이를 제한한다", () => {
    const parsed = parseCombatLoadoutPresets([
      { ...preset, name: " " },
      { ...preset, name: "가".repeat(40) },
    ]);

    expect(parsed[0]?.name).toBe("프리셋 1");
    expect(parsed[1]?.name).toBe("가".repeat(24));
  });
});

describe("통합 전투 프리셋 적용 판정", () => {
  it("스킬 순서·패턴·여섯 장비 슬롯이 모두 같을 때만 현재 프리셋이다", () => {
    expect(
      combatLoadoutPresetMatches(preset, {
        skills: [STRIKE],
        pattern: preset.pattern,
        equipment: { weapon: "w-1" },
      }),
    ).toBe(true);
    expect(
      combatLoadoutPresetMatches(preset, {
        skills: [STRIKE],
        pattern: null,
        equipment: { weapon: "w-1" },
      }),
    ).toBe(false);
    expect(
      combatLoadoutPresetMatches(preset, {
        skills: [STRIKE],
        pattern: preset.pattern,
        equipment: { weapon: "w-1", ring: "r-1" },
      }),
    ).toBe(false);
  });

  it("현재 배우지 않은 스킬을 적용 목록에서 제외한다", () => {
    expect(eligiblePresetSkills(preset, [])).toEqual({
      skills: [],
      unavailableSkillIds: [STRIKE],
    });
    expect(eligiblePresetSkills(preset, [STRIKE])).toEqual({
      skills: [STRIKE],
      unavailableSkillIds: [],
    });
  });

  it("판매했거나 저장 슬롯과 실제 슬롯이 다른 장비를 적용 목록에서 제외한다", () => {
    const wrongSlot: V2EquipInstance = {
      iid: "w-1",
      id: "v2_chain_mail",
    };
    expect(eligiblePresetEquipment(preset, [wrongSlot])).toEqual({
      equipment: {},
      unavailableEquipmentIids: ["w-1"],
    });
    expect(eligiblePresetEquipment(preset, [])).toEqual({
      equipment: {},
      unavailableEquipmentIids: ["w-1"],
    });

    const weapon: V2EquipInstance = { iid: "w-1", id: "v2_iron_sword" };
    expect(eligiblePresetEquipment(preset, [weapon])).toEqual({
      equipment: { weapon: "w-1" },
      unavailableEquipmentIids: [],
    });
  });
});

describe("전투 프리셋 룬 칸", () => {
  it("룬 칸 3개를 읽고 옛 프리셋에는 필드를 두지 않는다", () => {
    const [withSecrets, legacy] = parseCombatLoadoutPresets([
      { name: "a", skills: [], equipment: {}, skillSecrets: ["s1", null, 5, "extra"] },
      { name: "b", skills: [], equipment: {} },
    ]);
    expect(withSecrets?.skillSecrets).toEqual(["s1", null, null]);
    expect(legacy).not.toHaveProperty("skillSecrets");
  });
});

describe("전투 프리셋 순서 바꾸기", () => {
  const named = (name: string): CombatLoadoutPreset => ({ ...preset, name });
  const names = (slots: ReturnType<typeof parseCombatLoadoutPresets>) =>
    slots.map((slot) => slot?.name ?? null);
  const stored = (entries: Record<number, string>) =>
    parseCombatLoadoutPresets(
      Array.from({ length: COMBAT_LOADOUT_PRESET_STORED_SLOTS }, (_, slot) =>
        entries[slot] ? named(entries[slot]) : null,
      ),
    );

  it("목록에서 바로 위·아래 프리셋과 자리를 바꾼다", () => {
    const slots = stored({ 0: "a", 1: "b", 2: "c" });

    expect(names(moveCombatLoadoutPreset(slots, 2, "up", 10)).slice(0, 3)).toEqual(["a", "c", "b"]);
    expect(names(moveCombatLoadoutPreset(slots, 0, "down", 10)).slice(0, 3)).toEqual(["b", "a", "c"]);
    expect(names(slots).slice(0, 3)).toEqual(["a", "b", "c"]);
  });

  it("사이의 빈 칸은 건너뛰고 앞 칸부터 채운다", () => {
    const moved = moveCombatLoadoutPreset(stored({ 1: "a", 4: "b", 12: "c" }), 12, "up", 20);

    expect(names(moved).slice(0, 5)).toEqual(["a", "c", "b", null, null]);
    expect(moved[12]).toBeNull();
    expect(moved).toHaveLength(COMBAT_LOADOUT_PRESET_STORED_SLOTS);
  });

  it("맨 위에서 위로, 맨 아래에서 아래로, 빈 칸은 그대로 둔다", () => {
    const slots = stored({ 0: "a", 2: "b" });

    expect(moveCombatLoadoutPreset(slots, 0, "up", 10)).toBe(slots);
    expect(moveCombatLoadoutPreset(slots, 2, "down", 10)).toBe(slots);
    expect(moveCombatLoadoutPreset(slots, 1, "up", 10)).toBe(slots);
  });

  it("지원권이 끝나 잠긴 칸은 움직이지도, 자리를 바꾸지도 않는다", () => {
    const slots = stored({ 0: "a", 1: "b", 14: "locked" });

    expect(moveCombatLoadoutPreset(slots, 1, "down", 10)).toBe(slots);
    expect(moveCombatLoadoutPreset(slots, 14, "up", 10)).toBe(slots);
    expect(names(moveCombatLoadoutPreset(slots, 1, "up", 10))[14]).toBe("locked");
  });
});
