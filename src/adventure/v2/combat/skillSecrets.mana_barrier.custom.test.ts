// 마력 결계 — 전용 처리가 있는 종류(심흉·응역·불괴·마류·재막·정좌·귀류)와 효과 연산 종류(응결·기막).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { withCombatRandom } from "./combatRandom";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { magicVulnStackCap, withSkillSecretPassives } from "./skillSecretHooks";
import {
  consumePurificationWard, initialTripleWardState, refreshTripleWardState, resolveTripleWardDamage,
  tripleWardStabilityReductionPct,
} from "./tripleWard";

afterEach(() => vi.restoreAllMocks());

const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 1_000, magicAtk: 5_000, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 100_000, maxMp: 100_000,
};
const secrets = (kindId: string, value: number) => [skillSecretCombatEffect(kindId, value)];
const withSecret = (kindId: string, value: number, patch: Partial<PlayerCombat> = {}): PlayerCombat => ({
  ...base, ...patch, skillSecrets: secrets(kindId, value),
});
type Pve = ReturnType<typeof initialBattleState>;
type Pvp = ReturnType<typeof initialBattleStatePvP>;
const pveCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: Pve) => Pve = (s) => s, roll = 0.5) => {
  vi.spyOn(Math, "random").mockReturnValue(roll);
  const before = patch(initialBattleState(who, dummy, "가", skills));
  const after = applyPlayerV2SkillCast(before, who, buffs).state;
  vi.restoreAllMocks();
  return { before, after, damage: before.enemyHp - after.enemyHp };
};
const pvpCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: Pvp) => Pvp = (s) => s, roll = 0.5) => {
  vi.spyOn(Math, "random").mockReturnValue(roll);
  const before = patch(initialBattleStatePvP(who, base, "가", "나", skills, skills));
  const after = castV2SkillOnAttackerTurnPvP(before, "p1").state;
  vi.restoreAllMocks();
  return { before, after, damage: before.p2.hp - after.p2.hp };
};
/** 그 스킬 하나만 끼고, 기본 조건과 상관없이 매 행동 쓰게 한다. */
const only = (id: string): V2SkillsState => ({
  learned: [id], equipped: [id],
  pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: id } }] },
} as V2SkillsState);

describe("심흉(흉조 계열): 마법취약이 5중첩까지만", () => {
  it("상한이 10에서 5가 된다", () => {
    expect(magicVulnStackCap(undefined)).toBe(10);
    expect(magicVulnStackCap(secrets("simhyung", 200))).toBe(5);
  });

  const skills: V2SkillsState = {
    learned: ["v2c_mage_boltcast", "v2c_shaman_omen3"], equipped: ["v2c_mage_boltcast", "v2c_shaman_omen3"],
  };
  const omen = (secret?: [string, number]): PlayerCombat => ({
    ...base, enemyMagicVulnPctPerStack: 5, enemyMagicVulnApplyChancePct: 100,
    ...(secret ? { skillSecrets: secrets(secret[0], secret[1]) } : {}),
  });

  it("PvE: 5중첩에서 더 쌓이지 않는다", () => {
    const at = (who: PlayerCombat, stacks: number) =>
      pveCast(who, skills, (s) => ({ ...s, stacks: { ...s.stacks, enemyMagicVulnStacks: stacks } })).after.stacks.enemyMagicVulnStacks;
    expect(at(omen(), 5)).toBe(6);
    expect(at(omen(["simhyung", 200]), 4)).toBe(5);
    expect(at(omen(["simhyung", 200]), 5)).toBe(5);
  });

  it("PvP: 5중첩에서 더 쌓이지 않는다", () => {
    const at = (who: PlayerCombat, stacks: number) =>
      pvpCast(who, skills, (s) => ({ ...s, p2: { ...s.p2, stacks: { ...s.p2.stacks, magicVulnStacks: stacks } } })).after.p2.stacks.magicVulnStacks;
    expect(at(omen(), 5)).toBe(6);
    expect(at(omen(["simhyung", 200]), 5)).toBe(5);
  });
});

