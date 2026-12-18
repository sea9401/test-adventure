import { describe, expect, it } from "vitest";
import { activePresetName, activePresetStatus } from "./activePreset";

const combatPreset = (name: string, skills: string[], equipment = { weapon: "w1" }) => ({
  name,
  savedAt: "2026-12-12T05:24:58.866Z",
  skills,
  pattern: null,
  equipment,
});

const skills = (equipped: string[], loadoutPresets?: { name: string; skills: string[] }[]) => ({
  equipped,
  pattern: null,
  ...(loadoutPresets ? { loadoutPresets } : {}),
});

const equipment = (equipped: Record<string, string>) => equipped;

describe("지금 쓰는 프리셋 이름", () => {
  it("스킬·패턴·장비가 모두 같은 전투 프리셋의 이름을 돌려준다", () => {
    expect(
      activePresetName({
        combatPresetsRaw: [
          combatPreset("독왕 양면", ["a", "b"]),
          combatPreset("토벌전", ["c", "d"]),
        ],
        skills: skills(["c", "d"]),
        equipment: equipment({ weapon: "w1" }),
      }),
    ).toBe("토벌전");
  });

  it("장비가 다르면 그 전투 프리셋은 쓰는 중이 아니다", () => {
    expect(
      activePresetName({
        combatPresetsRaw: [combatPreset("토벌전", ["c", "d"])],
        skills: skills(["c", "d"]),
        equipment: equipment({ weapon: "w2" }),
      }),
    ).toBeNull();
  });

  it("전투 프리셋이 맞지 않으면 스킬 프리셋 이름을 쓴다(메인 화면이 쓰던 기준)", () => {
    expect(
      activePresetName({
        combatPresetsRaw: [combatPreset("토벌전", ["c", "d"])],
        skills: skills(["a", "b"], [{ name: "포션 절감", skills: ["a", "b"] }]),
        equipment: equipment({ weapon: "w1" }),
      }),
    ).toBe("포션 절감");
  });

  it("전투 프리셋과 스킬 프리셋이 둘 다 맞으면 전투 프리셋을 먼저 쓴다", () => {
    expect(
      activePresetName({
        combatPresetsRaw: [combatPreset("출혈 사냥", ["a", "b"])],
        skills: skills(["a", "b"], [{ name: "출혈", skills: ["a", "b"] }]),
        equipment: equipment({ weapon: "w1" }),
      }),
    ).toBe("출혈 사냥");
  });

  it("맞는 프리셋이 없거나 저장이 비어 있으면 null", () => {
    expect(
      activePresetName({ combatPresetsRaw: null, skills: skills([]), equipment: {} }),
    ).toBeNull();
    expect(
      activePresetName({
        combatPresetsRaw: [null, combatPreset("토벌전", ["c"])],
        skills: skills([]),
        equipment: equipment({}),
      }),
    ).toBeNull();
  });
});

// 건의 #984: 상단 바는 프리셋을 하나라도 저장한 사람에게만 이름 칸을 띄운다.
describe("상단 바 프리셋 상태", () => {
  it("맞는 프리셋 이름과 저장한 프리셋이 있는지를 함께 돌려준다", () => {
    expect(
      activePresetStatus({
        combatPresetsRaw: [combatPreset("토벌전", ["c", "d"])],
        skills: skills(["c", "d"]),
        equipment: equipment({ weapon: "w1" }),
      }),
    ).toEqual({ name: "토벌전", hasPresets: true });
  });

  it("저장한 프리셋이 있는데 맞는 것이 없으면 이름만 비운다", () => {
    expect(
      activePresetStatus({
        combatPresetsRaw: [null, combatPreset("토벌전", ["c", "d"])],
        skills: skills(["a"]),
        equipment: equipment({ weapon: "w1" }),
      }),
    ).toEqual({ name: null, hasPresets: true });
    expect(
      activePresetStatus({
        combatPresetsRaw: null,
        skills: skills(["a"], [{ name: "포션 절감", skills: ["b"] }]),
        equipment: {},
      }),
    ).toEqual({ name: null, hasPresets: true });
  });

  it("전투 프리셋도 스킬 프리셋도 저장하지 않았으면 hasPresets는 false", () => {
    expect(
      activePresetStatus({ combatPresetsRaw: [null, null], skills: skills(["a"], []), equipment: {} }),
    ).toEqual({ name: null, hasPresets: false });
  });
});
