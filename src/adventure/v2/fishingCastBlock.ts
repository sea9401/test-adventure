// 손낚시(찌 던지기)를 막는 사정과 그 안내 글. 낚시 판의 버튼이 쓴다.

import type { AutoGatheringActivity } from "./autoGathering";

export const FISHING_TRAP_ACTIVE_ERROR = "trap_active";

/** 찌 던지기 버튼에 대신 보일 글. 막는 것이 없으면 null. 자동 채집이 통발보다 먼저다. */
export function fishingCastBlockLabel(
  activeAutoActivity: AutoGatheringActivity | null | undefined,
  trapPlaced: boolean | undefined,
): string | null {
  if (activeAutoActivity === "woodcutting") return "자동 벌목 진행 중";
  if (activeAutoActivity === "mining") return "자동 채광 진행 중";
  if (trapPlaced) return "통발을 걷으면 낚을 수 있습니다";
  return null;
}

export function fishingCastErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message === FISHING_TRAP_ACTIVE_ERROR) {
    return "통발이 놓여 있는 동안에는 손낚시를 할 수 없습니다. 통발을 걷은 뒤 다시 던져 주세요.";
  }
  return "찌를 던지지 못했다. 잠시 후 다시 시도해 보자.";
}
