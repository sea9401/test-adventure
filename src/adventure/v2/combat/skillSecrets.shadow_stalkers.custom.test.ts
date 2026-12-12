// 그림자 추적자 — 전용 처리(습영·삼재·흑약·감내)와 새 조건(고통이 쌓여 있는 동안).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { createPain, deferPain, mergePainSnapshot } from "./darkPriest";
import { pveSecretModifier, pvpSecretModifier } from "./skillSecretContext";
import { painSecret, withSkillSecretPassives } from "./skillSecretHooks";

afterEach(() => vi.restoreAllMocks());

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, dexStat: 5_000, lukStat: 5_000, magicAtk: 100, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
const STEP = "v2c_shadow_shadowstep";
const STRIKE = "v2c_warrior_strike";
const loadout = (castId: string): V2SkillsState => ({
  learned: [STEP, STRIKE], equipped: [STEP, STRIKE],
  pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: castId } }] },
} as V2SkillsState);

describe("습영: 그림자 도약이 회피 대신 다음 직접 피해 스킬을 반드시 치명타로 만든다", () => {
  it("PvE: 도약 뒤 확정 회피는 없고, 다음 공격 스킬이 치명타이며 치명타 피해가 n% 늘어난다", () => {
    const who = { ...base, critChancePct: 0, skillSecrets: secrets(["seubyeong", 30]) };
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const start = initialBattleState(who, dummy, "가", loadout(STEP));
    const plainStep = applyPlayerV2SkillCast(initialBattleState(base, dummy, "가", loadout(STEP)), base, buffs).state;
    expect(plainStep.flags.skillCritAfterEvadePending).toBe(false);
    const stepped = applyPlayerV2SkillCast(start, who, buffs).state;
    expect(stepped.flags.skillCritAfterEvadePending).toBe(true);
    expect(plainStep.stacks.evadesRemaining).toBe(start.stacks.evadesRemaining + 1);
    expect(stepped.stacks.evadesRemaining).toBe(start.stacks.evadesRemaining);
    expect(pveSecretModifier(stepped, who, "critDmgPct", { attack: "physicalSkill", isCrit: true })).toBe(30);
    const strike = (s: typeof stepped) =>
      applyPlayerV2SkillCast({ ...s, v2Skills: loadout(STRIKE), v2SkillCooldowns: {} }, who, buffs).state;
    const struck = strike(stepped);
    expect(struck.flags.skillCritAfterEvadePending).toBe(false);
    expect(pveSecretModifier(struck, who, "critDmgPct", { attack: "physicalSkill", isCrit: true })).toBe(0);
    // 도약 없이 친 것보다 크다(치명타 확률 0에서도 치명타가 난다).
    const normal = strike(start);
    expect(stepped.enemyHp - struck.enemyHp).toBeGreaterThan((start.enemyHp - normal.enemyHp) * 1.3);
  });

  it("PvP: 도약 뒤 다음 스킬이 확정 치명타로 예약된다", () => {
    const who = { ...base, critChancePct: 0, skillSecrets: secrets(["seubyeong", 30]) };
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const start = initialBattleStatePvP(who, base, "가", "나", loadout(STEP), loadout(STEP));
    const stepped = castV2SkillOnAttackerTurnPvP(start, "p1").state;
    expect(stepped.p1.flags.skillCritAfterEvadePending).toBe(true);
    expect(pvpSecretModifier(stepped.p1, stepped.p2, "critDmgPct", { attack: "physicalSkill", isCrit: true })).toBe(30);
  });
});

describe("삼재: 힘·행운·민첩의 차이가 작을수록 스킬 치명타 피해가 최대 n% 늘어난다", () => {
  it("셋 가운데 가장 낮은 값 ÷ 가장 높은 값만큼 붙는다", () => {
    const bonus = (strStat: number, lukStat: number, dexStat: number) =>
      withSkillSecretPassives({ ...base, strStat, lukStat, dexStat, skillCritDmgPct: 10, skillSecrets: secrets(["samjae", 12]) }).skillCritDmgPct;
    expect(bonus(1_000, 1_000, 1_000)).toBe(22);
    expect(bonus(2_000, 1_000, 1_500)).toBe(16);
    expect(bonus(2_000, 0, 1_500)).toBe(10);
    expect(withSkillSecretPassives({ ...base, skillCritDmgPct: 10 }).skillCritDmgPct).toBe(10);
  });
});

describe("검은 축복(흑약·감내)", () => {
  it("흑약: 유예 비율이 절반이 된다", () => {
    expect(painSecret(undefined)).toBeUndefined();
    const plain = deferPain(createPain(1_000_000), 100_000, false);
    expect(plain).toMatchObject({ immediate: 80_000, deferred: 20_000 });
    const worn = createPain(1_000_000, painSecret(secrets(["heugyak", 10])));
    expect(deferPain(worn, 100_000, false)).toMatchObject({ immediate: 90_000, deferred: 10_000 });
    expect(deferPain(worn, 100_000, true)).toMatchObject({ immediate: 94_000, deferred: 6_000 });
  });

  it("흑약: 고통이 쌓여 있는 동안만 직접 피해가 n% 늘어난다(PvE·PvP)", () => {
    const who = { ...base, skillSecrets: secrets(["heugyak", 10]) };
    const start = initialBattleState(who, dummy, "가", loadout(STRIKE));
    const withDebt = (debt: number) => ({ ...start, stacks: { ...start.stacks, pain: { ...createPain(1_000_000), debt } } });
    const dealt = (s: typeof start) => pveSecretModifier(s, who, "damagePct", { attack: "physicalSkill" });
    expect(dealt(withDebt(1))).toBe(10);
    expect(dealt(withDebt(0))).toBe(0);
    expect(dealt(start)).toBe(0);
    const pvp = initialBattleStatePvP(who, base, "가", "나", loadout(STRIKE), loadout(STRIKE));
    const side = { ...pvp.p1, stacks: { ...pvp.p1.stacks, pain: { ...createPain(1_000_000), debt: 5 } } };
    expect(pvpSecretModifier(side, pvp.p2, "damagePct", { attack: "physicalSkill" })).toBe(10);
  });

  it("감내: 고통 저장 상한이 최대 체력의 n%가 된다", () => {
    const worn = createPain(1_000_000, painSecret(secrets(["gamnae", 30])));
    const full = (state: ReturnType<typeof createPain>) => {
      let pain = state;
      for (let i = 0; i < 20; i++) pain = deferPain(pain, 200_000, false).state!;
      return pain.debt;
    };
    expect(full(createPain(1_000_000))).toBe(200_000);
    expect(full(worn)).toBe(300_000);
    expect(mergePainSnapshot(undefined, worn)).toMatchObject({ pain: "0/300000" });
  });

  it("전투를 시작할 때 낀 비결이 고통에 실린다(PvE·PvP)", () => {
    const BLESSING = "v2c_darkpriest_blessing";
    const skills = { learned: [BLESSING], equipped: [BLESSING] } as V2SkillsState;
    const who = { ...base, skillSecrets: secrets(["gamnae", 30]) };
    expect(initialBattleState(who, dummy, "가", skills).stacks.pain?.secret).toEqual({ capPct: 30 });
    expect(initialBattleState(base, dummy, "가", skills).stacks.pain?.secret).toBeUndefined();
    expect(initialBattleStatePvP(who, base, "가", "나", skills, skills).p1.stacks.pain?.secret).toEqual({ capPct: 30 });
  });
});
