import type { BulletinCategory } from "@/lib/bulletin-config";
import type { BulletinComment, BulletinFeed, BulletinPost } from "./types";
import type { BulletinActivitySummary } from "@/lib/bulletinActivity";
import type {
  BulletinBuildSource,
  BulletinBuildSourceRow,
  BulletinBuildView,
} from "@/lib/bulletinBuildShare";
import type { BulletinBuildSaveResult } from "@/lib/bulletinBuildSave";

export type BulletinBoardTab = BulletinCategory | "all" | "guild";

export type NoticePreviewPost = {
  id: number;
  title: string | null;
  createdAt: number;
};

// 게시판 클라이언트 API helper — 모든 fetch 호출을 한 곳에 모아 라우트 경로/메서드
// 변경 시 검색 영역을 좁힌다. UI 컴포넌트는 fetch 디테일을 모르고 이 함수만 호출.

// category "all" = "전체" 탭 — category 파라미터를 빼면 서버가 공지사항을 뺀 공개 글을 반환.
export async function fetchPosts(
  category: BulletinBoardTab,
  q: string,
): Promise<BulletinFeed> {
  const params = new URLSearchParams();
  if (category === "guild") {
    params.set("scope", "guild");
  } else {
    params.set("scope", "public");
    if (category !== "all") params.set("category", category);
  }
  if (q) params.set("q", q);
  const res = await fetch(`/api/bulletin?${params.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  return res.json();
}

export async function fetchNoticePreview(): Promise<NoticePreviewPost[]> {
  const res = await fetch("/api/bulletin?preview=notice", {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const body = (await res.json()) as { posts?: NoticePreviewPost[] };
  return Array.isArray(body.posts) ? body.posts : [];
}

export async function fetchPermissions(): Promise<{
  isAdmin: boolean;
  guild: { id: number; name: string } | null;
}> {
  const res = await fetch("/api/bulletin/permissions", { cache: "no-store" });
  if (!res.ok) return { isAdmin: false, guild: null };
  return res.json();
}

// 글에 붙일 수 있는 내 세팅 목록(현재 세팅 + 저장된 전투 프리셋).
export async function fetchBuildSources(): Promise<BulletinBuildSourceRow[]> {
  const res = await fetch("/api/bulletin/build-sources", { cache: "no-store" });
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const body = (await res.json()) as { rows?: BulletinBuildSourceRow[] };
  return Array.isArray(body.rows) ? body.rows : [];
}

// build — 붙일 세팅. 키가 없으면 세팅 없이 올린다.
export async function postPost(input: {
  category: BulletinCategory;
  scope: "public" | "guild";
  title: string | null;
  content: string;
  build?: BulletinBuildSource | null;
}): Promise<BulletinPost> {
  const res = await fetch("/api/bulletin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `post failed: ${res.status}`);
  }
  return res.json();
}

// 글 수정 — 작성자 본인만 (서버에서 검증). 카테고리는 수정 불가.
// 응답은 변경분만: { id, title, content, updatedAt } + 세팅을 바꿨을 때만 build.
// build — 키가 없으면 붙어 있는 세팅 그대로, null이면 떼기, 값이 있으면 새로 복사.
export async function editPost(
  id: number,
  input: {
    title: string;
    content: string;
    build?: BulletinBuildSource | null;
  },
): Promise<{
  id: number;
  title: string;
  content: string;
  updatedAt: number;
  build?: BulletinBuildView | null;
}> {
  const res = await fetch("/api/bulletin", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, ...input }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `edit failed: ${res.status}`);
  }
  return res.json();
}

export async function deletePost(id: number): Promise<void> {
  const res = await fetch(`/api/bulletin?id=${id}`, { method: "DELETE" });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `delete failed: ${res.status}`);
  }
}

export async function toggleLike(
  postId: number,
): Promise<{
  liked: boolean;
  count: number;
  authorActivity: BulletinActivitySummary | null;
}> {
  const res = await fetch(`/api/bulletin/${postId}/like`, { method: "POST" });
  if (!res.ok) throw new Error(`like failed: ${res.status}`);
  return res.json();
}

// 조회 기록(유저당 1회) — 상세 열람 시 호출. 응답: { count } 고유 조회수.
export async function recordView(
  postId: number,
): Promise<{ count: number }> {
  const res = await fetch(`/api/bulletin/${postId}/view`, { method: "POST" });
  if (!res.ok) throw new Error(`view failed: ${res.status}`);
  return res.json();
}

export async function fetchComments(
  postId: number,
): Promise<BulletinComment[]> {
  const res = await fetch(`/api/bulletin/${postId}/comments`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`fetch comments failed: ${res.status}`);
  return res.json();
}

export async function postComment(
  postId: number,
  content: string,
  parentId: number | null = null,
): Promise<BulletinComment> {
  const res = await fetch(`/api/bulletin/${postId}/comments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, parentId }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `post comment failed: ${res.status}`);
  }
  return res.json();
}

export async function deleteComment(
  postId: number,
  commentId: number,
): Promise<void> {
  const res = await fetch(
    `/api/bulletin/${postId}/comments/${commentId}`,
    { method: "DELETE" },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `delete comment failed: ${res.status}`);
  }
}

/** 글에 붙은 세팅의 스킬 목록과 전투 패턴을 내 프리셋에 더한다. 실패하면 서버 오류 본문을 던진다. */
export async function saveBuildToPresets(
  postId: number,
): Promise<BulletinBuildSaveResult> {
  const res = await fetch(`/api/bulletin/${postId}/build-save`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
