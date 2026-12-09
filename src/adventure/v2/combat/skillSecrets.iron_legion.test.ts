import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { ironWallDamageReductionPct } from "./fortressKnight";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";
import { skillTargetMagicDef } from "./engine.pvpStats";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 600_000, maxHp: 1_000_000, atk: 100, strStat: 100, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 100_000, maxMp: 100_000,
};
const withSecret = (kindId: string, value: number): PlayerCombat => ({
  ...base,
  skillSecrets: [{ kindId: kindId as never, value }],
});

describe("결사 비결(극한일격)", () => {
  const skills: V2SkillsState = {
    learned: ["v2c_ruinblade_limitstrike", "v2c_ruinblade_oneintent"],
    equipped: ["v2c_ruinblade_limitstrike", "v2c_ruinblade_oneintent"],
  };

  it("PvE: 체력 60%에서 비결 66이면 검의 두 개, 없으면 한 개", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const run = (player: PlayerCombat) =>
      applyPlayerV2SkillCast(initialBattleState(player, dummy, "결사", skills), player, buffs)
        .state.stacks.tier7?.swordIntent;
    expect(run(base)).toBe(1);
    expect(run(withSecret("gyeolsa", 66))).toBe(2);
  });

  it("PvP: 체력 60%에서 비결 66이면 검의 두 개, 없으면 한 개", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const run = (player: PlayerCombat) =>
      castV2SkillOnAttackerTurnPvP(
        initialBattleStatePvP(player, base, "가", "나", skills, skills),
        "p1",
      ).state.p1.stacks.tier7?.swordIntent;
    expect(run(base)).toBe(1);
    expect(run(withSecret("gyeolsa", 66))).toBe(2);
  });
});

describe("철옹 비결(철벽 태세)", () => {
  const skills: V2SkillsState = { learned: ["v2c_ironknight_guard"], equipped: ["v2c_ironknight_guard"] };

  it("PvE: 네 번 막고 횟수마다 받는 피해 감소가 비결 수치가 된다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const cast = (player: PlayerCombat) =>
      applyPlayerV2SkillCast(initialBattleState(player, dummy, "철옹", skills), player, buffs).state;
    expect(cast(base).stacks.ironWallReflectCharges).toBe(3);
    const after = cast(withSecret("cheolong", 28));
    expect(after.stacks.ironWallReflectCharges).toBe(4);
    expect(after.log.some((entry) => entry.text.includes("철벽 반사 4회 준비"))).toBe(true);
    expect(ironWallDamageReductionPct(4, withSecret("cheolong", 28).skillSecrets)).toBe(28);
    expect(ironWallDamageReductionPct(3, base.skillSecrets)).toBe(30);
  });

  it("PvP: 네 번 막고 받는 피해 감소가 비결 수치가 된다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const player = withSecret("cheolong", 28);
    const state = castV2SkillOnAttackerTurnPvP(
      initialBattleStatePvP(player, base, "가", "나", skills, skills),
      "p1",
    ).state;
    expect(state.p1.stacks.ironWallReflectCharges).toBe(4);
    expect(pvpSideDamageTakenReductionPct(state.p1)).toBe(28);
  });
});

describe("간파 비결(갑주 간파 I)", () => {
  const derive = (skillSecretsRaw?: unknown) =>
    derivePlayerCombatV2FromSaves({
      character: { class: "warrior", level: 100 },
      equipmentSave: {},
      proficiencyRaw: {},
      skillsRaw: { learned: ["v2c_veteran_armorinsight"], equipped: ["v2c_veteran_armorinsight"] },
      skillSecretsRaw,
    })!.player;
  const secrets = {
    items: [{ iid: "g", kindId: "ganpa", grade: "apex", value: 8, bound: true, locked: false, obtainedAt: "", seen: true }],
    slots: ["g", null, null],
  };

  it("PvE: 마법 공격에도 적 마법 방어를 비결 수치만큼 낮춘다", () => {
    expect(derive().enemyMagicDefReductionPct ?? 0).toBe(0);
    expect(derive(secrets).enemyMagicDefReductionPct).toBe(8);
    expect(derive(secrets).enemyPhysicalDefReductionPct).toBe(derive().enemyPhysicalDefReductionPct);
  });

  it("PvP: 상대 마법 방어 계산에 비결 수치가 들어간다", () => {
    const defender = { ...base, magicDef: 10_000 };
    const state = initialBattleStatePvP(derive(secrets), defender, "가", "나");
    const plain = initialBattleStatePvP(derive(), defender, "가", "나");
    expect(skillTargetMagicDef(state.p1, state.p2)).toBeLessThan(skillTargetMagicDef(plain.p1, plain.p2));
  });
});
