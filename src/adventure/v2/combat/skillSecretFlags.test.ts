// "다음 행동" 표시: 사건이 표시를 남기고, 직접 피해를 준 다음 스킬이 그 표시를 쓴다.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SecretModifier } from "@/adventure/data/v2/skillSecretFrames";
import { V2_SKILLS, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { skillSecretRuntimeAfterDodge } from "./skillSecretEffects";
import { skillSecretRuntimeAfterCast } from "./skillSecretJudgements";
import { secretModifierValue, type SecretContext } from "./skillSecretModifiers";

const TEST_MODIFIERS: Record<string, SecretModifier> = {
  test_dodge: { channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterDodge" } },
  test_crit: { channel: "critDmgPct", attack: "skill", when: { kind: "flag", flag: "afterSkillCrit" } },
  test_cross: { channel: "damagePct", attack: "magicSkill", when: { kind: "flag", flag: "afterPhysicalSkill" } },
  test_heal: { channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterHeal" } },
  test_own: { channel: "damagePct", attack: "skill", when: { kind: "flag", flag: "afterOwnSkill" } },
};

vi.mock("@/adventure/data/v2/skillSecrets", async (original) => {
  const actual = await original<typeof import("@/adventure/data/v2/skillSecrets")>();
  return {
    ...actual,
    skillSecretKind: (id: string) =>
      TEST_MODIFIERS[id]
        ? { id, frame: { frame: "next", modifiers: [TEST_MODIFIERS[id]] } }
        : actual.skillSecretKind(id),
  };
});

afterEach(() => vi.restoreAllMocks());

const STRIKE = V2_SKILLS.v2c_warrior_strike; // 물리 직접 피해
const BOLT = V2_SKILLS.v2c_mage_boltcast; // 마법 직접 피해
const FIRST_AID = V2_SKILLS.v2c_survivor_firstaid; // 회복만

const secret = (kindId: string, value = 20, skillId: string = STRIKE.id) =>
  [{ kindId: kindId as never, value, skillId: skillId as never }];

const ctx = (patch: Partial<SecretContext> = {}): SecretContext => ({
  attack: "physicalSkill", selfHpPct: 100, selfMpPct: 100, selfShield: false,
  enemyHpPct: 100, enemyStatus: {}, actionsElapsed: 0, ...patch,
});

describe("표시 조건", () => {
  it("표시가 있을 때만 걸린다", () => {
    const mod = TEST_MODIFIERS.test_dodge;
    expect(secretModifierValue(mod, 20, STRIKE.id, "damagePct", ctx({ flags: ["afterDodge"] }))).toBe(20);
    expect(secretModifierValue(mod, 20, STRIKE.id, "damagePct", ctx({ flags: ["afterHeal"] }))).toBe(0);
    expect(secretModifierValue(mod, 20, STRIKE.id, "damagePct", ctx())).toBe(0);
  });
});

describe("표시를 남기는 사건", () => {
  it("회피: 그 표시를 쓰는 비결이 있을 때만 남긴다", () => {
    expect(skillSecretRuntimeAfterDodge(undefined, secret("test_dodge"))?.flags).toEqual(["afterDodge"]);
    expect(skillSecretRuntimeAfterDodge(undefined, secret("test_crit"))).toBeUndefined();
    expect(skillSecretRuntimeAfterDodge(undefined, undefined)).toBeUndefined();
    const twice = skillSecretRuntimeAfterDodge({ flags: ["afterDodge"] }, secret("test_dodge"));
    expect(twice?.flags).toEqual(["afterDodge"]);
  });

  const after = (kindId: string, before: string[] | undefined, cast: typeof STRIKE, damaged: boolean, critical = false, skillId: string = STRIKE.id) =>
    skillSecretRuntimeAfterCast(
      before ? { flags: before as never } : undefined, undefined, secret(kindId, 20, skillId), damaged, critical, { cast },
    ).skillSecretRuntime?.flags;

  it("직접 피해를 준 스킬이 표시를 쓴다. 피해를 주지 못했거나 회복 스킬이면 남는다", () => {
    expect(after("test_dodge", ["afterDodge"], STRIKE, true)).toEqual([]);
    expect(after("test_dodge", ["afterDodge"], STRIKE, false)).toBeUndefined(); // 그대로({})
    expect(after("test_dodge", ["afterDodge"], FIRST_AID, false)).toBeUndefined();
  });

  it("스킬 치명타·물리 스킬·회복·대상 스킬 사용이 표시를 남긴다", () => {
    expect(after("test_crit", undefined, STRIKE, true, true)).toEqual(["afterSkillCrit"]);
    expect(after("test_crit", undefined, STRIKE, true, false)).toBeUndefined();
    expect(after("test_cross", undefined, STRIKE, true)).toEqual(["afterPhysicalSkill"]);
    expect(after("test_cross", ["afterPhysicalSkill"], BOLT, true)).toEqual([]);
    expect(after("test_heal", undefined, FIRST_AID, false)).toEqual(["afterHeal"]);
    expect(after("test_own", undefined, FIRST_AID, false, false, FIRST_AID.id)).toEqual(["afterOwnSkill"]);
    expect(after("test_own", undefined, FIRST_AID, false, false, STRIKE.id)).toBeUndefined();
  });
});

describe("전투에서", () => {
  const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
  const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
  const skills: V2SkillsState = { learned: [STRIKE.id], equipped: [STRIKE.id] };
  const player = (withSecret: boolean): PlayerCombat => ({
    hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, def: 100,
    spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 100_000, maxMp: 100_000,
    ...(withSecret ? { skillSecrets: secret("test_dodge") } : {}),
  });

  it("PvE: 회피 표시가 있으면 다음 스킬이 강해지고, 그 스킬 뒤에는 사라지며, 새 전투에는 없다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const who = player(true);
    const start = initialBattleState(who, dummy, "가", skills);
    expect(start.stacks.skillSecretRuntime?.flags).toBeUndefined();
    const plain = start.enemyHp - applyPlayerV2SkillCast(start, who, buffs).state.enemyHp;
    const flagged = { ...start, stacks: { ...start.stacks, skillSecretRuntime: { flags: ["afterDodge" as const] } } };
    const first = applyPlayerV2SkillCast(flagged, who, buffs).state;
    expect((flagged.enemyHp - first.enemyHp) / plain).toBeCloseTo(1.2, 2);
    expect(first.stacks.skillSecretRuntime?.flags).toEqual([]);
    const second = applyPlayerV2SkillCast(first, who, buffs).state;
    expect(first.enemyHp - second.enemyHp).toBe(plain);
  });

  it("PvP: 회피 표시가 있으면 다음 스킬이 강해지고 그 뒤에는 사라진다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const start = initialBattleStatePvP(player(true), player(false), "가", "나", skills, skills);
    const plain = start.p2.hp - castV2SkillOnAttackerTurnPvP(start, "p1").state.p2.hp;
    const flagged = {
      ...start,
      p1: { ...start.p1, stacks: { ...start.p1.stacks, skillSecretRuntime: { flags: ["afterDodge" as const] } } },
    };
    const first = castV2SkillOnAttackerTurnPvP(flagged, "p1").state;
    expect((flagged.p2.hp - first.p2.hp) / plain).toBeCloseTo(1.2, 2);
    expect(first.p1.stacks.skillSecretRuntime?.flags).toEqual([]);
  });
});
