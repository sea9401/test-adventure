// 재생 군체 — 전용 처리가 있는 종류(성축·성계·성막·자광·호신·서원)와 새 조건을 쓰는 종류(낙염·서광·성갑).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { applySkillHealing } from "./engine.skillHealing";
import { tickHolyPower } from "./holyPower";
import { tickHolyPowerPve, tickHolyPowerPvp } from "./holyPowerAdapters";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";
import { pveSecretModifier, pvpSecretModifier } from "./skillSecretContext";

afterEach(() => vi.restoreAllMocks());

const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, magicAtk: 5_000, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 100_000, maxMp: 100_000,
};
const secrets = (kindId: string, value: number) => [skillSecretCombatEffect(kindId, value)];
const withSecret = (kindId: string, value: number, patch: Partial<PlayerCombat> = {}): PlayerCombat => ({
  ...base, ...patch, skillSecrets: secrets(kindId, value),
});
type Pve = ReturnType<typeof initialBattleState>;
type Pvp = ReturnType<typeof initialBattleStatePvP>;
const only = (id: string): V2SkillsState => ({
  learned: [id], equipped: [id],
  pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: id } }] },
} as V2SkillsState);
const pveCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: Pve) => Pve = (s) => s) => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const before = patch(initialBattleState(who, dummy, "가", skills));
  const after = applyPlayerV2SkillCast(before, who, buffs).state;
  vi.restoreAllMocks();
  return { before, after, damage: before.enemyHp - after.enemyHp };
};
const pvpCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: Pvp) => Pvp = (s) => s) => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const before = patch(initialBattleStatePvP(who, base, "가", "나", skills, skills));
  const after = castV2SkillOnAttackerTurnPvP(before, "p1").state;
  vi.restoreAllMocks();
  return { before, after, damage: before.p2.hp - after.p2.hp };
};

describe("성축(성역 선포): 체력을 회복하지 않고 행동마다 얻는 성력이 n", () => {
  it("성력 n을 얻고 회복 비율은 0이다. 성역이 없으면 아무것도 얻지 않는다", () => {
    expect(tickHolyPower({ power: 0, sanctuaryTurns: 4 })).toMatchObject({ healPct: 4, gained: 10 });
    expect(tickHolyPower({ power: 0, sanctuaryTurns: 4 }, 16)).toMatchObject({
      healPct: 0, gained: 16, active: true, state: { power: 16, sanctuaryTurns: 3 },
    });
    expect(tickHolyPower({ power: 90, sanctuaryTurns: 4 }, 16).state.power).toBe(100);
    expect(tickHolyPower({ power: 0, sanctuaryTurns: 0 }, 16)).toMatchObject({ gained: 0, active: false });
  });

  const skills = only("v2c_radiantknight_verdict");
  const hurt = { hp: 500_000 };

  it("PvE·PvP: 성역이 도는 동안 체력은 그대로고 성력이 n씩 오른다", () => {
    const sanctuary = <S extends { holyPower?: unknown }>(stacks: S): S => ({ ...stacks, holyPower: { power: 0, sanctuaryTurns: 4 } });
    const pve = (who: PlayerCombat) => {
      const start = initialBattleState(who, dummy, "가", skills);
      return tickHolyPowerPve({ ...start, stacks: sanctuary(start.stacks) }, who, "가");
    };
    expect(pve({ ...base, ...hurt })).toMatchObject({ playerHp: 540_000, stacks: { holyPower: { power: 10 } } });
    expect(pve(withSecret("seongchuk", 16, hurt))).toMatchObject({ playerHp: 500_000, stacks: { holyPower: { power: 16, sanctuaryTurns: 3 } } });
    const start = initialBattleStatePvP(withSecret("seongchuk", 16), base, "가", "나", skills, skills);
    const pvp = tickHolyPowerPvp({ ...start, p1: { ...start.p1, hp: 500_000, stacks: sanctuary(start.p1.stacks) } }, "p1");
    expect(pvp.p1).toMatchObject({ hp: 500_000, stacks: { holyPower: { power: 16, sanctuaryTurns: 3 } } });
  });
});

