// 빙결 군단 — 전용 처리(여한·빙관·원점·귀원·약식·정식·초변·초극·전념·면려).
import { describe, expect, it } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { initialBattleState, type PlayerCombat } from "./engine";
import { previewFormulaCast } from "./primordialSageCombat";
import { pveSecretModifier } from "./skillSecretContext";
import { skillSecretDefinition } from "./skillSecretDefinitions";
import { formulaBonus, secretProfPerKillBonus, withSkillSecretPassives } from "./skillSecretHooks";
import { skillSecretRuntimeAfterCast } from "./skillSecretJudgements";

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 100, strStat: 300, lukStat: 300, magicAtk: 10_000, intStat: 5_000, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
const damagePcts = (effects: readonly { kind: string }[]) =>
  effects.filter((effect) => effect.kind === "damage").map((effect) => (effect as { damagePct?: number }).damagePct);

describe("여한: 적을 빙결시킨 뒤 3행동 동안 마법 스킬 피해가 n% 늘어난다", () => {
  const GLACIER = V2_SKILLS.v2c_frostmage_glacier;
  const worn = secrets(["yeohan", 10]);
  const after = (effects: ReturnType<typeof secrets>, froze: boolean) =>
    skillSecretRuntimeAfterCast(undefined, undefined, effects, true, false, {
      frozeAtEnemyAction: froze ? 4 : undefined, cast: GLACIER, actions: 7,
    }).skillSecretRuntime;

  it("빙결시킨 때의 내 행동 수를 적는다", () => {
    expect(after(worn, true)).toMatchObject({ freezeAction: 7 });
    expect(after(worn, false)?.freezeAction).toBeUndefined();
    expect(after(secrets(), true)?.freezeAction).toBeUndefined();
  });

  it("그 뒤 3행동 안의 마법 스킬에만 걸린다", () => {
    const who = { ...base, skillSecrets: worn };
    const skills = { learned: [GLACIER.id], equipped: [GLACIER.id] } as V2SkillsState;
    const start = initialBattleState(who, dummy, "가", skills);
    const at = (actions: number, attack: "magicSkill" | "physicalSkill" = "magicSkill") =>
      pveSecretModifier(
        { ...start, turn: { ...start.turn, completedPlayerTurns: actions }, stacks: { ...start.stacks, skillSecretRuntime: { freezeAction: 7 } } },
        who, "damagePct", { attack },
      );
    expect(pveSecretModifier(start, who, "damagePct", { attack: "magicSkill" })).toBe(0);
    expect(at(8)).toBe(10);
    expect(at(10)).toBe(10);
    expect(at(11)).toBe(0);
    expect(at(8, "physicalSkill")).toBe(0);
  });
});

describe("빙관: 영겁빙옥이 한기를 2중첩만 쌓고 피해가 n%가 된다", () => {
  it("한기 2중첩, 피해 n%", () => {
    const PRISON = V2_SKILLS.v2c_frostsovereign_eternalprison;
    const def = skillSecretDefinition(PRISON, secrets(["bingwan", 118]));
    expect(def.frostChillGain).toBe(2);
    expect(damagePcts(def.effects)).toEqual([118]);
    expect(skillSecretDefinition(PRISON, secrets()).frostChillGain).toBe(4);
  });
});

describe("태초회귀(원점·귀원)", () => {
  const RETURN = V2_SKILLS.v2c_primordialmage_return;
  const genesis = RETURN.castVariants![0];
  const five = genesis.requiredEquippedSkillIds!;

  it("원점: 주문식 변형을 쓰지 않고 기본 효과의 피해가 n% 늘어난다", () => {
    const def = skillSecretDefinition(RETURN, secrets(["wonjeom", 30]), undefined, new Set(five));
    expect(def.castVariants).toBeUndefined();
    expect(damagePcts(def.effects)).toEqual([130]);
  });

  it("귀원: 태초 회로에 원소 주문 다섯을 끼면 개벽을 장착 순서가 가장 앞선 하나를 뺀 넷으로 쓰고 피해는 n%다", () => {
    const worn = secrets(["gwiwon", 85]);
    const genesisOf = (equipped: readonly string[]) =>
      skillSecretDefinition(RETURN, worn, undefined, new Set(equipped)).castVariants![0];
    const circuit = ["v2c_primordialmage_return", "v2c_primordialmage_resonance"];
    const solo = genesisOf([...circuit, ...five]);
    expect(solo.name).toBe(genesis.name);
    expect(solo.requiredEquippedSkillIds).toEqual(five.slice(1));
    expect(damagePcts(solo.effects)).toEqual([85]);
    expect(genesisOf([...circuit, five[3], ...five.filter((id) => id !== five[3])]).requiredEquippedSkillIds)
      .toEqual(five.filter((id) => id !== five[3]));
    // 원소 주문이 넷 이하이거나 근원공명이 없으면 그대로다.
    expect(genesisOf([...circuit, ...five.slice(1)])).toBe(genesis);
    expect(genesisOf(["v2c_primordialmage_return", ...five])).toBe(genesis);
  });
});

