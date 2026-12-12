// 철갑 군단 — 전용 처리가 있는 종류(만전·반극·완충·축격·혈벽·패도·패기).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyBerserkerLethalDamage, initialBerserkerCombatState } from "./berserkerCombat";
import { withCombatRandom } from "./combatRandom";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { resolveEnemyPhase } from "./engine.enemyPhase";
import { applyOnHitReflect } from "./engine.pvpOperations";
import { ironWallDamageReductionPct, resolveFortressReaction } from "./fortressKnight";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";

afterEach(() => vi.restoreAllMocks());

const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
const brute = { name: "거한", tags: [], hp: 100_000_000, atk: 50_000, def: 0, spd: 1, exp: 0, accuracy: 10_000 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, def: 1_000,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 100_000, maxMp: 100_000,
};
const withSecret = (kindId: string, value: number, patch: Partial<PlayerCombat> = {}): PlayerCombat => ({
  ...base, ...patch, skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const secrets = (kindId: string, value: number) => [skillSecretCombatEffect(kindId, value)];

const pveCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: ReturnType<typeof initialBattleState>) => ReturnType<typeof initialBattleState> = (s) => s) => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const before = patch(initialBattleState(who, dummy, "가", skills));
  const after = applyPlayerV2SkillCast(before, who, buffs).state;
  vi.restoreAllMocks();
  return { before, after, damage: before.enemyHp - after.enemyHp };
};
const pvpCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: ReturnType<typeof initialBattleStatePvP>) => ReturnType<typeof initialBattleStatePvP> = (s) => s) => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const before = patch(initialBattleStatePvP(who, base, "가", "나", skills, skills));
  const after = castV2SkillOnAttackerTurnPvP(before, "p1").state;
  vi.restoreAllMocks();
  return { before, after, damage: before.p2.hp - after.p2.hp };
};
const pveHit = (who: PlayerCombat, skills: V2SkillsState, roll = 0.5) => {
  const start = initialBattleState(who, brute, "가", skills);
  const state = { ...start, phase: "enemy" as const, turn: { ...start.turn, enemyAttacksLeft: 1 } };
  return withCombatRandom(() => roll, () => resolveEnemyPhase(state, who, "가", false));
};

describe("만전(극한일격): 잃은 체력 대신 남은 체력에 비례", () => {
  const skills: V2SkillsState = { learned: ["v2c_ruinblade_limitstrike"], equipped: ["v2c_ruinblade_limitstrike"] };
  const at = (hp: number, secret?: number) => (secret === undefined ? { ...base, hp } : withSecret("manjeon", secret, { hp }));

  it("PvE: 체력이 가득이면 n%가 다 붙고, 잃은 체력 보너스는 없어진다", () => {
    const fullPlain = pveCast(at(1_000_000), skills).damage;
    expect(pveCast(at(1_000_000, 20), skills).damage / fullPlain).toBeCloseTo(1.2, 2);
    const lowPlain = pveCast(at(100_000), skills).damage;
    const lowSecret = pveCast(at(100_000, 20), skills).damage;
    expect(lowPlain).toBeGreaterThan(fullPlain);
    // 체력 10%: 남은 체력 몫 2%만 붙는다.
    expect(lowSecret / fullPlain).toBeCloseTo(1.02, 2);
  });

  it("PvP: 체력이 가득일 때 더 세고 낮을 때 더 약하다", () => {
    expect(pvpCast(at(1_000_000, 20), skills).damage).toBeGreaterThan(pvpCast(at(1_000_000), skills).damage);
    expect(pvpCast(at(100_000, 20), skills).damage).toBeLessThan(pvpCast(at(100_000), skills).damage);
  });
});

