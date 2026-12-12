// 피에 물든 망자 — 출혈 사냥 효과를 바꾸는 비결과 전용 처리(파상·열조·난조·혈취·포만).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { initialBattleState, type PlayerCombat } from "./engine";
import { applySkillHealing } from "./engine.skillHealing";
import { pveSecretModifier } from "./skillSecretContext";
import { skillSecretDefinition } from "./skillSecretDefinitions";
import { bloodScentBonusPct, equippedBleedHunt, NANJO_LOG_TEXT } from "./skillSecretHooks";
import { secretExtraHit } from "./skillSecretJudgements";
import { venomSecretDots, YEOLJO_LOG_TEXT } from "./skillSecretVenom";

afterEach(() => vi.restoreAllMocks());

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, lukStat: 300, magicAtk: 100, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
const bleed = (stacks: number) => ({ tag: "bleed", label: "출혈", stacks, maxStacks: 10, turns: 3, flatPerStack: 10, atkCoefPerStack: 0, pctMaxHpPerStack: 0, sourceAtk: 0 }) as never;

describe("출혈 사냥 효과를 바꾸는 비결", () => {
  const hunt = (skillId: keyof typeof V2_SKILLS, ...worn: [string, number][]) => equippedBleedHunt(skillId, secrets(...worn));

  it("비결이 없으면 카탈로그 값 그대로이고, 패시브가 아니면 없다", () => {
    expect(equippedBleedHunt("v2c_bloodtracker_reading", undefined)).toBe(V2_SKILLS.v2c_bloodtracker_reading.bleedHunt);
    expect(equippedBleedHunt("v2c_beastwarrior_reopen", undefined)).toBeUndefined();
    expect(equippedBleedHunt("v2c_warrior_strike", undefined)).toBeUndefined();
  });

  it("혈감: 방어 관통이 n%가 된다 / 추혈: 8중첩부터 걸리고 n%가 된다", () => {
    expect(hunt("v2c_bloodtracker_reading", ["hyeolgam", 20])).toEqual({ minStacks: 10, directPhysicalPenetrationPct: 20 });
    expect(hunt("v2c_bloodtracker_reading", ["chuhyeol", 11])).toEqual({ minStacks: 8, directPhysicalPenetrationPct: 11 });
  });

  it("예후·탐지: 예민한 후각의 출혈 조건부 적중도를 거둔다", () => {
    expect(hunt("v2c_beastwarrior_keenscent", ["yehu", 6])).toEqual({ minStacks: 5, directPhysicalAccuracyPct: 0 });
    expect(hunt("v2c_beastwarrior_keenscent", ["tamji", 8])).toEqual({ minStacks: 5, directPhysicalAccuracyPct: 0 });
  });

  it("거혈: 거수의 혈육의 출혈 10중첩 피해 증가가 n%가 된다", () => {
    expect(hunt("v2c_behemoth_flesh", ["geohyeol", 15])).toEqual({ minStacks: 10, directPhysicalDamagePct: 15 });
  });

  it("맹수: 출혈을 늘리지 않고 피해 증가가 n%가 된다 / 장혈: 늘릴 확률이 n%가 된다", () => {
    const apex = V2_SKILLS.v2c_primalpredator_apex.bleedHunt!;
    expect(hunt("v2c_primalpredator_apex", ["maengsu", 22])).toEqual({ minStacks: 10, directPhysicalDamagePct: 22 });
    expect(hunt("v2c_primalpredator_apex", ["janghyeol", 60])).toEqual({
      ...apex,
      directPhysicalHitBleedExtend: { ...apex.directPhysicalHitBleedExtend!, chancePct: 60 },
    });
  });

  it("혈막: 피의 양식이 출혈 피해로 회복하지 않는다", () => {
    expect(hunt("v2c_predator_bloodnourishment", ["hyeolmak", 7])).toEqual({ minStacks: 10, bleedTickHealMaxHpPct: 0 });
  });
});

