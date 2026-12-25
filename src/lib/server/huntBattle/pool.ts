import type { HuntBattleInput, HuntBattleResult } from "./compute";

export type HuntBattleRequest = { id: number; input: HuntBattleInput };
export type HuntBattleReply =
  | { id: number; ok: true; result: HuntBattleResult }
  | { id: number; ok: false; message: string };

export type BattleWorkerLike = {
  on(event: "message", listener: (reply: HuntBattleReply) => void): unknown;
  on(event: "error" | "messageerror", listener: (error: unknown) => void): unknown;
  on(event: "exit", listener: (code: number) => void): unknown;
  postMessage(request: HuntBattleRequest): void;
  terminate(): unknown;
  unref(): void;
};

type Pending = {
  input: HuntBattleInput;
  resolve: (result: HuntBattleResult) => void;
  reject: (error: Error) => void;
};

/** 한 판도 끝나지 않은 채 이 시간이 지나면 멈춘 것으로 본다. 운영에서 가장 긴 판은 0.2초 안쪽이다. */
export const BATTLE_STALL_MS = 15_000;
/** 스레드가 죽은 뒤 다시 띄우기까지 기다리는 시간. 그동안은 요청 스레드에서 계산한다. */
export const WORKER_RETRY_MS = 60_000;

/**
 * 전투를 계산 스레드 하나로 보낸다. 판 단위로 들어온 순서대로 처리하므로 50회 사냥이
 * 여럿 겹쳐도 한 판씩 번갈아 진행된다. 스레드가 죽으면 끝나지 않은 판을 compute로 다시
 * 계산한다(전투는 저장하는 것이 없어 다시 계산해도 안전하다).
 */
export function createHuntBattlePool(options: {
  spawn: () => BattleWorkerLike;
  compute: (input: HuntBattleInput) => HuntBattleResult;
  now?: () => number;
  onFailure?: (error: unknown) => void;
}) {
  const now = options.now ?? Date.now;
  const pending = new Map<number, Pending>();
  let worker: BattleWorkerLike | null = null;
  let retryAt = 0;
  let nextId = 1;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;

  const settleInline = ({ input, resolve, reject }: Pending) => {
    try {
      resolve(options.compute(input));
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  };

  const drop = (failed: BattleWorkerLike, error: unknown): Pending[] => {
    if (worker !== failed) return [];
    worker = null;
    retryAt = now() + WORKER_RETRY_MS;
    clearTimeout(stallTimer);
    const abandoned = [...pending.values()];
    pending.clear();
    options.onFailure?.(error);
    void failed.terminate();
    return abandoned;
  };

  // 밀린 판을 한꺼번에 계산해 요청 스레드를 붙잡지 않도록 한 판마다 양보한다.
  const recover = (abandoned: Pending[]) => {
    const [first, ...rest] = abandoned;
    if (!first) return;
    settleInline(first);
    if (rest.length > 0) setImmediate(() => recover(rest));
  };

  const watch = (current: BattleWorkerLike) => {
    clearTimeout(stallTimer);
    if (pending.size === 0) return;
    stallTimer = setTimeout(() => {
      const error = new Error("hunt battle worker stalled");
      // 맨 앞 판이 멈춘 원인일 수 있으므로 요청 스레드에서 다시 돌리지 않고 실패시킨다.
      const [culprit, ...rest] = drop(current, error);
      culprit?.reject(error);
      recover(rest);
    }, BATTLE_STALL_MS);
    stallTimer.unref?.();
  };

  const acquire = (): BattleWorkerLike | null => {
    if (worker) return worker;
    if (now() < retryAt) return null;
    let created: BattleWorkerLike;
    try {
      created = options.spawn();
    } catch (error) {
      retryAt = now() + WORKER_RETRY_MS;
      options.onFailure?.(error);
      return null;
    }
    worker = created;
    created.on("message", (reply) => {
      if (worker !== created) return;
      const entry = pending.get(reply.id);
      if (!entry) return;
      pending.delete(reply.id);
      watch(created);
      if (reply.ok) entry.resolve(reply.result);
      else entry.reject(new Error(reply.message));
    });
    created.on("error", (error) => recover(drop(created, error)));
    created.on("messageerror", (error) => recover(drop(created, error)));
    created.on("exit", (code) => recover(drop(created, new Error(`hunt battle worker exited: ${code}`))));
    created.unref();
    return created;
  };

  return {
    run(input: HuntBattleInput): Promise<HuntBattleResult> {
      return new Promise((resolve, reject) => {
        const entry: Pending = { input, resolve, reject };
        const current = acquire();
        if (!current) return settleInline(entry);
        const id = nextId++;
        try {
          current.postMessage({ id, input });
        } catch (error) {
          // 복제할 수 없는 값이 섞인 판만 여기서 계산한다. 스레드는 멀쩡하다.
          options.onFailure?.(error);
          return settleInline(entry);
        }
        pending.set(id, entry);
        if (pending.size === 1) watch(current);
      });
    },
  };
}