describe("새 조건: 성역(성계)·성력(서광)·지속 피해 취약(낙염)·회복 뒤(서원)", () => {
  const skills = only("v2c_warrior_strike");
  const pve = (who: PlayerCombat, patch: (s: Pve) => Pve) => patch(initialBattleState(who, dummy, "가", skills));
  const holy = (power: number, sanctuaryTurns: number) => (s: Pve): Pve => ({ ...s, stacks: { ...s.stacks, holyPower: { power, sanctuaryTurns } } });

  it("성계: 성역이 이어지는 동안만 받는 피해가 n% 줄어든다(PvE·PvP)", () => {
    const who = withSecret("seonggye", 5);
    const taken = (s: Pve) => pveSecretModifier(s, who, "damageTakenReductionPct", { attack: "incoming" });
    expect(taken(pve(who, holy(0, 2)))).toBe(5);
    expect(taken(pve(who, holy(100, 0)))).toBe(0);
    const start = initialBattleStatePvP(who, base, "가", "나", skills, skills);
    const on = { ...start.p1, stacks: { ...start.p1.stacks, holyPower: { power: 0, sanctuaryTurns: 1 } } };
    expect(pvpSideDamageTakenReductionPct(on, start.p2)).toBe(5);
    expect(pvpSideDamageTakenReductionPct(start.p1, start.p2)).toBe(0);
  });

  it("서광: 성력이 50 이상일 때만 직접 피해가 n% 늘어난다", () => {
    const who = withSecret("seogwang", 8);
    const dealt = (s: Pve) => pveSecretModifier(s, who, "damagePct", { attack: "physicalSkill" });
    expect(dealt(pve(who, holy(50, 0)))).toBe(8);
    expect(dealt(pve(who, holy(40, 4)))).toBe(0);
  });

  it("낙염: 적에게 지속 피해 취약이 걸려 있는 동안만 지속 피해가 n% 늘어난다(PvE·PvP)", () => {
    const who = withSecret("nagyeom", 10);
    const dot = (turns: number) =>
      pveSecretModifier(pve(who, (s) => ({ ...s, stacks: { ...s.stacks, enemyDotVulnTurns: turns } })), who, "dotDamagePct", { attack: "dot" });
    expect(dot(2)).toBe(10);
    expect(dot(0)).toBe(0);
    const start = initialBattleStatePvP(who, base, "가", "나", skills, skills);
    const vuln = { ...start.p2, stacks: { ...start.p2.stacks, dotVulnTurns: 2 } };
    expect(pvpSecretModifier(start.p1, vuln, "dotDamagePct", { attack: "dot" })).toBe(10);
    expect(pvpSecretModifier(start.p1, start.p2, "dotDamagePct", { attack: "dot" })).toBe(0);
  });

  it("서원: 회복 스킬을 쓴 뒤 2행동 동안만 받는 피해가 n% 줄어든다", () => {
    const heal = only("v2c_templar_smite");
    const who = withSecret("seowon", 6);
    const taken = (s: Pve) => pveSecretModifier(s, who, "damageTakenReductionPct", { attack: "incoming" });
    const start = initialBattleState(who, dummy, "가", heal);
    expect(taken(start)).toBe(0);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const cast = applyPlayerV2SkillCast(start, who, buffs).state;
    vi.restoreAllMocks();
    const after = (actions: number): Pve => ({ ...cast, turn: { ...cast.turn, completedPlayerTurns: start.turn.completedPlayerTurns + actions } });
    expect(taken(after(1))).toBe(6);
    expect(taken(after(2))).toBe(6);
    expect(taken(after(3))).toBe(0);
    // PvP도 같은 표시를 남긴다.
    const pvp = pvpCast(who, heal).after.p1;
    expect(pvp.stacks.skillSecretRuntime?.healAction).toBe(pvp.turn.completedPlayerTurns);
  });
});

