import "server-only";

import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { economyEvents, users } from "@/db/schema";

// 한 문장이 고쳐 쓰는 행 수. 행마다 색인 여섯 개가 함께 갱신되므로, 문장 하나가 DB 쓰기를
// 오래 붙잡지 않도록 작게 나눈다.
export const ECONOMY_ANONYMIZE_BATCH_SIZE = 1_000;
// 한 번 실행에서 처리할 묶음 상한(500만 행). 넘으면 큐에 남겨 다음 실행이 이어서 처리한다.
const MAX_BATCHES = 5_000;

// 탈퇴한 계정이 남긴 economy_events 의 user_id 를 비운다.
//
// 예전에는 users 삭제 문장의 ON DELETE SET NULL 이 이 일을 했는데, 수십만 행을 한 문장에서
// 고쳐 쓰느라 탈퇴 트랜잭션이 끝나지 않았다. 지금은 users 행이 지워진 뒤에 따로 실행한다.
// 여러 번 실행하거나 동시에 실행해도 결과는 같다.
export async function anonymizeEconomyEventsForDeletedUser(
  userId: string,
): Promise<number> {
  // 계정이 살아 있는 동안 기록을 비우면 쿠폰 사용·이벤트 진행처럼 이 기록으로 판정하는
  // 기능이 초기화된다. 삭제가 커밋된 계정만 처리한다.
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (existing) throw new Error("economy_anonymize_user_still_exists");

  let anonymized = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const rows = await db
      .update(economyEvents)
      .set({ userId: null })
      .where(
        inArray(
          economyEvents.id,
          db
            .select({ id: economyEvents.id })
            .from(economyEvents)
            .where(eq(economyEvents.userId, userId))
            .orderBy(desc(economyEvents.id))
            .limit(ECONOMY_ANONYMIZE_BATCH_SIZE),
        ),
      )
      .returning({ id: economyEvents.id });
    anonymized += rows.length;
    if (rows.length < ECONOMY_ANONYMIZE_BATCH_SIZE) return anonymized;
  }
  throw new Error("economy_anonymize_incomplete");
}
