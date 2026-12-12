import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { ironWallDamageReductionPct } from "./fortressKnight";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";
import { skillTargetMagicDef } from "./engine.pvpStats";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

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
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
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

  it("PvE: 세 번 막기와 감소 30%는 그대로, 걸 때 비결 확률로 한 번 더 막는다", () => {
    const cast = (player: PlayerCombat, roll: number) => {
      vi.spyOn(Math, "random").mockReturnValue(roll);
      const state = applyPlayerV2SkillCast(initialBattleState(player, dummy, "철옹", skills), player, buffs).state;
      vi.restoreAllMocks();
      return state;
    };
    expect(cast(base, 0).stacks.ironWallReflectCharges).toBe(3);
    const hit = cast(withSecret("cheolong", 22), 0.21);
    expect(hit.stacks.ironWallReflectCharges).toBe(4);
    expect(hit.log.some((entry) => entry.text.includes("철벽 반사 4회 준비"))).toBe(true);
    expect(cast(withSecret("cheolong", 22), 0.22).stacks.ironWallReflectCharges).toBe(3);
    expect(ironWallDamageReductionPct(4)).toBe(30);
  });

  it("PvP: 걸 때 비결 확률로 한 번 더 막고 받는 피해 감소는 30%다", () => {
    const cast = (roll: number) => {
      vi.spyOn(Math, "random").mockReturnValue(roll);
      const player = withSecret("cheolong", 22);
      const state = castV2SkillOnAttackerTurnPvP(
        initialBattleStatePvP(player, base, "가", "나", skills, skills),
        "p1",
      ).state;
      vi.restoreAllMocks();
      return state;
    };
    expect(cast(0.21).p1.stacks.ironWallReflectCharges).toBe(4);
    expect(cast(0.22).p1.stacks.ironWallReflectCharges).toBe(3);
    expect(pvpSideDamageTakenReductionPct(cast(0).p1)).toBe(30);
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
