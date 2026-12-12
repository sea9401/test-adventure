// 수정 포대 — 기류·오원소 폭주에 얽힌 전용 처리(농류·잔풍·연풍·풍식·폭의·풍안·역풍·다원·공진·환원)와
// 새 조건(기류가 가득 찼을 때: 선풍·선류).
import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillId, type V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { pveSecretModifier } from "./skillSecretContext";
import { skillSecretDefinition } from "./skillSecretDefinitions";
import { patternWindCurrent, windCurrentCap, withSkillSecretDodge } from "./skillSecretHooks";
import { previewPlayerWindCurrent, settlePlayerWindCurrent } from "./windCurrentCast";

afterEach(() => vi.restoreAllMocks());

const secrets = (...pairs: [string, number][]) => pairs.map(([kindId, value]) => skillSecretCombatEffect(kindId, value));
const roll = (value: number) => vi.spyOn(Math, "random").mockReturnValue(value);

const GATHER = { kind: "gather" } as const;
const RELEASE = { kind: "release", damagePctPerStack: 20, hastePctPerStack: 15 } as const;
const TEMPEST = "v2c_windmage_tempest";
const BLADE = "v2c_aeromancer_blade";
const BURST = "v2c_stormbringer_burst";

type Wind = Parameters<typeof previewPlayerWindCurrent>[1];
const wind = (patch: Partial<Wind> = {}, ...pairs: [string, number][]): Wind => ({
  windCurrentDamagePctPerStack: 8, ...patch, skillSecrets: secrets(...pairs),
});
const cast = (
  stacks: { windCurrent?: number; windCurrentReboundReady?: boolean },
  player: Wind,
  skill: typeof GATHER | typeof RELEASE,
  skillId: string,
  landed = true,
) => {
  const preview = previewPlayerWindCurrent(stacks, player, skill, skillId);
  return { preview, final: settlePlayerWindCurrent(preview, landed, 10_000) };
};

