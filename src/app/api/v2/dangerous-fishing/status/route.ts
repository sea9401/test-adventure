import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { readDangerousFishingView } from "@/lib/server/dangerousFishingService";
import { isFishingTrapPlaced } from "@/lib/server/fishing/trapBlock";

export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  // 통발이 놓여 있으면 화면이 출항과 낚시 시작을 미리 꺼 둔다.
  const [view, trapPlaced] = await Promise.all([
    db.transaction((tx) => readDangerousFishingView(tx, userId, Date.now())),
    isFishingTrapPlaced(userId),
  ]);
  return Response.json({ ...view, trapPlaced });
}
