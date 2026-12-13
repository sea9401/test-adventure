# Android 앱 Google Play 결제 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android TWA 앱 안에서는 토스 결제를 가리고 Google Play 결제로 무슨 코인 정액 상품 4종을 판다.

**Architecture:** 앱 접속은 탭 단위 표시(`<html data-msmsge-app>`)로 판별해 충전 창의 결제 화면만 바꾼다. 지급은 서버가 Android Publisher API로 구매 토큰을 검증한 뒤 기존 유료 코인 원장에 기록하고, 소비 재시도와 무효 구매 회수는 한 시간마다 도는 정기 작업이 맡는다. 운영 로직은 저장소와 API 클라이언트를 주입받는 기존 `create…Operations` 패턴을 따른다.

**Tech Stack:** Next.js(App Router, Proxy), Drizzle + PostgreSQL, vitest, Digital Goods API + Payment Request API, Android Publisher API v3(`node:crypto` 서명, SDK 없음), Bubblewrap TWA.

**Spec:** `docs/superpowers/specs/2026-10-20-google-play-billing-design.md`

## Global Constraints

- 앱 안에서 토스 결제 UI·웹 가격·웹 상품 링크를 그리지 않는다.
- 서버는 앱 표시를 신뢰하지 않는다. 지급 근거는 Google 서버 검증뿐이다.
- 상품표: `coin_1000`/1,000/11,000원, `coin_2000`/2,000/22,000원, `coin_3000`/3,000/33,000원, `coin_5000`/5,000/55,000원.
- `purchaseState`: 0 구매 완료, 1 취소, 2 대기.
- 원장 이벤트 키: `google-play:grant:<order_id>`, `google-play:void-hold:<order_id>`, `google-play:void:<order_id>`.
- 환경 변수: `GOOGLE_PLAY_BILLING_MODE`(`disabled`·`test`·`live`), `GOOGLE_PLAY_PACKAGE_NAME`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. 키는 저장소에 넣지 않는다.
- 화면 글씨는 12px 이상, 패널은 `surfaces.ts` 표면만 쓴다. 화면을 고치면 `designSystemBudget.test.ts`와 `npm run check-module-budgets`를 함께 돌린다.
- 배포·crontab 반영·콘솔 입력은 하지 않는다.

## Review Focus

1. 같은 구매 토큰이 동시에 두 번 들어와도 코인은 한 번만 지급된다 — Task 5 `grants once when the same token races`.
2. 지급 뒤 소비가 실패해도 지급은 유지되고 다음 정기 작업에서 소비된다 — Task 5 `keeps the grant when consume fails` / `retries unconsumed orders`.
3. 환불 요청으로 코인이 보류된 상태에서 Google이 먼저 무효 처리해도 보류분까지 회수된다 — Task 6 `revokes held coins and closes the open refund`.
4. 코인을 일부 쓴 뒤 무효가 되면 남은 만큼만 회수하고 계정을 검토 대상으로 표시한다 — Task 6 `marks review when coins were spent`.
5. 앱을 실행한 적 있는 휴대전화의 일반 Chrome 탭에서는 토스 결제가 그대로 보인다 — Task 1 `does not mark a plain browser tab`.

---

### Task 1: 앱 접속 판별

**Files:** Create `src/lib/appChannel.ts`, `src/lib/appChannel.test.ts`. Modify `src/app/layout.tsx`, `src/app/globals.css`, `src/app/sign-in/LandingContent.tsx`, `next.config.ts`.

**Interfaces — Produces:**
- `APP_CHANNEL_ATTRIBUTE = "data-msmsge-app"`, `APP_CHANNEL_STORAGE_KEY = "msmsge.app-channel"`, `ANDROID_APP_REFERRER = "android-app://com.msmsge.game"`
- `appChannelInitScript(): string`
- `isAndroidAppChannel(): boolean`, `useAndroidAppChannel(): boolean`

