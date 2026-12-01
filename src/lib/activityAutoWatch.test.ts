import { describe, expect, it } from "vitest";
import {
  matchesAutoWatchSignal,
  parseActivityAutoWatchRules,
} from "./activityAutoWatch";

const VALID = {
  signals: [
    { action: "v2:fishing:input-integrity", reason: "scripted_input" },
    { action: "v2:dangerous_fishing:input-integrity", reason: "scripted_input" },
  ],
  minEvents: 3,
  withinDays: 7,
  watchDays: 7,
};

describe("parseActivityAutoWatchRules", () => {
  it("설정이 없거나 모양이 다르면 규칙이 없는 것으로 본다", () => {
    expect(parseActivityAutoWatchRules(null)).toBeNull();
    expect(parseActivityAutoWatchRules("on")).toBeNull();
    expect(parseActivityAutoWatchRules({})).toBeNull();
    expect(parseActivityAutoWatchRules({ ...VALID, signals: [] })).toBeNull();
    expect(parseActivityAutoWatchRules({ ...VALID, minEvents: 0 })).toBeNull();
    expect(parseActivityAutoWatchRules({ ...VALID, watchDays: "7" })).toBeNull();
  });

  it("볼 기록과 횟수·기간을 읽는다", () => {
    expect(parseActivityAutoWatchRules(VALID)).toEqual(VALID);
  });

  it("모양이 틀린 기록 항목은 버리고 기간은 허용 범위로 맞춘다", () => {
    const rules = parseActivityAutoWatchRules({
      signals: [VALID.signals[0], { action: "", reason: "x" }, "v2:fishing"],
      minEvents: 2.9,
      withinDays: 400,
      watchDays: 400,
    });
    expect(rules).toEqual({
      signals: [VALID.signals[0]],
      minEvents: 2,
      withinDays: 30,
      watchDays: 30,
    });
  });
});

describe("matchesAutoWatchSignal", () => {
  it("설정에 적힌 기록 종류와 사유가 모두 같을 때만 맞는다", () => {
    const rules = parseActivityAutoWatchRules(VALID);
    expect(matchesAutoWatchSignal(rules, "v2:fishing:input-integrity", "scripted_input")).toBe(true);
    expect(matchesAutoWatchSignal(rules, "v2:fishing:input-integrity", "other")).toBe(false);
    expect(matchesAutoWatchSignal(rules, "v2:fishing:human-check", "scripted_input")).toBe(false);
    expect(matchesAutoWatchSignal(null, "v2:fishing:input-integrity", "scripted_input")).toBe(false);
  });
});
