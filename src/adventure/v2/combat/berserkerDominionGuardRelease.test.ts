// 건의 #905 — 패황의 지배 사망 극복 보호(HP 40% 하한)는 공격이 아니어도 자신의 다음 행동이 끝나면 풀린다.
//   공격하지 않는 구성(보조 스킬만 반복)이 전투 끝까지 쓰러지지 않던 문제의 회귀 테스트.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Monster } from "@/adventure/data/monsters";
import {
  applyPlayerV2SkillCast,
  initialBattleState,
  type BattleState,
  type PlayerCombat,
} from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import {
  finishBerserkerOwnAction,
  initialBerserkerCombatState,
  type BerserkerCombatState,
} from "./berserkerCombat";

afterEach(() => vi.restoreAllMocks());

const SUPPORT_SKILL = "v2c_adamantmonk_stance"; // 금강 자세 — 보호막 + 받는 피해 감소(공격 아님)

const hegemon: PlayerCombat = {
  hp: 400,
  maxHp: 1_000,
  maxMp: 99_999,
  mp: 99_999,
  atk: 100,
  strStat: 100,
  def: 0,
  spd: 100,
  evasionPct: 0,
  evaRating: 0,
  accuracyPct: 100,
  accRating: 100,
  attackCount: 1,
  critChancePct: 0,
  berserkerMadnessRank: 4,
};

const guarded: BerserkerCombatState = {
  ...initialBerserkerCombatState(),
  deathOvercomeUsed: true,
  deathDamageReady: true,
  hpFloor: 400,
  guardUntil: "player_attack_end",
  annihilationUsesRemaining: 2,
};

describe("패황의 지배 사망 극복 보호 종료", () => {
  it("자신의 행동 종료는 하한만 풀고 강화된 다음 공격과 멸왕일도 재충전은 남긴다", () => {
    expect(finishBerserkerOwnAction(guarded)).toEqual({
      ...guarded,
      hpFloor: 0,
      guardUntil: "none",
    });
  });

  it("현재 행동까지만 유지되는 보호와 보호가 없는 상태는 건드리지 않는다", () => {
    const currentAction: BerserkerCombatState = {
      ...guarded,
      guardUntil: "current_action_end",
    };
    expect(finishBerserkerOwnAction(currentAction)).toBe(currentAction);
    const idle = initialBerserkerCombatState();
    expect(finishBerserkerOwnAction(idle)).toBe(idle);
  });

  it("사냥에서 보조 스킬을 쓰면 하한이 풀린다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    const enemy: Monster = {
      name: "시험목", tags: [], hp: 1_000_000, atk: 1, def: 0, spd: 1, exp: 0, evasionPct: 0, accuracy: 100,
    };
    const initial = initialBattleState(hegemon, enemy, "패황", {
      learned: [SUPPORT_SKILL],
      equipped: [SUPPORT_SKILL],
    });
    const state: BattleState = { ...initial, berserker: guarded };

    const cast = applyPlayerV2SkillCast(
      state,
      hegemon,
      {
        selfBuffs: state.v2SelfBuffs,
        selfDebuffs: state.v2SelfDebuffs,
        enemyDebuffs: state.enemyV2Debuffs,
      },
      "패황",
    );

    expect(cast.castFired).toBe(true);
    expect(cast.state.berserker).toMatchObject({
      hpFloor: 0,
      guardUntil: "none",
      deathDamageReady: true,
      annihilationUsesRemaining: 2,
    });
  });

  it("아레나에서 보조 스킬을 쓰면 하한이 풀린다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    const target: PlayerCombat = { ...hegemon, hp: 100_000, maxHp: 100_000, berserkerMadnessRank: undefined };
    const initial = initialBattleStatePvP(hegemon, target, "패황", "표적", {
      learned: [SUPPORT_SKILL],
      equipped: [SUPPORT_SKILL],
    });
    const state = { ...initial, p1: { ...initial.p1, berserker: guarded } };

    const cast = castV2SkillOnAttackerTurnPvP(state, "p1");

    expect(cast.castFired).toBe(true);
    expect(cast.state.p1.berserker).toMatchObject({
      hpFloor: 0,
      guardUntil: "none",
      deathDamageReady: true,
      annihilationUsesRemaining: 2,
    });
  });
});
