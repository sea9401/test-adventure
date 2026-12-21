import { describe, expect, it } from "vitest";
import {
  CHAT_CLOSE_BUTTON_CLASS,
  CHAT_DESKTOP_MAX_HEIGHT,
  CHAT_HEADER_CLASS,
  CHAT_OVERLAY_CLASS,
  CHAT_PANEL_CLASS,
  CHAT_RESIZE_HANDLE_CLASS,
  chatDesktopMaxHeightPx,
  chatDesktopPanelStyle,
} from "./chat/chatPanelStyles";

describe("ChatPanel responsive layout", () => {
  it("모바일에서는 전체 화면 최상위 레이어로 메뉴 입력을 차단한다", () => {
    expect(CHAT_OVERLAY_CLASS).toContain("pointer-events-auto");
    expect(CHAT_OVERLAY_CLASS).toContain("z-[65]");
    expect(CHAT_PANEL_CLASS).toContain("h-full");
    expect(CHAT_PANEL_CLASS).toContain("max-w-none");
    expect(CHAT_PANEL_CLASS).toContain("rounded-none");
    expect(CHAT_HEADER_CLASS).toContain("safe-area-inset-top");
    expect(CHAT_HEADER_CLASS).toContain("safe-area-inset-right");
    expect(CHAT_HEADER_CLASS).toContain("shrink-0");
    expect(CHAT_HEADER_CLASS).toContain("z-20");
    expect(CHAT_CLOSE_BUTTON_CLASS).toContain("shrink-0");
    expect(CHAT_CLOSE_BUTTON_CLASS).toContain("bg-zinc-100");
  });

  it("데스크톱에서는 기존 비모달 도킹과 크기를 유지한다", () => {
    expect(CHAT_OVERLAY_CLASS).toContain("sm:pointer-events-none");
    expect(CHAT_OVERLAY_CLASS).toContain("sm:z-[45]");
    expect(CHAT_PANEL_CLASS).toContain("sm:h-[680px]");
    expect(CHAT_PANEL_CLASS).toContain("sm:max-h-[90vh]");
    expect(CHAT_PANEL_CLASS).toContain("sm:max-w-xl");
    expect(CHAT_PANEL_CLASS).toContain("sm:rounded-xl");
  });

  it("데스크톱 크기 조절 핸들은 헤더보다 높은 레이어에서 포인터 입력을 받는다", () => {
    expect(CHAT_RESIZE_HANDLE_CLASS).toContain("z-30");
    expect(CHAT_HEADER_CLASS).toContain("z-20");
  });

  // 건의 #987: PC 대화창은 화면 아래에 붙어 위로 자라는데 게임 머리 바가 그 위에 그려진다.
  //   머리 바가 두 줄이 되는 폭(프리셋 줄)에서 대화창 머리의 닫기 버튼이 머리 바 밑에 깔렸다.
  it("PC 대화창은 게임 머리 바 아래까지만 자란다", () => {
    // 창 높이 650, 머리 바 101(프리셋 줄 포함): 아래 여백과 틈 24를 빼면 525.
    expect(chatDesktopMaxHeightPx(650, 101)).toBe(525);
    expect(chatDesktopMaxHeightPx(700, 101)).toBe(575);
    // 머리 바가 낮거나 창이 크면 예전처럼 화면의 90%가 한도다.
    expect(chatDesktopMaxHeightPx(1080, 65)).toBe(972);
    expect(chatDesktopMaxHeightPx(900, 65)).toBe(810);
    // 대화창 맨 위(창 높이 - 아래 여백 16 - 높이)는 언제나 머리 바 아래다.
    for (const [viewport, header] of [[650, 101], [600, 101], [600, 140], [768, 65], [1080, 65]]) {
      expect(viewport - 16 - chatDesktopMaxHeightPx(viewport, header)).toBeGreaterThanOrEqual(header);
    }
  });

  it("PC 대화창의 높이 한도는 화면이 잰 머리 바 높이를 따른다", () => {
    expect(CHAT_DESKTOP_MAX_HEIGHT).toContain("var(--game-header-height");
    expect(CHAT_DESKTOP_MAX_HEIGHT).toContain("90dvh");
    expect(chatDesktopPanelStyle({ w: 560, h: 680 })).toEqual({ width: 560, height: 680, maxWidth: "95vw", maxHeight: CHAT_DESKTOP_MAX_HEIGHT });
  });
});