- [ ] 테스트: 스크립트를 jsdom에서 실행해 referrer·`?app=android`·세션 표시 각각으로 `data-msmsge-app="android"`가 붙는지, 질의가 지워지는지, 아무 신호가 없으면 붙지 않는지(`does not mark a plain browser tab`)
- [ ] 구현 후 레이아웃 `<head>`에 스크립트 추가, `globals.css`에 `html[data-msmsge-app="android"] [data-web-only]{display:none!important}`
- [ ] 대문의 "무슨 코인 상품" 링크에 `data-web-only`
- [ ] `Permissions-Policy`를 `payment=(self)`로(기존 헤더 테스트가 있으면 함께 수정)
- [ ] 커밋

### Task 2: 스키마와 마이그레이션

**Files:** Modify `src/db/schema.ts`, `src/db/museunCoinPaymentSchema.test.ts`. Create `drizzle/0200_google_play_billing.sql`(+ meta).

- [ ] 테스트: 새 컬럼 4개, `museun_coin_payment_orders_purchase_token_unique`, `museun_coin_payment_orders_provider_valid` 제약이 마이그레이션에 있음
- [ ] `provider`(`MuseunCoinPaymentProvider = "toss" | "google_play"`, 기본 `toss`), `purchaseToken`, `providerOrderId`, `consumedAt` 추가 후 `npm run db:generate`
- [ ] `npm run check-migrations`, 커밋

### Task 3: 상품표와 설정

**Files:** Create `src/lib/googlePlayCoinProducts.ts`(+test), `src/lib/server/googlePlayConfig.ts`(+test). Modify `.env.example`, `scripts/check-production-env.mjs`.

**Interfaces — Produces:**
- `GOOGLE_PLAY_COIN_PRODUCTS: readonly { sku; coins; priceKrw }[]`, `findGooglePlayCoinProduct(sku): … | null`, `GOOGLE_PLAY_BILLING_METHOD = "https://play.google.com/billing"`
- `readGooglePlayBillingConfig(env?): { mode: "test" | "live"; packageName: string; clientEmail: string; privateKey: string } | null` — `disabled`·미설정이면 null, 그 밖의 오류는 `invalid_google_play_billing_mode`·`google_play_package_required`·`google_play_service_account_invalid`를 던진다

### Task 4: Google 인증과 API 래퍼

**Files:** Create `src/lib/server/googlePlayAuth.ts`(+test), `src/lib/server/googlePlayPublisher.ts`(+test).

**Interfaces — Produces:**
- `createGooglePlayAccessTokenProvider({ clientEmail, privateKey, fetchImpl?, now? }): () => Promise<string>` — 만료 60초 전까지 캐시
- `class GooglePlayApiError { code: string; status: number | null; ambiguous: boolean }` — 네트워크·5xx·429·해석 불가는 `ambiguous`
- `createGooglePlayPublisherClient({ packageName, getAccessToken, fetchImpl? })`:
  - `getProductPurchase(sku, token): Promise<GooglePlayProductPurchase>` (`purchaseState`, `consumptionState`, `orderId`, `purchaseType`, `productId`, `quantity`, `purchaseTimeMillis`)
  - `consumeProductPurchase(sku, token): Promise<void>`
  - `listVoidedPurchases({ startTimeMillis, pageToken? }): Promise<{ purchases: { purchaseToken; orderId; voidedTimeMillis }[]; nextPageToken: string | null }>`
  - `refundOrder(providerOrderId): Promise<void>`

### Task 5: 구매 검증·지급과 소비 재시도

**Files:** Create `src/lib/server/googlePlayBilling.ts`, `src/lib/server/googlePlayBilling.test.ts`. Modify `src/lib/server/museunCoinPayments.ts`(레코드·DTO에 `provider`), `src/lib/server/museunCoinShopAccess.ts`.

**Interfaces — Produces:**
- `createGooglePlayBillingOperations({ repo, play, mode, createOrderId?, now? })`:
  - `verifyPurchase(userId, { sku, purchaseToken }): Promise<{ status: "granted" | "already_granted" | "pending"; order: MuseunCoinPaymentOrderDto | null }>`
  - `retryPendingConsumes(): Promise<{ consumed: number; failed: number; staleOrderIds: string[] }>`
  - `processVoidedPurchases(): Promise<{ seen: number; canceled: number; reviewRequired: number }>` (Task 6)