describe("기류 비결(바람 주문 정산)", () => {
  it("농류: 기류가 2개까지만 쌓이고, 2개를 소비해도 폭풍의 의지가 발동한다", () => {
    expect(windCurrentCap(undefined)).toBe(3);
    expect(windCurrentCap(secrets(["nongnyu", 14]))).toBe(2);
    const will = { windCurrentRebound: true, windCurrentReleaseEvades: 1 };
    expect(cast({ windCurrent: 2 }, wind(will), GATHER, BLADE).final.stacks.windCurrent).toBe(3);
    expect(cast({ windCurrent: 2 }, wind(will, ["nongnyu", 14]), GATHER, BLADE).final.stacks.windCurrent).toBe(2);
    // 예전 전투에서 넘어온 3은 2로 본다.
    expect(cast({ windCurrent: 3 }, wind(will, ["nongnyu", 14]), GATHER, BLADE).preview.current).toBe(2);
    expect(cast({ windCurrent: 2 }, wind(will), RELEASE, BURST).final).toMatchObject({
      stacks: { windCurrentReboundReady: false }, guaranteedEvades: 0,
    });
    expect(cast({ windCurrent: 2 }, wind(will, ["nongnyu", 14]), RELEASE, BURST).final).toMatchObject({
      stacks: { windCurrent: 0, windCurrentReboundReady: true }, guaranteedEvades: 1,
    });
  });

  it("농류: 패턴 조건은 가득 찬 기류를 3으로 본다(템페스트 버스트 기본 조건이 그대로 맞는다)", () => {
    expect(patternWindCurrent(2, undefined)).toBe(2);
    expect(patternWindCurrent(2, secrets(["nongnyu", 14]))).toBe(3);
    expect(patternWindCurrent(1, secrets(["nongnyu", 14]))).toBe(1);
    expect(patternWindCurrent(undefined, secrets(["nongnyu", 14]))).toBeUndefined();
  });

  it("잔풍: 템페스트 버스트가 기류를 소비할 때 n% 확률로 하나를 남긴다", () => {
    const player = wind({}, ["janpung", 30]);
    roll(0.29);
    expect(cast({ windCurrent: 3 }, player, RELEASE, BURST).final.stacks.windCurrent).toBe(1);
    roll(0.3);
    expect(cast({ windCurrent: 3 }, player, RELEASE, BURST).final.stacks.windCurrent).toBe(0);
    // 소비한 기류가 없거나 빗나가면 남기지 않는다.
    roll(0);
    expect(cast({ windCurrent: 0 }, player, RELEASE, BURST).final.stacks.windCurrent).toBe(0);
    expect(cast({ windCurrent: 3 }, player, RELEASE, BURST, false).final.stacks.windCurrent).toBe(3);
  });

  it("연풍: 질풍술이 맞으면 n% 확률로 기류를 하나 더 얻는다(에어 블레이드는 아니다)", () => {
    const player = wind({ windCurrentShieldPctPerStack: 5 }, ["yeonpung", 40]);
    roll(0.39);
    expect(cast({ windCurrent: 0 }, player, GATHER, TEMPEST).final).toMatchObject({ stacks: { windCurrent: 2 }, shieldGain: 1_000 });
    expect(cast({ windCurrent: 2 }, player, GATHER, TEMPEST).final.stacks.windCurrent).toBe(3);
    expect(cast({ windCurrent: 0 }, player, GATHER, BLADE).final.stacks.windCurrent).toBe(1);
    expect(cast({ windCurrent: 0 }, player, GATHER, TEMPEST, false).final.stacks.windCurrent).toBe(0);
    roll(0.4);
    expect(cast({ windCurrent: 0 }, player, GATHER, TEMPEST).final.stacks.windCurrent).toBe(1);
  });

  it("풍식: 기류를 소비할 때도 소비한 기류당 최대 MP의 n%를 회복한다", () => {
    const player = wind({ windCurrentMpRestorePctPerStack: 1 }, ["pungsik", 2]);
    expect(cast({ windCurrent: 3 }, wind({ windCurrentMpRestorePctPerStack: 1 }), RELEASE, BURST).final.mpRestore).toBe(0);
    expect(cast({ windCurrent: 3 }, player, RELEASE, BURST).final.mpRestore).toBe(600);
    expect(cast({ windCurrent: 1 }, player, RELEASE, BURST).final.mpRestore).toBe(200);
    expect(cast({ windCurrent: 3 }, player, RELEASE, BURST, false).final.mpRestore).toBe(0);
    // 모을 때의 회복은 그대로다.
    expect(cast({ windCurrent: 0 }, player, GATHER, BLADE).final.mpRestore).toBe(100);
  });

  it("폭의: 기류를 가득 소비한 뒤 다음 질풍술·에어 블레이드의 피해가 n% 늘어난다", () => {
    const will = { windCurrentRebound: true };
    const ready = { windCurrent: 0, windCurrentReboundReady: true };
    expect(cast(ready, wind(will), GATHER, BLADE).preview.damageMultiplier).toBe(1);
    expect(cast(ready, wind(will, ["pogui", 25]), GATHER, BLADE).preview.damageMultiplier).toBeCloseTo(1.25, 6);
    expect(cast({ windCurrent: 0 }, wind(will, ["pogui", 25]), GATHER, BLADE).preview.damageMultiplier).toBe(1);
    expect(cast({ windCurrent: 0, windCurrentReboundReady: true }, wind(will, ["pogui", 25]), RELEASE, BURST).preview.damageMultiplier).toBe(1);
  });

  it("풍안: 기류 2개만 소비해도 n% 확률로 폭풍의 의지가 발동한다", () => {
    const player = wind({ windCurrentRebound: true, windCurrentReleaseEvades: 1 }, ["pungan", 50]);
    roll(0.49);
    expect(cast({ windCurrent: 2 }, player, RELEASE, BURST).final).toMatchObject({
      stacks: { windCurrentReboundReady: true }, guaranteedEvades: 1,
    });
    expect(cast({ windCurrent: 1 }, player, RELEASE, BURST).final.stacks.windCurrentReboundReady).toBe(false);
    roll(0.5);
    expect(cast({ windCurrent: 2 }, player, RELEASE, BURST).final).toMatchObject({
      stacks: { windCurrentReboundReady: false }, guaranteedEvades: 0,
    });
    expect(cast({ windCurrent: 3 }, player, RELEASE, BURST).final.stacks.windCurrentReboundReady).toBe(true);
  });

  it("역풍: 회피할 때마다 n% 확률로 기류를 하나 얻는다", () => {
    const worn = secrets(["yeokpung", 35]);
    const holder = (windCurrent?: number) => ({ stacks: { windCurrent } });
    roll(0.34);
    expect(withSkillSecretDodge(holder(1), worn).stacks.windCurrent).toBe(2);
    expect(withSkillSecretDodge(holder(3), worn).stacks.windCurrent).toBe(3);
    // 기류 패시브가 없으면(기류 자리가 없으면) 얻지 않는다.
    expect(withSkillSecretDodge(holder(undefined), worn).stacks.windCurrent).toBeUndefined();
    expect(withSkillSecretDodge(holder(1), secrets()).stacks.windCurrent).toBe(1);
    roll(0.35);
    expect(withSkillSecretDodge(holder(1), worn).stacks.windCurrent).toBe(1);
  });
});

