"use client";

import { useEffect, useState } from "react";
import { probeAndroidAppChannel } from "@/lib/appChannel";
import { useAndroidAppChannel } from "@/lib/useAndroidAppChannel";
import { GooglePlayCoinCheckout } from "./GooglePlayCoinCheckout";
import { MuseunCoinCheckout } from "./MuseunCoinCheckout";

/**
 * 충전 창의 결제 화면. 웹은 토스, Android 앱은 Google Play 결제다.
 * 앱에서 Google Play 결제를 쓸 수 없더라도 토스로 돌아가지 않는다(Play 결제 정책).
 */
export function MuseunCoinChargePanel({ onCharged }: { onCharged?: () => void }) {
  const marked = useAndroidAppChannel();
  // 표시가 없는 탭은 토스 화면을 그리기 전에 Google Play 결제가 응답하는지 한 번 확인한다.
  const [probed, setProbed] = useState<"pending" | "web" | "app">("pending");

  useEffect(() => {
    if (marked) return;
    let alive = true;
    void probeAndroidAppChannel().then((inApp) => {
      if (alive) setProbed(inApp ? "app" : "web");
    });
    return () => {
      alive = false;
    };
  }, [marked]);

  if (marked || probed === "app") return <GooglePlayCoinCheckout onCharged={onCharged} />;
  if (probed === "pending") {
    return <p className="p-4 text-sm text-zinc-500 dark:text-zinc-400">확인 중…</p>;
  }
  return <MuseunCoinCheckout />;
}
