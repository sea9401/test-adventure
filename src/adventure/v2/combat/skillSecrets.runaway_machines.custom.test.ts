// 폭주 기계 — 전용 처리(합기)와 새 비례 기준(예감: 치명타가 나지 않은 횟수, 용음: 잇달아 난 치명타), 뇌명(치명타가 아닐 때).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { initialBattleState, type PlayerCombat } from "./engine";
import { pveSecretModifier } from "./skillSecretContext";
import { withSkillSecretPassives } from "./skillSecretHooks";
import { skillSecretRuntimeAfterCast } from "./skillSecretJudgements";

afterEach(() => vi.restoreAllMocks());

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, magicAtk: 4_000, intStat: 2_000, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
const BOLT = V2_SKILLS.v2c_lightningmage_thunderbolt;
const skills = { learned: [BOLT.id], equipped: [BOLT.id] } as V2SkillsState;
type Runtime = Parameters<typeof skillSecretRuntimeAfterCast>[0];
const after = (runtime: Runtime, worn: ReturnType<typeof secrets>, damaged: boolean, critical: boolean) =>
  skillSecretRuntimeAfterCast(runtime, undefined, worn, damaged, critical, { cast: BOLT, actions: 1 }).skillSecretRuntime ?? runtime;
const modifier = (who: PlayerCombat, runtime: Runtime, channel: "critPct" | "critDmgPct" | "damagePct", isCrit?: boolean) => {
  const start = initialBattleState(who, dummy, "가", skills);
  return pveSecretModifier({ ...start, stacks: { ...start.stacks, skillSecretRuntime: runtime } }, who, channel, { attack: "magicSkill", isCrit });
};

describe("예감: 공격 스킬이 치명타가 아닐 때마다 스킬 치명타 확률이 n%p 오른다(최대 5중첩, 치명타가 나면 초기화)", () => {
  it("치명타가 아닌 적중마다 쌓이고 치명타에서 0이 된다. 빗나간 시전은 세지 않는다", () => {
    const worn = secrets(["yegam", 2]);
    const who = { ...base, skillSecrets: worn };
    let runtime = after(undefined, worn, true, false);
    expect(runtime?.critDrought).toBe(1);
    expect(modifier(who, runtime, "critPct")).toBeCloseTo(2, 6);
    expect(after(runtime, worn, false, false)?.critDrought).toBe(1);
    for (let i = 0; i < 6; i++) runtime = after(runtime, worn, true, false);
    expect(runtime?.critDrought).toBe(5);
    expect(modifier(who, runtime, "critPct")).toBeCloseTo(10, 6);
    runtime = after(runtime, worn, true, true);
    expect(runtime?.critDrought).toBe(0);
    expect(modifier(who, runtime, "critPct")).toBe(0);
  });
});

describe("용음: 스킬 치명타가 잇달아 날 때마다 스킬 치명타 피해가 n% 늘어난다(최대 3중첩)", () => {
  it("치명타마다 쌓이고 치명타가 아닌 적중에서 0이 된다", () => {
    const worn = secrets(["yongeum", 6]);
    const who = { ...base, skillSecrets: worn };
    expect(modifier(who, undefined, "critDmgPct", true)).toBe(0);
    let runtime = after(undefined, worn, true, true);
    expect(runtime?.critStreak).toBe(1);
    expect(modifier(who, runtime, "critDmgPct", true)).toBeCloseTo(6, 6);
    for (let i = 0; i < 4; i++) runtime = after(runtime, worn, true, true);
    expect(runtime?.critStreak).toBe(3);
    expect(modifier(who, runtime, "critDmgPct", true)).toBeCloseTo(18, 6);
    expect(after(runtime, worn, true, false)?.critStreak).toBe(0);
    // 아무것도 세지 않는 비결만 끼면 기록하지 않는다.
    expect(after(undefined, secrets(["yongmaek", 5]), true, true)).toBeUndefined();
  });
});

describe("뇌명: 치명타가 아닌 스킬 피해가 n% 늘어난다", () => {
  it("치명타면 붙지 않는다", () => {
    const who = { ...base, skillSecrets: secrets(["noemyeong", 9]) };
    expect(modifier(who, undefined, "damagePct", false)).toBe(9);
    expect(modifier(who, undefined, "damagePct", true)).toBe(0);
  });
});

describe("합기: 마법 공격력이 물리 공격력에 가까울수록 물리 스킬 피해가 최대 n% 늘어난다", () => {
  it("마법 공격력 ÷ 물리 공격력만큼(1까지) 붙는다", () => {
    const bonus = (atk: number, magicAtk: number) =>
      withSkillSecretPassives({ ...base, atk, magicAtk, physicalSkillDamagePct: 5, skillSecrets: secrets(["hapgi", 10]) }).physicalSkillDamagePct;
    expect(bonus(10_000, 4_000)).toBe(9);
    expect(bonus(10_000, 10_000)).toBe(15);
    expect(bonus(10_000, 30_000)).toBe(15);
    expect(bonus(10_000, 0)).toBe(5);
    expect(withSkillSecretPassives({ ...base, physicalSkillDamagePct: 5 }).physicalSkillDamagePct).toBe(5);
  });
});
