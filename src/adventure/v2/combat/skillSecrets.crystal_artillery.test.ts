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

describe("오행 룬(오원소 폭주)", () => {
  const FIVE = [
    "v2c_firemage_inferno",
    "v2c_frostmage_glacier",
    "v2c_lightningmage_thunderbolt",
    "v2c_windmage_tempest",
    "v2c_earthmage_tectonic",
  ];
  const CIRCUIT = ["v2c_elementallord_surge", "v2c_elementallord_resonance"];
  const kit = (patternSkillId: string, circuit = CIRCUIT): V2SkillsState => ({
    learned: [...CIRCUIT, ...FIVE] as never,
    equipped: [...circuit, ...FIVE] as never,
    pattern: always(patternSkillId),
  });
  const castInferno = (out: { state: { log: readonly { text: string }[] } }) =>
    out.state.log.some((entry) => entry.text.startsWith("홍련술!"));

  it("PvE: 원소군주 회로에서 장착 순서가 가장 앞선 원소 주문이 공명 재료가 되지 않고 따로 발동한다", () => {
    expect(castInferno(castPve(base, kit("v2c_firemage_inferno")).out)).toBe(false);
    expect(castInferno(castPve(withSecret("ohaeng", 90), kit("v2c_firemage_inferno")).out)).toBe(true);
  });

  // 회로 시너지(원소 공명)의 추가 피해는 개벽 몫이 아니라 룬 수치가 바꾸지 않는다. 개벽 몫의 n%는 정의 시험이 고정한다.
  it("PvE: 그때 개벽은 나머지 넷으로 나가고 개벽 피해만 룬 수치로 바뀐다", () => {
    const surge = kit("v2c_elementallord_surge");
    const secret = castPve(withSecret("ohaeng", 90), surge);
    const full = castPve(base, surge);
    expect(secret.out.enemyDelayPct).toBe(40);
    expect(secret.dealt).toBeLessThan(full.dealt);
    expect(castPve(withSecret("ohaeng", 100), surge).dealt).toBe(full.dealt);
  });

  it("PvE: 회로가 없으면 룬이 개벽을 바꾸지 않는다", () => {
    const noCircuit = kit("v2c_elementallord_surge", ["v2c_elementallord_surge"]);
    expect(castPve(withSecret("ohaeng", 90), noCircuit).dealt).toBe(castPve(base, noCircuit).dealt);
  });

  it("PvP: 같은 규칙으로 하나를 따로 쓰고 개벽 피해만 룬 수치로 바뀐다", () => {
    expect(castInferno(castPvp(base, kit("v2c_firemage_inferno")).out)).toBe(false);
    expect(castInferno(castPvp(withSecret("ohaeng", 90), kit("v2c_firemage_inferno")).out)).toBe(true);
    const surge = kit("v2c_elementallord_surge");
    const secret = castPvp(withSecret("ohaeng", 90), surge);
    const full = castPvp(base, surge);
    expect(secret.out.enemyDelayPct).toBe(40);
    expect(secret.dealt).toBeLessThan(full.dealt);
    expect(castPvp(withSecret("ohaeng", 100), surge).dealt).toBe(full.dealt);
  });
});

describe("쌍탄 룬(마력탄)", () => {
  const skills = only("v2c_mage_boltcast");

  it("PvE: 두 번 쏘고 타마다 피해가 룬 수치가 된다", () => {
    const plain = castPve(base, skills);
    const secret = castPve(withSecret("ssangtan", 60), skills);
    expect(secret.dealt / plain.dealt).toBeCloseTo(1.2, 2);
    expect(secret.out.state.log.filter((e) => e.text.startsWith("마력탄!")).length).toBe(2);
  });

  it("PvP: 두 번 쏘고 타마다 피해가 룬 수치가 된다", () => {
    const plain = castPvp(base, skills);
    const secret = castPvp(withSecret("ssangtan", 60), skills);
    expect(secret.dealt / plain.dealt).toBeCloseTo(1.2, 2);
  });
});

describe("응축 룬(템페스트 버스트)", () => {
  const skills = only("v2c_stormbringer_burst");
  // 기류는 바람 패시브(중첩당 피해 +10%)가 있어야 켜진다.
  const windy: PlayerCombat = { ...base, windCurrentDamagePctPerStack: 10 };
  const pveWind = (s: PveState) => ({ ...s, stacks: { ...s.stacks, windCurrent: 3 } });
  const pvpWind = (s: PvpState) => ({ ...s, p1: { ...s.p1, stacks: { ...s.p1.stacks, windCurrent: 3 } } });

  it("PvE: 기류를 터뜨려도 가속이 없고 중첩당 피해가 룬 수치다", () => {
    const plain = castPve(windy, skills, pveWind);
    const secret = castPve({ ...withSecret("eungchuk", 36), windCurrentDamagePctPerStack: 10 }, skills, pveWind);
    expect(plain.out.selfHastePct).toBe(45);
    expect(secret.out.selfHastePct).toBe(0);
    expect(secret.dealt / plain.dealt).toBeCloseTo((1 + 3 * 0.46) / (1 + 3 * 0.3), 2);
  });

  it("PvP: 기류를 터뜨려도 가속이 없고 중첩당 피해가 룬 수치다", () => {
    const plain = castPvp(windy, skills, pvpWind);
    const secret = castPvp({ ...withSecret("eungchuk", 36), windCurrentDamagePctPerStack: 10 }, skills, pvpWind);
    expect(plain.out.selfHastePct).toBe(45);
    expect(secret.out.selfHastePct).toBe(0);
    expect(secret.dealt / plain.dealt).toBeCloseTo((1 + 3 * 0.46) / (1 + 3 * 0.3), 2);
  });
});
