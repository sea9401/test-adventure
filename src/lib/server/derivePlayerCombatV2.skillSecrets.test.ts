import { describe, expect, it } from "vitest";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";

const poison = "v2c_rogue_poison";
const secrets = {
  items: [
    {
      iid: "s1",
      kindId: "samchim",
      grade: "mid",
      value: 44,
      bound: true,
      locked: false,
      obtainedAt: "2026-12-10T00:00:00.000Z",
      seen: true,
    },
  ],
  slots: ["s1", null, null],
};

function derive(equipped: string[], skillSecretsRaw?: unknown, includeCookingBuff?: boolean) {
  return derivePlayerCombatV2FromSaves({
    character: { class: "rogue", level: 100 },
    equipmentSave: {},
    proficiencyRaw: {},
    skillsRaw: { learned: [poison], equipped },
    skillSecretsRaw,
    includeCookingBuff,
  })!.player;
}

describe("비결을 전투 능력치에 싣기", () => {
  it("대상 스킬을 장착하면 효과가 실린다", () => {
    expect(derive([poison], secrets).skillSecrets).toEqual([{ kindId: "samchim", value: 44, skillId: poison }]);
  });

  it("아레나처럼 음식을 빼는 전투에도 실린다", () => {
    expect(derive([poison], secrets, false).skillSecrets).toEqual([{ kindId: "samchim", value: 44, skillId: poison }]);
  });

  it("대상 스킬을 빼거나 비결이 없으면 필드가 없다", () => {
    expect(derive([], secrets)).not.toHaveProperty("skillSecrets");
    expect(derive([poison])).not.toHaveProperty("skillSecrets");
    expect(derive([poison], { items: [], slots: [null, null, null] })).not.toHaveProperty("skillSecrets");
  });
});
