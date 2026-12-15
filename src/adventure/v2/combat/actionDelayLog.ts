// 행동 지연을 전투 기록에 남기는 줄. 지연은 피해나 상태 표시가 없어, 기록이 없으면 상대가 왜 움직이지
// 않는지 알 수 없다(건의 #968). 언제 움직이는지까지 적어 전투가 끝나는 틱과 견줄 수 있게 한다.
import type { BattleLogEntry } from "./engineState";
import { appendLog } from "./engineSupport";

export function appendActionDelayLog(
  log: BattleLogEntry[],
  input: {
    targetName: string;
    /** 이번에 실제로 밀린 틱. */
    delayTicks: number;
    /** 밀린 뒤 대상의 다음 행동 틱. */
    nextActionTick: number;
    /** 지연을 건 행동의 틱. */
    tick: number;
    actor: { turn: "player" } | { side: "p1" | "p2" };
  },
): BattleLogEntry[] {
  const delayTicks = Math.round(input.delayTicks);
  if (delayTicks < 1) return log;
  const nextActionTick = Math.round(input.nextActionTick).toLocaleString("ko-KR");
  return appendLog(log, {
    kind: "info",
    text: `[행동 지연] ${input.targetName}의 다음 행동 ${nextActionTick}틱(${delayTicks}틱 밀림)`,
    ...input.actor,
    t: input.tick,
  });
}