describe("넘친 회복과 회복량으로 얻는 보호막(성막·자광·호신)", () => {
  const heal = (who: PlayerCombat, hp: number, amount: number, skillId = "v2c_templar_smite") =>
    applySkillHealing({
      hp, maxHp: 1_000_000, player: who, playerName: "가", skillName: "심판의 빛", skillId,
      skillHeal: amount, passiveHeal: 0, log: [],
    });

  it("성막: 회복 스킬의 넘친 회복량 n%가 보호막이 된다. 체력이 가득이어도 된다", () => {
    expect(heal(base, 950_000, 100_000).shield).toBe(0);
    expect(heal(withSecret("seongmak", 20), 950_000, 100_000)).toMatchObject({ hp: 1_000_000, shield: 10_000 });
    expect(heal(withSecret("seongmak", 20), 1_000_000, 100_000).shield).toBe(20_000);
    expect(heal(withSecret("seongmak", 20), 500_000, 100_000).shield).toBe(0);
  });

  it("자광: 심판의 빛이 실제로 회복한 체력의 n%만큼 보호막을 얻는다", () => {
    expect(heal(withSecret("jagwang", 50), 500_000, 100_000).shield).toBe(50_000);
    expect(heal(withSecret("jagwang", 50), 950_000, 100_000).shield).toBe(25_000);
    expect(heal(withSecret("jagwang", 50), 1_000_000, 100_000).shield).toBe(0);
    expect(heal(withSecret("jagwang", 50), 500_000, 100_000, "v2c_crusader_judgment").shield).toBe(0);
  });

  it("호신: 회복 스킬을 쓸 때 회복량의 n%만큼 보호막을 얻는다", () => {
    expect(heal(withSecret("hosin", 10), 500_000, 100_000)).toMatchObject({ hp: 600_000, shield: 10_000 });
    expect(heal(withSecret("hosin", 10), 1_000_000, 100_000).shield).toBe(10_000);
  });

  it("흡혈로 들어온 회복은 보호막이 되지 않는다", () => {
    const out = applySkillHealing({
      hp: 1_000_000, maxHp: 1_000_000, player: withSecret("seongmak", 20), playerName: "가", skillName: null,
      skillHeal: 0, passiveHeal: 100_000, log: [],
    });
    expect(out.shield).toBe(0);
  });

  it("PvE·PvP: 다친 채 심판의 빛을 쓰면 자광의 보호막이 생긴다", () => {
    const skills = only("v2c_templar_smite");
    const hurt = { hp: 500_000 };
    expect(pveCast({ ...base, ...hurt }, skills).after.stacks.playerShield).toBe(0);
    expect(pveCast(withSecret("jagwang", 50, hurt), skills).after.stacks.playerShield).toBeGreaterThan(0);
    const pvp = pvpCast(withSecret("jagwang", 50), skills, (s) => ({ ...s, p1: { ...s.p1, hp: 500_000 } })).after.p1;
    expect(pvp.stacks.playerShield).toBeGreaterThan(0);
  });
});

describe("성갑(성전의 심판): 받는 피해 감소가 5행동 동안 n%", () => {
  it("PvE·PvP", () => {
    const skills = only("v2c_crusader_judgment");
    expect(pveCast(base, skills).after.stacks).toMatchObject({ skillDmgReducePct: 6, skillDmgReduceTurns: 3 });
    expect(pveCast(withSecret("seonggap", 10), skills).after.stacks).toMatchObject({ skillDmgReducePct: 10, skillDmgReduceTurns: 5 });
    expect(pvpCast(withSecret("seonggap", 10), skills).after.p1.stacks).toMatchObject({ skillDmgReducePct: 10, skillDmgReduceTurns: 5 });
  });
});
