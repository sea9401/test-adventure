import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, magicDef: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 1_000, magicAtk: 5_000, intStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const withSecret = (kindId: string, value: number, extra: Partial<PlayerCombat> = {}): PlayerCombat => ({
  ...base,
  ...extra,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });

type PveState = ReturnType<typeof initialBattleState>;
type PvpState = ReturnType<typeof initialBattleStatePvP>;

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PveState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleState(player, dummy, "뇌전", skills));
  const out = applyPlayerV2SkillCast(before, player, buffs);
  vi.restoreAllMocks();
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PvpState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleStatePvP(player, base, "가", "나", skills, { learned: [], equipped: [] }));
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  vi.restoreAllMocks();
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

const hasLog = (log: readonly { text: string }[], text: string) => log.some((entry) => entry.text.includes(text));

describe("연뢰 비결(천뢰격)", () => {
  const skills = only("v2c_lightningmage_thunderbolt");

  it("PvE: 맞으면 확률로 30% 낙뢰가 한 번 더 떨어진다", () => {
    const plain = castPve(base, skills);
    const secret = castPve(withSecret("yeonroe", 60), skills);
    expect(hasLog(plain.out.state.log, "[연뢰 비결]")).toBe(false);
    expect(hasLog(secret.out.state.log, "[연뢰 비결]")).toBe(true);
    expect(secret.dealt / plain.dealt).toBeCloseTo(1.3, 2);
  });

  it("PvP: 맞으면 확률로 30% 낙뢰가 한 번 더 떨어진다", () => {
    const plain = castPvp(base, skills);
    const secret = castPvp(withSecret("yeonroe", 60), skills);
    expect(hasLog(secret.out.state.log, "[연뢰 비결]")).toBe(true);
    expect(secret.dealt / plain.dealt).toBeCloseTo(1.3, 2);
  });
});

describe("방전 비결(축전)", () => {
  const skills = only("v2c_warrior_strike");
  const crit = { critChancePct: 100 };
  const pveCharge = (charge: number) => (s: PveState) => ({ ...s, stacks: { ...s.stacks, skillSecretRuntime: { bangjeonCharge: charge } } });
  const pvpCharge = (charge: number) => (s: PvpState) => ({
    ...s,
    p1: { ...s.p1, stacks: { ...s.p1.stacks, skillSecretRuntime: { bangjeonCharge: charge } } },
  });

  it("PvE: 치명타가 아닌 스킬마다 전류가 쌓이고(최대 3) 치명타 때 전류마다 치명타 피해가 늘고 모두 쓴다", () => {
    const secret = withSecret("bangjeon", 13);
    expect(castPve(secret, skills).out.state.stacks.skillSecretRuntime?.bangjeonCharge).toBe(1);
    expect(castPve(secret, skills, pveCharge(3)).out.state.stacks.skillSecretRuntime?.bangjeonCharge).toBe(3);
    const critSecret = withSecret("bangjeon", 13, crit);
    const charged = castPve(critSecret, skills, pveCharge(2));
    expect(charged.dealt).toBeGreaterThan(castPve(critSecret, skills, pveCharge(0)).dealt);
    expect(charged.out.state.stacks.skillSecretRuntime?.bangjeonCharge).toBe(0);
  });

  it("PvP: 치명타가 아닌 스킬마다 전류가 쌓이고 치명타 때 전류마다 치명타 피해가 늘고 모두 쓴다", () => {
    const secret = withSecret("bangjeon", 13);
    expect(castPvp(secret, skills).out.state.p1.stacks.skillSecretRuntime?.bangjeonCharge).toBe(1);
    const critSecret = withSecret("bangjeon", 13, crit);
    const charged = castPvp(critSecret, skills, pvpCharge(2));
    expect(charged.dealt).toBeGreaterThan(castPvp(critSecret, skills, pvpCharge(0)).dealt);
    expect(charged.out.state.p1.stacks.skillSecretRuntime?.bangjeonCharge).toBe(0);
  });
});

describe("과전 비결(과충전)", () => {
  const skills = only("v2c_mage_boltcast");
  const plainPlayer = { ...base, magicSkillDamagePct: 5 };
  const lowMp = (s: PveState) => ({ ...s, playerMp: 400_000 });
  const lowMpPvp = (s: PvpState) => ({ ...s, p1: { ...s.p1, mp: 400_000 } });

  it("마법 스킬 피해 +5%를 능력치에서 뺀다(엔진이 MP를 보고 판정)", () => {
    const derive = (skillSecretsRaw?: unknown) =>
      derivePlayerCombatV2FromSaves({
        character: { class: "mage", level: 100 },
        equipmentSave: {},
        proficiencyRaw: {},
        skillsRaw: only("v2c_lightningmage_overcharge"),
        skillSecretsRaw,
      })!.player;
    const secret = derive({
      items: [{ iid: "s", kindId: "gwajeon", grade: "apex", value: 15, bound: true, locked: false, obtainedAt: "", seen: true }],
      slots: ["s", null, null],
    });
    expect((derive().magicSkillDamagePct ?? 0) - (secret.magicSkillDamagePct ?? 0)).toBe(5);
  });

  it("PvE: MP 50% 이상이면 +n%, 아래면 보너스가 없다", () => {
    const secret = withSecret("gwajeon", 15);
    expect(castPve(secret, skills).dealt).toBeGreaterThan(castPve(plainPlayer, skills).dealt);
    expect(castPve(secret, skills, lowMp).dealt).toBeLessThan(castPve(plainPlayer, skills, lowMp).dealt);
  });

  it("PvP: MP 50% 이상이면 +n%, 아래면 보너스가 없다", () => {
    const secret = withSecret("gwajeon", 15);
    expect(castPvp(secret, skills).dealt).toBeGreaterThan(castPvp(plainPlayer, skills).dealt);
    expect(castPvp(secret, skills, lowMpPvp).dealt).toBeLessThan(castPvp(plainPlayer, skills, lowMpPvp).dealt);
  });
});