const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const dummy = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 300, magicAtk: 10_000, intStat: 5_000, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1, mp: 50_000, maxMp: 100_000,
};
type Pve = ReturnType<typeof initialBattleState>;
const loadout = (ids: string[], castId?: string): V2SkillsState => ({
  learned: ids, equipped: ids,
  ...(castId ? { pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: castId } }] } } : {}),
} as V2SkillsState);
const pveCast = (who: PlayerCombat, skills: V2SkillsState, patch: (s: Pve) => Pve = (s) => s) => {
  roll(0.5);
  const before = patch(initialBattleState(who, dummy, "가", skills));
  const after = applyPlayerV2SkillCast(before, who, buffs).state;
  vi.restoreAllMocks();
  return { before, after, damage: before.enemyHp - after.enemyHp };
};

describe("기류가 가득 찼을 때(선풍·선류)와 기본 패턴", () => {
  const windy: PlayerCombat = { ...base, windCurrentDamagePctPerStack: 8 };
  const at = (who: PlayerCombat, windCurrent: number): Pve => {
    const start = initialBattleState(who, dummy, "가", loadout([BLADE]));
    return { ...start, stacks: { ...start.stacks, windCurrent } };
  };

  it("선풍: 기류가 가득 찼을 때 에어 블레이드의 치명타 피해가 n% 늘어난다", () => {
    const who = { ...windy, skillSecrets: secrets(["seonpung", 20]) };
    const critDmg = (s: Pve, castSkillId: V2SkillId = BLADE) => pveSecretModifier(s, who, "critDmgPct", { attack: "magicSkill", castSkillId });
    expect(critDmg(at(who, 3))).toBe(20);
    expect(critDmg(at(who, 2))).toBe(0);
    expect(critDmg(at(who, 3), TEMPEST)).toBe(0);
    // 농류를 함께 끼면 2개가 가득이다.
    const both = { ...windy, skillSecrets: secrets(["seonpung", 20], ["nongnyu", 14]) };
    expect(pveSecretModifier(at(both, 2), both, "critDmgPct", { attack: "magicSkill", castSkillId: BLADE })).toBe(20);
  });

  it("선류: 기류가 가득 찼을 때 마법 스킬의 치명타 확률이 n%p 오른다", () => {
    const who = { ...windy, skillSecrets: secrets(["seollyu", 9]) };
    expect(pveSecretModifier(at(who, 3), who, "critPct", { attack: "magicSkill" })).toBe(9);
    expect(pveSecretModifier(at(who, 2), who, "critPct", { attack: "magicSkill" })).toBe(0);
    expect(pveSecretModifier(at(who, 3), who, "critPct", { attack: "physicalSkill" })).toBe(0);
  });

  it("농류를 끼면 기류 2개에서 기본 패턴이 템페스트 버스트를 쓴다(PvE·PvP)", () => {
    const skills = loadout([BLADE, BURST]);
    const two = (s: Pve): Pve => ({ ...s, stacks: { ...s.stacks, windCurrent: 2 } });
    expect(pveCast(windy, skills, two).after.stacks.windCurrent).toBe(3);
    const worn = { ...windy, skillSecrets: secrets(["nongnyu", 14]) };
    expect(pveCast(worn, skills, two).after.stacks.windCurrent).toBe(0);
    roll(0.5);
    const start = initialBattleStatePvP(worn, base, "가", "나", skills, skills);
    const pvp = castV2SkillOnAttackerTurnPvP({ ...start, p1: { ...start.p1, stacks: { ...start.p1.stacks, windCurrent: 2 } } }, "p1").state;
    expect(pvp.p1.stacks.windCurrent).toBe(0);
  });
});