describe("응역·불괴(만법수호영역)", () => {
  const hit = (state: ReturnType<typeof initialTripleWardState>, roll = 0.5) =>
    withCombatRandom(() => roll, () => resolveTripleWardDamage(state, "physical", "pve", [1_000]));

  it("응역: 영역 안정이 2중첩까지만 쌓이고 중첩당 n%를 줄인다", () => {
    let plain = initialTripleWardState(2);
    let changed = initialTripleWardState(2, secrets("eungyeok", 9));
    for (let i = 0; i < 3; i += 1) {
      plain = hit(plain).state;
      changed = hit(changed).state;
    }
    expect(plain.stabilityStacks).toBe(3);
    expect(tripleWardStabilityReductionPct(plain)).toBe(12);
    expect(changed.stabilityStacks).toBe(2);
    expect(tripleWardStabilityReductionPct(changed)).toBe(18);
  });

  it("불괴: 확률 안이면 결계가 소모되지 않고, 밖이면 소모된다", () => {
    const start = initialTripleWardState(2, secrets("bulgoe", 20));
    const kept = hit(start, 0.19);
    expect(kept.reductionPct).toBe(60);
    expect(kept.state.physical).toBe(3);
    expect(hit(start, 0.2).state.physical).toBe(2);
    expect(withCombatRandom(() => 0.19, () => consumePurificationWard(start)).state.purification).toBe(3);
    expect(withCombatRandom(() => 0.2, () => consumePurificationWard(start)).state.purification).toBe(2);
  });

  it("비결이 없으면 난수를 굴리지 않고, 결계를 다시 펼쳐도 비결이 남는다", () => {
    const spy = vi.fn(() => 0);
    withCombatRandom(spy, () => resolveTripleWardDamage(initialTripleWardState(2), "physical", "pve", [1_000]));
    expect(spy).not.toHaveBeenCalled();
    const refreshed = refreshTripleWardState(initialTripleWardState(2, secrets("eungyeok", 9)), 2);
    expect(tripleWardStabilityReductionPct({ ...refreshed, stabilityStacks: 2 })).toBe(18);
  });

  it("PvE·PvP 전투 시작 상태에 비결이 실린다", () => {
    const who = withSecret("eungyeok", 9);
    const skills = only("v2c_lawguardian_domain");
    const pve = initialBattleState(who, dummy, "가", skills).stacks.tripleWard;
    expect(tripleWardStabilityReductionPct({ ...pve, stabilityStacks: 2 })).toBe(18);
    const pvp = initialBattleStatePvP(who, base, "가", "나", skills, skills).p1.stacks.tripleWard;
    expect(tripleWardStabilityReductionPct({ ...pvp, stabilityStacks: 2 })).toBe(18);
  });
});

describe("마류·재막(마나 실드)", () => {
  const shielded: PlayerCombat = {
    ...base, magicBarrierMax: 50_000, magicBarrierAbsorbPct: 60, magicBarrierPvpAbsorbPct: 40,
    magicBarrierEfficiencyPct: 80, magicBarrierPvpEfficiencyPct: 70,
  };

  it("마류: 경감률이 절반이 된다(내구도와 효율은 그대로)", () => {
    const changed = withSkillSecretPassives({ ...shielded, skillSecrets: secrets("maryu", 10) });
    expect(changed).toMatchObject({
      magicBarrierMax: 50_000, magicBarrierAbsorbPct: 30, magicBarrierPvpAbsorbPct: 20,
      magicBarrierEfficiencyPct: 80, magicBarrierPvpEfficiencyPct: 70,
    });
  });

  it("재막: 내구도가 n% 늘어난다", () => {
    expect(withSkillSecretPassives({ ...shielded, skillSecrets: secrets("jaemak", 20) }).magicBarrierMax).toBe(60_000);
  });

  it("마류 PvE·PvP: 실드가 남아 있는 동안만 마법 스킬 피해가 n% 늘어난다", () => {
    const skills = only("v2c_mage_boltcast");
    const who = { ...shielded, skillSecrets: secrets("maryu", 10) };
    const plain = pveCast(shielded, skills).damage;
    expect(pveCast(who, skills).damage / plain).toBeCloseTo(1.1, 2);
    expect(pveCast(who, skills, (s) => ({ ...s, playerMagicBarrier: 0 })).damage).toBe(plain);
    const pvpPlain = pvpCast(shielded, skills).damage;
    expect(pvpCast(who, skills).damage / pvpPlain).toBeCloseTo(1.1, 2);
    expect(pvpCast(who, skills, (s) => ({ ...s, p1: { ...s.p1, magicBarrier: 0 } })).damage).toBe(pvpPlain);
  });
});

