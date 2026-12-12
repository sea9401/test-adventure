import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 1_000, magicAtk: 5_000, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const withSecret = (kindId: string, value: number): PlayerCombat => ({
  ...base,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });

type PveState = ReturnType<typeof initialBattleState>;
type PvpState = ReturnType<typeof initialBattleStatePvP>;

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PveState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleState(player, dummy, "냉기", skills));
  const out = applyPlayerV2SkillCast(before, player, buffs);
  vi.restoreAllMocks();
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PvpState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleStatePvP(player, base, "가", "나", skills, { learned: [], equipped: [] }));
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  vi.restoreAllMocks();
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

describe("빙쇄 비결(빙하진)", () => {
  const skills = only("v2c_frostmage_glacier");

  it("PvE: 한기를 3중첩 쌓고 피해가 비결 수치가 된다", () => {
    const plain = castPve(base, skills);
    const secret = castPve(withSecret("binswae", 98), skills);
    expect(plain.out.state.stacks.enemyFrostChillStacks).toBe(2);
    expect(secret.out.state.stacks.enemyFrostChillStacks).toBe(3);
    expect(secret.dealt / plain.dealt).toBeCloseTo(0.98, 2);
  });

  it("PvP: 한기를 3중첩 쌓고 피해가 비결 수치가 된다", () => {
    const plain = castPvp(base, skills);
    const secret = castPvp(withSecret("binswae", 98), skills);
    expect(plain.out.state.p2.stacks.frostChillStacks).toBe(2);
    expect(secret.out.state.p2.stacks.frostChillStacks).toBe(3);
    expect(secret.dealt / plain.dealt).toBeCloseTo(0.98, 2);
  });
});

describe("동결 비결(빙점 지배)", () => {
  it("빙결 지연 40%를 버리고 빙결 피해가 비결 수치가 된다(능력치 단계라 PvE·PvP 공통)", () => {
    const derive = (skillSecretsRaw?: unknown) =>
      derivePlayerCombatV2FromSaves({
        character: { class: "mage", level: 100 },
        equipmentSave: {},
        proficiencyRaw: {},
        skillsRaw: only("v2c_cryomancer_freezingpoint"),
        skillSecretsRaw,
      })!.player;
    const plain = derive();
    const secret = derive({
      items: [{ iid: "s", kindId: "donggyeol", grade: "apex", value: 114, bound: true, locked: false, obtainedAt: "", seen: true }],
      slots: ["s", null, null],
    });
    expect(plain.freezeDelayPct).toBe(40);
    expect(secret.freezeDelayPct ?? 0).toBe(0);
    expect((secret.freezeDamagePct ?? 0) - (plain.freezeDamagePct ?? 0)).toBe(114 - 50);
  });
});

describe("영옥 비결(영겁빙옥)", () => {
  const skills = only("v2c_frostsovereign_eternalprison");
  const chilledPve = (stacks: number) => (s: PveState) => ({ ...s, stacks: { ...s.stacks, enemyFrostChillStacks: stacks } });
  const chilledPvp = (stacks: number) => (s: PvpState) => ({ ...s, p2: { ...s.p2, stacks: { ...s.p2.stacks, frostChillStacks: stacks } } });
  const frozenPve = (s: PveState) => ({ ...s, stacks: { ...s.stacks, skillSecretRuntime: { frozenAtEnemyAction: s.turn.enemyPhasesCompleted } } });
  const frozenPvp = (s: PvpState) => ({
    ...s,
    p1: { ...s.p1, stacks: { ...s.p1.stacks, skillSecretRuntime: { frozenAtEnemyAction: s.p2.turn.completedPlayerTurns } } },
  });

  it("PvE: 한기를 2중첩 쌓고 빙결 중인 적에게 피해가 늘어난다", () => {
    const secret = withSecret("yeongok", 50);
    expect(castPve(base, skills).out.state.stacks.enemyFrostChillStacks).toBe(4);
    expect(castPve(secret, skills).out.state.stacks.enemyFrostChillStacks).toBe(2);
    expect(castPve(secret, skills, chilledPve(3)).out.state.stacks.skillSecretRuntime?.frozenAtEnemyAction).toBe(0);
    expect(castPve(secret, skills, frozenPve).dealt / castPve(secret, skills).dealt).toBeCloseTo(1.5, 2);
  });

  it("PvP: 한기를 2중첩 쌓고 빙결 중인 상대에게 피해가 늘어난다", () => {
    const secret = withSecret("yeongok", 50);
    expect(castPvp(secret, skills).out.state.p2.stacks.frostChillStacks).toBe(2);
    expect(castPvp(secret, skills, chilledPvp(3)).out.state.p1.stacks.skillSecretRuntime?.frozenAtEnemyAction).toBe(0);
    expect(castPvp(secret, skills, frozenPvp).dealt / castPvp(secret, skills).dealt).toBeCloseTo(1.5, 2);
  });
});
