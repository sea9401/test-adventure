import { describe, it, expect } from "vitest";
import {
  PRESET_SLOTS,
  activeLoadoutPresetName,
  totalPresetSlots,
} from "./v2LoadoutPresets";
import { parseV2SkillsState } from "./v2Skills";

describe("로드아웃 프리셋 슬롯(무료 고정)", () => {
  it("총 슬롯 = PRESET_SLOTS 고정(구매 폐지·인자 없음)", () => {
    expect(totalPresetSlots()).toBe(PRESET_SLOTS);
    expect(PRESET_SLOTS).toBe(10);
  });
});

describe("activeLoadoutPresetName", () => {
  const presets = [
    { name: "사냥", skills: ["strike", "heal"] },
    { name: "회복", skills: ["heal", "strike"] },
  ];

  it("스킬과 우선순위가 정확히 같은 프리셋 이름을 반환", () => {
    expect(activeLoadoutPresetName(presets, ["strike", "heal"])).toBe(
      "사냥",
    );
    expect(activeLoadoutPresetName(presets, ["heal", "strike"])).toBe(
      "회복",
    );
  });

  it("구성이 다르거나 장착 스킬이 없으면 활성 프리셋 없음", () => {
    expect(activeLoadoutPresetName(presets, ["strike"])).toBeNull();
    expect(
      activeLoadoutPresetName([{ name: "빈 프리셋", skills: [] }], []),
    ).toBeNull();
  });
});

describe("parseV2SkillsState — 로드아웃 프리셋", () => {
  it("이름 trim/상한 + 유효 id·중복 제거", () => {
    const parsed = parseV2SkillsState({
      learned: ["v2c_warrior_strike", "v2c_warrior_might"],
      equipped: [],
      loadoutPresets: [
        {
          name: "  탱  ",
          skills: ["v2c_warrior_might", "v2c_warrior_might", "bogus_id"],
        },
        { name: "딜", skills: ["v2c_warrior_strike"] },
      ],
    });
    expect(parsed.loadoutPresets).toHaveLength(2);
    expect(parsed.loadoutPresets![0].name).toBe("탱"); // trim
    expect(parsed.loadoutPresets![0].skills).toEqual(["v2c_warrior_might"]); // 중복·무효 제거
  });

  it("같은 이름은 뒤의 것에 번호를 붙여 구분하고, 다시 읽어도 바뀌지 않는다", () => {
    const longName = "가".repeat(24);
    const parsed = parseV2SkillsState({
      learned: [],
      equipped: [],
      loadoutPresets: ["사냥", "사냥 (2)", "사냥", " 사냥 ", longName, longName].map((name) => ({
        name,
        skills: ["v2c_warrior_strike"],
      })),
    });
    const names = parsed.loadoutPresets!.map((preset) => preset.name);
    expect(names).toEqual([
      "사냥",
      "사냥 (2)",
      "사냥 (3)",
      "사냥 (4)",
      longName,
      `${"가".repeat(20)} (2)`,
    ]);
    expect(parseV2SkillsState(parsed).loadoutPresets!.map((preset) => preset.name)).toEqual(names);
  });

  it("고정 슬롯(10) 초과분은 drop", () => {
    const many = Array.from({ length: PRESET_SLOTS + 3 }, (_, i) => ({
      name: `p${i}`,
      skills: ["v2c_warrior_strike"],
    }));
    const parsed = parseV2SkillsState({
      learned: ["v2c_warrior_strike"],
      equipped: [],
      loadoutPresets: many,
    });
    expect(parsed.loadoutPresets).toHaveLength(PRESET_SLOTS); // 10 상한
  });

  it("옛 loadoutPresetSlotsBought 필드는 무시(inert)·미보존", () => {
    const parsed = parseV2SkillsState({
      learned: [],
      equipped: [],
      loadoutPresetSlotsBought: 3,
    });
    expect(
      (parsed as { loadoutPresetSlotsBought?: number }).loadoutPresetSlotsBought,
    ).toBeUndefined();
  });

  it("미설정/손상은 안전(키 생략)", () => {
    const empty = parseV2SkillsState({ learned: [], equipped: [] });
    expect(empty.loadoutPresets).toBeUndefined();
    const garbage = parseV2SkillsState({
      learned: [],
      equipped: [],
      loadoutPresets: "garbage",
    });
    expect(garbage.loadoutPresets).toBeUndefined();
  });
});
