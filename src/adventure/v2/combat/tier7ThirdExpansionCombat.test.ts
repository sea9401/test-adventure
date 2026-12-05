import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aggregateEquippedPassives,
  smartDefaultPatternFromEquipped,
  type V2SkillId,
  type V2SkillsState,
} from "@/adventure/data/v2/v2Skills";
import { resolveV2SkillCast, type V2SkillCastInput } from "./combatShared";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";

const id = (value: string) => value as V2SkillId;
const locusts = id("v2c_abaddon_locusts");
const abyss = id("v2c_abaddon_abyss");
const king = id("v2c_abaddon_king");
const flash = id("v2c_thunderblade_flash");
const judgment = id("v2c_thunderblade_judgment");
const unity = id("v2c_thunderblade_unity");
const actives = [locusts, abyss, flash, judgment];

const skills = (...ids: V2SkillId[]): V2SkillsState => ({ learned: [...ids], equipped: [...ids] });
/** 조건 없이 그 스킬을 시전하는 입력. 기본 패턴 조건은 defaults()로 따로 본다. */
function input(skill: V2SkillId): V2SkillCastInput {
  return { skills: skills(skill), cooldowns: {}, procRoll: 0,
    combatPattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: skill } }] }, applyProcInPattern: true,
    attacker: { atk: 100, magicAtk: 100, str: 60, int: 60, luk: 60, def: 100, spi: 100, currentHp: 800, maxHp: 1000, mp: 10000, maxMp: 10000, selfBuffs: {}, selfDebuffs: {} },
    target: { def: 40, magicDef: 40, currentHp: 1000, maxHp: 1000, selfBuffs: {}, selfDebuffs: {} } };
}
function withTarget(skill: V2SkillId, target: Partial<V2SkillCastInput["target"]>): V2SkillCastInput {
  const base = input(skill);
  return { ...base, target: { ...base.target, ...target } };
}
/** 저장한 패턴이 없을 때 쓰는 기본 패턴으로 시전을 해석한다. */
function defaults(skill: V2SkillId, target: Partial<V2SkillCastInput["target"]>): V2SkillCastInput {
  return { ...withTarget(skill, target), combatPattern: smartDefaultPatternFromEquipped([skill]) };
}
const player: PlayerCombat = { hp: 8000, maxHp: 10000, mp: 10000, maxMp: 10000, atk: 100, magicAtk: 100, strStat: 60, intStat: 60, spiStat: 100, def: 100, spd: 100, evasionPct: 0, accuracyPct: 100, attackCount: 1 };
const enemy = { name: "허수아비", tags: [], hp: 100000, atk: 1, def: 0, spd: 1, exp: 0, drops: [] };
const noFx = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
afterEach(() => vi.restoreAllMocks());

