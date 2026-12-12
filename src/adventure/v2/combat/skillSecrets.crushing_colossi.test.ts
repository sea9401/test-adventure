import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 5_000, magicAtk: 5_000, strStat: 300, dexStat: 300, intStat: 300,
  def: 100, spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const foe: PlayerCombat = { ...base, def: 0, magicDef: 0, spd: 50 };
const withSecret = (player: PlayerCombat, kindId: string, value: number): PlayerCombat => ({
  ...player,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });

type PveState = ReturnType<typeof initialBattleState>;
type PvpState = ReturnType<typeof initialBattleStatePvP>;
type Runtime = PveState["stacks"]["skillSecretRuntime"];

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PveState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleState(player, dummy, "거신", skills));
  const out = applyPlayerV2SkillCast(before, player, buffs);
  vi.restoreAllMocks();
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PvpState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleStatePvP(player, foe, "가", "나", skills, { learned: [], equipped: [] }));
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  vi.restoreAllMocks();
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

describe("암벽 비결(지각진)", () => {
  const skills = only("v2c_earthmage_tectonic");

  it("PvE: 적 행동 지연을 걸지 않고 보호막이 비결 수치가 된다", () => {
    const plain = castPve(base, skills);
    const secret = castPve(withSecret(base, "ambyeok", 16), skills);
    expect(plain.out.enemyDelayPct).toBe(35);
    expect(secret.out.enemyDelayPct).toBe(0);
    expect(secret.out.state.stacks.playerShield / plain.out.state.stacks.playerShield).toBeCloseTo(16 / 6, 2);
  });

  it("PvP: 상대 행동 지연을 걸지 않고 보호막이 비결 수치가 된다", () => {
    const plain = castPvp(base, skills);
    const secret = castPvp(withSecret(base, "ambyeok", 16), skills);
    expect(plain.out.enemyDelayPct).toBe(35);
    expect(secret.out.enemyDelayPct).toBe(0);
    expect(secret.out.state.p1.stacks.playerShield / plain.out.state.p1.stacks.playerShield).toBeCloseTo(16 / 6, 2);
  });
});

describe("부동 비결(불동의 터)", () => {
  const skills = only("v2c_frostmage_glacier");
  const grounded: PlayerCombat = { ...base, shieldedMagicSkillDamagePct: 20 };
  const secret = withSecret(grounded, "budong", 22);
  const pveWith = (shield: number, runtime?: Runtime) => (s: PveState) => ({
    ...s, stacks: { ...s.stacks, playerShield: shield, ...(runtime ? { skillSecretRuntime: runtime } : {}) },
  });
  const pvpWith = (shield: number, runtime?: Runtime) => (s: PvpState) => ({
    ...s, p1: { ...s.p1, stacks: { ...s.p1.stacks, playerShield: shield, ...(runtime ? { skillSecretRuntime: runtime } : {}) } },
  });

  it("PvE: 보호막 조건 피해가 비결 수치가 되고 깨진 뒤 다음 시전 1번까지 남는다", () => {
    const bare = castPve(grounded, skills, pveWith(0)).dealt;
    expect(castPve(grounded, skills, pveWith(1_000)).dealt / bare).toBeCloseTo(1.2, 2);
    expect(castPve(secret, skills, pveWith(1_000)).dealt / bare).toBeCloseTo(1.22, 2);
    expect(castPve(secret, skills, pveWith(0)).dealt / bare).toBeCloseTo(1, 2);
    const grace = castPve(secret, skills, pveWith(0, { budongShielded: true }));
    expect(grace.dealt / bare).toBeCloseTo(1.22, 2);
    expect(grace.out.state.stacks.skillSecretRuntime?.budongShielded).toBe(false);
    expect(castPve(secret, skills, pveWith(1_000)).out.state.stacks.skillSecretRuntime?.budongShielded).toBe(true);
    expect(castPve(grounded, skills, pveWith(0, { budongShielded: true })).dealt / bare).toBeCloseTo(1, 2);
  });

  it("PvP: 보호막 조건 피해가 비결 수치가 되고 깨진 뒤 다음 시전 1번까지 남는다", () => {
    const bare = castPvp(grounded, skills, pvpWith(0)).dealt;
    expect(castPvp(secret, skills, pvpWith(1_000)).dealt / bare).toBeCloseTo(1.22, 2);
    const grace = castPvp(secret, skills, pvpWith(0, { budongShielded: true }));
    expect(grace.dealt / bare).toBeCloseTo(1.22, 2);
    expect(grace.out.state.p1.stacks.skillSecretRuntime?.budongShielded).toBe(false);
  });
});

describe("일섬 비결(일검필살)", () => {
  const skills = only("v2c_marksman_shot");
  const saint: PlayerCombat = { ...base, singleHitPhysicalSkillDamagePct: 30 };

  it("PvE: 두 번 때리는 물리 스킬에도 비결 수치만큼 피해가 붙는다", () => {
    const plain = castPve(saint, skills).dealt;
    expect(castPve(base, skills).dealt).toBe(plain);
    expect(castPve(withSecret(saint, "ilseom", 28), skills).dealt / plain).toBeCloseTo(1.28, 2);
    expect(castPve(withSecret(base, "ilseom", 28), skills).dealt).toBe(plain);
  });

  it("PvP: 두 번 때리는 물리 스킬에도 비결 수치만큼 피해가 붙는다", () => {
    const plain = castPvp(saint, skills).dealt;
    expect(castPvp(withSecret(saint, "ilseom", 28), skills).dealt / plain).toBeCloseTo(1.28, 2);
  });
});
