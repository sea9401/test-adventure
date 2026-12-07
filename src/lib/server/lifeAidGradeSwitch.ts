import { db } from "@/db";
import {
  switchLifeAidForGrade,
  type LifeAidActivity,
} from "@/adventure/v2/lifeCrafting";
import {
  LIFE_WORKSHOP_SAVE_KEY,
  parseLifeWorkshopState,
  type LifeWorkshopState,
} from "@/adventure/v2/lifeWorkshop";
import { lockSaveForUpdate, readSave, upsertSave } from "@/lib/server/savesKv";

/**
 * 벌목·채광을 시작하기 직전에, 켜 둔 보조품이 이번 등급에 맞지 않으면 보유한 맞는 보조품으로
 * 바꿔 저장한다(건의 #920). 바꿨으면 바뀐 작업장 상태를, 아니면 null을 돌려준다.
 *
 * 작업장 저장 한 줄만 잠그는 짧은 트랜잭션을 따로 연다. 다른 트랜잭션 안에서 부르면 같은 줄을
 * 서로 기다리게 되므로, 반드시 트랜잭션 밖(요청 처리 첫머리)에서만 부른다.
 */
export async function switchLifeAidForGradeBeforeStart(
  userId: string,
  activity: LifeAidActivity,
  grade: number,
): Promise<LifeWorkshopState | null> {
  // 대부분은 바꿀 것이 없다. 잠금 없이 먼저 보고, 바꿀 때만 잠근다.
  const preview = parseLifeWorkshopState(
    await readSave(db, userId, LIFE_WORKSHOP_SAVE_KEY, {}),
  );
  if (!switchLifeAidForGrade(preview.crafting, activity, grade).switchedTo) {
    return null;
  }
  return db.transaction(async (tx) => {
    const workshop = parseLifeWorkshopState(
      await lockSaveForUpdate(tx, userId, LIFE_WORKSHOP_SAVE_KEY, {}),
    );
    const result = switchLifeAidForGrade(workshop.crafting, activity, grade);
    if (!result.switchedTo) return null;
    const next = { ...workshop, crafting: result.state };
    await upsertSave(tx, userId, LIFE_WORKSHOP_SAVE_KEY, next);
    return next;
  });
}
