import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bulletinPosts } from "@/db/schema";
import { parseBulletinBuildShare } from "@/lib/bulletinBuildShare";
import {
  addBulletinBuildToPresets,
  bulletinBuildSaveName,
  type BulletinBuildSaveResult,
} from "@/lib/bulletinBuildSave";
import { canAccessBulletinPost } from "@/lib/server/bulletinAccess";
import { ensureUser } from "@/lib/server/ensureUser";
import { savePresetLibrary } from "@/lib/server/presetLibrary";

type Ctx = { params: Promise<{ id: string }> };

// 넣을 칸이 하나도 없으면 세이브를 쓰지 않고 트랜잭션을 되돌린다.
class PresetsFullError extends Error {}

// POST /api/bulletin/[id]/build-save — 글에 붙은 세팅의 스킬 목록과 전투 패턴을 내 프리셋에 더한다.
//   내용은 글에 저장된 복사본에서 읽는다(요청 본문 없음). 지금 장착한 스킬·전투 패턴은 바꾸지 않는다.
//   볼 수 없는 글 404, 세팅 없는 글 404, 스킬·패턴이 없는 세팅 400, 칸이 모두 가득 차면 409.
export async function POST(_req: Request, ctx: Ctx) {
  const userId = await ensureUser();
  if (!userId) return new Response("unauthorized", { status: 401 });

  const { id: idStr } = await ctx.params;
  const postId = Number(idStr);
  if (!Number.isInteger(postId) || postId <= 0) {
    return new Response("invalid id", { status: 400 });
  }
  if (!(await canAccessBulletinPost(db, postId, userId))) {
    return new Response("not found", { status: 404 });
  }

  const [post] = await db
    .select({ name: bulletinPosts.name, buildShare: bulletinPosts.buildShare })
    .from(bulletinPosts)
    .where(eq(bulletinPosts.id, postId))
    .limit(1);
  const build = parseBulletinBuildShare(post?.buildShare);
  if (!post || !build) return new Response("no build", { status: 404 });
  if (build.skills.length === 0 && !build.pattern?.blocks.length) {
    return new Response("nothing to save", { status: 400 });
  }

  const baseName = bulletinBuildSaveName(post.name, build.jobName);
  try {
    const result = await db.transaction(async (tx) => {
      const saved: { result?: BulletinBuildSaveResult } = {};
      await savePresetLibrary(tx, userId, (skills) => {
        const added = addBulletinBuildToPresets(skills, build, baseName);
        if (!added.result.skillPreset && !added.result.patternPreset) {
          throw new PresetsFullError();
        }
        saved.result = added.result;
        return added.skills;
      });
      return saved.result;
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof PresetsFullError) {
      return new Response("presets full", { status: 409 });
    }
    throw error;
  }
}