describe("응결(만법불침): 보호막을 주지 않고 받는 피해 감소가 n%", () => {
  const skills = only("v2c_lawguardian_inviolable");
  it("PvE·PvP", () => {
    const plain = pveCast(base, skills).after;
    expect(plain.stacks.playerShield).toBeGreaterThan(0);
    const changed = pveCast(withSecret("eunggyeol", 35), skills).after;
    expect(changed.stacks.playerShield).toBe(0);
    expect(changed.stacks.skillDmgReducePct).toBe(35);
    const pvp = pvpCast(withSecret("eunggyeol", 35), skills).after.p1;
    expect(pvp.stacks.playerShield).toBe(0);
    expect(pvp.stacks.skillDmgReducePct).toBe(35);
  });
});

describe("기막·정좌(명상)", () => {
  const skills = only("v2c_mage_meditate");
  const low = { mp: 40_000 };
  /** PvP는 MP가 가득 찬 채 시작하므로 시작 상태에서 낮춘다. */
  const pvpMp = (mp: number) => (s: Pvp): Pvp => ({ ...s, p1: { ...s.p1, mp } });

  it("기막 PvE·PvP: MP를 회복하지 않고 최대 MP n%의 보호막을 얻는다", () => {
    const plain = pveCast({ ...base, ...low }, skills).after;
    expect(plain.playerMp).toBe(46_000);
    expect(plain.stacks.playerShield).toBe(0);
    const changed = pveCast(withSecret("gimak", 15, low), skills).after;
    expect(changed.playerMp).toBe(40_000);
    expect(changed.stacks.playerShield).toBe(15_000);
    const pvp = pvpCast(withSecret("gimak", 15), skills, pvpMp(40_000)).after.p1;
    expect(pvp.mp).toBe(40_000);
    expect(pvp.stacks.playerShield).toBe(15_000);
  });

  it("정좌 PvE·PvP: MP가 절반 이하일 때 n% 확률로 두 배를 회복한다", () => {
    // 난수 0.5: 수치 60이면 발동, 40이면 실패.
    expect(pveCast(withSecret("jeongjwa", 60, low), skills).after.playerMp).toBe(52_000);
    expect(pveCast(withSecret("jeongjwa", 40, low), skills).after.playerMp).toBe(46_000);
    expect(pveCast(withSecret("jeongjwa", 60, { mp: 60_000 }), skills).after.playerMp).toBe(66_000);
    expect(pvpCast(withSecret("jeongjwa", 60), skills, pvpMp(40_000)).after.p1.mp).toBe(52_000);
    expect(pvpCast(withSecret("jeongjwa", 40), skills, pvpMp(40_000)).after.p1.mp).toBe(46_000);
    expect(pvpCast(withSecret("jeongjwa", 60), skills, pvpMp(60_000)).after.p1.mp).toBe(66_000);
  });
});

describe("귀류(문장 회로): 스킬이 치명타일 때 소비한 MP의 n%를 돌려받는다", () => {
  const skills = only("v2c_archmage_collapse");
  const crit = { critChancePct: 100 };

  it("PvE·PvP", () => {
    const spent = (state: { before: Pve; after: Pve }) => state.before.playerMp - state.after.playerMp;
    const cost = spent(pveCast({ ...base, ...crit }, skills));
    expect(cost).toBeGreaterThan(0);
    expect(spent(pveCast(withSecret("gwiryu", 30, crit), skills))).toBe(cost - Math.floor(cost * 0.3));
    expect(spent(pveCast(withSecret("gwiryu", 30), skills))).toBe(cost);
    const pvpSpent = (who: PlayerCombat) => {
      const run = pvpCast(who, skills);
      return run.before.p1.mp - run.after.p1.mp;
    };
    const pvpCost = pvpSpent({ ...base, ...crit });
    expect(pvpSpent(withSecret("gwiryu", 30, crit))).toBe(pvpCost - Math.floor(pvpCost * 0.3));
    expect(pvpSpent(withSecret("gwiryu", 30))).toBe(pvpCost);
  });
});
