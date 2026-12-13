import { seasonPassView } from "@/adventure/data/v2/seasonPass";
import { db } from "@/db";
import { getAdventureCoinBalance } from "@/lib/server/adventureCoinAccount";
import { ensureUser } from "@/lib/server/ensureUser";
import { syncSeasonPass } from "@/lib/server/seasonPass";

// GET /api/v2/season-pass — 시즌 패스 화면. 읽는 김에 채운 퀘스트의 경험치를 넣는다.
export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const now = Date.now();
  const save = await syncSeasonPass(userId, now);
  const coins = await getAdventureCoinBalance(db, userId);
  return Response.json({ ok: true, coins, ...seasonPassView(save, now) });
}