describe("오원소 폭주(다원·공진·환원)", () => {
  const SURGE = V2_SKILLS.v2c_elementallord_surge;
  const FIRE = "v2c_firemage_inferno";
  const damagePcts = (effects: readonly { kind: string; damagePct?: number }[]) =>
    effects.filter((effect) => effect.kind === "damage").map((effect) => effect.damagePct);

  it("다원: 개벽 변형이 없어지고 장착한 하위 원소 주문 하나마다 피해가 n% 늘어난다", () => {
    const equipped = new Set([SURGE.id, FIRE, TEMPEST]);
    const def = skillSecretDefinition(SURGE, secrets(["dawon", 6]), undefined, equipped);
    expect(def.castVariants!.some((variant) => variant.name.startsWith("개벽"))).toBe(false);
    expect(def.castVariants).toHaveLength(SURGE.castVariants!.length - 1);
    expect(damagePcts(def.effects)).toEqual([112]);
    for (const variant of def.castVariants!) expect(damagePcts(variant.effects)).toEqual([112]);
    // 하위 원소 주문을 하나도 끼지 않으면 피해는 그대로다.
    const none = skillSecretDefinition(SURGE, secrets(["dawon", 6]), undefined, new Set([SURGE.id]));
    expect(damagePcts(none.effects)).toEqual([undefined]);
  });

  it("다원: 홍련술을 함께 끼고 쓰면 피해가 n% 늘어난다", () => {
    const skills = loadout([SURGE.id, FIRE], SURGE.id);
    const plain = pveCast(base, skills).damage;
    const worn = pveCast({ ...base, skillSecrets: secrets(["dawon", 10]) }, skills).damage;
    expect(worn / plain).toBeGreaterThan(1.09);
    expect(worn / plain).toBeLessThan(1.11);
  });

  it("공진: 마나 환류가 없어지고 원소 공명의 추가 피해가 n% 늘어난다", () => {
    const def = skillSecretDefinition(SURGE, secrets(["gongjin", 80]), undefined, new Set([SURGE.id]));
    const synergy = def.equippedSynergies![0].effects;
    expect(synergy.some((effect) => effect.kind === "manaRestore")).toBe(false);
    expect(damagePcts(synergy)).toEqual([180]);
  });

  it("환원: 원소 공명의 마나 환류가 n% 늘어난다", () => {
    const def = skillSecretDefinition(SURGE, secrets(["hwanwon", 40]), undefined, new Set([SURGE.id]));
    expect(def.equippedSynergies![0].effects).toContainEqual({ kind: "manaRestore", pctMaxMp: 7 });
    const skills = loadout([SURGE.id, "v2c_elementallord_resonance"], SURGE.id);
    const net = (who: PlayerCombat, with_ = skills) => {
      const { before, after } = pveCast(who, with_);
      return after.playerMp - before.playerMp;
    };
    const worn = (who: PlayerCombat) => ({ ...who, skillSecrets: secrets(["hwanwon", 40]) });
    // 최대 MP가 낮으면 최대 MP의 5%가 7%로 는다.
    const small = { ...base, mp: 1_000, maxMp: 2_000 };
    expect(net(worn(small)) - net(small)).toBe(40);
    // 최대 MP가 넉넉하면 환류는 쓴 MP까지만 돌아온다. 환원은 그 상한도 n% 늘린다.
    const cost = -net(base, loadout([SURGE.id], SURGE.id));
    expect(net(base)).toBe(0);
    expect(net(worn(base))).toBe(Math.floor(cost * 0.4));
  });
});
