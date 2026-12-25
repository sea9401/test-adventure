import "server-only";
import { Worker } from "node:worker_threads";
import { recordProfileCounter } from "@/lib/server/runtimeProfiler/stages";
import { computeHuntBattle, type HuntBattleInput, type HuntBattleResult } from "./compute";
import { createHuntBattlePool, type BattleWorkerLike } from "./pool";

// 전투 데이터와 실행 중 상태를 합쳐도 이 안에 든다. 넘치면 스레드만 죽고 앱은 남는다.
const WORKER_MAX_HEAP_MB = 256;

type Pool = ReturnType<typeof createHuntBattlePool>;
const shared = globalThis as typeof globalThis & { __huntBattlePool?: Pool };

// 라우트마다 번들이 따로 생겨도 스레드는 프로세스에 하나만 둔다.
function pool(): Pool {
  return shared.__huntBattlePool ??= createHuntBattlePool({
    spawn: () => new Worker(new URL("./worker.ts", import.meta.url), {
      name: "hunt-battle",
      resourceLimits: { maxOldGenerationSizeMb: WORKER_MAX_HEAP_MB },
    }) as BattleWorkerLike,
    compute: computeHuntBattle,
    onFailure: (error) => console.error("[hunt-battle-worker] falling back to request thread", error),
  });
}

// 개발 서버는 고친 전투 코드를 바로 반영해야 하고 단위 테스트는 엔진과 난수를 모의하므로
// 요청 스레드에서 계산한다. 운영에서 문제가 생기면 환경 변수로 끌 수 있다.
const inline = process.env.NODE_ENV !== "production" || process.env.HUNT_BATTLE_WORKER === "off";

export async function resolveHuntBattle(input: HuntBattleInput): Promise<HuntBattleResult> {
  const result = inline ? computeHuntBattle(input) : await pool().run(input);
  recordProfileCounter("hunt.resolvedBattles");
  recordProfileCounter("hunt.turns", result.turns);
  return result;
}
