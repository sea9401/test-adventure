import { describe, expect, it } from "vitest";
import {
  parseCombatLoadoutPresets,
  type CombatLoadoutPreset,
} from "./combatLoadoutPresets";
import {
  brokenCombatPresetLinks,
  linkCombatPreset,
  overwriteCombatPresetContent,
  syncCombatPresetLinks,
} from "./combatPresetLinks";
import { V2_SKILLS, isLifestyleSkill, type V2SkillId } from "./v2Skills";
import type { V2CombatPattern } from "@/adventure/v2/combat/combatPattern";

const STRIKE = "v2c_warrior_strike" as V2SkillId;
const MIGHT = "v2c_warrior_might" as V2SkillId;
const pattern = (pct: number): V2CombatPattern => ({
  blocks: [
    {
      condition: { kind: "self_hp", op: "below", pct },
      action: { kind: "role", role: "heal" },
    },
  ],
});
const library = {
  loadoutPresets: [
    { name: "사냥", skills: [STRIKE, MIGHT] },
    { name: "보스", skills: [MIGHT] },
  ],
  presets: [{ name: "보스 패턴", pattern: pattern(50) }],
};
const direct: CombatLoadoutPreset = {
  name: "세팅",
  savedAt: "2026-12-16T00:00:00.000Z",
  skills: [STRIKE],
  pattern: pattern(10),
  equipment: { weapon: "w1" },
  skillSecrets: ["r1", null, null],
};

describe("전투 프리셋 연결", () => {
  it("고른 프리셋의 내용으로 바꾸고 이름을 기억하며 장비·룬·저장 시각은 그대로 둔다", () => {
    expect(
      linkCombatPreset(direct, { skills: "사냥", pattern: "보스 패턴" }, library),
    ).toEqual({
      ...direct,
      skills: [STRIKE, MIGHT],
      pattern: pattern(50),
      links: { skills: "사냥", pattern: "보스 패턴" },
    });
  });

  it("스킬만 연결하면 패턴은 직접 저장한 내용을 유지한다", () => {
    const linked = linkCombatPreset(direct, { skills: "보스", pattern: null }, library);
    expect(linked).toMatchObject({ skills: [MIGHT], pattern: pattern(10), links: { skills: "보스" } });
    expect(linked?.links).not.toHaveProperty("pattern");
  });

  it("연결을 풀면 마지막 내용을 직접 저장한 것으로 남긴다", () => {
    const linked = linkCombatPreset(direct, { skills: "사냥", pattern: null }, library)!;
    const released = linkCombatPreset(linked, { skills: null, pattern: null }, library);
    expect(released).toEqual({ ...direct, skills: [STRIKE, MIGHT] });
    expect(released).not.toHaveProperty("links");
  });

  it("없는 프리셋은 연결하지 않는다", () => {
    expect(linkCombatPreset(direct, { skills: "없음", pattern: null }, library)).toBeNull();
    expect(linkCombatPreset(direct, { skills: null, pattern: "없음" }, library)).toBeNull();
  });

  it("저장값을 다시 읽어도 연결이 남고 손상된 연결은 버린다", () => {
    const linked = linkCombatPreset(direct, { skills: "사냥", pattern: "보스 패턴" }, library)!;
    expect(parseCombatLoadoutPresets(JSON.parse(JSON.stringify([linked])))[0]).toEqual(linked);
    expect(
      parseCombatLoadoutPresets([{ ...direct, links: { skills: 3, pattern: " " } }])[0],
    ).not.toHaveProperty("links");
  });
});

