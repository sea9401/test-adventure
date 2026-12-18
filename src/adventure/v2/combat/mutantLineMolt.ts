import { type BattleState } from "./engineState";
import { appendLog } from "./engineSupport";
import { setSide } from "./engine.pvpSide";
import { type PvPBattleState } from "./engine.pvpState";
import { moltFromHit } from "./mutantLineCombat";
import { moltLog } from "./mutantLineDamage";

// 피격 처리에서 부르는 허물 한 겹 벗기기. 허물이 없거나 완전히 피했으면 상태를 그대로 돌려준다.

export function moltHuskPve(state: BattleState, landed: boolean): BattleState {
  const line = state.stacks.mutantLine;
  if (!landed || !line) return state;
  const molted = moltFromHit(line);
  if (molted === line) return state;
  return {
    ...state,
    stacks: { ...state.stacks, mutantLine: molted },
    log: appendLog(state.log, { kind: "info", text: moltLog(molted), turn: "enemy" }),
  };
}

export function moltHuskPvP(state: PvPBattleState, who: "p1" | "p2", landed: boolean): PvPBattleState {
  const side = state[who];
  const line = side.stacks.mutantLine;
  if (!landed || !line) return state;
  const molted = moltFromHit(line);
  if (molted === line) return state;
  const next = setSide(state, who, { ...side, stacks: { ...side.stacks, mutantLine: molted } });
  return { ...next, log: appendLog(next.log, { kind: "info", text: moltLog(molted), side: who }) };
}
