import { describe, expect, it } from "vitest";
import { emptySkillSecretSave } from "./skillSecretSave";
import {
  grantSecretMastery,
  SECRET_BRANCH_POINT_CAP,
  SECRET_MASTERY_SCORE,
  SECRET_START_POINTS,
  secretMasteryProgress,
  secretPointsForMastery,
} from "./skillSecretMastery";

describe("탐색 숙련", () => {
  it("처음 2포인트에서 시작하고 k번째 추가 포인트에 숙련 4 + k가 든다(설계 7.2의 표)", () => {
    expect(SECRET_START_POINTS).toBe(2);
    expect(
      [0, 4, 5, 10, 11, 17, 18, 68, 243, 1264, 1265].map((mastery) => secretPointsForMastery(mastery)),
    ).toEqual([2, 2, 3, 3, 4, 4, 5, 10, 20, 47, 48]);
  });

  it("48포인트에서 멈춘다", () => {
    expect(SECRET_BRANCH_POINT_CAP).toBe(48);
    expect(secretPointsForMastery(1_000_000)).toBe(48);
    expect(secretMasteryProgress(1_000_000)).toEqual({ points: 48, intoNext: 0, needNext: 0 });
  });

  it("다음 포인트까지의 진행도를 알려 준다", () => {
    expect(secretMasteryProgress(0)).toEqual({ points: 2, intoNext: 0, needNext: 5 });
    expect(secretMasteryProgress(7)).toEqual({ points: 3, intoNext: 2, needNext: 6 });
    expect(secretMasteryProgress(-3)).toEqual({ points: 2, intoNext: 0, needNext: 5 });
    expect(secretMasteryProgress(Number.NaN)).toEqual({ points: 2, intoNext: 0, needNext: 5 });
  });

  it("얻은 비결의 등급마다 숙련 점수가 다르다", () => {
    expect(SECRET_MASTERY_SCORE).toEqual({ low: 1, mid: 3, high: 10, apex: 50 });
  });

  it("숙련을 더한 새 저장을 돌려준다", () => {
    const save = { ...emptySkillSecretSave(), mastery: 4 };
    expect(grantSecretMastery(save, "low").mastery).toBe(5);
    expect(grantSecretMastery(save, "apex").mastery).toBe(54);
    expect(save.mastery).toBe(4);
  });
});