describe("연결한 프리셋이 바뀔 때", () => {
  const slots = () =>
    parseCombatLoadoutPresets([
      linkCombatPreset({ ...direct, name: "A" }, { skills: "사냥", pattern: "보스 패턴" }, library),
      { ...direct, name: "B", skills: [STRIKE, MIGHT] },
      null,
      linkCombatPreset({ ...direct, name: "C" }, { skills: "사냥", pattern: null }, library),
    ]);

  it("연결한 전투 프리셋만 새 내용으로 바꾼다", () => {
    const result = syncCombatPresetLinks(slots(), {
      ...library,
      loadoutPresets: [{ name: "사냥", skills: [MIGHT, STRIKE] }, library.loadoutPresets[1]],
    });
    expect(result.updated).toEqual(["A", "C"]);
    expect(result.unlinked).toEqual([]);
    expect(result.presets.map((preset) => preset?.skills ?? null).slice(0, 4)).toEqual([
      [MIGHT, STRIKE],
      [STRIKE, MIGHT],
      null,
      [MIGHT, STRIKE],
    ]);
  });

  it("패턴 프리셋을 고쳐도 따라간다", () => {
    const result = syncCombatPresetLinks(slots(), {
      ...library,
      presets: [{ name: "보스 패턴", pattern: pattern(70) }],
    });
    expect(result.updated).toEqual(["A"]);
    expect(result.presets[0]?.pattern).toEqual(pattern(70));
    expect(result.presets[3]?.pattern).toEqual(pattern(10));
  });

  it("지우면 마지막 내용은 남기고 그 연결만 푼다", () => {
    const before = slots();
    const result = syncCombatPresetLinks(before, { presets: library.presets });
    expect(result.updated).toEqual([]);
    expect(result.unlinked).toEqual(["A", "C"]);
    expect(result.presets[0]).toEqual({ ...before[0], links: { pattern: "보스 패턴" } });
    expect(result.presets[3]?.skills).toEqual([STRIKE, MIGHT]);
    expect(result.presets[3]).not.toHaveProperty("links");
  });

  it("바뀐 것이 없으면 받은 목록을 그대로 돌려준다", () => {
    const before = slots();
    expect(syncCombatPresetLinks(before, library).presets).toBe(before);
  });
});

describe("지금 세팅으로 덮어쓸 때의 연결", () => {
  const linked = linkCombatPreset(direct, { skills: "사냥", pattern: "보스 패턴" }, library)!;

  it("지금 스킬·패턴이 연결한 프리셋과 같으면 연결을 유지한다", () => {
    const current = { skills: [STRIKE, MIGHT], pattern: pattern(50) };
    expect(brokenCombatPresetLinks(linked, current)).toEqual({ skills: false, pattern: false });
    expect(overwriteCombatPresetContent(linked, current)).toEqual({
      ...current,
      links: { skills: "사냥", pattern: "보스 패턴" },
    });
  });

  it("다른 쪽만 연결을 풀고 지금 내용을 저장한다", () => {
    const current = { skills: [STRIKE], pattern: pattern(50) };
    expect(brokenCombatPresetLinks(linked, current)).toEqual({ skills: true, pattern: false });
    expect(overwriteCombatPresetContent(linked, current)).toEqual({
      ...current,
      links: { pattern: "보스 패턴" },
    });
  });

  it("저절로 장착된 생활 스킬만 다르면 연결도 프리셋 내용도 그대로 둔다", () => {
    const lifestyle = (Object.keys(V2_SKILLS) as V2SkillId[]).find((id) =>
      isLifestyleSkill(V2_SKILLS[id]),
    )!;
    const current = { skills: [STRIKE, MIGHT, lifestyle], pattern: pattern(50) };
    expect(brokenCombatPresetLinks(linked, current)).toEqual({ skills: false, pattern: false });
    expect(overwriteCombatPresetContent(linked, current).skills).toEqual([STRIKE, MIGHT]);
  });

  it("직접 저장한 칸과 빈 칸은 지금 내용을 그대로 저장한다", () => {
    const current = { skills: [MIGHT], pattern: null };
    expect(brokenCombatPresetLinks(direct, current)).toEqual({ skills: false, pattern: false });
    expect(overwriteCombatPresetContent(direct, current)).toEqual(current);
    expect(overwriteCombatPresetContent(null, current)).toEqual(current);
  });
});
