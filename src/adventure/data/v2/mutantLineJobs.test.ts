import { describe, expect, it } from "vitest";
import { MUTANT_LINE_SKILLS, MUTANT_LINE_SKILLS_BY_JOB } from "./mutantLineSkills";
import { effectiveCultivateProfile, emptyProficiency } from "./proficiency";
import {
  isJobUnlocked,
  jobIdFromLegacy,
  LEGACY_CLASS_SPEC_BY_JOB,
  MUTANT_TIER1_UNLOCK_CUMLEVEL,
  TIER2_UNLOCK_CUMLEVEL,
  TIER3_UNLOCK_CUMLEVEL,
  TIER4_UNLOCK_CUMLEVEL,
  TIER5_UNLOCK_CUMLEVEL,
  TIER6_UNLOCK_CUMLEVEL,
  V2_JOB_CATALOG,
} from "./v2JobCatalog";
import { describeV2Skill, skillPowerScore, spCostOf, V2_SKILLS, v2SkillMpCostValue } from "./v2Skills";
import { V2_SKILLS_BY_JOB } from "./v2SkillsByJob";

const LINES = {
  alraune: {
    main: "spi",
    jobs: { alraune: "알라우네", vinemancer: "덩굴술사", thornmancer: "가시술사", bloommancer: "만개술사", flowerlord: "꽃의 군주", sacredtree: "신목" },
  },
  insectkin: {
    main: "dex",
    jobs: { insectkin: "충인", beetlewarrior: "갑충투사", molter: "탈피자", mantisblade: "사마귀검사", insectking: "충왕", imago: "우화선" },
  },
  symbiote: {
    main: "luk",
    jobs: { symbiote: "공생자", twinborn: "쌍생자", aberranthunter: "이형사냥꾼", fusionwarrior: "융합전사", abysshost: "심연숙주", perfectsymbiote: "완전공생체" },
  },
} as const;
const THRESHOLDS = [
  MUTANT_TIER1_UNLOCK_CUMLEVEL, TIER2_UNLOCK_CUMLEVEL, TIER3_UNLOCK_CUMLEVEL,
  TIER4_UNLOCK_CUMLEVEL, TIER5_UNLOCK_CUMLEVEL, TIER6_UNLOCK_CUMLEVEL,
];

/** 2026-12-18 시뮬레이션으로 확정한 직업별 SP 합. 수치를 바꾸면 시뮬레이션부터 다시 돌린다. */
const PACKAGE_SP: Record<string, number> = {
  alraune: 14, vinemancer: 11, thornmancer: 13, bloommancer: 12, flowerlord: 16, sacredtree: 28,
  insectkin: 13, beetlewarrior: 7, molter: 10, mantisblade: 14, insectking: 19, imago: 30,
  symbiote: 19, twinborn: 9, aberranthunter: 12, fusionwarrior: 15, abysshost: 20, perfectsymbiote: 29,
};

