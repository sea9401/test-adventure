import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { derivePlayerCombatV2FromSaves } from "@/lib/server/derivePlayerCombatV2";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { resolveEnemyPhase } from "./engine.enemyPhase";
import { applyDodgeEffects } from "./engine.pvpOperations";
import { applyComboFinisherToHits } from "./castResultHelpers";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 1_000, strStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const withSecret = (kindId: string, value: number, extra: Partial<PlayerCombat> = {}): PlayerCombat => ({
  ...base,
  ...extra,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: ReturnType<typeof initialBattleState>) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleState(player, dummy, "무투", skills));
  const out = applyPlayerV2SkillCast(before, player, buffs);
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(
  player: PlayerCombat,
  skills: V2SkillsState,
  prepare = (s: ReturnType<typeof initialBattleStatePvP>) => s,
) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleStatePvP(player, base, "가", "나", skills, { learned: [], equipped: [] }));
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

describe("역린 룬(천룡난무)", () => {
  const skills = only("v2c_celestialdragon_combo");

  it("PvE: 행동 지연을 걸지 않고 다섯째 타 피해가 늘어난다", () => {
    const plain = castPve(base, skills);
    const secret = castPve(withSecret("yeongnin", 82), skills);
    expect(plain.out.enemyDelayPct).toBe(40);
    expect(secret.out.enemyDelayPct).toBe(0);
    expect(secret.dealt).toBeGreaterThan(plain.dealt);
  });

  it("PvP: 행동 지연을 걸지 않고 다섯째 타 피해가 늘어난다", () => {
    const plain = castPvp(base, skills);
    const secret = castPvp(withSecret("yeongnin", 82), skills);
    expect(plain.out.enemyDelayPct).toBe(40);
    expect(secret.out.enemyDelayPct).toBe(0);
    expect(secret.dealt).toBeGreaterThan(plain.dealt);
  });
});

describe("사연 룬(천룡의 호흡)", () => {
  it("셋째 적중마다 폭발하고 폭발 피해가 룬 수치다", () => {
    expect(applyComboFinisherToHits([10, 10, 10, 10, 10, 10], 0, 29, 3).hitDamages).toEqual([10, 10, 12, 10, 10, 12]);
    const derive = (skillSecretsRaw?: unknown) =>
      derivePlayerCombatV2FromSaves({
        character: { class: "martial", level: 100 },
        equipmentSave: {},
        proficiencyRaw: {},
        skillsRaw: only("v2c_celestialdragon_breath"),
        skillSecretsRaw,
      })!.player;
    const plain = derive();
    const secret = derive({
      items: [{ iid: "s", kindId: "sayeon", grade: "apex", value: 40, bound: true, locked: false, obtainedAt: "", seen: true }],
      slots: ["s", null, null],
    });
    expect(secret.comboFinisherBonusPct).toBe((plain.comboFinisherBonusPct ?? 0) - 30 + 40);
    expect(secret.comboFinisherPeriod).toBe(3);
  });

  const skills = only("v2c_celestialdragon_combo");
  const plainPlayer = { ...base, comboFinisherBonusPct: 30 };
  const secretPlayer = { ...base, comboFinisherBonusPct: 30, comboFinisherPeriod: 3 };

  it("PvE: 다단 스킬에서 셋째마다 터져 넷째마다보다 더 자주 터진다", () => {
    const at2 = (s: ReturnType<typeof initialBattleState>) => ({ ...s, stacks: { ...s.stacks, comboHitCount: 2 } });
    expect(castPve(secretPlayer, skills, at2).dealt).toBeGreaterThan(castPve(plainPlayer, skills, at2).dealt);
  });

  it("PvP: 다단 스킬에서 셋째마다 터져 넷째마다보다 더 자주 터진다", () => {
    const at2 = (s: ReturnType<typeof initialBattleStatePvP>) => ({
      ...s,
      p1: { ...s.p1, stacks: { ...s.p1.stacks, comboHitCount: 2 } },
    });
    expect(castPvp(secretPlayer, skills, at2).dealt).toBeGreaterThan(castPvp(plainPlayer, skills, at2).dealt);
  });
});

describe("허보 룬(무극보법)", () => {
  const skills = only("v2c_warrior_strike", "v2c_dragonfist_footwork");

  it("PvE: 적 공격을 회피하면 다음 물리 스킬 피해가 한 번 늘어난다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const player = withSecret("heobo", 24, { evasionPct: 100 });
    const fresh = initialBattleState(player, { ...dummy, atk: 100, spd: 100 }, "무투", skills);
    // 완전 회피(보장 회피 1회). 회피 경감(피해 감소)은 회피 성공이 아니다(흑월지배와 같은 기준).
    const start = { ...fresh, stacks: { ...fresh.stacks, evadesRemaining: 1 } };
    const dodged = resolveEnemyPhase(start, player, "무투", true);
    expect(dodged.stacks.skillSecretRuntime?.heoboReady).toBe(true);
    const plain = castPve(player, skills);
    const after = castPve(player, skills, () => dodged);
    expect(after.dealt).toBeGreaterThan(plain.dealt);
    expect(after.out.state.stacks.skillSecretRuntime?.heoboReady).toBeFalsy();
  });

  it("PvP: 회피하면 다음 물리 스킬 피해가 한 번 늘어난다", () => {
    const player = withSecret("heobo", 24);
    const dodge = (s: ReturnType<typeof initialBattleStatePvP>) => applyDodgeEffects(s, "p2", "p1", "회피", false, false);
    const plain = castPvp(player, skills);
    const after = castPvp(player, skills, dodge);
    expect(after.dealt).toBeGreaterThan(plain.dealt);
    expect(after.out.state.p1.stacks.skillSecretRuntime?.heoboReady).toBeFalsy();
  });
});
