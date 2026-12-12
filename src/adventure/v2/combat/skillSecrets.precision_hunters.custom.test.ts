// 정밀 사냥꾼 — 전용 처리(심안·일시·사시·추흔)와 새 조건·표시(재박: 취약, 응시: 연속 적중, 선견: 빗나간 뒤).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillId, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { MARKSMAN_INSIGHT_ACCURACY_THRESHOLD } from "@/adventure/data/v2/v2SkillsCommonCatalog";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { pveSecretModifier, pvpSecretModifier } from "./skillSecretContext";
import { skillSecretDefinition } from "./skillSecretDefinitions";
import { secretBleedHunt, withSkillSecretPassives } from "./skillSecretHooks";
import { secretExtraHit, skillSecretRuntimeAfterCast } from "./skillSecretJudgements";

afterEach(() => vi.restoreAllMocks());

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const roll = (value: number) => vi.spyOn(Math, "random").mockReturnValue(value);
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 300, dexStat: 5_000, magicAtk: 100, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
type Pve = ReturnType<typeof initialBattleState>;
const only = (id: string): V2SkillsState => ({
  learned: [id], equipped: [id],
  pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: id } }] },
} as V2SkillsState);
const pveCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: Pve) => Pve = (s) => s, random = 0.5) => {
  roll(random);
  const before = patch(initialBattleState(who, dummy, "가", skills));
  const after = applyPlayerV2SkillCast(before, who, buffs).state;
  vi.restoreAllMocks();
  return { before, after, damage: before.enemyHp - after.enemyHp };
};

const AMBUSH = V2_SKILLS.v2c_ranger_ambush;
const VOLLEY = "v2c_archer_volley";

describe("재박: 이미 취약이 걸린 적에게 속박 사격의 직접 피해가 n% 늘어난다", () => {
  it("PvE·PvP", () => {
    const who = { ...base, skillSecrets: secrets(["jaebak", 12]) };
    const start = initialBattleState(who, dummy, "가", only(VOLLEY));
    const vuln = (turns: number): Pve => ({ ...start, stacks: { ...start.stacks, enemyVulnTurns: turns, enemyVulnPct: 20 } });
    const dealt = (s: Pve, castSkillId: V2SkillId = VOLLEY) =>
      pveSecretModifier(s, who, "damagePct", { attack: "physicalSkill", castSkillId });
    expect(dealt(vuln(2))).toBe(12);
    expect(dealt(vuln(0))).toBe(0);
    expect(dealt(vuln(2), AMBUSH.id)).toBe(0);
    // PvP는 행동을 시작할 때 취약이 한 번 줄어든 뒤에도 남아 있어야 한다.
    const pvp = initialBattleStatePvP(who, base, "가", "나", only(VOLLEY), only(VOLLEY));
    const side = (turns: number) => ({ ...pvp.p1, stacks: { ...pvp.p1.stacks, enemyVulnTurns: turns } });
    const pvpDealt = (turns: number) =>
      pvpSecretModifier(side(turns), pvp.p2, "damagePct", { attack: "physicalSkill", castSkillId: VOLLEY });
    expect(pvpDealt(2)).toBe(12);
    expect(pvpDealt(1)).toBe(0);
  });
});

describe("응시·선견: 공격 스킬이 맞고 빗나간 기록", () => {
  const after = (runtime: Parameters<typeof skillSecretRuntimeAfterCast>[0], worn: ReturnType<typeof secrets>, damaged: boolean) =>
    skillSecretRuntimeAfterCast(runtime, undefined, worn, damaged, false, { cast: AMBUSH, actions: 1 }).skillSecretRuntime ?? runtime;

  it("응시: 맞을 때마다 스킬 치명타 확률이 n%p 오르고(최대 3중첩) 빗나가면 초기화된다", () => {
    const worn = secrets(["eungsi", 3]);
    const who = { ...base, skillSecrets: worn };
    const crit = (runtime: Parameters<typeof skillSecretRuntimeAfterCast>[0]) => {
      const start = initialBattleState(who, dummy, "가", only(AMBUSH.id));
      return pveSecretModifier({ ...start, stacks: { ...start.stacks, skillSecretRuntime: runtime } }, who, "critPct", { attack: "physicalSkill" });
    };
    let runtime = after(undefined, worn, true);
    expect(runtime?.hitStreak).toBe(1);
    expect(crit(runtime)).toBeCloseTo(3, 6);
    runtime = after(after(after(runtime, worn, true), worn, true), worn, true);
    expect(runtime?.hitStreak).toBe(3);
    expect(crit(runtime)).toBeCloseTo(9, 6);
    runtime = after(runtime, worn, false);
    expect(runtime?.hitStreak).toBe(0);
    expect(crit(runtime)).toBe(0);
    // 응시가 없으면 기록하지 않는다.
    expect(after(undefined, secrets(), true)).toBeUndefined();
  });

  it("선견: 공격 스킬이 빗나간 뒤 다음 공격 스킬의 적중도가 n% 오르고, 맞으면 사라진다", () => {
    const worn = secrets(["seongyeon", 20]);
    const who = { ...base, skillSecrets: worn };
    const accuracy = (runtime: Parameters<typeof skillSecretRuntimeAfterCast>[0]) => {
      const start = initialBattleState(who, dummy, "가", only(AMBUSH.id));
      return pveSecretModifier({ ...start, stacks: { ...start.stacks, skillSecretRuntime: runtime } }, who, "accuracyPct", { attack: "physicalSkill" });
    };
    expect(accuracy(undefined)).toBe(0);
    const missed = after(undefined, worn, false);
    expect(missed?.flags).toEqual(["afterMiss"]);
    expect(accuracy(missed)).toBe(20);
    expect(accuracy(after(missed, worn, false))).toBe(20);
    expect(accuracy(after(missed, worn, true))).toBe(0);
  });
});

