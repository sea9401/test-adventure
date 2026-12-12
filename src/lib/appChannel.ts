import { useSyncExternalStore } from "react";

// Android 앱(TWA)으로 연 탭인지 표시한다. Play로 배포한 앱 안에서는 토스 결제와 웹 가격
// 안내를 보이면 안 되기 때문이다.
//
// 쿠키를 쓰지 않는 이유: TWA는 Chrome과 쿠키를 공유한다. 쿠키로 표시하면 앱을 한 번
// 실행한 휴대전화의 일반 Chrome 탭까지 앱으로 판별되어 웹 결제가 막힌다.
// sessionStorage는 탭마다 따로라서 앱이 연 탭에만 남는다.
//
// 이 표시는 화면 분기에만 쓴다. 서버는 신뢰하지 않으며, 코인 지급은 Google 서버 검증으로만
// 결정한다.
export const APP_CHANNEL_ATTRIBUTE = "data-msmsge-app";
export const APP_CHANNEL_STORAGE_KEY = "msmsge.app-channel";
export const ANDROID_APP_REFERRER = "android-app://com.msmsge.game";
const ANDROID_CHANNEL = "android";

/**
 * 첫 그리기 전에 실행할 인라인 스크립트.
 * 신호 셋 중 하나면 앱 탭이다: 같은 탭에 남은 표시(새로 고침·로그인 왕복),
 * 앱이 연 첫 화면의 referrer, 런처 시작 주소의 `app=android`.
 */
export function appChannelInitScript(): string {
  const key = JSON.stringify(APP_CHANNEL_STORAGE_KEY);
  const referrer = JSON.stringify(ANDROID_APP_REFERRER);
  const attribute = JSON.stringify(APP_CHANNEL_ATTRIBUTE);
  const channel = JSON.stringify(ANDROID_CHANNEL);
  return `(function(){try{var a=false;try{a=sessionStorage.getItem(${key})===${channel};}catch(e){}if(!a&&document.referrer.indexOf(${referrer})===0)a=true;if(!a&&new URLSearchParams(location.search).get('app')===${channel})a=true;if(a){document.documentElement.setAttribute(${attribute},${channel});try{sessionStorage.setItem(${key},${channel});}catch(e){}}}catch(e){}})();`;
}

export function isAndroidAppChannel(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.getAttribute(APP_CHANNEL_ATTRIBUTE) === ANDROID_CHANNEL
  );
}

const subscribeNever = () => () => undefined;

/** 서버 렌더링과 첫 하이드레이션에서는 false, 그 뒤 앱 탭이면 true. */
export function useAndroidAppChannel(): boolean {
  return useSyncExternalStore(subscribeNever, isAndroidAppChannel, () => false);
}