describe("반극(철벽 태세): 받는 피해를 줄이지 않고 되돌려주는 피해가 방어력의 n%", () => {
  const reaction = (list?: ReturnType<typeof secrets>) =>
    resolveFortressReaction({
      landed: true, defenderDef: 1_000, impact: 0, impactOnHit: false, ironWallReflectCharges: 3,
      secrets: list, maxHp: 1_000_000,
    });

  it("되돌려주는 피해가 방어력의 180%에서 n%가 된다", () => {
    expect(reaction().rawReflectDamage).toBe(1_800);
    expect(reaction(secrets("bangeuk", 300)).rawReflectDamage).toBe(3_000);
  });

  it("철벽이 남아 있어도 받는 피해 감소는 0이다(PvE·PvP)", () => {
    expect(ironWallDamageReductionPct(3)).toBe(30);
    expect(ironWallDamageReductionPct(3, secrets("bangeuk", 300))).toBe(0);
    const skills: V2SkillsState = { learned: ["v2c_ironknight_guard"], equipped: ["v2c_ironknight_guard"] };
    const stance = (who: PlayerCombat) => {
      const state = initialBattleStatePvP(who, base, "가", "나", skills, skills);
      return { ...state, p1: { ...state.p1, stacks: { ...state.p1.stacks, ironWallReflectCharges: 3 } } };
    };
    expect(pvpSideDamageTakenReductionPct(stance(base).p1, stance(base).p2)).toBe(30);
    const changed = stance(withSecret("bangeuk", 300));
    expect(pvpSideDamageTakenReductionPct(changed.p1, changed.p2)).toBe(0);
  });

  it("PvE: 철벽을 세운 채 맞으면 비결이 없을 때보다 많이 맞고 더 많이 되돌려준다", () => {
    const skills: V2SkillsState = { learned: ["v2c_ironknight_guard"], equipped: ["v2c_ironknight_guard"] };
    const hit = (who: PlayerCombat) => {
      const start = initialBattleState(who, brute, "가", skills);
      const state = {
        ...start, phase: "enemy" as const, turn: { ...start.turn, enemyAttacksLeft: 1 },
        stacks: { ...start.stacks, ironWallReflectCharges: 3 },
      };
      const after = withCombatRandom(() => 0.5, () => resolveEnemyPhase(state, who, "가", false));
      return { taken: start.playerHp - after.playerHp, reflected: start.enemyHp - after.enemyHp };
    };
    const plain = hit(base);
    const changed = hit(withSecret("bangeuk", 300));
    expect(plain.reflected).toBeGreaterThan(0);
    expect(changed.taken).toBeGreaterThan(plain.taken);
    expect(changed.reflected).toBeGreaterThan(plain.reflected);
  });
});

describe("완충·축격(충격 방벽)", () => {
  const react = (list: ReturnType<typeof secrets> | undefined, impact: number, roll = 0.5) =>
    withCombatRandom(() => roll, () =>
      resolveFortressReaction({
        landed: true, defenderDef: 1_000, impact, impactOnHit: true, ironWallReflectCharges: 0,
        secrets: list, maxHp: 1_000_000,
      }));

  it("완충: 충격을 쌓을 때마다 최대 체력 n%의 보호막을 얻고, 가득이면 얻지 않는다", () => {
    expect(react(undefined, 0).secretShieldGain).toBe(0);
    expect(react(secrets("wanchung", 3), 0)).toMatchObject({ impact: 1, secretShieldGain: 30_000 });
    expect(react(secrets("wanchung", 3), 3)).toMatchObject({ impact: 3, secretShieldGain: 0 });
  });

  it("축격: n% 확률로 충격을 하나 더 얻는다", () => {
    expect(react(secrets("chukgyeok", 20), 0, 0.19).impact).toBe(2);
    expect(react(secrets("chukgyeok", 20), 0, 0.2).impact).toBe(1);
    expect(react(secrets("chukgyeok", 20), 2, 0.19).impact).toBe(3);
  });

  it("빗나간 공격에는 아무 일도 없다", () => {
    const missed = withCombatRandom(() => 0, () =>
      resolveFortressReaction({
        landed: false, defenderDef: 1_000, impact: 0, impactOnHit: true, ironWallReflectCharges: 0,
        secrets: [...secrets("wanchung", 3), ...secrets("chukgyeok", 20)], maxHp: 1_000_000,
      }));
    expect(missed).toMatchObject({ impact: 0, secretShieldGain: 0 });
  });

  const skills: V2SkillsState = {
    learned: ["v2c_warden_thorns", "v2c_guardian_bash"], equipped: ["v2c_warden_thorns", "v2c_guardian_bash"],
  };
  const warden = (secret?: [string, number]): PlayerCombat => ({
    ...base, fortressImpactOnHit: true, fortressImpactDamagePctPerStack: 15,
    ...(secret ? { skillSecrets: secrets(secret[0], secret[1]) } : {}),
  });

  it("PvE: 맞으면 완충의 보호막이 생긴다", () => {
    expect(pveHit(warden(), skills).stacks.playerShield).toBe(0);
    const after = pveHit(warden(["wanchung", 3]), skills);
    expect(after.stacks.fortressImpact).toBe(1);
    expect(after.stacks.playerShield).toBe(30_000);
  });

  it("PvP: 맞으면 완충의 보호막이 생긴다", () => {
    const state = initialBattleStatePvP(base, warden(["wanchung", 3]), "가", "나", skills, skills);
    const after = applyOnHitReflect(state, "p1", "p2", 10_000).state;
    expect(after.p2.stacks.fortressImpact).toBe(1);
    expect(after.p2.stacks.playerShield).toBe(30_000);
  });
});