describe("7차 세 번째 확장(아바돈·천뢰검제) 실제 전투", () => {
  it.each(actives)("%s는 직접 피해를 준다", (skill) => {
    const cast = resolveV2SkillCast(input(skill));
    expect(cast.castSkillId).toBe(skill);
    expect(cast.enemyDamage).toBeGreaterThan(0);
  });

  it("황충 떼는 중독 5중첩을 부여한다", () => {
    const cast = resolveV2SkillCast(input(locusts));
    expect(cast.dotsToApplyToTarget).toEqual([expect.objectContaining({ tag: "poison", stacks: 5 })]);
  });

  it("무저갱 개방은 중독과 마법취약 중첩이 많을수록 강하고 지속 피해 취약을 건다", () => {
    const none = resolveV2SkillCast(input(abyss));
    const poisoned = resolveV2SkillCast(withTarget(abyss, { poisonStacks: 10, poisonTurns: 3 }));
    const cursed = resolveV2SkillCast(withTarget(abyss, { magicVulnStacks: 10 }));
    const both = resolveV2SkillCast(withTarget(abyss, { poisonStacks: 10, poisonTurns: 3, magicVulnStacks: 10 }));
    expect(poisoned.enemyDamage).toBeGreaterThan(none.enemyDamage);
    expect(cursed.enemyDamage).toBeGreaterThan(none.enemyDamage);
    expect(both.enemyDamage).toBeGreaterThan(poisoned.enemyDamage);
    expect(both.enemyDamage).toBeGreaterThan(cursed.enemyDamage);
    expect(none.enemyDotVulnToApply).toEqual({ pct: 30, turns: 3 });
    expect(none.dotsToApplyToTarget).toEqual([]);
  });

  it("무저갱 개방은 기본 패턴에서 중독이 8중첩 이상일 때만 시전한다", () => {
    expect(resolveV2SkillCast(defaults(abyss, { poisonStacks: 7, poisonTurns: 3 })).castSkillId).toBeNull();
    expect(resolveV2SkillCast(defaults(abyss, { poisonStacks: 8, poisonTurns: 3 })).castSkillId).toBe(abyss);
    expect(smartDefaultPatternFromEquipped([locusts, abyss]).blocks.map((block) => block.action)).toEqual([
      { kind: "skill", skillId: abyss },
      { kind: "skill", skillId: locusts },
    ]);
  });

  it("파멸의 왕을 장착하면 직접 피해 스킬 적중마다 마법취약이 1중첩 쌓인다", () => {
    const passive = aggregateEquippedPassives([king]);
    expect(passive.enemyMagicVulnPctPerStack).toBeGreaterThan(0);
    expect(passive.enemyMagicVulnApplyChancePct).toBe(100);

    vi.spyOn(Math, "random").mockReturnValue(0.1);
    const armed: PlayerCombat = {
      ...player,
      enemyMagicVulnPctPerStack: passive.enemyMagicVulnPctPerStack,
      enemyMagicVulnApplyChancePct: passive.enemyMagicVulnApplyChancePct,
    };
    const initial = initialBattleState(armed, enemy, "7차", skills(locusts, king));
    expect(initial.stacks.enemyMagicVulnStacks).toBe(0);
    const cast = applyPlayerV2SkillCast(initial, armed, noFx);
    expect(cast.state.stacks.enemyMagicVulnStacks).toBe(1);

    const unarmed = initialBattleState(player, enemy, "7차", skills(locusts));
    expect(applyPlayerV2SkillCast(unarmed, player, noFx).state.stacks.enemyMagicVulnStacks).toBe(0);
  });

  it("뇌광 연참은 물리와 마법으로 한 번씩 치고 취약을 건다", () => {
    const cast = resolveV2SkillCast(input(flash));
    expect(cast.hitDamages).toHaveLength(2);
    expect(cast.magicEnemyDamage).toBeGreaterThan(0);
    expect(cast.magicEnemyDamage).toBeLessThan(cast.enemyDamage);
    expect(cast.enemyVulnToApply).toEqual({ pct: 12, turns: 3 });
  });

  it("천뢰참은 두 번 치고, 시전 전에 이미 취약인 대상에게 더 큰 피해를 준다", () => {
    const open = resolveV2SkillCast(withTarget(judgment, { def: 200, magicDef: 200 }));
    const exposed = resolveV2SkillCast(withTarget(judgment, { def: 200, magicDef: 200, enemyVulnerabilityActive: true }));
    expect(open.hitDamages).toHaveLength(2);
    expect(open.enemyVulnToApply).toBeUndefined();
    expect(exposed.enemyDamage).toBeGreaterThan(open.enemyDamage);
  });

  it("천뢰참은 기본 패턴에서 이미 취약인 대상에게만 시전한다", () => {
    expect(resolveV2SkillCast(defaults(judgment, {})).castSkillId).toBeNull();
    expect(resolveV2SkillCast(defaults(judgment, { enemyVulnerabilityActive: true })).castSkillId).toBe(judgment);
    expect(smartDefaultPatternFromEquipped([flash, judgment]).blocks.map((block) => block.action)).toEqual([
      { kind: "skill", skillId: judgment },
      { kind: "skill", skillId: flash },
    ]);
  });

  it("뇌검합일은 힘·지능과 스킬 치명타 피해를 올린다", () => {
    const passive = aggregateEquippedPassives([unity]);
    expect(passive.statPct.str).toBeGreaterThan(0);
    expect(passive.statPct.int).toBe(passive.statPct.str);
    expect(passive.skillCritDmgPct).toBeGreaterThan(0);
  });

  it.each(actives)("%s는 MP 부족 시 효과를 만들지 않는다", (skill) => {
    const args = input(skill);
    args.attacker.mp = 0;
    const cast = resolveV2SkillCast(args);
    expect(cast.castSkillId).toBeNull();
    expect(cast.enemyDamage).toBe(0);
    expect(cast.dotsToApplyToTarget).toEqual([]);
    expect(cast.enemyVulnToApply).toBeUndefined();
  });
});
