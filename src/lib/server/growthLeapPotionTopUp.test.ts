import { describe, expect, it } from "vitest";
import {
  executeGrowthLeapPotionTopUpCli,
  growthLeapPotionTopUpNotice,
  parseGrowthLeapPotionTopUpArgs,
  type GrowthLeapPotionTopUpRuntime,
} from "./growthLeapPotionTopUp";

function fakeRuntime(
  owed: Record<string, number>,
  options: { failFor?: string } = {},
) {
  const remaining = { ...owed };
  const toppedUp: string[] = [];
  const runtime: GrowthLeapPotionTopUpRuntime = {
    async listCandidates() {
      return Object.entries(remaining).map(([userId, potions]) => ({
        userId,
        potions,
      }));
    },
    async topUpUser(userId) {
      if (userId === options.failFor) throw new Error("boom");
      const potions = remaining[userId] ?? 0;
      remaining[userId] = 0;
      if (potions > 0) toppedUp.push(userId);
      return { potions };
    },
  };
  return { runtime, toppedUp };
}

async function run(
  args: string[],
  runtime: GrowthLeapPotionTopUpRuntime,
) {
  const logs: string[] = [];
  const errors: string[] = [];
  const exitCode = await executeGrowthLeapPotionTopUpCli(args, {
    loadRuntime: async () => runtime,
    log: (message) => logs.push(message),
    error: (message) => errors.push(message),
  });
  return { exitCode, logs, errors };
}

describe("성장 도약 회복약 소급 지급 도구", () => {
  it("--dry-run과 --apply 중 정확히 하나만 받는다", () => {
    expect(parseGrowthLeapPotionTopUpArgs(["--dry-run"])).toEqual({ apply: false });
    expect(parseGrowthLeapPotionTopUpArgs(["--apply"])).toEqual({ apply: true });
    expect(() => parseGrowthLeapPotionTopUpArgs([])).toThrow();
    expect(() => parseGrowthLeapPotionTopUpArgs(["--dry-run", "--apply"])).toThrow();
    expect(() => parseGrowthLeapPotionTopUpArgs(["--apply", "--force"])).toThrow();
  });

  it("dry-run은 모자란 계정과 합계만 보여 주고 지급하지 않는다", async () => {
    const { runtime, toppedUp } = fakeRuntime({ a: 40, b: 30, c: 0 });
    const result = await run(["--dry-run"], runtime);
    expect(result.exitCode).toBe(0);
    expect(toppedUp).toEqual([]);
    expect(result.logs[0]).toBe("DRY RUN: missions=3 owed=2 potions=70");
    expect(result.logs).toContain("  owe user=a potions=40");
    expect(result.logs).not.toContain("  owe user=c potions=0");
  });

  it("apply는 모자란 계정에만 지급하고 다시 실행하면 지급할 것이 없다", async () => {
    const { runtime, toppedUp } = fakeRuntime({ a: 40, b: 30, c: 0 });
    const first = await run(["--apply"], runtime);
    expect(first.exitCode).toBe(0);
    expect(toppedUp).toEqual(["a", "b"]);
    expect(first.logs.at(-1)).toBe("done: users=2 potions=70 errors=0");

    const second = await run(["--apply"], runtime);
    expect(second.logs[0]).toBe("APPLY: missions=3 owed=0 potions=0");
    expect(second.logs.at(-1)).toBe("done: users=0 potions=0 errors=0");
    expect(toppedUp).toEqual(["a", "b"]);
  });

  it("한 계정이 실패해도 나머지는 지급하고 종료 코드로 알린다", async () => {
    const { runtime, toppedUp } = fakeRuntime({ a: 40, b: 30 }, { failFor: "a" });
    const result = await run(["--apply"], runtime);
    expect(result.exitCode).toBe(1);
    expect(toppedUp).toEqual(["b"]);
    expect(result.errors).toEqual(["  ✗ user=a: boom"]);
    expect(result.logs.at(-1)).toBe("done: users=1 potions=30 errors=1");
  });

  it("안내 쪽지는 보낸 수량을 알리고, 남은 단계 보상이 있을 때만 그 안내를 붙인다", () => {
    const done = growthLeapPotionTopUpNotice(40, false);
    expect(done).toContain("40개에서 80개로");
    expect(done).toContain("귀속 스태미나 회복약 40개");
    expect(done).not.toContain("단계 보상");
    expect(growthLeapPotionTopUpNotice(30, true)).toContain(
      "아직 받지 않은 의뢰 단계 보상은 받을 때 늘어난 수량으로 들어옵니다.",
    );
    expect(done).not.toMatch(/[!*#>]|--/);
  });
});