describe("심안: 적중도 초과분이 공격력 대신 스킬 치명타 피해가 된다", () => {
  it("초과분 100마다 n%", () => {
    const rated = (accRating: number) =>
      withSkillSecretPassives({ ...base, accRating, skillCritDmgPct: 10, skillSecrets: secrets(["simyan", 4]) }).skillCritDmgPct;
    expect(rated(MARKSMAN_INSIGHT_ACCURACY_THRESHOLD + 250)).toBe(20);
    expect(rated(MARKSMAN_INSIGHT_ACCURACY_THRESHOLD + 99)).toBeCloseTo(13.96, 6);
    expect(rated(MARKSMAN_INSIGHT_ACCURACY_THRESHOLD - 50)).toBe(10);
    expect(withSkillSecretPassives({ ...base, accRating: 5_000 }).skillCritDmgPct).toBeUndefined();
  });
});

describe("연사(일시·사시)", () => {
  it("일시: 한 번만 쏘고 피해가 세 발 합계의 n%가 된다", () => {
    const def = skillSecretDefinition(AMBUSH, secrets(["ilsi", 105]));
    expect(def.effects).toEqual([
      { kind: "damage", statCoef: expect.closeTo(0.3, 9), baseFlat: 177, scaling: "dex", damagePct: 105 },
    ]);
    const plain = pveCast(base, only(AMBUSH.id)).damage;
    const worn = pveCast({ ...base, skillSecrets: secrets(["ilsi", 105]) }, only(AMBUSH.id)).damage;
    expect(worn / plain).toBeGreaterThan(1.04);
    expect(worn / plain).toBeLessThan(1.06);
  });

  it("사시: n% 확률로 화살 한 발 몫의 피해를 더 준다", () => {
    const worn = secrets(["sasi", 25]);
    roll(0.24);
    expect(secretExtraHit(AMBUSH.id, worn, 900)).toMatchObject({ damage: 300 });
    expect(secretExtraHit(AMBUSH.id, worn, 0).damage).toBe(0);
    expect(secretExtraHit(VOLLEY, worn, 900).damage).toBe(0);
    roll(0.25);
    expect(secretExtraHit(AMBUSH.id, worn, 900).damage).toBe(0);
    expect(secretExtraHit(AMBUSH.id, secrets(), 900).damage).toBe(0);
  });

  it("사시: PvE·PvP에서 네 번째 화살만큼 피해가 는다", () => {
    const who = { ...base, skillSecrets: secrets(["sasi", 60]) };
    const plain = pveCast(base, only(AMBUSH.id)).damage;
    expect(pveCast(who, only(AMBUSH.id), undefined, 0.7).damage).toBe(pveCast(base, only(AMBUSH.id), undefined, 0.7).damage);
    const pve = pveCast(who, only(AMBUSH.id)).damage;
    expect(pve / plain).toBeGreaterThan(1.3);
    expect(pve / plain).toBeLessThan(1.37);
    const pvp = (attacker: PlayerCombat) => {
      roll(0.5);
      const start = initialBattleStatePvP(attacker, base, "가", "나", only(AMBUSH.id), only(AMBUSH.id));
      const out = castV2SkillOnAttackerTurnPvP(start, "p1").state;
      vi.restoreAllMocks();
      return start.p2.hp - out.p2.hp;
    };
    expect(pvp(who) / pvp(base)).toBeGreaterThan(1.3);
  });
});

describe("추흔: 추격 본능이 다음 행동을 앞당기지 않고 출혈 5중첩 이상인 적에게 직접 물리 스킬 피해가 n% 늘어난다", () => {
  const INSTINCT = V2_SKILLS.v2c_tracker_instinct;
  it("추격 본능의 사냥 효과만 바꾼다", () => {
    expect(secretBleedHunt(INSTINCT.id, INSTINCT.bleedHunt!, undefined)).toBe(INSTINCT.bleedHunt);
    expect(secretBleedHunt(INSTINCT.id, INSTINCT.bleedHunt!, secrets(["chuheun", 9]))).toEqual({
      minStacks: 5, directPhysicalHastePct: 0, directPhysicalDamagePct: 9,
    });
    const other = V2_SKILLS.v2c_tracker_pounce.bleedHunt!;
    expect(secretBleedHunt("v2c_tracker_pounce", other, secrets(["chuheun", 9]))).toBe(other);
  });

  it("출혈 5중첩인 적에게 물리 스킬 피해가 늘어난다", () => {
    const skills = { ...only(AMBUSH.id), learned: [AMBUSH.id, INSTINCT.id], equipped: [AMBUSH.id, INSTINCT.id] } as V2SkillsState;
    const bleeding = (stacks: number) => (s: Pve): Pve => ({
      ...s,
      enemyV2Dots: [{ tag: "bleed", stacks, turns: 3, flatPerStack: 1, atkCoefPerStack: 0, pctMaxHpPerStack: 0 } as Pve["enemyV2Dots"][number]],
    });
    const who = { ...base, skillSecrets: secrets(["chuheun", 10]) };
    const ratio = (stacks: number) => pveCast(who, skills, bleeding(stacks)).damage / pveCast(base, skills, bleeding(stacks)).damage;
    expect(ratio(5)).toBeGreaterThan(1.08);
    expect(ratio(5)).toBeLessThan(1.12);
    expect(ratio(4)).toBeCloseTo(1, 3);
  });
});