describe("파상: 상처 덧내기가 출혈을 덧내지 않고 출혈 중인 적에게 피해가 n% 늘어난다", () => {
  const REOPEN = V2_SKILLS.v2c_beastwarrior_reopen;
  const worn = secrets(["pasang", 20]);

  it("출혈을 덧내는 사냥 효과가 사라진다", () => {
    expect(skillSecretDefinition(REOPEN, worn).bleedHunt).toBeUndefined();
    expect(skillSecretDefinition(REOPEN, secrets()).bleedHunt).toBe(REOPEN.bleedHunt);
  });

  it("출혈이 걸린 적에게 상처 덧내기를 쓸 때만 늘어난다", () => {
    const who = { ...base, skillSecrets: worn };
    const skills = { learned: [REOPEN.id], equipped: [REOPEN.id] } as V2SkillsState;
    const start = initialBattleState(who, dummy, "가", skills);
    const bled = { ...start, enemyV2Dots: [bleed(1)] };
    const dealt = (s: typeof start, castSkillId = REOPEN.id as string) =>
      pveSecretModifier(s, who, "damagePct", { attack: "physicalSkill", castSkillId: castSkillId as never });
    expect(dealt(start)).toBe(0);
    expect(dealt(bled)).toBe(20);
    expect(dealt(bled, "v2c_warrior_strike")).toBe(0);
  });
});

describe("연속 할퀴기(열조·난조)", () => {
  const CLAW = V2_SKILLS.v2c_beastkin_clawflurry;

  it("열조: 두 번만 할퀴고(연타 그대로) 출혈은 그대로 걸며 n% 확률로 1중첩을 더 건다", () => {
    const worn = secrets(["yeoljo", 30]);
    const def = skillSecretDefinition(CLAW, worn);
    expect(def.effects.filter((effect) => effect.kind === "damage")).toEqual([CLAW.effects[0], CLAW.effects[1]]);
    expect(def.effects.find((effect) => effect.kind === "dot")).toMatchObject({ tag: "bleed", stacks: 2 });

    vi.spyOn(Math, "random").mockReturnValue(0.29);
    expect(venomSecretDots([bleed(2)], CLAW.id, worn, true, 0)).toEqual({ dots: [bleed(3)], notes: [YEOLJO_LOG_TEXT] });
    expect(venomSecretDots([bleed(2)], CLAW.id, worn, false, 0).dots).toEqual([bleed(2)]);
    expect(venomSecretDots([bleed(2)], "v2c_beastwarrior_reopen", worn, true, 0).dots).toEqual([bleed(2)]);
    vi.spyOn(Math, "random").mockReturnValue(0.31);
    expect(venomSecretDots([bleed(2)], CLAW.id, worn, true, 0)).toEqual({ dots: [bleed(2)], notes: [] });
  });

  it("난조: n% 확률로 할퀴기 한 번만큼의 피해를 더 준다", () => {
    const worn = secrets(["nanjo", 30]);
    vi.spyOn(Math, "random").mockReturnValue(0.29);
    expect(secretExtraHit(CLAW.id, worn, 900)).toEqual({ damage: 300, text: NANJO_LOG_TEXT });
    expect(secretExtraHit("v2c_warrior_strike", worn, 900).damage).toBe(0);
    vi.spyOn(Math, "random").mockReturnValue(0.31);
    expect(secretExtraHit(CLAW.id, worn, 900).damage).toBe(0);
  });
});

describe("혈취: 피 냄새가 출혈을 5중첩까지만 세고 중첩당 피해 증가가 n%가 된다", () => {
  it("비결이 없으면 20%에서 멈춘다", () => {
    expect(bloodScentBonusPct(10, 2, undefined)).toBe(20);
    expect(bloodScentBonusPct(10, 3, undefined)).toBe(20);
    expect(bloodScentBonusPct(undefined, 2, undefined)).toBe(0);
  });

  it("다섯 중첩까지만 세고 20% 상한을 받지 않는다", () => {
    const worn = secrets(["hyeolchwi", 5.5]);
    expect(bloodScentBonusPct(3, 5.5, worn)).toBeCloseTo(16.5, 9);
    expect(bloodScentBonusPct(10, 5.5, worn)).toBeCloseTo(27.5, 9);
  });
});

describe("포만: 원시 포식의 넘친 회복량 n%가 보호막이 된다", () => {
  it("원시 포식에만 걸린다", () => {
    const heal = (skillId: string) =>
      applySkillHealing({
        hp: 950_000, maxHp: 1_000_000, player: { ...base, skillSecrets: secrets(["poman", 40]) }, playerName: "가",
        skillName: "원시 포식", skillId, skillHeal: 150_000, passiveHeal: 0, log: [],
      });
    expect(heal("v2c_primalpredator_primalfeast")).toMatchObject({ hp: 1_000_000, shield: 40_000 });
    expect(heal("v2c_predator_devour").shield).toBe(0);
  });
});
