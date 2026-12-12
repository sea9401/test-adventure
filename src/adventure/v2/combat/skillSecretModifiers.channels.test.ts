// 수정자 채널이 PvE·PvP 엔진의 판정에 실제로 닿는지 본다. 종류표와 무관하게 시험용 종류를 끼운다.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SecretModifier } from "@/adventure/data/v2/skillSecretFrames";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";

const TEST_MODIFIERS: Record<string, SecretModifier> = {
  test_crit: { channel: "critPct" },
  test_critdmg: { channel: "critDmgPct" },
  test_accuracy: { channel: "accuracyPct" },
  test_defignore: { channel: "defIgnorePct", attack: "physical" },
  test_own: { channel: "damagePct", ownSkillOnly: true },
};

vi.mock("@/adventure/data/v2/skillSecrets", async (original) => {
  const actual = await original<typeof import("@/adventure/data/v2/skillSecrets")>();
  return {
    ...actual,
    skillSecretKind: (id: string) =>
      TEST_MODIFIERS[id]
        ? { id, frame: { frame: "conditional", modifiers: [TEST_MODIFIERS[id]] } }
        : actual.skillSecretKind(id),
  };
});

afterEach(() => vi.restoreAllMocks());

const STRIKE = "v2c_warrior_strike";
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const skills: V2SkillsState = { learned: [STRIKE], equipped: [STRIKE] };
const target = { name: "허수아비", tags: [], hp: 100_000_000, atk: 0, def: 4_000, spd: 1, exp: 0, evasionPct: 60 };

const player = (patch: Partial<PlayerCombat> = {}, secret?: [string, number, string?]): PlayerCombat => ({
  hp: 1_000_000, maxHp: 1_000_000, atk: 10_000, strStat: 5_000, def: 4_000,
  spd: 100, accuracyPct: 100, accRating: 100, evasionPct: 60, evaRating: 60, attackCount: 1,
  mp: 100_000, maxMp: 100_000,
  ...patch,
  ...(secret
    ? { skillSecrets: [{ kindId: secret[0] as never, value: secret[1], skillId: (secret[2] ?? STRIKE) as never }] }
    : {}),
});

function pve(who: PlayerCombat): number {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const before = initialBattleState(who, target, "가", skills);
  const after = applyPlayerV2SkillCast(before, who, buffs).state;
  vi.restoreAllMocks();
  return before.enemyHp - after.enemyHp;
}

function pvp(who: PlayerCombat): number {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const before = initialBattleStatePvP(who, player(), "가", "나", skills, skills);
  const after = castV2SkillOnAttackerTurnPvP(before, "p1").state;
  vi.restoreAllMocks();
  return before.p2.hp - after.p2.hp;
}

describe.each([
  ["PvE", pve],
  ["PvP", pvp],
] as const)("수정자 채널 — %s", (_name, damage) => {
  it("치명타 확률: 확률이 0이어도 수정자만큼 치명타가 난다", () => {
    const plain = damage(player());
    expect(plain).toBeGreaterThan(0);
    expect(damage(player({}, ["test_crit", 100]))).toBeGreaterThan(plain * 1.2);
  });

  it("치명타 피해: 치명타가 날 때만 커진다", () => {
    const crit = damage(player({ critChancePct: 100 }));
    expect(crit).toBeGreaterThan(damage(player()));
    expect(damage(player({ critChancePct: 100 }, ["test_critdmg", 50]))).toBeGreaterThan(crit * 1.1);
    expect(damage(player({}, ["test_critdmg", 50]))).toBe(damage(player()));
  });

  it("적중도: 회피로 깎이는 피해가 준다", () => {
    expect(damage(player({}, ["test_accuracy", 200]))).toBeGreaterThan(damage(player()));
  });

  it("방어 무시: 방어로 깎이는 피해가 준다", () => {
    expect(damage(player({}, ["test_defignore", 50]))).toBeGreaterThan(damage(player()));
  });

  it("대상 스킬을 시전할 때만 걸리는 수정자는 다른 스킬에 걸리지 않는다", () => {
    const plain = damage(player());
    expect(damage(player({}, ["test_own", 20])) / plain).toBeCloseTo(1.2, 2);
    expect(damage(player({}, ["test_own", 20, "v2c_warrior_flurry"]))).toBe(plain);
  });
});
