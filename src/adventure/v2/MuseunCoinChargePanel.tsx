"use client";

import { useAndroidAppChannel } from "@/lib/appChannel";
import { GooglePlayCoinCheckout } from "./GooglePlayCoinCheckout";
import { MuseunCoinCheckout } from "./MuseunCoinCheckout";

/**
 * 충전 창의 결제 화면. 웹은 토스, Android 앱은 Google Play 결제다.
 * 앱에서 Google Play 결제를 쓸 수 없더라도 토스로 돌아가지 않는다(Play 결제 정책).
 */
export function MuseunCoinChargePanel({ onCharged }: { onCharged?: () => void }) {
  const inAndroidApp = useAndroidAppChannel();
  return inAndroidApp ? (
    <GooglePlayCoinCheckout onCharged={onCharged} />
  ) : (
    <MuseunCoinCheckout />
  );
}
