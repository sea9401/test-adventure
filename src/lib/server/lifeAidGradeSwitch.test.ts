import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  save: {} as Record<string, unknown>,
  transactions: 0,
  upsertSave: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: async (run: (tx: unknown) => unknown) => {
      mocks.transactions += 1;
      return run({});
    },
  },
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(async () => mocks.save),
  lockSaveForUpdate: vi.fn(async () => mocks.save),
  upsertSave: mocks.upsertSave,
}));

import { switchLifeAidForGradeBeforeStart } from "./lifeAidGradeSwitch";

describe("시작 직전 보조품 등급 전환", () => {
  beforeEach(() => {
    mocks.transactions = 0;
    mocks.upsertSave.mockClear();
    mocks.save = {
      crafting: {
        balances: { mining_probe_advanced: 1 },
        activeAids: {
          mining: { itemId: "mining_probe_basic", remainingUses: 50, enabled: true },
        },
      },
    };
  });

  it("등급이 맞으면 잠그지도 저장하지도 않는다", async () => {
    await expect(switchLifeAidForGradeBeforeStart("u", "mining", 1)).resolves.toBeNull();
    expect(mocks.transactions).toBe(0);
    expect(mocks.upsertSave).not.toHaveBeenCalled();
  });

  it("등급이 다르면 맞는 보조품으로 바꿔 저장하고 바뀐 상태를 돌려준다", async () => {
    const next = await switchLifeAidForGradeBeforeStart("u", "mining", 4);
    expect(next?.crafting.activeAids.mining).toEqual({
      itemId: "mining_probe_advanced",
      remainingUses: 800,
      enabled: true,
    });
    expect(next?.crafting.reserveAidUses.mining_probe_basic).toBe(50);
    expect(mocks.transactions).toBe(1);
    expect(mocks.upsertSave).toHaveBeenCalledTimes(1);
    expect(mocks.upsertSave.mock.calls[0][2]).toBe("life-workshop.v1");
    expect(mocks.upsertSave.mock.calls[0][3]).toBe(next);
  });
});
