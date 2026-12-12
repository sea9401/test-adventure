import { describe, expect, it } from "vitest";
import type { SecretModifier } from "@/adventure/data/v2/skillSecretFrames";
import { secretModifierValue, type SecretContext } from "./skillSecretModifiers";

const ctx = (patch: Partial<SecretContext> = {}): SecretContext => ({
  attack: "physicalSkill",
  selfHpPct: 100,
  selfMpPct: 100,
  selfShield: false,
  enemyHpPct: 100,
  enemyStatus: {},
  actionsElapsed: 0,
  ...patch,
});

const OWN = "v2c_warrior_might";

describe("비결 수정자", () => {
  it("조건이 없으면 늘 n을 준다", () => {
    const mod: SecretModifier = { channel: "damagePct" };
    expect(secretModifierValue(mod, 7, OWN, "damagePct", ctx())).toBe(7);
    expect(secretModifierValue(mod, 7, OWN, "critPct", ctx())).toBe(0);
  });

  it("체력·MP·적 체력 조건", () => {
    const high: SecretModifier = { channel: "damagePct", when: { kind: "selfHp", op: "gte", pct: 50 } };
    expect(secretModifierValue(high, 5, OWN, "damagePct", ctx({ selfHpPct: 50 }))).toBe(5);
    expect(secretModifierValue(high, 5, OWN, "damagePct", ctx({ selfHpPct: 49.9 }))).toBe(0);
    const lowMp: SecretModifier = { channel: "critPct", when: { kind: "selfMp", op: "lte", pct: 50 } };
    expect(secretModifierValue(lowMp, 5, OWN, "critPct", ctx({ selfMpPct: 50 }))).toBe(5);
    expect(secretModifierValue(lowMp, 5, OWN, "critPct", ctx({ selfMpPct: 51 }))).toBe(0);
    const execute: SecretModifier = { channel: "critDmgPct", when: { kind: "enemyHp", op: "lte", pct: 50 } };
    expect(secretModifierValue(execute, 9, OWN, "critDmgPct", ctx({ enemyHpPct: 30 }))).toBe(9);
    expect(secretModifierValue(execute, 9, OWN, "critDmgPct", ctx({ enemyHpPct: 80 }))).toBe(0);
  });

  it("보호막·적 상태·치명타·행동 수 조건", () => {
    const shield: SecretModifier = { channel: "damageTakenReductionPct", when: { kind: "selfShield" } };
    expect(secretModifierValue(shield, 4, OWN, "damageTakenReductionPct", ctx({ attack: "incoming", selfShield: true }))).toBe(4);
    expect(secretModifierValue(shield, 4, OWN, "damageTakenReductionPct", ctx({ attack: "incoming" }))).toBe(0);
    expect(secretModifierValue(shield, 4, OWN, "damageTakenReductionPct", ctx({ selfShield: true }))).toBe(0);
    const poison: SecretModifier = { channel: "dotDamagePct", dot: "poison", when: { kind: "enemyStatus", tag: "poison", min: 5 } };
    expect(secretModifierValue(poison, 6, OWN, "dotDamagePct", ctx({ attack: "dot", dot: "poison", enemyStatus: { poison: 5 } }))).toBe(6);
    expect(secretModifierValue(poison, 6, OWN, "dotDamagePct", ctx({ attack: "dot", dot: "poison", enemyStatus: { poison: 4 } }))).toBe(0);
    expect(secretModifierValue(poison, 6, OWN, "dotDamagePct", ctx({ attack: "dot", dot: "burn", enemyStatus: { poison: 9 } }))).toBe(0);
    const crit: SecretModifier = { channel: "defIgnorePct", when: { kind: "crit" } };
    expect(secretModifierValue(crit, 3, OWN, "defIgnorePct", ctx({ isCrit: true }))).toBe(3);
    expect(secretModifierValue(crit, 3, OWN, "defIgnorePct", ctx({ isCrit: false }))).toBe(0);
    const opening: SecretModifier = { channel: "damageTakenReductionPct", when: { kind: "actions", op: "lte", count: 5 } };
    expect(secretModifierValue(opening, 8, OWN, "damageTakenReductionPct", ctx({ attack: "incoming", actionsElapsed: 5 }))).toBe(8);
    expect(secretModifierValue(opening, 8, OWN, "damageTakenReductionPct", ctx({ attack: "incoming", actionsElapsed: 6 }))).toBe(0);
  });

  it("여러 조건을 모두 채워야 한다", () => {
    const both: SecretModifier = {
      channel: "damagePct",
      when: { kind: "all", of: [{ kind: "selfHp", op: "gte", pct: 50 }, { kind: "selfMp", op: "gte", pct: 50 }] },
    };
    expect(secretModifierValue(both, 5, OWN, "damagePct", ctx())).toBe(5);
    expect(secretModifierValue(both, 5, OWN, "damagePct", ctx({ selfMpPct: 10 }))).toBe(0);
  });

  it("공격 종류를 가린다", () => {
    const physical: SecretModifier = { channel: "damagePct", attack: "physical" };
    expect(secretModifierValue(physical, 5, OWN, "damagePct", ctx({ attack: "basic" }))).toBe(5);
    expect(secretModifierValue(physical, 5, OWN, "damagePct", ctx({ attack: "physicalSkill" }))).toBe(5);
    expect(secretModifierValue(physical, 5, OWN, "damagePct", ctx({ attack: "magicSkill" }))).toBe(0);
    const skill: SecretModifier = { channel: "damagePct", attack: "skill" };
    expect(secretModifierValue(skill, 5, OWN, "damagePct", ctx({ attack: "magicSkill" }))).toBe(5);
    expect(secretModifierValue(skill, 5, OWN, "damagePct", ctx({ attack: "basic" }))).toBe(0);
    const direct: SecretModifier = { channel: "damagePct" };
    expect(secretModifierValue(direct, 5, OWN, "damagePct", ctx({ attack: "dot" }))).toBe(0);
  });

  it("대상 스킬을 시전할 때만 걸리게 할 수 있다", () => {
    const own: SecretModifier = { channel: "damagePct", ownSkillOnly: true };
    expect(secretModifierValue(own, 5, OWN, "damagePct", ctx({ castSkillId: OWN as never }))).toBe(5);
    expect(secretModifierValue(own, 5, OWN, "damagePct", ctx({ castSkillId: "v2c_rogue_poison" as never }))).toBe(0);
    expect(secretModifierValue(own, 5, OWN, "damagePct", ctx({ attack: "basic" }))).toBe(0);
  });

  it("남은 양에 비례해 커지고 상한에서 멈춘다", () => {
    const byMp: SecretModifier = { channel: "critPct", scale: { by: "selfMpPct", full: 100 } };
    expect(secretModifierValue(byMp, 10, OWN, "critPct", ctx({ selfMpPct: 40 }))).toBeCloseTo(4);
    const byMissing: SecretModifier = { channel: "damagePct", scale: { by: "missingHpPct", full: 50 } };
    expect(secretModifierValue(byMissing, 10, OWN, "damagePct", ctx({ selfHpPct: 75 }))).toBeCloseTo(5);
    expect(secretModifierValue(byMissing, 10, OWN, "damagePct", ctx({ selfHpPct: 10 }))).toBe(10);
    const byActions: SecretModifier = { channel: "damageTakenReductionPct", scale: { by: "actionsElapsed", full: 10 } };
    expect(secretModifierValue(byActions, 8, OWN, "damageTakenReductionPct", ctx({ attack: "incoming", actionsElapsed: 5 }))).toBeCloseTo(4);
    expect(secretModifierValue(byActions, 8, OWN, "damageTakenReductionPct", ctx({ attack: "incoming", actionsElapsed: 30 }))).toBe(8);
  });

  it("배수를 곱한다", () => {
    const half: SecretModifier = { channel: "accuracyPct", factor: 0.5 };
    expect(secretModifierValue(half, 8, OWN, "accuracyPct", ctx())).toBe(4);
  });
});
