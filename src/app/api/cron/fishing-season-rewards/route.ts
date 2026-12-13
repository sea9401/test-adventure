// GET /api/cron/fishing-season-rewards — 주간 롤오버 직후(KST 월요일 새벽) 실행.
//
// 끝난(현재 시즌이 아닌) 낚시 시즌 중 아직 보상 미지급인 것에 종별 순위 코인을 일괄 지급한다.
// 이어서 끝난 생활 축제 주차의 순위 보상(축제 증표)도 지급한다.
// 마지막으로 방금 끝난 주의 모험 주화(못 받은 참여 보상, 순위 보너스)를 정산한다.
// rewardsGrantedAt 으로 시즌당 1회 idempotent — 중복/재실행해도 두 번 지급되지 않는다.

import { grantPendingFishingRewards } from "@/lib/server/fishing/seasonRewards";
import { grantPendingLifeFestivalRewards } from "@/lib/server/lifeFestival/settlement";
import { requireCronAuth } from "@/lib/server/cronAuth";
import { settlePreviousAdventureCoinWeek } from "@/lib/server/adventureCoinWeekly";

export async function GET(req: Request) {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;

  const now = new Date();
  const { results } = await grantPendingFishingRewards(now);
  // 생활 축제 주간 순위도 같은 주간 롤오버 시점에 정산한다(서버 crontab 추가 없이).
  const lifeFestival = await grantPendingLifeFestivalRewards(now);
  // 모험 주화 주간 정산. 앞의 두 정산이 끝난 뒤에 돌리고, 실패해도 앞의 결과는 그대로 알린다.
  let adventureCoin:
    | Awaited<ReturnType<typeof settlePreviousAdventureCoinWeek>>
    | { kind: "error"; message: string };
  try {
    adventureCoin = await settlePreviousAdventureCoinWeek(now);
  } catch (error) {
    console.error("[cron] 모험 주화 주간 정산 실패", error);
    adventureCoin = {
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    };
  }

  return Response.json({
    ok: true,
    granted: results.filter((r) => r.kind === "ok").length,
    seasons: results,
    lifeFestival: {
      granted: lifeFestival.results.filter((r) => r.kind === "ok").length,
      weeks: lifeFestival.results,
    },
    adventureCoin,
  });
}
