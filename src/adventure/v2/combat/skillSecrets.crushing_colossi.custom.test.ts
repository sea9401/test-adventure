// 분쇄 거상 — 새 조건(적에게 약화가 걸려 있는 동안: 무상)과 스킬 정의 바꾸기(무념·회생·구명·급구·사력·분출).
import { describe, expect, it } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { initialBattleState, type PlayerCombat } from "./engine";
import { initialBattleStatePvP } from "./engine-pvp";
import { pveSecretModifier, pvpSecretModifier } from "./skillSecretContext";
import { skillSecretDefinition } from "./skillSecretDefinitions";

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, lukStat: 300, magicAtk: 100, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
const kinds = (effects: readonly { kind: string }[]) => effects.map((effect) => effect.kind);
const one = (effects: readonly { kind: string }[], kind: string) => effects.find((effect) => effect.kind === kind) as unknown as Record<string, number>;

describe("무상: 무심검이 이미 약화가 걸린 적에게 피해를 n% 더 준다", () => {
  const FLASH = V2_SKILLS.v2c_swordsaint_flash;
  const who = { ...base, skillSecrets: secrets(["musang", 15]) };
  const skills = { learned: [FLASH.id], equipped: [FLASH.id] } as V2SkillsState;
  const weakened = { vit: { pct: 15, turns: 3 } } as never;
  const patch = { attack: "physicalSkill", castSkillId: FLASH.id } as const;

  it("PvE: 내가 적에게 건 약화가 남아 있을 때만", () => {
    const start = initialBattleState(who, dummy, "가", skills);
    expect(pveSecretModifier(start, who, "damagePct", patch)).toBe(0);
    expect(pveSecretModifier({ ...start, enemyV2Debuffs: weakened }, who, "damagePct", patch)).toBe(15);
    expect(pveSecretModifier({ ...start, enemyV2Debuffs: weakened }, who, "damagePct", { attack: "physicalSkill", castSkillId: "v2c_warrior_strike" })).toBe(0);
  });

  it("PvP: 상대에게 걸린 약화를 본다", () => {
    const pvp = initialBattleStatePvP(who, base, "가", "나", skills, skills);
    expect(pvpSecretModifier(pvp.p1, pvp.p2, "damagePct", patch)).toBe(0);
    expect(pvpSecretModifier(pvp.p1, { ...pvp.p2, v2SelfDebuffs: weakened }, "damagePct", patch)).toBe(15);
  });
});

describe("스킬 정의 바꾸기", () => {
  it("무념: 무심검이 행동 지연을 걸지 않고 방어 무시 피해가 n%가 된다", () => {
    const def = skillSecretDefinition(V2_SKILLS.v2c_swordsaint_flash, secrets(["munyeom", 30]));
    expect(kinds(def.effects)).not.toContain("enemyDelay");
    expect(one(def.effects, "damage").pierceDamagePct).toBe(30);
  });

  it("분출: 지맥 융기의 보호막이 절반이 되고 피해가 n%가 된다", () => {
    const def = skillSecretDefinition(V2_SKILLS.v2c_geomancer_upheaval, secrets(["bunchul", 120]));
    expect(one(def.effects, "shield").pctMaxHp).toBe(12);
    expect(one(def.effects, "damage").damagePct).toBe(120);
  });

  it("회생: 생환이 체력을 회복하지 않고 보호막이 최대 체력의 n%가 된다", () => {
    const def = skillSecretDefinition(V2_SKILLS.v2c_returner_survive, secrets(["hoesaeng", 30]));
    expect(kinds(def.effects)).toEqual(["shield"]);
    expect(one(def.effects, "shield")).toMatchObject({ pctMaxHp: 30, turns: 3 });
  });

  it("구명: 긴급 구조가 보호막을 주지 않고 3행동 동안 받는 피해를 n% 줄인다", () => {
    const def = skillSecretDefinition(V2_SKILLS.v2c_rescueexpert_rescue, secrets(["gumyeong", 12]));
    expect(kinds(def.effects)).toEqual(["heal", "selfBuffPct"]);
    expect(one(def.effects, "selfBuffPct")).toMatchObject({ target: "damageReduction", pct: 12, turns: 3 });
  });

  it("급구: 긴급 구조의 보호막이 5행동 동안 남고 최대 체력의 n%가 된다", () => {
    const def = skillSecretDefinition(V2_SKILLS.v2c_rescueexpert_rescue, secrets(["geupgu", 14]));
    expect(one(def.effects, "shield")).toMatchObject({ pctMaxHp: 14, turns: 5 });
  });

  it("사력: 사투가 체력을 회복하지 않는다", () => {
    const def = skillSecretDefinition(V2_SKILLS.v2c_extremesurvivor_struggle, secrets(["saryeok", 20]));
    expect(kinds(def.effects)).toEqual(["shield"]);
  });
});
