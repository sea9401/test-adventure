import { describe, expect, it } from "vitest";
import {
  equippedPassiveSummary,
  isConditionalPassiveSkill,
  skillLibraryTags,
} from "./skillLibraryPresentation";

describe("skillLibraryTags", () => {
  it("간략 카드가 실제 효과와 수치를 요청한 개수만 표시한다", () => {
    expect(skillLibraryTags("v2c_warrior_strike", 2)).toEqual([
      "피해 공격력×1.08 + 힘×0.2",
      "발동 75%",
    ]);
  });

  it("알 수 없는 스킬과 0개 제한은 빈 태그를 반환한다", () => {
    expect(skillLibraryTags("missing", 3)).toEqual([]);
    expect(skillLibraryTags("v2c_warrior_strike", 0)).toEqual([]);
  });
});

describe("equippedPassiveSummary", () => {
  it("고대 용의 심장은 물리·마법 피해를 표시하고 힘·지능 보너스를 표시하지 않는다", () => {
    const summary = equippedPassiveSummary(["v2c_dragonlord_heart"]);
    expect(summary).toEqual(expect.arrayContaining([
      { id: "physicalSkillDamagePct", label: "물리 스킬 피해 +20%", conditional: false },
      { id: "magicSkillDamagePct", label: "마법 스킬 피해 +20%", conditional: false },
      { id: "maxHpPct", label: "최대 HP +20%", conditional: false },
    ]));
    expect(summary.some((row) => row.id === "statPct:str" || row.id === "statPct:int")).toBe(false);
    expect(skillLibraryTags("v2c_dragonlord_heart", 20)).toEqual(expect.arrayContaining(["물리 스킬 피해 +20%", "마법 스킬 피해 +20%"]));
  });

  it("실제 전투 집계 규칙으로 장착 패시브의 같은 스탯을 합산한다", () => {
    const summary = equippedPassiveSummary([
      "v2c_warrior_might",
      "v2c_squire_might",
    ]);

    expect(summary).toContainEqual({
      id: "statPct:str",
      label: "힘 +25%",
      conditional: false,
    });
  });

  it("스택에 따라 달라지는 합산 효과를 조건부로 표시한다", () => {
    const summary = equippedPassiveSummary([
      "v2c_beastkin_bloodscent",
    ]);

    expect(summary).toContainEqual({
      id: "bleedPhysicalSkillDamagePctPerStack",
      label: "대상 출혈 스택당 물리 스킬 피해 +2%",
      conditional: true,
    });
  });

  it("자원·방어·흡혈 합계를 각각 읽을 수 있는 수치로 표시한다", () => {
    const summary = equippedPassiveSummary(["v2c_bloodlord_martyrdom"]);

    expect(summary).toEqual(
      expect.arrayContaining([
        { id: "maxHpPct", label: "최대 HP +20%", conditional: false },
        { id: "lifestealPct", label: "흡혈 +2%", conditional: false },
        {
          id: "damageTakenReductionPct",
          label: "받는 피해 -8%",
          conditional: false,
        },
      ]),
    );
  });

  it("확률 합성과 활성화형 패시브도 집계 결과를 표시한다", () => {
    const summary = equippedPassiveSummary([
      "v2c_caster_acumen",
      "v2c_battlemonk_counter",
      "v2c_adamantmonk_body",
    ]);

    expect(summary).toEqual(
      expect.arrayContaining([
        {
          id: "counterChancePct",
          label: "직접 피격 시(보호막 포함) 반격 확률 54.5%",
          conditional: true,
        },
        {
          id: "counterVitCoef",
          label: "반격 원량에 활력 100% 추가 · 중첩 불가",
          conditional: true,
        },
        {
          id: "magicBarrier",
          label: "마나 실드 활성화",
          conditional: false,
        },
      ]),
    );
  });

  it("전투 초반에만 적용되는 합계에 조건과 횟수를 함께 표시한다", () => {
    const summary = equippedPassiveSummary(["v2c_warder_ward"]);

    expect(summary).toContainEqual({
      id: "openingMagicDamageReductionPct",
      label: "초반 적 공격 3회 받는 마법 피해 -10%",
      conditional: true,
    });
  });

  it("패시브가 없거나 알 수 없는 ID만 있으면 빈 요약을 반환한다", () => {
    expect(equippedPassiveSummary(["v2c_warrior_strike", "missing"])).toEqual(
      [],
    );
  });
});

