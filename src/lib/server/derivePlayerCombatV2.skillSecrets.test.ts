import { describe, expect, it } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { withSkillSecretPassives } from "@/adventure/v2/combat/skillSecretHooks";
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

describe("틀 종류가 패시브 수치를 고쳐 전투 능력치가 달라진다", () => {
  const BODY = "v2c_ironman_body"; // 단련된 몸: 최대 체력 15%
  const BULWARK = "v2c_shieldman_vitality"; // 방벽: 방어력 10%
  const BULWARK_2 = "v2c_guardian_bulwark3"; // 방벽 II: 방어력 20%

  const one = (kindId: string, value: number) => ({
    items: [
      { iid: "a", kindId, grade: "apex", value, bound: true, locked: false, obtainedAt: "2026-12-12T00:00:00.000Z", seen: true },
    ],
    slots: ["a", null, null],
  });
  const stats = (equipped: string[], raw?: unknown) =>
    derivePlayerCombatV2FromSaves({
      character: { class: "warrior", level: 100 },
      equipmentSave: {},
      // 백분율 차이가 내림에 묻히지 않도록 성장 능력치를 크게 준다.
      proficiencyRaw: { grown: { str: 3000, vit: 3000, spi: 3000 } },
      skillsRaw: { learned: equipped, equipped },
      skillSecretsRaw: raw,
    })!.player;

  it("철피: 단련된 몸의 최대 체력 증가가 절반이 되고 방어력이 오른다", () => {
    const plain = stats([BODY]);
    const changed = stats([BODY], one("cheolpi", 15));
    expect(changed.maxHp).toBeLessThan(plain.maxHp);
    expect(changed.def).toBeGreaterThan(plain.def);
  });

  it("편수: 방벽의 물리 방어력만 오르고 마법 방어력은 방벽이 없을 때와 같다", () => {
    const none = stats([]);
    const plain = stats([BULWARK]);
    const changed = stats([BULWARK], one("pyeonsu", 10));
    expect(plain.magicDef ?? plain.def).toBeGreaterThan(none.magicDef ?? none.def);
    expect(changed.def).toBeGreaterThan(plain.def);
    expect(changed.magicDef ?? changed.def).toBe(none.magicDef ?? none.def);
  });

  it("편수: 다른 방어력 패시브와 겹쳐 증가분이 줄어드는 구간에서도 마법 방어력은 방벽이 없을 때와 같다", () => {
    const CHIVALRY = "v2c_paladin_might3"; // 기사도: 방어력 증가
    const withoutBulwark = stats([CHIVALRY]);
    const changed = stats([CHIVALRY, BULWARK_2], one("pyeonsu", 10));
    expect(changed.def).toBeGreaterThan(stats([CHIVALRY, BULWARK_2]).def);
    expect(changed.magicDef).toBe(withoutBulwark.magicDef);
  });

  it("계열을 두 단계 장착하면 가장 높은 단계에만 걸린다", () => {
    const both = stats([BULWARK, BULWARK_2], one("pyeonsu", 10));
    // 방벽 II는 물리 방어력만, 방벽(낮은 단계)은 원래대로 물리·마법 방어력을 올린다.
    expect(both.def).toBeGreaterThan(stats([BULWARK_2], one("pyeonsu", 10)).def);
    expect(both.magicDef).toBe(stats([BULWARK]).magicDef);
  });
});

describe("가장 많이 기른 능력치에 몰아 주는 종류(극일·일극)와 육합", () => {
  const HARMONY = "v2c_absolute_harmony"; // 여섯 능력치 +10%
  const TRANSCENDENT = "v2c_transcendent_harmony"; // 여섯 능력치 +8%
  const one = (kindId: string, value: number) => ({
    items: [
      { iid: "a", kindId, grade: "apex", value, bound: true, locked: false, obtainedAt: "2026-12-12T00:00:00.000Z", seen: true },
    ],
    slots: ["a", null, null],
  });
  const stats = (equipped: string[], grown: Record<string, number>, raw?: unknown) =>
    derivePlayerCombatV2FromSaves({
      character: { class: "warrior", level: 100 },
      equipmentSave: {},
      proficiencyRaw: { grown },
      skillsRaw: { learned: equipped, equipped },
      skillSecretsRaw: raw,
    })!.player;
  const strong = { str: 3000, vit: 1000, dex: 1000, int: 1000, spi: 1000, luk: 1000 };

  it("극일: 가장 많이 기른 능력치는 더 오르고 나머지는 덜 오른다", () => {
    const plain = stats([HARMONY], strong);
    const changed = stats([HARMONY], strong, one("geugil", 20));
    expect(changed.strStat!).toBeGreaterThan(plain.strStat!);
    expect(changed.intStat!).toBeLessThan(plain.intStat!);
    expect(changed.intStat!).toBeGreaterThan(stats([], strong).intStat!);
  });

  it("일극: 가장 많이 기른 능력치만 오른다", () => {
    const none = stats([], strong);
    const changed = stats([TRANSCENDENT], strong, one("ilgeuk", 40));
    expect(changed.strStat!).toBeGreaterThan(stats([TRANSCENDENT], strong).strStat!);
    expect(changed.intStat).toBe(none.intStat);
  });

  it("육합: 여섯 능력치가 고를수록 스킬 피해가 많이 늘어난다", () => {
    const bonus = (stats: [number, number, number, number, number, number]) => {
      const [strStat, dexStat, vitStat, intStat, spiStat, lukStat] = stats;
      const out = withSkillSecretPassives({
        hp: 1, maxHp: 1, atk: 1, def: 1, spd: 1, accuracyPct: 100, evasionPct: 0, attackCount: 1,
        strStat, dexStat, vitStat, intStat, spiStat, lukStat, physicalSkillDamagePct: 5,
        skillSecrets: [skillSecretCombatEffect("yukhap", 12)],
      });
      expect(out.magicSkillDamagePct ?? 0).toBeCloseTo((out.physicalSkillDamagePct ?? 0) - 5, 5);
      return out.magicSkillDamagePct ?? 0;
    };
    expect(bonus([500, 500, 500, 500, 500, 500])).toBe(12);
    expect(bonus([1000, 500, 500, 500, 500, 500])).toBe(6);
    expect(bonus([1000, 500, 500, 500, 500, 0])).toBe(0);
    // 전투 능력치를 구할 때도 실린다.
    const even = { str: 500, vit: 500, dex: 500, int: 500, spi: 500, luk: 500 };
    const plain = stats([TRANSCENDENT], even);
    const changed = stats([TRANSCENDENT], even, one("yukhap", 12));
    expect(changed.magicSkillDamagePct ?? 0).toBeGreaterThan(plain.magicSkillDamagePct ?? 0);
  });
});
