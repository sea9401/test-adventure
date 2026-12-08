import { describe, expect, it } from "vitest";
import { rubricSpCost, spCostOf, V2_SKILLS, type V2SkillId } from "./v2Skills";

// 냉기·비전 5·6차 주력기와 그 7차(템페스트·룬로드) 주력기는 뇌전·바람·화염·대지 계열처럼
// 공격력 계수와 지능 계수를 직접 지정한다. 옛 산식은 지능 반영이 작아 같은 차수 주력기의
// 절반 안팎 피해만 냈다.
const formula = (skillId: V2SkillId) => {
  const effect = V2_SKILLS[skillId].effects.find((e) => e.kind === "damage");
  if (effect?.kind !== "damage") throw new Error(`${skillId}: 직접 피해 효과 없음`);
  return {
    attackCoef: effect.attackCoef,
    primaryStatCoef: effect.primaryStatCoef,
    pierceDamagePct: effect.pierceDamagePct,
  };
};

describe("냉기·비전 계열 주력기 산식", () => {
  it("5·6차 주력기가 공격력 계수와 지능 계수를 직접 지정한다", () => {
    expect(formula("v2c_cryomancer_absolutezero")).toEqual({
      attackCoef: 2.3, primaryStatCoef: 1.6, pierceDamagePct: undefined,
    });
    expect(formula("v2c_frostsovereign_eternalprison")).toEqual({
      attackCoef: 3.2, primaryStatCoef: 2.5, pierceDamagePct: undefined,
    });
    // 비전 계열은 난이도·세트 밸런스 시뮬레이션의 기준 지능 캐릭터라 냉기보다 한 단계 낮게 둔다.
    expect(formula("v2c_arcanist_burst")).toEqual({
      attackCoef: 2.1, primaryStatCoef: 1.3, pierceDamagePct: undefined,
    });
    expect(formula("v2c_archmage_collapse")).toEqual({
      attackCoef: 2.7, primaryStatCoef: 1.9, pierceDamagePct: 12,
    });
  });

  it("7차 템페스트·룬로드 주력기는 선행 6차 대비 비율 규칙에 맞춰 함께 올린다", () => {
    // 비율 자체는 tier7ExpansionBalanceSim.test.ts가 검증한다(사냥 1.10~1.15배, PvP 1.05~1.10배).
    expect(formula("v2c_tempest_frostgale")).toEqual({
      attackCoef: 2.95, primaryStatCoef: 2.25, pierceDamagePct: 15,
    });
    // 마법 공격력이 높으면 평타도 마법으로 치게 되면서(건의 #925) 선행 6차가 평타로 더 많이 이득을 봐
    // 비율이 1.07배로 내려가 3.0/2.2로 다시 맞췄다.
    expect(formula("v2c_runelord_arcanebolt")).toEqual({
      attackCoef: 3.0, primaryStatCoef: 2.2, pierceDamagePct: 10,
    });
    expect(V2_SKILLS.v2c_tempest_frostgale.tier7Mechanic).toMatchObject({ pvpDirectDamagePct: 111 });
    expect(V2_SKILLS.v2c_runelord_arcanebolt.tier7Mechanic).toMatchObject({ pvpDirectDamagePct: 97 });
  });

  it("태초현자 대마력구는 비전 붕괴의 85%를 따라 함께 오른다", () => {
    // 설계 기준(2026-08-19 7차 캡스톤)이 "비전 붕괴 직접 피해의 85%"다. 비전 붕괴만 새 산식으로
    // 옮기면 시전당 피해가 비전 붕괴의 절반 수준으로 떨어진다(건의 #915).
    expect(formula("v2c_primordialsage_greatorb")).toEqual({
      attackCoef: 2.3, primaryStatCoef: 1.6, pierceDamagePct: 15,
    });
    // 점수식은 13이지만 기존 구성에서 스킬이 빠지지 않도록 비전 붕괴처럼 기존 SP 8을 유지한다.
    expect(rubricSpCost(V2_SKILLS.v2c_primordialsage_greatorb)).toBe(13);
    expect(V2_SKILLS.v2c_primordialsage_greatorb.spCostDiscount).toBe(5);
    expect(spCostOf(V2_SKILLS.v2c_primordialsage_greatorb)).toBe(8);
  });

  it("같은 차수의 대지 계열 주력기를 넘지 않는다", () => {
    const tier5 = formula("v2c_geomancer_upheaval");
    const tier6 = formula("v2c_tectomancer_cataclysm");
    for (const skillId of ["v2c_cryomancer_absolutezero", "v2c_arcanist_burst"] as const) {
      expect(formula(skillId).attackCoef).toBeLessThan(tier5.attackCoef ?? 0);
      expect(formula(skillId).primaryStatCoef).toBeLessThan(tier5.primaryStatCoef ?? 0);
    }
    for (const skillId of ["v2c_frostsovereign_eternalprison", "v2c_archmage_collapse"] as const) {
      expect(formula(skillId).attackCoef).toBeLessThan(tier6.attackCoef ?? 0);
      expect(formula(skillId).primaryStatCoef).toBeLessThan(tier6.primaryStatCoef ?? 0);
    }
  });

  it("SP는 성능 점수식을 따르고 비전 붕괴만 기존 SP 8을 유지한다", () => {
    expect(spCostOf(V2_SKILLS.v2c_cryomancer_absolutezero)).toBe(7);
    expect(spCostOf(V2_SKILLS.v2c_frostsovereign_eternalprison)).toBe(9);
    expect(spCostOf(V2_SKILLS.v2c_arcanist_burst)).toBe(4);
    // 점수식은 9지만 꽉 채운 구성에서 스킬이 빠지지 않도록 할인 1로 8에 묶는다.
    expect(rubricSpCost(V2_SKILLS.v2c_archmage_collapse)).toBe(9);
    expect(V2_SKILLS.v2c_archmage_collapse.spCostDiscount).toBe(1);
    expect(spCostOf(V2_SKILLS.v2c_archmage_collapse)).toBe(8);
    expect(spCostOf(V2_SKILLS.v2c_tempest_frostgale)).toBe(16);
    expect(spCostOf(V2_SKILLS.v2c_runelord_arcanebolt)).toBe(16);
  });
});
