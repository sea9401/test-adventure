import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  bulletinComments,
  bulletinLikes,
  bulletinPosts,
  bulletinViews,
  guilds,
  savesKv,
} from "@/db/schema";
import { readProfileValue } from "@/adventure/profile/profileValue";
import { ensureUser } from "@/lib/server/ensureUser";
import { resolveActor } from "@/lib/server/resolveActor";
import { isCurrentUserAdmin } from "@/lib/server/isAdmin";
import {
  BULLETIN_FETCH_LIMIT,
  BULLETIN_MAX_LENGTH,
  BULLETIN_RATE_LIMIT_MS,
  BULLETIN_TITLE_MAX_LENGTH,
  bulletinMaxLength,
  isBulletinCategory,
  USER_WRITABLE_CATEGORIES,
  type BulletinCategory,
} from "@/lib/bulletin-config";
import {
  bulletinListCategoryWhere,
  getViewerGuild,
  visibleBulletinWhere,
  type BulletinScope,
} from "@/lib/server/bulletinAccess";
import { readMuseunCosmeticAppearanceMap } from "@/lib/server/museunCosmetics";
import {
  bulletinActivityFromMap,
  readBulletinActivityMap,
} from "@/lib/server/bulletinActivity";
import { syncBulletinActivityTitlesBestEffort } from "@/lib/server/bulletinActivityTitles";
import { sendWebPushToAll } from "@/lib/server/webPush";
import {
  readBlockedUserIds,
  requireCurrentUgcConsent,
} from "@/lib/server/ugcSafety";
import {
  bulletinBuildView,
  parseBulletinBuildRequest,
  type BulletinBuildCaptureError,
  type BulletinBuildShare,
} from "@/lib/bulletinBuildShare";
import { captureBulletinBuildShareForUser } from "@/lib/server/bulletinBuildShare";
import { readNoticePreview } from "./preview";

// 세팅 복사 실패 사유 → 응답 본문. 화면(buildShareCompose)이 이 글자로 안내문을 고른다.
const BUILD_CAPTURE_ERROR_TEXT: Record<BulletinBuildCaptureError, string> = {
  empty_preset: "empty preset",
  empty_build: "empty build",
};

