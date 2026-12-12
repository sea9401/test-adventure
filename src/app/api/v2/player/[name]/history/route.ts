import { buildProfileHistory } from "@/adventure/data/v2/profileHistory";
import { ensureUser } from "@/lib/server/ensureUser";
import { loadProfileHistorySources } from "@/lib/server/profileHistorySources";
import { resolvePublicPlayer } from "@/lib/server/publicPlayerLookup";

// GET /api/v2/player/[name]/history — 프로필 "모험 이력"(시작일·큰 사건·날짜 기록 전 이력).
//   공개 프로필과 같은 이름 해석·차단 규칙. 로그인 필요. read-only.

type Ctx = { params: Promise<{ name: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const viewerId = await ensureUser();
  if (!viewerId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  // Next 가 동적 세그먼트를 이미 URL-디코드해 넘긴다. trim 만.
  const { name: rawName } = await ctx.params;
  const lookupName = (rawName ?? "").trim();
  if (!lookupName) {
    return Response.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  const player = await resolvePublicPlayer(viewerId, lookupName);
  if (!player) {
    return Response.json({ ok: false, error: "not_found" }, { status: 404 });
  }
  const sources = await loadProfileHistorySources(player.userId);
  if (!sources) {
    return Response.json({ ok: false, error: "not_found" }, { status: 404 });
  }
  return Response.json({ ok: true, ...buildProfileHistory(sources) });
}
