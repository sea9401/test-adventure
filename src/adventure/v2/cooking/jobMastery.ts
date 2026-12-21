import { COOKING_JOB_MASTERY_DAILY_LIMIT } from "./constants";
import type { CookingStateV2 } from "./state";

/** 오늘(한국 시간) 요리 직업으로 얻은 직업 숙련도. 날이 바뀌면 상태를 읽을 때 0으로 돌아간다. */
export function cookingJobMasteryToday(state: CookingStateV2): number {
  const value = Math.floor(Number(state.daily.jobMastery) || 0);
  return Math.min(COOKING_JOB_MASTERY_DAILY_LIMIT, Math.max(0, value));
}

/** 얻은 조리 경험치만큼 직업 숙련도를 올리되 하루 한도까지만 채운다. 넘는 몫은 버린다. */
export function gainCookingJobMastery(
  state: CookingStateV2,
  earnedXp: number,
): { state: CookingStateV2; gained: number } {
  const today = cookingJobMasteryToday(state);
  const wanted = Math.max(0, Math.floor(Number(earnedXp) || 0));
  const gained = Math.min(wanted, COOKING_JOB_MASTERY_DAILY_LIMIT - today);
  if (gained <= 0) return { state, gained: 0 };
  return {
    state: { ...state, daily: { ...state.daily, jobMastery: today + gained } },
    gained,
  };
}