// GET /api/bulletin?category=<cat>&q=<search>
//   category 미지정 — 전체 탭. 공지사항은 빼고 반환한다(공지는 category=notice 로만 조회).
//   q — title/content 부분일치(ILIKE %q%). 짧은 입력은 클라에서 막아도 됨.
// 응답 — like/comment 카운트와 likedByMe 를 서브쿼리로 동봉 (N+1 회피).
export async function GET(req: Request) {
  const userId = await ensureUser();
  if (!userId) return new Response("unauthorized", { status: 401 });

  const url = new URL(req.url);
  if (url.searchParams.get("preview") === "notice") {
    const preview = await readNoticePreview(db);
    return Response.json(preview, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  const categoryParam = url.searchParams.get("category");
  const scopeParam = url.searchParams.get("scope");
  const q = (url.searchParams.get("q") ?? "").trim();
  const viewerGuild = await getViewerGuild(db, userId);
  const blockedUserIds = await readBlockedUserIds(userId);

  if (scopeParam === "guild" && viewerGuild == null) {
    return Response.json([]);
  }

  const filters: SQL[] =
    scopeParam === "guild" && viewerGuild != null
      ? [eq(bulletinPosts.guildId, viewerGuild.guildId)]
      : scopeParam === "public"
        ? [isNull(bulletinPosts.guildId)]
        : [visibleBulletinWhere(viewerGuild?.guildId ?? null)];
  const categoryWhere = bulletinListCategoryWhere(categoryParam, scopeParam);
  if (categoryWhere) filters.push(categoryWhere);
  if (blockedUserIds.length > 0) {
    filters.push(notInArray(bulletinPosts.userId, blockedUserIds));
  }
  if (q) {
    // PG `ILIKE` 는 대소문자 무시. % 와 _ 는 사용자 입력 그대로 패턴 메타가 되므로
    // 안전을 위해 이스케이프해 리터럴 매칭으로 강제 — drizzle 의 ilike 도 결국 raw 패턴이라
    // 이 처리가 없으면 '%' 입력이 와일드카드처럼 동작한다.
    const escaped = q.replace(/[\\%_]/g, (m) => "\\" + m);
    const pattern = `%${escaped}%`;
    const titleMatch = ilike(bulletinPosts.title, pattern);
    const contentMatch = ilike(bulletinPosts.content, pattern);
    const combined = or(titleMatch, contentMatch);
    if (combined) filters.push(combined);
  }

  const where =
    filters.length === 0
      ? undefined
      : filters.length === 1
        ? filters[0]
        : and(...filters);

  // 글 본문 먼저 페치 — 카운트/likedByMe 는 postId 묶음으로 별도 쿼리.
  // (이전엔 각 행마다 3개 상관 서브쿼리가 돌아 N=30 글이면 90+ 쿼리. 4개로 정리.)
  const posts = await db
    .select({
      id: bulletinPosts.id,
      name: bulletinPosts.name,
      className: bulletinPosts.className,
      category: bulletinPosts.category,
      title: bulletinPosts.title,
      content: bulletinPosts.content,
      createdAt: bulletinPosts.createdAt,
      updatedAt: bulletinPosts.updatedAt,
      buildShare: bulletinPosts.buildShare,
      guildId: bulletinPosts.guildId,
      guildName: guilds.name,
      profile: savesKv.value,
      mine: bulletinPosts.userId,
    })
    .from(bulletinPosts)
    .leftJoin(guilds, eq(guilds.id, bulletinPosts.guildId))
    .leftJoin(
      savesKv,
      and(
        eq(savesKv.userId, bulletinPosts.userId),
        eq(savesKv.key, "character-profile.v2"),
      ),
    )
    .where(where)
    .orderBy(desc(bulletinPosts.createdAt))
    .limit(BULLETIN_FETCH_LIMIT);

  if (posts.length === 0) {
    const activityByUser = await readBulletinActivityMap([userId]);
    const myActivity = bulletinActivityFromMap(activityByUser, userId);
    await syncBulletinActivityTitlesBestEffort(userId, myActivity);
    return Response.json({
      posts: [],
      myActivity,
    });
  }

  const postIds = posts.map((p) => p.id);
  // 인덱스: bulletin_likes 는 PK(postId,userId), bulletin_comments 는
  // (postId, createdAt) — 셋 다 postId 가 선행 컬럼이라 GROUP/IN 모두 인덱스 스캔.
  const [
    likeCountRows,
    commentCountRows,
    viewCountRows,
    likedByMeRows,
    viewedByMeRows,
    cosmeticByUser,
    activityByUser,
  ] =
    await Promise.all([
      db
        .select({
          postId: bulletinLikes.postId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(bulletinLikes)
        .where(inArray(bulletinLikes.postId, postIds))
        .groupBy(bulletinLikes.postId),
      db
        .select({
          postId: bulletinComments.postId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(bulletinComments)
        .where(
          blockedUserIds.length > 0
            ? and(
                inArray(bulletinComments.postId, postIds),
                notInArray(bulletinComments.userId, blockedUserIds),
              )
            : inArray(bulletinComments.postId, postIds),
        )
        .groupBy(bulletinComments.postId),
      db
        .select({
          postId: bulletinViews.postId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(bulletinViews)
        .where(inArray(bulletinViews.postId, postIds))
        .groupBy(bulletinViews.postId),
      db
        .select({ postId: bulletinLikes.postId })
        .from(bulletinLikes)
        .where(
          and(
            eq(bulletinLikes.userId, userId),
            inArray(bulletinLikes.postId, postIds),
          ),
        ),
      db
        .select({ postId: bulletinViews.postId })
        .from(bulletinViews)
        .where(
          and(
            eq(bulletinViews.userId, userId),
            inArray(bulletinViews.postId, postIds),
          ),
        ),
      readMuseunCosmeticAppearanceMap(posts.map((post) => post.mine)),
      readBulletinActivityMap([
        userId,
        ...posts.map((post) => post.mine),
      ]),
    ]);

  const likeCountMap = new Map(likeCountRows.map((r) => [r.postId, r.count]));
  const commentCountMap = new Map(
    commentCountRows.map((r) => [r.postId, r.count]),
  );
  const viewCountMap = new Map(viewCountRows.map((r) => [r.postId, r.count]));
  const likedSet = new Set(likedByMeRows.map((r) => r.postId));
  const viewedSet = new Set(viewedByMeRows.map((r) => r.postId));
  const myActivity = bulletinActivityFromMap(activityByUser, userId);
  await syncBulletinActivityTitlesBestEffort(userId, myActivity);

  const result = posts.map((r) => ({
    id: r.id,
    authorUserId: r.category === "notice" ? null : r.mine,
    // 공지(notice)는 작성자를 항상 "운영자" 로 노출 — 실제 작성 admin 닉을 가린다.
    name: r.category === "notice" ? "운영자" : r.name,
    avatar:
      r.category === "notice"
        ? null
        : (readProfileValue(r.profile)?.gender ?? "male1"),
    profileBorder:
      r.category === "notice"
        ? null
        : (cosmeticByUser.get(r.mine)?.profileBorder ?? null),
    className: r.className,
    category: r.category as BulletinCategory,
    title: r.title,
    content: r.content,
    createdAt: r.createdAt.getTime(),
    updatedAt: r.updatedAt?.getTime() ?? null,
    scope: r.guildId == null ? "public" : "guild",
    guildName: r.guildId == null ? null : (r.guildName ?? viewerGuild?.guildName ?? null),
    mine: r.mine === userId,
    likeCount: likeCountMap.get(r.id) ?? 0,
    commentCount: commentCountMap.get(r.id) ?? 0,
    viewCount: viewCountMap.get(r.id) ?? 0,
    likedByMe: likedSet.has(r.id),
    viewedByMe: viewedSet.has(r.id),
    authorActivity:
      r.category === "notice"
        ? null
        : bulletinActivityFromMap(activityByUser, r.mine),
    build: r.category === "notice" ? null : bulletinBuildView(r.buildShare),
  }));

  return Response.json({
    posts: result,
    myActivity,
  });
}

// POST /api/bulletin — 글 작성. body: { category, title?, content, build? }
//   build — { source: "current" } | { source: "preset", slot }. 서버가 그 순간의 세팅을 복사해 저장한다.
// notice 카테고리는 admin 만 가능 (403). 그 외 카테고리는 USER_WRITABLE_CATEGORIES 검증.
export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return new Response("unauthorized", { status: 401 });

  let body: {
    category?: unknown;
    title?: unknown;
    content?: unknown;
    scope?: unknown;
    build?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return new Response("invalid json", { status: 400 });
  }

  if (!isBulletinCategory(body.category)) {
    return new Response("invalid category", { status: 400 });
  }
  const category: BulletinCategory = body.category;
  const scope: BulletinScope = body.scope === "guild" ? "guild" : "public";

  if (category === "notice") {
    const admin = await isCurrentUserAdmin();
    if (!admin) return new Response("forbidden", { status: 403 });
  } else if (!USER_WRITABLE_CATEGORIES.includes(category)) {
    // 방어 — 만약 notice/free/guide 외 신규 카테고리가 추가되고 USER_WRITABLE_CATEGORIES
    // 에 안 들어가 있으면 admin only 정책으로 기본 보수적 처리.
    const admin = await isCurrentUserAdmin();
    if (!admin) return new Response("forbidden", { status: 403 });
  }

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) return new Response("empty content", { status: 400 });
  const maxLen = bulletinMaxLength(category);
  if (content.length > maxLen) {
    return new Response(`too long (max ${maxLen})`, {
      status: 400,
    });
  }

  // title — 필수. 제목 + 본문 분리(목록 — 상세) UI 의 전제라 빈 제목 작성을 차단.
  // (옛 코드는 비우면 actor.title 로 fallback 했으나, 유저 의도가 반영된 제목만 받음.)
  const rawTitle =
    typeof body.title === "string" ? body.title.trim() : "";
  if (!rawTitle) return new Response("empty title", { status: 400 });
  if (rawTitle.length > BULLETIN_TITLE_MAX_LENGTH) {
    return new Response(`title too long (max ${BULLETIN_TITLE_MAX_LENGTH})`, {
      status: 400,
    });
  }
  const title = rawTitle;

  const buildRequest = parseBulletinBuildRequest(body.build);
  if (!buildRequest) return new Response("invalid build", { status: 400 });
  // 공지는 글쓴이를 "운영자"로 가린다. 세팅이 붙으면 운영자 캐릭터가 드러나므로 막는다.
  if (buildRequest.kind === "capture" && category === "notice") {
    return new Response("build not allowed", { status: 400 });
  }

  const consentFailure = await requireCurrentUgcConsent(userId);
  if (consentFailure) return consentFailure;

  const { name, avatar, className, cosmetics } = await resolveActor(userId);
  const viewerGuild = scope === "guild" ? await getViewerGuild(db, userId) : null;
  if (scope === "guild" && viewerGuild == null) {
    return new Response("not in guild", { status: 403 });
  }

  // rate limit — 본인 마지막 글 시각 기준 X ms 이내면 차단.
  const since = new Date(Date.now() - BULLETIN_RATE_LIMIT_MS);
  const [lastRow] = await db
    .select({ createdAt: bulletinPosts.createdAt })
    .from(bulletinPosts)
    .where(eq(bulletinPosts.userId, userId))
    .orderBy(desc(bulletinPosts.createdAt))
    .limit(1);
  if (lastRow && lastRow.createdAt > since) {
    return new Response("rate limited", { status: 429 });
  }

  let buildShare: BulletinBuildShare | null = null;
  if (buildRequest.kind === "capture") {
    const captured = await captureBulletinBuildShareForUser(
      db,
      userId,
      buildRequest.source,
      className,
    );
    if (!captured.ok) {
      return new Response(BUILD_CAPTURE_ERROR_TEXT[captured.error], {
        status: 400,
      });
    }
    buildShare = captured.build;
  }

  const [inserted] = await db
    .insert(bulletinPosts)
    .values({
      userId,
      guildId: viewerGuild?.guildId ?? null,
      name,
      className,
      category,
      title,
      content,
      buildShare,
    })
    .returning({
      id: bulletinPosts.id,
      createdAt: bulletinPosts.createdAt,
    });
  const activityByUser = await readBulletinActivityMap([userId]);
  const authorActivity = bulletinActivityFromMap(activityByUser, userId);
  await syncBulletinActivityTitlesBestEffort(userId, authorActivity);

  if (category === "notice" && scope === "public") {
    await sendWebPushToAll({
      title: "새 공지사항",
      body: title,
      url: "/plaza/notices",
      tag: `notice-${inserted.id}`,
    });
  }

  return Response.json({
    id: inserted.id,
    authorUserId: category === "notice" ? null : userId,
    name,
    avatar: category === "notice" ? null : avatar,
    profileBorder:
      category === "notice" ? null : cosmetics.profileBorder,
    className,
    category,
    title,
    content,
    createdAt: inserted.createdAt.getTime(),
    updatedAt: null,
    scope,
    guildName: viewerGuild?.guildName ?? null,
    mine: true,
    likeCount: 0,
    commentCount: 0,
    viewCount: 0,
    likedByMe: false,
    viewedByMe: false,
    authorActivity:
      category === "notice"
        ? null
        : authorActivity,
    build: bulletinBuildView(buildShare),
  });
}

// PATCH /api/bulletin — 글 수정. body: { id, title, content, build? }
//   build 키가 없으면 붙어 있는 세팅을 그대로 두고, null이면 떼고, 값이 있으면 새로 복사한다.
// 작성자 본인만 가능 (admin 도 남의 글은 수정 불가 — 삭제와 달리 남의 말을 바꾸는 행위라 막음).
// 카테고리는 수정 불가 — notice 권한 재검증 등 복잡도 대비 실익 없음.
export async function PATCH(req: Request) {
  const userId = await ensureUser();
  if (!userId) return new Response("unauthorized", { status: 401 });

  let body: {
    id?: unknown;
    title?: unknown;
    content?: unknown;
    build?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return new Response("invalid json", { status: 400 });
  }

  const id = typeof body.id === "number" ? body.id : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    return new Response("invalid id", { status: 400 });
  }

  // 본문 길이 제한은 카테고리별로 다름 — 소유 + 카테고리를 먼저 확인.
  const [existing] = await db
    .select({ category: bulletinPosts.category })
    .from(bulletinPosts)
    .where(and(eq(bulletinPosts.id, id), eq(bulletinPosts.userId, userId)))
    .limit(1);
  if (!existing) {
    return new Response("not found or not owner", { status: 404 });
  }
  const maxLen = isBulletinCategory(existing.category)
    ? bulletinMaxLength(existing.category)
    : BULLETIN_MAX_LENGTH;

  // 제목/본문 검증 — POST 와 동일 규칙.
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) return new Response("empty content", { status: 400 });
  if (content.length > maxLen) {
    return new Response(`too long (max ${maxLen})`, {
      status: 400,
    });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return new Response("empty title", { status: 400 });
  if (title.length > BULLETIN_TITLE_MAX_LENGTH) {
    return new Response(`title too long (max ${BULLETIN_TITLE_MAX_LENGTH})`, {
      status: 400,
    });
  }

  const buildRequest = parseBulletinBuildRequest(body.build);
  if (!buildRequest) return new Response("invalid build", { status: 400 });
  if (buildRequest.kind === "capture" && existing.category === "notice") {
    return new Response("build not allowed", { status: 400 });
  }

  const consentFailure = await requireCurrentUgcConsent(userId);
  if (consentFailure) return consentFailure;

  // undefined = 세팅을 건드리지 않음.
  let buildShare: BulletinBuildShare | null | undefined;
  if (buildRequest.kind === "remove") {
    buildShare = null;
  } else if (buildRequest.kind === "capture") {
    const { className } = await resolveActor(userId);
    const captured = await captureBulletinBuildShareForUser(
      db,
      userId,
      buildRequest.source,
      className,
    );
    if (!captured.ok) {
      return new Response(BUILD_CAPTURE_ERROR_TEXT[captured.error], {
        status: 400,
      });
    }
    buildShare = captured.build;
  }

  const updatedAt = new Date();
  const result = await db
    .update(bulletinPosts)
    .set({
      title,
      content,
      updatedAt,
      ...(buildShare === undefined ? {} : { buildShare }),
    })
    .where(and(eq(bulletinPosts.id, id), eq(bulletinPosts.userId, userId)))
    .returning({ id: bulletinPosts.id });

  if (result.length === 0) {
    return new Response("not found or not owner", { status: 404 });
  }

  return Response.json({
    id,
    title,
    content,
    updatedAt: updatedAt.getTime(),
    ...(buildShare === undefined
      ? {}
      : { build: bulletinBuildView(buildShare) }),
  });
}

// DELETE /api/bulletin?id=123 — 본인 글 + admin 은 모든 글 삭제 가능.
export async function DELETE(req: Request) {
  const userId = await ensureUser();
  if (!userId) return new Response("unauthorized", { status: 401 });

  const url = new URL(req.url);
  const idStr = url.searchParams.get("id");
  const id = idStr ? Number(idStr) : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    return new Response("invalid id", { status: 400 });
  }

  const admin = await isCurrentUserAdmin();
  const where = admin
    ? eq(bulletinPosts.id, id)
    : and(eq(bulletinPosts.id, id), eq(bulletinPosts.userId, userId));

  const result = await db
    .delete(bulletinPosts)
    .where(where)
    .returning({ id: bulletinPosts.id });

  if (result.length === 0) {
    return new Response("not found or not owner", { status: 404 });
  }

  return Response.json({ ok: true });
}