describe("혈벽(피의 서약): 직접 공격을 받을 때 n% 확률로 최대 체력 2%의 보호막", () => {
  const react = (roll: number, landed = true) =>
    withCombatRandom(() => roll, () =>
      resolveFortressReaction({
        landed, defenderDef: 1_000, impact: 0, impactOnHit: false, ironWallReflectCharges: 0,
        secrets: secrets("hyeolbyeok", 20), maxHp: 1_000_000,
      }));

  it("확률 안이면 보호막, 밖이거나 빗나가면 없다", () => {
    expect(react(0.19).secretShieldGain).toBe(20_000);
    expect(react(0.2).secretShieldGain).toBe(0);
    expect(react(0, false).secretShieldGain).toBe(0);
  });

  it("PvE·PvP: 맞으면 보호막이 생긴다", () => {
    const skills: V2SkillsState = { learned: ["v2c_crimsontemplar_oath"], equipped: ["v2c_crimsontemplar_oath"] };
    expect(pveHit(withSecret("hyeolbyeok", 20), skills, 0.1).stacks.playerShield).toBe(20_000);
    const state = initialBattleStatePvP(base, withSecret("hyeolbyeok", 20), "가", "나", skills, skills);
    const after = withCombatRandom(() => 0.1, () => applyOnHitReflect(state, "p1", "p2", 10_000)).state;
    expect(after.p2.stacks.playerShield).toBe(20_000);
  });
});

describe("패도·패기(패황의 지배)", () => {
  const lethal = (noGuard: boolean) =>
    applyBerserkerLethalDamage({
      state: initialBerserkerCombatState(), madnessRank: 4, hp: 0, maxHp: 1_000_000, source: "hostile", noGuard,
    });

  it("패도: 사망 극복은 그대로 일어나지만 체력을 지켜 주지 않는다", () => {
    expect(lethal(false)).toMatchObject({ hp: 400_000, triggered: true, state: { guardUntil: "player_attack_end", hpFloor: 400_000 } });
    expect(lethal(true)).toMatchObject({
      hp: 400_000, triggered: true,
      state: { guardUntil: "none", hpFloor: 0, deathDamageReady: true, annihilationUsesRemaining: 2 },
    });
  });

  const skills: V2SkillsState = {
    learned: ["v2c_hegemon_dominion", "v2c_warrior_strike"], equipped: ["v2c_hegemon_dominion", "v2c_warrior_strike"],
  };
  const hegemon = (secret?: [string, number]): PlayerCombat => ({
    ...base, berserkerMadnessRank: 4, ...(secret ? { skillSecrets: secrets(secret[0], secret[1]) } : {}),
  });
  const ready = <S extends { berserker?: unknown }>(state: S): S => ({
    ...state, berserker: { ...initialBerserkerCombatState(), deathOvercomeUsed: true, deathDamageReady: true },
  });

  it("패도 PvE·PvP: 사망 극복 뒤 다음 공격 스킬의 피해가 n% 늘고, 그 전에는 그대로다", () => {
    const plainReady = pveCast(hegemon(), skills, ready).damage;
    expect(pveCast(hegemon(["paedo", 30]), skills, ready).damage / plainReady).toBeCloseTo(1.3, 2);
    expect(pveCast(hegemon(["paedo", 30]), skills).damage).toBe(pveCast(hegemon(), skills).damage);
    const pvpReady = (who: PlayerCombat) =>
      pvpCast(who, skills, (s) => ({ ...s, p1: ready(s.p1) })).damage;
    expect(pvpReady(hegemon(["paedo", 30])) / pvpReady(hegemon())).toBeCloseTo(1.3, 2);
  });

  it("패기 PvE·PvP: 사망 극복이 일어나기 전까지 직접 피해가 n% 늘고, 일어난 뒤에는 그대로다", () => {
    const plain = pveCast(hegemon(), skills).damage;
    expect(pveCast(hegemon(["paegi", 10]), skills).damage / plain).toBeCloseTo(1.1, 2);
    expect(pveCast(hegemon(["paegi", 10]), skills, ready).damage).toBe(pveCast(hegemon(), skills, ready).damage);
    const pvpPlain = pvpCast(hegemon(), skills).damage;
    expect(pvpCast(hegemon(["paegi", 10]), skills).damage / pvpPlain).toBeCloseTo(1.1, 2);
  });
});
