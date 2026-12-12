import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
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
const withSecret = (kindId: string, value: number): PlayerCombat => ({
  ...base,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const always = (skillId: string) => ({
  blocks: [{ condition: { kind: "always" as const }, action: { kind: "skill" as const, skillId: skillId as never } }],
});
const only = (id: string): V2SkillsState => ({ learned: [id as never], equipped: [id as never] });

type PveState = ReturnType<typeof initialBattleState>;
type PvpState = ReturnType<typeof initialBattleStatePvP>;

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PveState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleState(player, dummy, "마법", skills));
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

describe("오행 비결(오원소 폭주)", () => {
  const FIVE = [
    "v2c_firemage_inferno",
    "v2c_frostmage_glacier",
    "v2c_lightningmage_thunderbolt",
    "v2c_windmage_tempest",
    "v2c_earthmage_tectonic",
  ];
  const kit = (others: string[]): V2SkillsState => ({
    learned: ["v2c_elementallord_surge", ...FIVE] as never,
    equipped: ["v2c_elementallord_surge", ...others] as never,
    pattern: always("v2c_elementallord_surge"),
  });
  const four = kit(FIVE.slice(0, 4));
  const three = kit(FIVE.slice(0, 3));
  const all = kit(FIVE);

  it("PvE: 다섯 중 하나가 빠져도 개벽이 나가고 피해가 비결 수치가 된다", () => {
    expect(castPve(base, four).out.enemyDelayPct).toBe(0);
    expect(castPve(withSecret("ohaeng", 90), three).out.enemyDelayPct).toBe(0);
    const secret = castPve(withSecret("ohaeng", 90), four);
    const full = castPve(base, all);
    expect(secret.out.enemyDelayPct).toBe(40);
    expect(secret.dealt / full.dealt).toBeCloseTo(0.9, 2);
    expect(castPve(withSecret("ohaeng", 90), all).dealt).toBe(full.dealt);
  });

  it("PvP: 다섯 중 하나가 빠져도 개벽이 나가고 피해가 비결 수치가 된다", () => {
    expect(castPvp(base, four).out.enemyDelayPct).toBe(0);
    const secret = castPvp(withSecret("ohaeng", 90), four);
    const full = castPvp(base, all);
    expect(secret.out.enemyDelayPct).toBe(40);
    expect(secret.dealt / full.dealt).toBeCloseTo(0.9, 2);
    expect(castPvp(withSecret("ohaeng", 90), all).dealt).toBe(full.dealt);
  });
});

describe("쌍탄 비결(마력탄)", () => {
  const skills = only("v2c_mage_boltcast");

  it("PvE: 두 번 쏘고 타마다 피해가 비결 수치가 된다", () => {
    const plain = castPve(base, skills);
    const secret = castPve(withSecret("ssangtan", 60), skills);
    expect(secret.dealt / plain.dealt).toBeCloseTo(1.2, 2);
    expect(secret.out.state.log.filter((e) => e.text.startsWith("마력탄!")).length).toBe(2);
  });

  it("PvP: 두 번 쏘고 타마다 피해가 비결 수치가 된다", () => {
    const plain = castPvp(base, skills);
    const secret = castPvp(withSecret("ssangtan", 60), skills);
    expect(secret.dealt / plain.dealt).toBeCloseTo(1.2, 2);
  });
});

describe("응축 비결(템페스트 버스트)", () => {
  const skills = only("v2c_stormbringer_burst");
  // 기류는 바람 패시브(중첩당 피해 +10%)가 있어야 켜진다.
  const windy: PlayerCombat = { ...base, windCurrentDamagePctPerStack: 10 };
  const pveWind = (s: PveState) => ({ ...s, stacks: { ...s.stacks, windCurrent: 3 } });
  const pvpWind = (s: PvpState) => ({ ...s, p1: { ...s.p1, stacks: { ...s.p1.stacks, windCurrent: 3 } } });

  it("PvE: 기류를 터뜨려도 가속이 없고 중첩당 피해가 비결 수치다", () => {
    const plain = castPve(windy, skills, pveWind);
    const secret = castPve({ ...withSecret("eungchuk", 36), windCurrentDamagePctPerStack: 10 }, skills, pveWind);
    expect(plain.out.selfHastePct).toBe(45);
    expect(secret.out.selfHastePct).toBe(0);
    expect(secret.dealt / plain.dealt).toBeCloseTo((1 + 3 * 0.46) / (1 + 3 * 0.3), 2);
  });

  it("PvP: 기류를 터뜨려도 가속이 없고 중첩당 피해가 비결 수치다", () => {
    const plain = castPvp(windy, skills, pvpWind);
    const secret = castPvp({ ...withSecret("eungchuk", 36), windCurrentDamagePctPerStack: 10 }, skills, pvpWind);
    expect(plain.out.selfHastePct).toBe(45);
    expect(secret.out.selfHastePct).toBe(0);
    expect(secret.dealt / plain.dealt).toBeCloseTo((1 + 3 * 0.46) / (1 + 3 * 0.3), 2);
  });
});
