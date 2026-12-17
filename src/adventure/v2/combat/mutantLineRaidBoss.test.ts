import { afterEach, describe, expect, it, vi } from "vitest";
import type { Monster } from "@/adventure/data/monsters";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";
import { type BattleState, type PlayerCombat } from "./engine";
import { resolveBattleAtb } from "./engine.atb";
import { type BossMechanicContext } from "./engineState";
import { initialImmortalBerserkerState } from "./immortalBerserkerMechanic";
import { initialInvincibleFortressState } from "./invincibleFortressMechanic";

// 공생체는 내 행동과 다른 시각에 때리므로, 토벌 보스의 방벽·생명 정산을 따로 거쳐야 한다.

const MAX_HP = 10_800_000;
const FIRST_FLOOR = 7_236_000;
// 첫 행동(0틱) 뒤로는 공생체만 움직이는 느린 캐릭터.
const PLAYER: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 1_000, def: 1_000, spd: 1, lukStat: 10_000_000,
  evasionPct: 0, attackCount: 1, accuracyPct: 100,
};
const BOSS: Monster = {
  name: "토벌 보스", tags: ["golem"], hp: MAX_HP, atk: 1, def: 0, magicDef: 0, spd: 139,
  directActionSpd: true, accuracy: 100, evasionPct: 0, exp: 0,
};
const SKILLS: V2SkillId[] = ["v2c_symbiote_instinct"];

afterEach(() => vi.restoreAllMocks());

function run(bossMechanic: BossMechanicContext, tickCap: number): BattleState {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  return resolveBattleAtb(PLAYER, BOSS, "시험자", {
    pickAction: () => ({ kind: "attack" }), potions: {}, isBoss: true, initialEnemyHp: MAX_HP,
    v2Skills: { learned: SKILLS, equipped: SKILLS }, forceAtbSkills: true, tickCap, bossMechanic,
  }).finalState;
}

describe("공생체와 토벌 보스 정산", () => {
  it("방벽은 공생체 공격으로도 깨지고 그 시각에 정산된다", () => {
    const state = run({
      kind: "invincible_fortress", sharedMaxHp: MAX_HP, initialState: initialInvincibleFortressState(MAX_HP),
    }, 60);
    expect(state.bossMechanic).toMatchObject({ kind: "invincible_fortress", completedBarrierCount: 1 });
    const broken = state.log.find((entry) => entry.text.startsWith("방벽 파괴"));
    expect(broken?.t).toBe(50);
    expect(state.enemyHp).toBeLessThan(MAX_HP);
  });

  it("불멸의 생명 하한을 한 번의 공생체 공격으로 건너뛰지 못한다", () => {
    const state = run({
      kind: "immortal_berserker", sharedMaxHp: MAX_HP, initialState: initialImmortalBerserkerState(MAX_HP),
    }, 60);
    expect(state.enemyHp).toBe(FIRST_FLOOR);
  });
});
