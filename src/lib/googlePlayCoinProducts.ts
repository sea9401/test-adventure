// Android 앱에서 Google Play 결제로 파는 무슨 코인 정액 상품.
// Play Console의 인앱 상품 ID·가격과 같아야 한다. 웹(토스)과 같은 코인 묶음이고 가격만
// 10% 높다(2026-10-20 결정). 금액 직접 입력 충전은 앱에 없다 — Play는 고정 상품만 판다.
// 서버는 이 표의 가격을 주문 금액으로 기록한다. 환불 환산이 정수로 떨어지도록
// 가격은 코인 수의 배수로 둔다(코인당 11원).
export const GOOGLE_PLAY_BILLING_METHOD = "https://play.google.com/billing";

export const GOOGLE_PLAY_COIN_PRODUCTS = [
  { sku: "coin_1000", coins: 1_000, priceKrw: 11_000 },
  { sku: "coin_2000", coins: 2_000, priceKrw: 22_000 },
  { sku: "coin_3000", coins: 3_000, priceKrw: 33_000 },
  { sku: "coin_5000", coins: 5_000, priceKrw: 55_000 },
] as const;

export type GooglePlayCoinProduct = (typeof GOOGLE_PLAY_COIN_PRODUCTS)[number];

export function findGooglePlayCoinProduct(sku: string): GooglePlayCoinProduct | null {
  return GOOGLE_PLAY_COIN_PRODUCTS.find((item) => item.sku === sku) ?? null;
}