describe("equippedPassiveSummary: 낀 룬", () => {
  const rows = (skillIds: string[], kindId: string, value: number, grown?: Record<string, number>) =>
    equippedPassiveSummary(skillIds, { slotted: [{ kindId, value }], grown });
  const labelOf = (summary: ReturnType<typeof equippedPassiveSummary>, id: string) =>
    summary.find((row) => row.id === id)?.label;

  it("용력을 끼면 용혈의 힘 증가가 룬 수치가 되고 방어력 줄이 사라진다", () => {
    const summary = rows(["v2c_dragonknight_blood"], "yongnyeok", 12.7);

    expect(labelOf(summary, "statPct:str")).toBe("힘 +12.7%");
    expect(labelOf(summary, "defPct")).toBeUndefined();
  });

  it("다른 패시브의 같은 능력치와 합산한다", () => {
    const summary = rows(["v2c_warrior_might", "v2c_dragonknight_blood"], "yongnyeok", 12.7);
    const base = equippedPassiveSummary(["v2c_warrior_might"]);
    const baseStr = Number(/\+([\d.]+)%/.exec(labelOf(base, "statPct:str") ?? "")?.[1]);

    expect(labelOf(summary, "statPct:str")).toBe(`힘 +${baseStr + 12.7}%`);
  });

  it("대상 스킬을 장착하지 않은 룬은 반영하지 않는다", () => {
    expect(rows(["v2c_warrior_might"], "yongnyeok", 12.7)).toEqual(
      equippedPassiveSummary(["v2c_warrior_might"]),
    );
  });

  it("단각은 더 많이 기른 능력치에만 룬 수치를 건다", () => {
    const summary = rows(["v2c_runeknight_inscription"], "dangak", 22, { str: 10, int: 40 });

    expect(labelOf(summary, "statPct:int")).toBe("지능 +22%");
    expect(labelOf(summary, "statPct:str")).toBeUndefined();
  });

  it("사연은 절초 주기와 피해를 바꾼다", () => {
    const summary = rows(["v2c_celestialdragon_breath"], "sayeon", 23);

    expect(labelOf(summary, "comboFinisherBonusPct")).toBe("3타마다 피해 +23%");
  });

  it("동결은 빙결 지연을 빼고 빙결 피해를 룬 수치로 바꾼다", () => {
    const summary = rows(["v2c_cryomancer_freezingpoint"], "donggyeol", 55);

    expect(labelOf(summary, "freezeDamagePct")).toBe("빙결 피해 +55%");
    expect(labelOf(summary, "freezeDelayPct")).toBeUndefined();
  });

  it("과전은 과충전의 마법 스킬 피해를 MP 조건이 붙은 줄로 바꾼다", () => {
    const summary = rows(["v2c_lightningmage_overcharge"], "gwajeon", 6.4);

    expect(labelOf(summary, "magicSkillDamagePct")).toBeUndefined();
    expect(summary).toContainEqual({
      id: "secret:gwajeon",
      label: "MP 50% 이상일 때 마법 스킬 피해 +6.4%",
      conditional: true,
    });
  });

  it("간파는 적 마법 방어 감소를 더한다", () => {
    const summary = rows(["v2c_veteran_armorinsight"], "ganpa", 5);

    expect(labelOf(summary, "enemyMagicDefReductionPct")).toBe("적 마법 방어 -5%");
  });
});

describe("isConditionalPassiveSkill", () => {
  it("스택·피격·전투 구간에 의존하는 패시브만 조건부로 구분한다", () => {
    expect(isConditionalPassiveSkill("v2c_beastkin_bloodscent")).toBe(true);
    expect(isConditionalPassiveSkill("v2c_warder_ward")).toBe(true);
    expect(isConditionalPassiveSkill("v2c_warrior_might")).toBe(false);
    expect(isConditionalPassiveSkill("v2c_warrior_strike")).toBe(false);
  });
});