- 오류는 `MuseunCoinPaymentError`(명세 7절의 코드)
- `canUseGooglePlayBilling(userId, mode): Promise<boolean>` — `live`는 true, `test`는 관리자·심사 계정
- 실행 래퍼 `verifyGooglePlayPurchase`, `runGooglePlayBillingMaintenance`

- [ ] 테스트(가짜 저장소·API): 정상 지급, 재전송 멱등, 다른 사용자 409, 대기·취소, `live`의 테스트 구매 403, `grants once when the same token races`, `keeps the grant when consume fails`, `retries unconsumed orders`, 48시간 지난 미소비 목록
- [ ] 구현, 커밋

### Task 6: 무효 구매 회수와 환불 분기

**Files:** Modify `src/lib/server/googlePlayBilling.ts`(+test), `src/lib/server/museunCoinRefunds.ts`(+test).

- [ ] 테스트: 미사용 전액 회수 → `canceled`, `marks review when coins were spent`, `revokes held coins and closes the open refund`, 재실행 멱등, 체크포인트는 전체 성공 뒤에만 전진
- [ ] 환불 테스트: Google 미사용 주문은 `orders.refund` 호출 후 완료, 일부 사용 주문의 관리자 승인은 외부 호출 없이 `partially_canceled`, 토스 기존 테스트 유지
- [ ] 구현, 커밋

### Task 7: API 경로

**Files:** Create `src/app/api/v2/museun-coin-payments/google-play/route.ts`(+test), `src/app/api/v2/cron/google-play-billing/route.ts`(+test). Modify `deploy/crontab.txt`.

- `GET` → 사용 가능하면 `{ ok: true, mode }`, 아니면 404. `POST { sku, purchaseToken }` → `{ ok: true, status, order }`, 분당 사용자 20·IP 60 제한
- 정기 작업: `requireCronAuth`, 설정이 없으면 `{ ok: true, skipped: true }`, 미소비 48시간 초과 시 `sendOpsAlert`

### Task 8: 앱 충전 화면

**Files:** Create `src/adventure/v2/MuseunCoinPaymentHistory.tsx`, `src/adventure/v2/GooglePlayCoinCheckout.tsx`(+test). Modify `src/adventure/v2/MuseunCoinCheckout.tsx`, `src/adventure/v2/MuseunCoinShopView.tsx`.

- [ ] 테스트: 서버 404면 "충전 준비 중", Digital Goods API가 없으면 업데이트 안내, Google 가격 표시, 구매 → 검증 → `complete("success")`, 창을 열 때 `listPurchases` 복구, 앱 접속에서 충전 창이 토스 화면을 그리지 않음
- [ ] 결제 내역·환불 요청을 `MuseunCoinPaymentHistory`로 옮기고 기존 테스트 통과 확인
- [ ] 구현, `designSystemBudget.test.ts`·`check-module-budgets`, 커밋

### Task 9: 관리자 화면

**Files:** Modify `src/lib/server/museunCoinRefunds.ts`(목록에 `provider`·`providerOrderId`·`consumedAt`, Google 주문번호 검색), `src/admin/MuseunCoinPaymentsAdmin.tsx`(+기존 테스트).

### Task 10: Android 패키지

**Files:** Modify `android/twa-manifest.json`, `android/app/build.gradle`, `android/app/src/main/AndroidManifest.xml`, `android/README.md`.

- [ ] `startUrl=/?app=android`, `playBilling`, `alphaDependencies`, 버전 4 반영
- [ ] `./gradlew assembleDebug`로 빌드 확인(서명 AAB는 오너 작업)

### Task 11: 문서와 약관

**Files:** Modify `docs/museun-coin-payment-operations.md`, `docs/google-play-submission-checklist.md`, `docs/google-play-store-listing.md`, `docs/google-play-data-safety-draft.md`, `src/app/terms/…`, `src/app/privacy/page.tsx`(Google Play 결제 처리 항목).

### Task 12: 전체 검증

- [ ] `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm run check-module-budgets`, `npm run check-migrations`
