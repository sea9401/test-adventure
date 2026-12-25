import type { Monster } from "@/adventure/data/monsters/types";
import {
  toReplayPayload,
  toReplayPayloadLite,
  type ReplayPayload,
} from "@/adventure/data/v2/replayPayload";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { resolveBattle, type PlayerCombat } from "@/adventure/v2/combat/engine";
import type { BattleResolution } from "@/adventure/v2/combat/engineResolutionTypes";
import { pickAutoAction } from "@/adventure/v2/combat/pickAutoAction";

/** 스레드 사이를 구조화 복제로 오간다. 함수나 클래스 인스턴스를 넣지 않는다. */
export type HuntBattleInput = {
  player: PlayerCombat;
  enemy: Monster;
  playerName: string;
  v2Skills: V2SkillsState;
  depth: number;
  fullReplay: boolean;
};

export type HuntBattleResult = {
  outcome: BattleResolution["outcome"];
  endReason: BattleResolution["endReason"];
  turns: number;
  playerHp: number;
  playerMp: number;
  replay: ReplayPayload;
};

/** 사냥 한 판. DB·요청 상태를 읽지 않으므로 어느 스레드에서 실행해도 규칙이 같다. */
export function computeHuntBattle(input: HuntBattleInput): HuntBattleResult {
  const { player, enemy, playerName, v2Skills, depth, fullReplay } = input;
  const { outcome, endReason, turns, finalState } = resolveBattle(player, enemy, playerName, {
    pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
    potions: {},
    v2Skills,
    depth, // ATB 몬스터 SPD 깊이 보정(레거시 무시)
    logMode: fullReplay ? "full" : "summary",
  });
  return {
    outcome,
    endReason,
    turns,
    playerHp: finalState.playerHp,
    playerMp: finalState.playerMp,
    replay: fullReplay
      ? toReplayPayload(finalState, { depth })
      : toReplayPayloadLite(finalState, { depth }),
  };
}
