"use client";

import { MuseunCoinShopView } from "@/adventure/v2/MuseunCoinShopView";

// 무슨 코인 상점 화면 미리보기. /api/v2/museun-coin-shop 요청을 이 페이지 안의 예시 값으로 응답한다.
let installed = false;
function installMockFetch() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/api/v2/museun-coin-shop")) return realFetch(input, init);
    return Response.json({
      coins: 3200,
      cashItems: { rename_permit: 1 },
      profileBadgeStandOwned: false,
      pendingGiftItemIds: [],
      monthlyStaminaBundle: { purchases: 1, remaining: 2, limit: 3 },
      growthLeapPackage: { owned: false },
      adventureCoins: 3450,
      seasonPass: { active: true, premium: false },
      growthLeapClosed: true,
    });
  };
}

export default function MuseunCoinShopPreview() {
  installMockFetch();
  return <MuseunCoinShopView />;
}
