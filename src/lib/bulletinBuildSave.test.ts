import { describe, expect, it } from "vitest";
import {
  V2_SKILLS,
  isLifestyleSkill,
  parseV2SkillsState,
  type V2SkillId,
} from "@/adventure/data/v2/v2Skills";
import { PRESET_SLOTS } from "@/adventure/data/v2/v2LoadoutPresets";
import { V2_COMBAT_PATTERN_MAX_PRESETS } from "@/adventure/v2/combat/combatPattern";
import type { BulletinBuildShare } from "./bulletinBuildShare";
import {
  addBulletinBuildToPresets,
  bulletinBuildSaveName,
} from "./bulletinBuildSave";

const combatSkills = Object.values(V2_SKILLS).filter(
  (skill) => !isLifestyleSkill(skill),
);
const [attackA, attackB, attackC] = combatSkills.filter((skill) => !skill.passive);

function build(overrides: Partial<BulletinBuildShare> = {}): BulletinBuildShare {
  return {
    v: 1,
    jobName: "종말예언자",
    level: 100,
    skills: [attackA.id, attackB.id, attackC.id],
    pattern: {
      blocks: [
        { condition: { kind: "always" }, action: { kind: "skill", skillId: attackA.id } },
        {
          condition: { kind: "always" },
          action: {
            kind: "alternate",
            firstSkillId: attackB.id,
            secondSkillId: attackC.id,
          },
        },
        { condition: { kind: "always" }, action: { kind: "basic_attack" } },
      ],
    },
    equipment: {},
    ...overrides,
  };
}

function state(raw: Record<string, unknown> = {}) {
  return parseV2SkillsState({
    learned: [attackA.id, attackB.id],
    equipped: [attackA.id],
    ...raw,
  });
}

describe("bulletinBuildSaveName", () => {
  it("글쓴이 이름과 직업 이름을 잇는다", () => {
    expect(bulletinBuildSaveName("노스페라투", "종말예언자")).toBe(
      "노스페라투 종말예언자",
    );
  });

  it("프리셋 이름 길이 한도에 맞춰 자른다", () => {
    const name = bulletinBuildSaveName("가".repeat(20), "나".repeat(20));
    expect(name.length).toBeLessThanOrEqual(24);
    expect(name.startsWith("가".repeat(20))).toBe(true);
  });
});

describe("addBulletinBuildToPresets", () => {
  it("스킬 목록과 전투 패턴을 같은 이름의 프리셋 두 칸에 더한다", () => {
    const before = state();
    const { skills, result } = addBulletinBuildToPresets(
      before,
      build(),
      "노스페라투 종말예언자",
    );

    expect(skills.loadoutPresets).toEqual([
      {
        name: "노스페라투 종말예언자",
        skills: [attackA.id, attackB.id, attackC.id],
      },
    ]);
    expect(skills.presets).toEqual([
      { name: "노스페라투 종말예언자", pattern: build().pattern },
    ]);
    expect(result).toEqual({
      name: "노스페라투 종말예언자",
      skillPreset: { skillCount: 3, notLearned: 1 },
      patternPreset: { blockCount: 3, notLearned: 1 },
      skillPresetsFull: false,
      patternPresetsFull: false,
    });
  });

  it("지금 장착한 스킬과 전투 패턴은 건드리지 않는다", () => {
    const before = state({
      pattern: {
        blocks: [
          { condition: { kind: "always" }, action: { kind: "basic_attack" } },
        ],
      },
    });
    const { skills } = addBulletinBuildToPresets(before, build(), "세팅");

    expect(skills.equipped).toEqual(before.equipped);
    expect(skills.learned).toEqual(before.learned);
    expect(skills.pattern).toEqual(before.pattern);
  });

  it("같은 이름이 어느 쪽에든 있으면 두 프리셋 모두 같은 번호를 붙인다", () => {
    const before = state({
      loadoutPresets: [{ name: "세팅", skills: [attackA.id] }],
      presets: [
        { name: "세팅 (2)", pattern: { blocks: [] } },
      ],
    });
    const { skills, result } = addBulletinBuildToPresets(before, build(), "세팅");

    expect(result.name).toBe("세팅 (3)");
    expect(skills.loadoutPresets?.map((preset) => preset.name)).toEqual([
      "세팅",
      "세팅 (3)",
    ]);
    expect(skills.presets?.map((preset) => preset.name)).toEqual([
      "세팅 (2)",
      "세팅 (3)",
    ]);
  });

  it("기본 패턴을 쓰는 세팅은 스킬 프리셋만 더한다", () => {
    const { skills, result } = addBulletinBuildToPresets(
      state(),
      build({ pattern: null }),
      "세팅",
    );

    expect(skills.loadoutPresets).toHaveLength(1);
    expect(skills.presets ?? []).toEqual([]);
    expect(result.patternPreset).toBeNull();
    expect(result.patternPresetsFull).toBe(false);
  });

  it("스킬이 없는 세팅은 패턴 프리셋만 더한다", () => {
    const { skills, result } = addBulletinBuildToPresets(
      state(),
      build({ skills: [] }),
      "세팅",
    );

    expect(skills.loadoutPresets ?? []).toEqual([]);
    expect(skills.presets).toHaveLength(1);
    expect(result.skillPreset).toBeNull();
    expect(result.skillPresetsFull).toBe(false);
  });

  it("스킬 프리셋 칸이 가득 차면 전투 패턴만 저장하고 알린다", () => {
    const full = Array.from({ length: PRESET_SLOTS }, (_, index) => ({
      name: `프리셋 ${index + 1}`,
      skills: [attackA.id as V2SkillId],
    }));
    const { skills, result } = addBulletinBuildToPresets(
      state({ loadoutPresets: full }),
      build(),
      "세팅",
    );

    expect(skills.loadoutPresets).toHaveLength(PRESET_SLOTS);
    expect(skills.presets).toHaveLength(1);
    expect(result.skillPreset).toBeNull();
    expect(result.skillPresetsFull).toBe(true);
    expect(result.patternPreset).not.toBeNull();
  });

  it("패턴 프리셋 칸이 가득 차면 스킬 목록만 저장하고 알린다", () => {
    const full = Array.from(
      { length: V2_COMBAT_PATTERN_MAX_PRESETS },
      (_, index) => ({ name: `패턴 ${index + 1}`, pattern: { blocks: [] } }),
    );
    const { skills, result } = addBulletinBuildToPresets(
      state({ presets: full }),
      build(),
      "세팅",
    );

    expect(skills.presets).toHaveLength(V2_COMBAT_PATTERN_MAX_PRESETS);
    expect(skills.loadoutPresets).toHaveLength(1);
    expect(result.patternPreset).toBeNull();
    expect(result.patternPresetsFull).toBe(true);
    expect(result.skillPreset).not.toBeNull();
  });

  it("저장한 결과는 세이브 파서를 거쳐도 그대로 남는다", () => {
    const { skills } = addBulletinBuildToPresets(state(), build(), "세팅");
    const reparsed = parseV2SkillsState(JSON.parse(JSON.stringify(skills)));

    expect(reparsed.loadoutPresets).toEqual(skills.loadoutPresets);
    expect(reparsed.presets).toEqual(skills.presets);
  });
});
