import { describe, expect, it } from "vitest";
import { SKILL_SECRET_TARGETS } from "@/adventure/data/v2/skillSecretTargets";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { buildSkillDetailModel } from "./skillDetailModel";

describe("buildSkillDetailModel", () => {
  it("distinguishes the two sanctuary skills and explains healing amplification", () => {
    const radiant = buildSkillDetailModel("v2c_radiantknight_verdict");
    const archbishop = buildSkillDetailModel("v2c_archbishop_sanctuary");

    expect(radiant?.name).not.toBe(archbishop?.name);
    expect(radiant?.sections.flatMap((section) => section.items).join(" "))
      .toContain("회복량 보정 적용");
    expect(radiant?.facts.join(" ")).toContain("회복량 보정 적용");
    expect(archbishop?.facts.join(" ")).toContain("회복량 보정 적용");
  });
  it("builds automatic facts for a legacy skill without manual detail", () => {
    const model = buildSkillDetailModel("v2_skill_strike");

    expect(model).toMatchObject({
      skillId: "v2_skill_strike",
      name: "내려치기",
    });
    expect(model?.facts.some((fact) => fact.includes("공격력×1"))).toBe(true);
    expect(model?.facts.some((fact) => fact.startsWith("SP "))).toBe(true);
    expect(model?.sections.every((section) => section.items.length > 0)).toBe(
      true,
    );
  });

  it("returns null for an unknown skill id", () => {
    expect(buildSkillDetailModel("missing_skill")).toBeNull();
  });

  it("expands variants and synergies with user-facing skill names", () => {
    const model = buildSkillDetailModel("v2c_primordialmage_return");
    const text = model?.sections
      .flatMap((section) => section.items)
      .join("\n") ?? "";

    expect(text).not.toMatch(/v2c_[a-z0-9_]+/);
    expect(text).toContain("홍련술");
    expect(text).toContain("근원공명");
    expect(model?.sections.map((section) => section.id)).toEqual(
      expect.arrayContaining(["variants", "automaticSynergies"]),
    );
    expect(model?.sections.every((section) => section.items.length > 0)).toBe(
      true,
    );
  });

  it("lists each elemental effect as a user-facing variant", () => {
    const model = buildSkillDetailModel("v2c_elementalist_magic");
    const variants = model?.sections.find(
      (section) => section.id === "variants",
    );

    expect(variants?.items).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^불: /),
        expect.stringMatching(/^물: /),
        expect.stringMatching(/^번개: /),
      ]),
    );
  });

  it("formats equipped-synergy damage in the combined active-cast hit context", () => {
    const model = buildSkillDetailModel("v2c_runecaster_grandsigil");
    const synergies = model?.sections.find(
      (section) => section.id === "automaticSynergies",
    );

    expect(synergies?.items).toContain(
      "장착: 총명 · 2회 공격 · 피해 마법 공격력×0.55 + 지능×0.44",
    );
  });

  it("includes implied equipped synergies in an overlapping cast context", () => {
    const model = buildSkillDetailModel("v2c_primordialmage_return");
    const synergies = model?.sections.find(
      (section) => section.id === "automaticSynergies",
    );

    expect(synergies?.items).toContain(
      "장착: 근원공명, 오원소 폭주 · 3회 공격 · 피해 마법 공격력×0.37 + 지능×0.29",
    );
  });

  it("keeps manual sections in their canonical display order", () => {
    const model = buildSkillDetailModel("v2c_hegemon_annihilation");

    expect(model?.sections.map((section) => section.id)).toEqual([
      "mechanics",
      "synergies",
      "limitations",
      "pvp",
    ]);
  });

  it("shows damage type badges used by the library filter", () => {
    const model = buildSkillDetailModel("v2c_mage_fireball");

    expect(model?.badges).toEqual(
      expect.arrayContaining(["마법 공격", "연소"]),
    );
  });

  it("shows the skill's source job next to its tier", () => {
    expect(buildSkillDetailModel("v2c_dreadnought_armor")?.badges[0]).toBe(
      "7차 드레드노트",
    );
    expect(buildSkillDetailModel("v2c_warrior_strike")?.badges[0]).toBe(
      "1차 견습 병사",
    );
    expect(buildSkillDetailModel("v2_skill_strike")?.badges[0]).toBe("공용");
  });
});

describe("스킬 상세의 비결", () => {
  it("비결 대상 스킬이면 전환형과 강화형 두 줄과 나오는 무리를 보인다", () => {
    const section = buildSkillDetailModel("v2c_rogue_poison" as never)!.sections.find((entry) => entry.id === "secrets")!;
    expect(section.title).toBe("이 스킬의 비결");
    expect(section.items).toEqual([
      "전환형 · 농침 비결: 독침이 중독을 1중첩만 걸고 중첩당 피해가 125~185%가 됩니다.",
      "강화형 · 삼침 비결: 독침이 맞으면 25~100% 확률로 중독을 1중첩 더 겁니다.",
      "미개척지 맹독 군락에서 나옵니다.",
    ]);
  });

  it("대상이 아닌 스킬에는 없다", () => {
    const targetSkillIds = new Set(SKILL_SECRET_TARGETS.flatMap((target) => target.skillIds as readonly string[]));
    const plain = Object.keys(V2_SKILLS).find((skillId) => !targetSkillIds.has(skillId))!;
    expect(buildSkillDetailModel(plain as never)!.sections.some((entry) => entry.id === "secrets")).toBe(false);
  });
});