describe("완전식(약식·정식)", () => {
  const empty = { stages: 0, seenSkillIds: [] };
  const cast = (stages: 0 | 1 | 2, worn?: ReturnType<typeof secrets>) =>
    previewFormulaCast({ state: empty, skillId: "v2c_primordialmage_return", stages, secrets: worn });

  it("약식: 합계 2단계로 완성된다", () => {
    expect(cast(2).completes).toBe(false);
    expect(cast(2, secrets(["yaksik", 20])).completes).toBe(true);
    expect(cast(1, secrets(["yaksik", 20])).completes).toBe(false);
  });

  it("약식: 완성 주문의 피해 증가가 n%가 되고 다음 행동을 앞당기지 않는다", () => {
    const worn = secrets(["yaksik", 20]);
    expect(formulaBonus("damage", 50, worn)).toBe(20);
    expect(formulaBonus("damage", 30, worn)).toBe(12);
    expect(formulaBonus("haste", 20, worn)).toBe(0);
    expect(formulaBonus("pierce", 35, worn)).toBe(35);
  });

  it("약식·정식: 소수 수치를 반올림하지 않고 그대로 쓴다(건의 #959)", () => {
    expect(formulaBonus("damage", 50, secrets(["yaksik", 0.3]))).toBeCloseTo(0.3, 9);
    expect(formulaBonus("damage", 50, secrets(["yaksik", 3.3]))).toBeCloseTo(3.3, 9);
    expect(formulaBonus("damage", 30, secrets(["yaksik", 3.3]))).toBeCloseTo(1.98, 9);
    expect(formulaBonus("pierce", 35, secrets(["jeongsik", 35.4]))).toBeCloseTo(35.4, 9);
    expect(formulaBonus("pierce", 20, secrets(["jeongsik", 35.4]))).toBeCloseTo(20.228571, 5);
  });

  it("정식: 완성 주문의 관통이 n%가 된다(아레나는 같은 비율로)", () => {
    const worn = secrets(["jeongsik", 49]);
    expect(formulaBonus("pierce", 35, worn)).toBe(49);
    expect(formulaBonus("pierce", 20, worn)).toBe(28);
    expect(formulaBonus("damage", 50, worn)).toBe(50);
    expect(formulaBonus("haste", 20, undefined)).toBe(20);
  });
});

describe("원초 증폭(초변·초극)", () => {
  const stats = (worn: ReturnType<typeof secrets>, critChancePct: number, equipmentMagicSkillCritDmgPct: number) =>
    withSkillSecretPassives({ ...base, critChancePct, equipmentMagicSkillCritDmgPct, skillSecrets: worn }).equipmentMagicSkillCritDmgPct;

  it("초변: 치명타 확률 1%마다 마법 스킬 치명타 피해 0.5%, 상한 n%", () => {
    expect(stats(secrets(["chobyeon", 66]), 100, 60)).toBe(50);
    expect(stats(secrets(["chobyeon", 66]), 170, 10)).toBe(66);
    expect(stats(secrets(["chobyeon", 58]), 170, 70)).toBe(58);
  });

  it("초극: 변환 상한이 n%p 늘어난다", () => {
    expect(stats(secrets(["chogeuk", 15]), 30, 60)).toBeCloseTo(72, 9);
    expect(stats(secrets(), 30, 60)).toBe(60);
  });
});

describe("수련(전념·면려)", () => {
  it("전념: 숙달 포인트를 더 주지 않는다", () => {
    expect(secretProfPerKillBonus(1, secrets(["jeonnyeom", 4]), () => 0)).toBe(0);
    expect(secretProfPerKillBonus(1, undefined, () => 0)).toBe(1);
  });

  it("면려: n% 확률로 숙달 포인트를 하나 더 준다", () => {
    const worn = secrets(["myeollyeo", 30]);
    expect(secretProfPerKillBonus(1, worn, () => 0.29)).toBe(2);
    expect(secretProfPerKillBonus(1, worn, () => 0.31)).toBe(1);
  });
});
