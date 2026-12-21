export const CHAT_OVERLAY_CLASS =
  "pointer-events-auto fixed inset-0 z-[65] flex items-end justify-end sm:pointer-events-none sm:z-[45] sm:p-4";
export const CHAT_PANEL_CLASS =
  "ui-chat-panel ui-popover-reveal pointer-events-auto relative flex h-full max-h-full w-full max-w-none flex-col rounded-none bg-white shadow-2xl dark:bg-zinc-900 sm:h-[680px] sm:max-h-[90vh] sm:max-w-xl sm:rounded-xl";
export const CHAT_HEADER_CLASS =
  "relative z-20 flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200 pb-3.5 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.875rem,env(safe-area-inset-top))] sm:px-4 sm:py-3.5 dark:border-zinc-700";
export const CHAT_CLOSE_BUTTON_CLASS =
  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-zinc-600 transition-colors hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";
export const CHAT_RESIZE_HANDLE_CLASS =
  "absolute left-0 top-0 z-30 flex h-5 w-5 cursor-nwse-resize touch-none items-start justify-start rounded-tl-xl p-1 text-zinc-300 hover:text-zinc-500 dark:text-zinc-600 dark:hover:text-zinc-400";

// PC 대화창은 화면 오른쪽 아래에 붙어 위로 자라고, 게임 머리 바(z-60)는 그 위에 그려진다.
//   그래서 대화창이 머리 바 밑으로 들어가면 대화창 머리의 닫기 버튼을 누를 수 없다(건의 #987).
//   높이 한도를 머리 바 아래까지로 막는다. 머리 바 높이는 GameChrome이 재서 문서에 알려 준다.
/** 화면 아래 여백(sm:p-4, 16px)과 머리 바 사이에 둘 틈(8px)의 합. */
const CHAT_DESKTOP_CLEARANCE_PX = 24;
const CHAT_DESKTOP_VIEWPORT_SHARE = 0.9;
export const CHAT_DESKTOP_MAX_HEIGHT =
  `min(${CHAT_DESKTOP_VIEWPORT_SHARE * 100}dvh, calc(100dvh - var(--game-header-height, 4rem) - ${CHAT_DESKTOP_CLEARANCE_PX}px))`;

/** 위 한도를 픽셀로. 크기 조절 드래그가 같은 한도를 쓰게 한다. */
export function chatDesktopMaxHeightPx(viewportHeight: number, headerHeight: number): number {
  return Math.round(Math.min(viewportHeight * CHAT_DESKTOP_VIEWPORT_SHARE, viewportHeight - headerHeight - CHAT_DESKTOP_CLEARANCE_PX));
}

/** PC 대화창의 크기(인라인이 기본 크기 클래스보다 우선한다). */
export function chatDesktopPanelStyle(size: { w: number; h: number }) {
  return { width: size.w, height: size.h, maxWidth: "95vw", maxHeight: CHAT_DESKTOP_MAX_HEIGHT };
}
