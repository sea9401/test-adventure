import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HuntBattleInput, HuntBattleResult } from "./compute";
import {
  BATTLE_STALL_MS,
  WORKER_RETRY_MS,
  createHuntBattlePool,
  type HuntBattleReply,
  type HuntBattleRequest,
} from "./pool";

const input = (playerName: string) => ({ playerName }) as HuntBattleInput;
const result = (turns: number) => ({ turns }) as HuntBattleResult;

class FakeWorker {
  sent: HuntBattleRequest[] = [];
  terminate = vi.fn();
  unref = vi.fn();
  private listeners = new Map<string, (value: never) => void>();
  on(event: string, listener: (value: never) => void) { this.listeners.set(event, listener); }
  postMessage(request: HuntBattleRequest) { this.sent.push(request); }
  emit(event: string, value: unknown) { this.listeners.get(event)?.(value as never); }
  reply(index: number, turns: number) {
    this.emit("message", { id: this.sent[index].id, ok: true, result: result(turns) } satisfies HuntBattleReply);
  }
}

describe("createHuntBattlePool", () => {
  let workers: FakeWorker[];
  let clock: number;
  const compute = vi.fn(() => result(-1));
  const onFailure = vi.fn();
  const create = () => createHuntBattlePool({
    spawn: () => { const worker = new FakeWorker(); workers.push(worker); return worker; },
    compute, onFailure, now: () => clock,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    workers = [];
    clock = 0;
    compute.mockReset().mockImplementation(() => result(-1));
    onFailure.mockReset();
  });
  afterEach(() => { vi.useRealTimers(); });

  it("스레드 하나를 함께 쓰고 답을 요청한 판에 돌려준다", async () => {
    const pool = create();
    const first = pool.run(input("a"));
    const second = pool.run(input("b"));
    workers[0].reply(1, 22);
    workers[0].reply(0, 11);
    expect((await first).turns).toBe(11);
    expect((await second).turns).toBe(22);
    expect(workers).toHaveLength(1);
    expect(workers[0].unref).toHaveBeenCalled();
    expect(compute).not.toHaveBeenCalled();
  });

  it("전투 규칙 오류는 다시 계산하지 않고 그 판만 실패시킨다", async () => {
    const pool = create();
    const run = pool.run(input("a"));
    workers[0].emit("message", { id: workers[0].sent[0].id, ok: false, message: "boom" });
    await expect(run).rejects.toThrow("boom");
    expect(compute).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("스레드가 죽으면 남은 판을 모두 직접 계산하고 쉬었다가 다시 띄운다", async () => {
    const pool = create();
    const runs = [pool.run(input("a")), pool.run(input("b")), pool.run(input("c"))];
    workers[0].emit("error", new Error("out of memory"));
    workers[0].emit("exit", 1);
    await vi.runAllTimersAsync();
    expect((await Promise.all(runs)).map((r) => r.turns)).toEqual([-1, -1, -1]);
    expect(compute).toHaveBeenCalledTimes(3);
    expect(onFailure).toHaveBeenCalledTimes(1);

    await pool.run(input("d"));
    expect(workers).toHaveLength(1);
    clock = WORKER_RETRY_MS;
    const revived = pool.run(input("e"));
    expect(workers).toHaveLength(2);
    workers[0].emit("exit", 1); // 옛 스레드의 늦은 종료 신호는 새 스레드를 건드리지 않는다.
    workers[1].reply(0, 5);
    expect((await revived).turns).toBe(5);
  });

  it("멈춘 판은 실패시키고 뒤에 밀린 판은 직접 계산한다", async () => {
    const pool = create();
    const stuck = expect(pool.run(input("stuck"))).rejects.toThrow("stalled");
    const waiting = pool.run(input("waiting"));
    await vi.advanceTimersByTimeAsync(BATTLE_STALL_MS);
    await stuck;
    expect((await waiting).turns).toBe(-1);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(workers[0].terminate).toHaveBeenCalled();
  });

  it("판이 하나씩 끝나는 동안에는 오래 밀려도 멈춘 것으로 보지 않는다", async () => {
    const pool = create();
    const runs = [pool.run(input("a")), pool.run(input("b"))];
    await vi.advanceTimersByTimeAsync(BATTLE_STALL_MS - 1);
    workers[0].reply(0, 1);
    await vi.advanceTimersByTimeAsync(BATTLE_STALL_MS - 1);
    workers[0].reply(1, 2);
    expect((await Promise.all(runs)).map((r) => r.turns)).toEqual([1, 2]);
    await vi.advanceTimersByTimeAsync(BATTLE_STALL_MS * 2);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("스레드를 띄우지 못하거나 넘길 수 없는 값이면 직접 계산한다", async () => {
    const pool = createHuntBattlePool({
      spawn: () => { throw new Error("no threads"); }, compute, onFailure, now: () => clock,
    });
    expect((await pool.run(input("a"))).turns).toBe(-1);

    const cloneFailure = create();
    const ok = cloneFailure.run(input("ok"));
    workers[0].postMessage = () => { throw new Error("could not be cloned"); };
    expect((await cloneFailure.run(input("bad"))).turns).toBe(-1);
    workers[0].reply(0, 3);
    expect((await ok).turns).toBe(3);
  });
});
