import { afterEach, describe, expect, it, vi } from "vitest";
import { skillSecretKind } from "@/adventure/data/v2/skillSecrets";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 5_000, strStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const withSecret = (kindId: string, value: number, extra: Partial<PlayerCombat> = {}): PlayerCombat => ({
  ...base,
  ...extra,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });
const secretSave = (kindId: string, value: number) => ({
  items: [{ iid: "s", kindId, grade: "apex", value, bound: true, locked: false, obtainedAt: "", seen: true }],
  slots: ["s", null, null],
});

function castPve(player: PlayerCombat, skills: V2SkillsState) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = initialBattleState(player, dummy, "궁수", skills);
  const out = applyPlayerV2SkillCast(before, player, buffs);
  vi.restoreAllMocks();
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(player: PlayerCombat, skills: V2SkillsState) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = initialBattleStatePvP(player, base, "가", "나", skills, { learned: [], equipped: [] });
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  vi.restoreAllMocks();
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

describe("결박 비결(속박 사격)", () => {
  const skills = only("v2c_archer_volley");

  it("PvE: 취약이 5행동이 되고 수치가 비결 값이 된다", () => {
    const plain = castPve(base, skills).out.state.stacks;
    const secret = castPve(withSecret("gyeolbak", 21), skills).out.state.stacks;
    expect(plain.enemyVulnPct).toBe(20);
    expect(secret.enemyVulnPct).toBe(21);
    expect(secret.enemyVulnTurns - plain.enemyVulnTurns).toBe(2);
  });

  it("PvP: 취약이 5행동이 되고 수치가 비결 값이 된다", () => {
    const plain = castPvp(base, skills).out.state.p1.stacks;
    const secret = castPvp(withSecret("gyeolbak", 21), skills).out.state.p1.stacks;
    expect(plain.enemyVulnPct).toBe(20);
    expect(secret.enemyVulnPct).toBe(21);
    expect(secret.enemyVulnTurns - plain.enemyVulnTurns).toBe(2);
  });
});

describe("천양 비결(명궁의 안목)", () => {
  it("적중도 50 초과분을 공격력으로 바꾸는 비율이 45%에서 비결 수치가 된다(능력치 단계라 PvE·PvP 공통)", () => {
    const derive = (skillIds: string[], skillSecretsRaw?: unknown) =>
      derivePlayerCombatV2FromSaves({
        character: { class: "archer", level: 100 },
        equipmentSave: {},
        // 적중도가 50을 넘게 민첩을 키운다.
        proficiencyRaw: { caps: { dex: 2000 }, grown: { dex: 2000 }, growthScaleVersion: 1 },
        skillsRaw: only(...skillIds),
        skillSecretsRaw,
      })!.player;
    const without = derive(["v2c_warrior_strike"]).atk;
    const plain = derive(["v2c_marksman_insight"]).atk - without;
    const top = skillSecretKind("cheonyang")!.ranges.apex[1];
    const scaled = derive(["v2c_marksman_insight"], secretSave("cheonyang", top)).atk - without;
    expect(plain).toBeGreaterThan(0);
    expect(Math.abs(scaled - (plain * top) / 45)).toBeLessThanOrEqual(2);
  });
});

describe("성로 비결(성도 조준)", () => {
  const skills = only("v2c_warrior_strike");

  it("스킬 치명타 피해 +30%는 그대로 둔다", () => {
    const derive = (skillSecretsRaw?: unknown) =>
      derivePlayerCombatV2FromSaves({
        character: { class: "archer", level: 100 },
        equipmentSave: {},
        proficiencyRaw: {},
        skillsRaw: only("v2c_heavenlybow_starpath"),
        skillSecretsRaw,
      })!.player;
    expect(derive(secretSave("seongno", 11)).skillCritDmgPct).toBe(derive().skillCritDmgPct);
  });

  it("PvE: 치명타가 아닌 스킬 타격 피해가 늘고 치명타 타격은 그대로다", () => {
    const plain = castPve(base, skills).dealt;
    const secret = castPve(withSecret("seongno", 16), skills).dealt;
    expect(secret / plain).toBeCloseTo(1.16, 2);
    const critPlain = castPve({ ...base, critChancePct: 100 }, skills).dealt;
    const critSecret = castPve(withSecret("seongno", 16, { critChancePct: 100 }), skills).dealt;
    expect(critSecret).toBe(critPlain);
  });

  it("PvP: 치명타가 아닌 스킬 타격 피해가 늘고 치명타 타격은 그대로다", () => {
    const plain = castPvp(base, skills).dealt;
    const secret = castPvp(withSecret("seongno", 16), skills).dealt;
    expect(secret / plain).toBeCloseTo(1.16, 2);
    const critPlain = castPvp({ ...base, critChancePct: 100 }, skills).dealt;
    const critSecret = castPvp(withSecret("seongno", 16, { critChancePct: 100 }), skills).dealt;
    expect(critSecret).toBe(critPlain);
  });
});
