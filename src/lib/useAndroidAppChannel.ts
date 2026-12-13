"use client";

import { useSyncExternalStore } from "react";
import { isAndroidAppChannel } from "./appChannel";

// 훅은 appChannel.ts와 따로 둔다. 루트 레이아웃(서버 컴포넌트)이 appChannel.ts의 첫 화면
// 스크립트를 가져가므로 그 모듈에 React 훅이 있으면 운영 빌드가 실패한다.

const subscribeNever = () => () => undefined;

/** 서버 렌더링과 첫 하이드레이션에서는 false, 그 뒤 앱 탭이면 true. */
export function useAndroidAppChannel(): boolean {
  return useSyncExternalStore(subscribeNever, isAndroidAppChannel, () => false);
}
