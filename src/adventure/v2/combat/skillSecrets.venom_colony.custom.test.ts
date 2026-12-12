// 맹독 군락 — 전용 처리(급독·명의)와 새 조건(내게 지속 피해가 걸려 있는 동안: 독기), 독 스킬 정의 바꾸기(농침·급화·무간).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { initialBattleState, type PlayerCombat } from "./engine";
import { initialBattleStatePvP } from "./engine-pvp";
import { applySkillHealing } from "./engine.skillHealing";
import { pveSecretModifier, pvpSecretModifier } from "./skillSecretContext";
import { skillSecretDefinition } from "./skillSecretDefinitions";
import { baldokBurstDamage, baldokLogText } from "./skillSecretVenom";

afterEach(() => vi.restoreAllMocks());

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 300, lukStat: 5_000, magicAtk: 100, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
const POISON = V2_SKILLS.v2c_rogue_poison;
const skills = { learned: [POISON.id], equipped: [POISON.id] } as V2SkillsState;
const poisonDot = (stacks: number) => ({ tag: "poison", label: "중독", stacks, maxStacks: 10, turns: 5, flatPerStack: 100, atkCoefPerStack: 0, pctMaxHpPerStack: 0, sourceAtk: 0 }) as never;

describe("독 스킬 정의(농침·급화·무간)", () => {
  const dotOf = (effects: readonly { kind: string }[]) => effects.find((effect) => effect.kind === "dot") as unknown as Record<string, number>;
  const payoffs = (effects: readonly { kind: string }[]) => effects.filter((effect) => effect.kind === "stackPayoffDamage") as unknown as Record<string, number>[];

  it("농침: 독침이 중독을 1중첩만 걸고 중첩당 피해가 n%가 된다", () => {
    const before = dotOf(POISON.effects);
    const after = dotOf(skillSecretDefinition(POISON, secrets(["nongchim", 150])).effects);
    expect(after.stacks).toBe(1);
    expect(after.flatPerStack).toBeCloseTo(before.flatPerStack * 1.5, 9);
    expect(after.pctMaxHpPerStack).toBeCloseTo(before.pctMaxHpPerStack * 1.5, 9);
  });

  it("급화: 만독개화가 중독을 3중첩만 심고 독 깊이에 따른 추가 피해가 n% 늘어난다", () => {
    const MUTATION = V2_SKILLS.v2c_myriadvenom_mutation;
    const def = skillSecretDefinition(MUTATION, secrets(["geupwa", 20]));
    expect(dotOf(def.effects).stacks).toBe(3);
    const [before] = payoffs(MUTATION.effects);
    const [after] = payoffs(def.effects);
    expect(after.perStackFlat).toBeCloseTo(before.perStackFlat * 1.2, 9);
    expect(after.spCostPerStackFlat).toBeCloseTo(before.spCostPerStackFlat * 1.2, 9);
    expect(after.statCoef).toBe(before.statCoef);
  });

  it("무간: 무저갱 개방이 지속 피해 증가를 걸지 않고 중첩에 따른 추가 피해가 n% 늘어난다", () => {
    const ABYSS = V2_SKILLS.v2c_abaddon_abyss;
    const def = skillSecretDefinition(ABYSS, secrets(["mugan", 30]));
    expect(def.effects.some((effect) => effect.kind === "enemyDotVuln")).toBe(false);
    expect(payoffs(def.effects).map((effect) => effect.perStackFlat)).toEqual(
      payoffs(ABYSS.effects).map((effect) => expect.closeTo(effect.perStackFlat * 1.3, 9)),
    );
  });
});

describe("급독: 중독을 걸 때 그 독의 1회분 피해 n%를 바로 준다", () => {
  const burst = (castSkillId: "v2c_rogue_poison" | "v2c_warrior_strike", worn: ReturnType<typeof secrets>, landed = true) =>
    baldokBurstDamage({
      castSkillId, effects: worn, landed, targetDots: [poisonDot(4)], targetMaxHp: 1_000_000,
      dotVulnPct: 0, magicVulnStacks: 0, statusDamageReductionPct: 0,
    });

  it("중독을 거는 스킬이 맞았을 때만 터진다", () => {
    const worn = secrets(["geupdok", 50]);
    expect(burst("v2c_rogue_poison", worn)).toBe(200);
    expect(burst("v2c_rogue_poison", worn, false)).toBe(0);
    expect(burst("v2c_warrior_strike", worn)).toBe(0);
    expect(burst("v2c_rogue_poison", secrets())).toBe(0);
  });

  it("전투 기록에 터진 비결의 이름이 붙는다", () => {
    expect(baldokLogText(200, secrets(["geupdok", 50]), "v2c_rogue_poison")).toBe("[급독 비결] 중독 1회분이 바로 터져 200 피해를 입혔다.");
    expect(baldokLogText(200, secrets(["baldok", 135]), "v2c_myriadvenom_mutation")).toContain("[발독 비결]");
    expect(baldokLogText(200, secrets(["baldok", 135], ["geupdok", 50]), "v2c_myriadvenom_mutation")).toContain("[발독·급독 비결]");
  });
});

describe("독기: 내게 지속 피해가 걸려 있는 동안 직접 피해가 n% 늘어난다", () => {
  it("PvE·PvP", () => {
    const who = { ...base, skillSecrets: secrets(["dokgi", 8]) };
    const start = initialBattleState(who, dummy, "가", skills);
    const dealt = (s: typeof start) => pveSecretModifier(s, who, "damagePct", { attack: "physicalSkill" });
    expect(dealt(start)).toBe(0);
    expect(dealt({ ...start, playerV2Dots: [poisonDot(1)] })).toBe(8);
    const pvp = initialBattleStatePvP(who, base, "가", "나", skills, skills);
    expect(pvpSecretModifier(pvp.p1, pvp.p2, "damagePct", { attack: "physicalSkill" })).toBe(0);
    expect(pvpSecretModifier({ ...pvp.p1, v2Dots: [poisonDot(1)] }, pvp.p2, "damagePct", { attack: "physicalSkill" })).toBe(8);
  });
});

describe("명의: 현장 처치가 회복한 체력의 n%만큼 보호막을 얻는다", () => {
  it("현장 처치에만 걸린다", () => {
    const heal = (skillId: string) =>
      applySkillHealing({
        hp: 500_000, maxHp: 1_000_000, player: { ...base, skillSecrets: secrets(["myeongui", 40]) }, playerName: "가",
        skillName: "현장 처치", skillId, skillHeal: 100_000, passiveHeal: 0, log: [],
      });
    expect(heal("v2c_fieldmedic_treatment")).toMatchObject({ hp: 600_000, shield: 40_000 });
    expect(heal("v2c_survivor_firstaid").shield).toBe(0);
  });
});