describe.each(Object.entries(LINES))("%s 계보", (_line, { main, jobs }) => {
  const ids = Object.keys(jobs);

  it("변이자에서 시작해 한 줄로 6차까지 이어진다", () => {
    ids.forEach((id, index) => {
      const job = V2_JOB_CATALOG[id];
      expect(job).toMatchObject({ name: (jobs as Record<string, string>)[id], tier: index + 1 });
      expect(job.unlock.prereqs).toEqual({ [index === 0 ? "mutant" : ids[index - 1]]: THRESHOLDS[index] });
      expect(LEGACY_CLASS_SPEC_BY_JOB[id]).toEqual({ class: "mutant", spec: id });
      expect(jobIdFromLegacy("mutant", id)).toBe(id);
      expect(effectiveCultivateProfile("mutant", id)).toEqual(job.cultivateProfile);
    });
  });

  it("앞 직업 숙련도가 모자라면 열리지 않는다", () => {
    const at = (cumLevel: number) => {
      const proficiency = emptyProficiency();
      proficiency.groups.mutant = { cultivations: 0, tier: 1, cumLevel };
      proficiency.jobCumLevel = { mutant: cumLevel };
      return proficiency;
    };
    const first = V2_JOB_CATALOG[ids[0]];
    expect(isJobUnlocked(first, at(MUTANT_TIER1_UNLOCK_CUMLEVEL - 1))).toBe(false);
    expect(isJobUnlocked(first, at(MUTANT_TIER1_UNLOCK_CUMLEVEL))).toBe(true);
    expect(isJobUnlocked(V2_JOB_CATALOG[ids[1]], at(MUTANT_TIER1_UNLOCK_CUMLEVEL))).toBe(false);
  });

  it("주력 능력치가 직업 보너스와 수행에서 가장 크다", () => {
    for (const id of ids) {
      const bonus = V2_JOB_CATALOG[id].jobBonus as Record<string, number>;
      expect(Math.max(...Object.values(bonus)), id).toBe(bonus[main]);
      expect(V2_JOB_CATALOG[id].cultivateProfile?.[main], id).toBeGreaterThanOrEqual(2);
    }
  });

  it("스킬이 배정되고 SP 합이 확정값과 같다", () => {
    for (const id of ids) {
      const skills = V2_SKILLS_BY_JOB[id].map((skillId) => V2_SKILLS[skillId]);
      expect(skills.length, id).toBe(id === ids[0] ? 3 : 2);
      expect(skills.filter((skill) => skill.category === "passive").length, id).toBe(1);
      expect(skills.reduce((sum, skill) => sum + spCostOf(skill), 0), id).toBe(PACKAGE_SP[id]);
    }
  });
});

describe("새 세 갈래 스킬", () => {
  const all = Object.values(MUTANT_LINE_SKILLS);

  it("39종이 모두 직업 하나에만 배정된다", () => {
    const assigned = Object.values(MUTANT_LINE_SKILLS_BY_JOB).flat();
    expect(all).toHaveLength(39);
    expect(new Set(assigned).size).toBe(39);
    expect([...assigned].sort()).toEqual(all.map((skill) => skill.id).sort());
  });

  it("할인 없이 성능 점수로 SP를 정하고, 계보 효과가 칩에 드러난다", () => {
    for (const skill of all) {
      expect(skill.spCostDiscount, skill.name).toBeUndefined();
      expect(skill.fixedMpCost, skill.name).toBeUndefined();
      expect(skillPowerScore(V2_SKILLS[skill.id]), skill.name).toBeGreaterThan(0.5);
      expect(describeV2Skill(V2_SKILLS[skill.id]).length, skill.name).toBeGreaterThan(0);
    }
  });

  it("유저에게 보이는 문구에 마크다운이나 줄표가 없다", () => {
    for (const skill of all) {
      const copy = [
        skill.description, ...(skill.detail?.mechanics ?? []), ...(skill.detail?.synergies ?? []),
        ...(skill.detail?.limitations ?? []),
      ].join(" ");
      expect(copy, skill.name).not.toMatch(/[*_`#]|—|–| - |v2/i);
    }
  });

  it("상세 설명의 수치가 선언과 일치한다", () => {
    for (const skill of all) {
      const copy = (skill.detail?.mechanics ?? []).join(" ");
      const declared = JSON.stringify(skill.mutantLine ?? {}).match(/\d+/g) ?? [];
      const shown = new Set(copy.match(/\d+/g) ?? []);
      // 만개에 필요한 최소 개수처럼 문장으로 풀어 쓴 1~3은 빼고 확인한다.
      for (const value of declared.filter((v) => Number(v) > 3 && Number(v) !== 100)) {
        const spelled = value === "5" && copy.includes("다섯 번");
        expect(shown.has(value) || spelled, `${skill.name}: ${value}`).toBe(true);
      }
    }
  });

  it("민첩·행운 갈래는 도적 계열과 같은 MP 배율을 쓴다", () => {
    const mp = (id: keyof typeof V2_SKILLS) => v2SkillMpCostValue(V2_SKILLS[id]);
    expect(mp("v2c_insectkin_mandible")).toBeLessThan(mp("v2c_alraune_sporesow"));
    expect(mp("v2c_symbiote_pincer")).toBe(mp("v2c_insectkin_mandible"));
  });
});
