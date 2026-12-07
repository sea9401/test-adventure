import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userRows: [] as Array<{ id: string }>,
  batches: [] as number[],
  updateCalls: 0,
  setValues: [] as Array<Record<string, unknown>>,
  subqueryLimits: [] as number[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => mocks.userRows),
          orderBy: vi.fn(() => ({
            limit: vi.fn((count: number) => {
              mocks.subqueryLimits.push(count);
              return "pending-rows-subquery";
            }),
          })),
        })),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn((values: Record<string, unknown>) => {
        mocks.setValues.push(values);
        return {
          where: vi.fn(() => ({
            returning: vi.fn(async () => {
              mocks.updateCalls += 1;
              const size = mocks.batches.shift() ?? 0;
              return Array.from({ length: size }, (_, index) => ({ id: index }));
            }),
          })),
        };
      }),
    })),
  },
}));

import {
  ECONOMY_ANONYMIZE_BATCH_SIZE,
  anonymizeEconomyEventsForDeletedUser,
} from "./economyEventAnonymization";

describe("탈퇴 계정의 경제 기록 익명화", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.userRows = [];
    mocks.batches = [];
    mocks.updateCalls = 0;
    mocks.setValues = [];
    mocks.subqueryLimits = [];
  });

  it("계정이 아직 남아 있으면 기록을 건드리지 않는다", async () => {
    mocks.userRows = [{ id: "user-1" }];

    await expect(anonymizeEconomyEventsForDeletedUser("user-1")).rejects.toThrow(
      "economy_anonymize_user_still_exists",
    );
    expect(mocks.updateCalls).toBe(0);
  });

  it("남은 행이 없을 때까지 정해진 묶음 크기로 나눠 비운다", async () => {
    mocks.batches = [
      ECONOMY_ANONYMIZE_BATCH_SIZE,
      ECONOMY_ANONYMIZE_BATCH_SIZE,
      37,
    ];

    const total = await anonymizeEconomyEventsForDeletedUser("user-1");

    expect(total).toBe(ECONOMY_ANONYMIZE_BATCH_SIZE * 2 + 37);
    expect(mocks.updateCalls).toBe(3);
    expect(mocks.setValues).toEqual([
      { userId: null },
      { userId: null },
      { userId: null },
    ]);
    expect(mocks.subqueryLimits).toEqual([
      ECONOMY_ANONYMIZE_BATCH_SIZE,
      ECONOMY_ANONYMIZE_BATCH_SIZE,
      ECONOMY_ANONYMIZE_BATCH_SIZE,
    ]);
  });

  it("기록이 하나도 없으면 한 번 확인하고 끝낸다", async () => {
    await expect(anonymizeEconomyEventsForDeletedUser("user-1")).resolves.toBe(0);
    expect(mocks.updateCalls).toBe(1);
  });
});
