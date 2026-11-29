import { db } from "@/db";
import { FISHING_TRAP_KEY, parseFishingTrapState } from "@/adventure/v2/fishingTrap";
import { FISHING_TRAP_ACTIVE_ERROR } from "@/adventure/v2/fishingCastBlock";
import { readSave, type DbExecutor } from "@/lib/server/savesKv";

/** 통발이 놓여 있는지. 가득 찬 통발도 걷기 전까지는 놓여 있는 것이다. */
export async function isFishingTrapPlaced(
  userId: string,
  executor: DbExecutor = db,
): Promise<boolean> {
  const state = parseFishingTrapState(await readSave(executor, userId, FISHING_TRAP_KEY, {}));
  return state.trap !== null;
}

/**
 * 통발이 놓여 있으면 새 낚시 시작을 거절하는 응답, 아니면 null.
 * 손낚시와 위험 해역(출항, 낚시 시작, 거대어 시도)이 같이 쓴다. 이미 시작한 것을 마치는 요청에는 쓰지 않는다.
 */
export async function fishingTrapActiveResponse(userId: string): Promise<Response | null> {
  if (!(await isFishingTrapPlaced(userId))) return null;
  return Response.json({ ok: false, error: FISHING_TRAP_ACTIVE_ERROR }, { status: 409 });
}
