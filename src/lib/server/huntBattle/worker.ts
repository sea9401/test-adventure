import { parentPort } from "node:worker_threads";
import { computeHuntBattle } from "./compute";
import type { HuntBattleReply, HuntBattleRequest } from "./pool";

// 전투 계산 전용 스레드의 진입점. DB·세션·요청 정보에 접근하지 않는다.
const port = parentPort;
if (!port) throw new Error("hunt battle worker must run in a worker thread");

port.on("message", ({ id, input }: HuntBattleRequest) => {
  let reply: HuntBattleReply;
  try {
    reply = { id, ok: true, result: computeHuntBattle(input) };
  } catch (error) {
    reply = { id, ok: false, message: error instanceof Error ? (error.stack ?? error.message) : String(error) };
  }
  port.postMessage(reply);
});
