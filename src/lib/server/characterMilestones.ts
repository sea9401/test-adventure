import type { CharacterMilestoneKind } from "@/adventure/data/v2/profileHistory";
import { characterMilestones } from "@/db/schema";
import type { DbExecutor } from "@/lib/server/savesKv";

/**
 * 모험 이력에 쓸 사건을 그 순간 남긴다. 같은 (사용자, 종류, 대상)은 한 번만 남고
 * 다시 불러도 아무 일도 하지 않는다. 시각은 DB 기본값(now()).
 * 호출하는 쪽의 트랜잭션 안에서 부른다.
 */
export async function recordCharacterMilestone(
  executor: DbExecutor,
  userId: string,
  kind: CharacterMilestoneKind,
  ref = "",
): Promise<void> {
  await executor
    .insert(characterMilestones)
    .values({ userId, kind, ref })
    .onConflictDoNothing();
}
