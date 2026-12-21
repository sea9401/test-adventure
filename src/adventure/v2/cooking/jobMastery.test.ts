import { describe, expect, it } from "vitest";

import { COOKING_JOB_MASTERY_DAILY_LIMIT } from "./constants";
import { cookingJobMasteryToday, gainCookingJobMastery } from "./jobMastery";
import { emptyCookingState, parseCookingState } from "./state";

const NOW = Date.parse("2026-12-22T12:00:00+09:00");
const NEXT_DAY = Date.parse("2026-12-23T00:00:01+09:00");

describe("요리 직업 숙련도 하루 한도(건의 #995)", () => {
  it("하루 한도는 8,000이다", () => {
    expect(COOKING_JOB_MASTERY_DAILY_LIMIT).toBe(8_000);
  });

  it("한도 안에서는 얻은 조리 경험치만큼 오르고 그날 얻은 양에 더해진다", () => {
    const { state, gained } = gainCookingJobMastery(emptyCookingState(NOW), 170);

    expect(gained).toBe(170);
    expect(cookingJobMasteryToday(state)).toBe(170);
  });

  it("한도를 넘는 몫은 버리고 한도까지만 채운다", () => {
    const before = { ...emptyCookingState(NOW) };
    before.daily = { ...before.daily, jobMastery: 7_990 };

    const { state, gained } = gainCookingJobMastery(before, 170);

    expect(gained).toBe(10);
    expect(cookingJobMasteryToday(state)).toBe(8_000);
  });

  it("한도를 채운 날에는 더 오르지 않는다", () => {
    const before = { ...emptyCookingState(NOW) };
    before.daily = { ...before.daily, jobMastery: 8_000 };

    const { state, gained } = gainCookingJobMastery(before, 170);

    expect(gained).toBe(0);
    expect(state).toBe(before);
  });

  it("같은 날에는 그날 얻은 양을 유지하고, 날이 바뀌면 0으로 돌아간다", () => {
    const { state } = gainCookingJobMastery(emptyCookingState(NOW), 3_000);

    expect(cookingJobMasteryToday(parseCookingState(state, NOW + 60_000))).toBe(3_000);
    expect(cookingJobMasteryToday(parseCookingState(state, NEXT_DAY))).toBe(0);
  });

  it("저장된 값이 한도를 넘거나 숫자가 아니면 0~한도 사이로 읽는다", () => {
    const base = emptyCookingState(NOW);

    expect(cookingJobMasteryToday(parseCookingState({ ...base, daily: { ...base.daily, jobMastery: 999_999 } }, NOW))).toBe(8_000);
    expect(cookingJobMasteryToday(parseCookingState({ ...base, daily: { ...base.daily, jobMastery: "x" } }, NOW))).toBe(0);
  });
});
