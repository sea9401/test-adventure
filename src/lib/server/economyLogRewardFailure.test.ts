import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ note: vi.fn() }));

vi.mock("@/db", () => ({ db: { insert: vi.fn() } }));
vi.mock("@/lib/server/opsAlert", () => ({ recordOpsSignal: vi.fn() }));
vi.mock("@/lib/server/requestShapeObserver", () => ({
  noteRejectedClaimSoon: mocks.note,
}));

import {
  buildRewardFailureSignal,
  isPreconditionRewardRejection,
  recordRewardFailureSoon,
} from "./economyLog";

beforeEach(() => {
  mocks.note.mockReset();
});

describe("isPreconditionRewardRejection", () => {
  it("받을 조건이 안 돼서 거절한 오류 코드를 가려낸다", () => {
    for (const error of [
      "not_complete",
      "already_claimed",
      "no_reward",
      "nothing_to_claim",
    ]) {
      expect(isPreconditionRewardRejection(error)).toBe(true);
    }
    expect(isPreconditionRewardRejection("grant_failed")).toBe(false);
    expect(isPreconditionRewardRejection("")).toBe(false);
  });
});

describe("buildRewardFailureSignal", () => {
  it("실제 지급 오류는 보상 실패 알림 신호를 만든다", () => {
    expect(
      buildRewardFailureSignal({
        userId: "u1",
        eventType: "reward.failure.quest_bundle",
        itemKind: "failure",
        itemId: "grant_failed",
      }),
    ).toEqual({
      key: "reward-failure:reward.failure.quest_bundle",
      alertType: "reward.claim_failure",
      label: "reward claim failures: reward.failure.quest_bundle",
      threshold: 5,
      windowMs: 10 * 60_000,
      detail: {
        eventType: "reward.failure.quest_bundle",
        userId: "u1",
        error: "grant_failed",
      },
    });
  });

  it("조건 미달 거절은 보상 실패 알림 신호를 만들지 않는다", () => {
    expect(
      buildRewardFailureSignal({
        userId: "u1",
        eventType: "reward.failure.quest_bundle",
        itemKind: "failure",
        itemId: "not_complete",
      }),
    ).toBeNull();
  });

  it("보상 실패가 아닌 기록은 신호를 만들지 않는다", () => {
    expect(
      buildRewardFailureSignal({
        userId: "u1",
        eventType: "reward.quest_bundle.stamina_potion",
        itemKind: "stamina_potion",
      }),
    ).toBeNull();
  });
});

describe("recordRewardFailureSoon", () => {
  it("조건 미달 거절은 계정별 거절 반복 집계로 넘긴다", () => {
    recordRewardFailureSoon({
      userId: "u1",
      source: "quest_bundle",
      error: "not_complete",
      detail: { scope: "daily", status: 400 },
    });
    expect(mocks.note).toHaveBeenCalledTimes(1);
    expect(mocks.note).toHaveBeenCalledWith({
      userId: "u1",
      source: "quest_bundle",
      error: "not_complete",
    });
  });

  it("실제 지급 오류는 거절 반복 집계에 넣지 않는다", () => {
    recordRewardFailureSoon({ userId: "u1", source: "quest_bundle", error: "grant_failed" });
    expect(mocks.note).not.toHaveBeenCalled();
  });

  it("계정을 모르는 거절은 집계하지 않는다", () => {
    recordRewardFailureSoon({ source: "quest_bundle", error: "not_complete" });
    expect(mocks.note).not.toHaveBeenCalled();
  });
});
