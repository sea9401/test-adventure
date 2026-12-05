import type { BulletinBuildSource } from "@/lib/bulletinBuildShare";

// 글쓰기 화면의 세팅 첨부 상태.
//   none = 붙이지 않음(수정에서는 떼기), keep = 수정에서 붙어 있는 세팅 그대로, pick = 새로 고름.
export type BuildShareDraft =
  | { kind: "none" }
  | { kind: "keep" }
  | { kind: "pick"; source: BulletinBuildSource; label: string };

/** 요청 본문의 build 값. undefined면 키를 보내지 않는다(서버는 세팅을 건드리지 않는다). */
export function buildShareRequestValue(
  draft: BuildShareDraft,
  mode: "create" | "edit",
): BulletinBuildSource | null | undefined {
  if (draft.kind === "pick") return draft.source;
  if (draft.kind === "none" && mode === "edit") return null;
  return undefined;
}

const ERROR_MESSAGE: Record<string, string> = {
  "empty build": "붙일 스킬이나 장비가 없습니다.",
  "empty preset": "고른 프리셋이 비어 있습니다.",
  "build not allowed": "공지사항에는 세팅을 붙일 수 없습니다.",
  "invalid build": "세팅을 다시 골라 주세요.",
};

/** 서버의 세팅 첨부 오류 본문 → 안내문. 세팅과 무관한 오류면 null. */
export function buildShareErrorMessage(serverText: string): string | null {
  return ERROR_MESSAGE[serverText] ?? null;
}
