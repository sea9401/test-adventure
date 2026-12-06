import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { readBulletinBuildSourceRows } from "@/lib/server/bulletinBuildShare";

// GET /api/bulletin/build-sources — 글에 붙일 수 있는 내 세팅 목록(현재 세팅 + 저장된 전투 프리셋).
//   개수는 글에 실제로 올라갈 내용으로 센다(생활 스킬·이미 없는 장비 제외).
export async function GET() {
  const userId = await ensureUser();
  if (!userId) return new Response("unauthorized", { status: 401 });
  return Response.json({ rows: await readBulletinBuildSourceRows(db, userId) });
}
