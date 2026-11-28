"use client";

import { useEffect } from "react";

/** 화면 아래에 고정된 조작 줄의 높이(px). 떠 있는 채팅 버튼이 이 값만큼 위로 올라간다. */
export const FIXED_BAR_HEIGHT_VAR = "--game-fixed-bar";

/**
 * 화면 아래에 고정된 조작 줄의 실제 높이를 문서에 알려 준다.
 * 사냥 화면의 버튼 줄은 희귀 지도를 가지고 있으면 바로가기 칸이 붙어 두 배쯤 높아지는데,
 * 채팅 버튼은 고정된 높이에 떠 있어 전투 설정 버튼을 가렸다. 줄이 높아진 만큼 채팅 버튼도 올린다.
 * 줄이 고정되지 않는 폭(PC)이거나 `active`가 아니면 값을 지운다.
 */
export function useFixedBarHeightVar(selector: string, active = true): void {
  useEffect(() => {
    const root = document.documentElement;
    const bar = document.querySelector<HTMLElement>(selector);
    const forget = () => root.style.removeProperty(FIXED_BAR_HEIGHT_VAR);
    if (!bar || !active) {
      forget();
      return;
    }
    const sync = () => {
      const height = Math.ceil(bar.getBoundingClientRect().height);
      if (getComputedStyle(bar).position === "fixed" && height > 0) {
        root.style.setProperty(FIXED_BAR_HEIGHT_VAR, `${height}px`);
      } else {
        forget();
      }
    };
    sync();
    window.addEventListener("resize", sync);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    observer?.observe(bar);
    return () => {
      window.removeEventListener("resize", sync);
      observer?.disconnect();
      forget();
    };
  }, [selector, active]);
}
