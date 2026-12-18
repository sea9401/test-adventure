import type { Monster } from "@/adventure/data/monsters";
import { actionInterval } from "./combatTimeline";
import { applyImmortalBerserkerLifeToEnemy, settleImmortalBerserkerAfterPlayerDamage } from "./engine.atbBerserker";
import { settleSkywardCrystalEyeExposureDamage } from "./engine.atbCrystal";
import { applyInvincibleFortressTierToEnemy, settleInvincibleFortressAfterPlayerDamage } from "./engine.atbFortress";
import { effectiveEnemyTimelineSpd, effectivePlayerSpd } from "./engine.atbSpeed";
import { type BattleState, type PlayerCombat } from "./engineState";
import { appendLog } from "./engineSupport";
import { equippedMutantLineProfile } from "./mutantLineCombat";
import { symbiontIntervalPve, symbiontStrikePve } from "./mutantLinePve";

/**
 * 공생체가 제 박자로 한 번 공격하는 ATB 사건. 내 행동이 아니므로 턴과 남은 행동을 줄이지 않는다.
 * 토벌 보스의 방벽·핵 노출·부활은 플레이어 행동과 같은 정산을 거친다.
 */
export function resolveSymbiontTickPve(input: {
  state: BattleState;
  player: PlayerCombat;
  playerName: string;
  enemy: Monster;
  depthCorr: number;
  tick: number;
  timers: { playerNextTick: number; enemyNextTick: number; fortressClockTick: number };
}): {
  state: BattleState;
  playerNextTick: number;
  enemyNextTick: number;
  fortressClockTick: number;
  symbiontNextTick: number;
} {
  const { state: before, player, enemy, tick } = input;
  let { playerNextTick, enemyNextTick, fortressClockTick } = input.timers;
  const barriersBefore = before.bossMechanic?.kind === "invincible_fortress"
    ? before.bossMechanic.completedBarrierCount : null;
  let state = symbiontStrikePve(before, player, input.playerName, 100);
  state = settleInvincibleFortressAfterPlayerDamage({ before, after: state, tick });
  state = settleSkywardCrystalEyeExposureDamage({ before, after: state, tick });
  state = settleImmortalBerserkerAfterPlayerDamage({ before, after: state, tick });
  state = applyInvincibleFortressTierToEnemy(state, enemy);
  state = applyImmortalBerserkerLifeToEnemy(state, enemy);
  if (state.phase !== "ended" && state.enemyHp <= 0) {
    state = {
      ...state,
      log: appendLog(state.log, {
        kind: "info", text: `${state.enemy.name}을(를) 쓰러뜨렸다!`, turn: "player",
      }),
      outcome: "win", phase: "ended",
    };
  }
  const fortress = state.bossMechanic?.kind === "invincible_fortress" ? state.bossMechanic : null;
  if (fortress && fortress.activeBarrierIndex !== null) {
    fortressClockTick = tick;
    enemyNextTick = tick + fortress.barrierTicksRemaining;
  } else if (fortress && barriersBefore !== null && fortress.completedBarrierCount > barriersBefore) {
    fortressClockTick = tick;
    enemyNextTick = tick + actionInterval(effectiveEnemyTimelineSpd(state, input.depthCorr));
  }
  const hastePct = equippedMutantLineProfile(state.v2Skills.equipped).strikeHastePct;
  if (hastePct > 0) {
    playerNextTick = Math.max(
      tick + 1, playerNextTick - (actionInterval(effectivePlayerSpd(player, state)) * hastePct) / 100,
    );
  }
  return {
    state, playerNextTick, enemyNextTick, fortressClockTick,
    symbiontNextTick: tick + symbiontIntervalPve(state, player),
  };
}
