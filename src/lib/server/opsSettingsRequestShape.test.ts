import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ limit: vi.fn() }));

vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: mocks.limit }) }) }),
  },
}));

import { EMPTY_REQUEST_SHAPE_RULES } from "@/lib/requestShapeProfile";
import { readRequestShapeRules } from "./opsSettings";

// opsSettings 는 설정 행을 1초 동안 기억한다. 경우마다 그 시간을 넘겨 다시 읽게 한다.
let clock = Date.parse("2026-12-01T00:00:00.000Z");

beforeEach(() => {
  mocks.limit.mockReset();
  clock += 5_000;
  vi.useFakeTimers({ now: clock, toFake: ["Date"] });
});

describe("readRequestShapeRules", () => {
  it("설정 행이 없으면 빈 규칙을 준다", async () => {
    mocks.limit.mockResolvedValue([]);
    await expect(readRequestShapeRules()).resolves.toEqual(EMPTY_REQUEST_SHAPE_RULES);
  });

  it("설정 행의 규칙을 읽는다", async () => {
    mocks.limit.mockResolvedValue([
      {
        value: { rejectedClaims: { minPerDay: 30 } },
        updatedByEmail: null,
        updatedAt: null,
      },
    ]);
    await expect(readRequestShapeRules()).resolves.toEqual({
      headerRules: [],
      rejectedClaims: { minPerDay: 30 },
    });
  });

  it("읽기에 실패하면 빈 규칙을 준다", async () => {
    mocks.limit.mockRejectedValue(new Error("db down"));
    await expect(readRequestShapeRules()).resolves.toEqual(EMPTY_REQUEST_SHAPE_RULES);
  });
});
