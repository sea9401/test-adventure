# Android 앱 Google Play 결제(무슨 코인) 설계

- 작성일: 2026-10-20, 개정 2026-12-13
- 상태: 오너 결정 반영(2026-12-13 "웹은 토스, 앱은 기존 정액 상품 4종만")
- 대상: Android TWA 앱 `com.msmsge.game`
- 관련 문서: `docs/superpowers/specs/2026-09-04-web-card-payment-design.md`,
  `docs/museun-coin-payment-operations.md`, `docs/google-play-submission-checklist.md`

## 1. 배경

Android 앱은 `https://msmsge.com`을 띄우는 TWA라서 웹의 무슨 코인 상점과 토스 결제창이
앱 안에도 그대로 나타난다. Google Play 결제 정책상 Play로 배포한 앱이 디지털 재화를
판매하려면 Google Play 결제를 사용해야 하며, 앱 안에서 다른 결제 수단으로 연결하거나
유도하면 안 된다.

웹 상점은 2026-11-12부터 토스 결제로 공개되어 있다. 따라서 앱을 출시하려면 앱 안에서
토스 결제를 가리고 Google Play 결제로 바꿔야 한다.

### 2026-12-13 개정 요약

| 10월 초안 | 개정 |
| --- | --- |
| 웹 상점은 404 유지, 앱 결제를 먼저 공개 | 웹은 토스로 공개 중. 앱에서만 Google Play 결제 |
| 앱 판별을 쿠키(`msmsge_app`)로 | 쿠키를 쓰지 않는다. TWA는 Chrome과 쿠키를 공유해서, 앱을 한 번 실행한 휴대전화의 Chrome 웹 결제까지 막힌다. 탭 단위 판별로 바꾼다(4.1) |
| Proxy가 앱 쿠키로 토스 주문을 거부 | 삭제. 앱 화면에서 토스 결제 UI를 그리지 않는 것으로 충분하다 |
| `purchaseState` 대기 1·취소 2 | Google 문서 기준 0 구매 완료·1 취소·2 대기 |
| (없음) | `Permissions-Policy`의 `payment=()`가 결제 요청을 막으므로 `payment=(self)`로 바꾼다 |
| (없음) | 웹의 금액 직접 입력 충전(2026-11-24)은 앱에 넣지 않는다. Play는 고정 상품만 판다 |

## 2. 확정 사항

| 항목 | 결정 |
| --- | --- |
| 개발자 계정 | 조직 계정(전환 완료, D-U-N-S 발급 완료) |
| 앱 결제 수단 | Google Play 결제만 사용. 앱 안에서 토스 결제는 노출·호출하지 않음 |
| 웹 결제 수단 | 토스 그대로. 변경 없음 |
| 지갑 | 웹·앱 코인은 같은 계정·같은 유료 코인 원장. 유료 로트 FIFO 소비 규칙 유지 |
| 앱 상품 | 정액 4종만. 금액 직접 입력 없음 |
| 앱 가격 | 웹보다 10% 높음(2026-10-20 결정 유지) |
| Google 측 환불 | 남은 유료 코인 회수, 이미 쓴 부족분은 계정 검토 표시 후 운영자 판단 |

앱 상품표:

| Play 상품 ID | 지급 코인 | 앱 가격 | 웹 가격(참고) |
| --- | ---: | ---: | ---: |
| `coin_1000` | 1,000 | 11,000원 | 10,000원 |
| `coin_2000` | 2,000 | 22,000원 | 20,000원 |
| `coin_3000` | 3,000 | 33,000원 | 30,000원 |
| `coin_5000` | 5,000 | 55,000원 | 50,000원 |

Play Console 인앱 상품은 위 ID·가격(한국 원화, 부가세 포함)의 소비성 상품으로 만든다.
서버는 앱 가격표를 상수(`src/lib/googlePlayCoinProducts.ts`)로 보관해 주문의 `amount_krw`에
기록하고, 코인당 환불 환산이 정수(11원)로 떨어지는 구조를 유지한다.

## 3. 제외 범위

- Google의 결제 선택 프로그램(자체 결제 병행·웹 결제 링크). 한국에 2026-12-31부터 적용되며
  한국 Google Play 결제 수수료는 5%로 보도됐다(2026-12-14 확인). 앱 가격 +10%는 그대로
  두기를 권하며, 자체 결제 병행은 이번 범위에서 다루지 않는다.
- 구독, 정기결제, 비소비성 상품, 여러 개 묶음 구매
- 실시간 개발자 알림(RTDN)·Pub/Sub. 무효 구매는 한 시간마다 조회로 처리한다
- 앱 안에서 웹 가격·웹 상품 페이지·외부 결제 안내 노출

## 4. 앱 접속 판별과 공개 규칙

### 4.1 앱 판별(탭 단위)

- `android/twa-manifest.json`의 `startUrl`을 `/?app=android`로 바꾼다.
- 문서 `<head>`의 인라인 스크립트가 첫 그리기 전에 다음 중 하나라도 맞으면 앱 접속으로
  표시한다.
  - `document.referrer`가 `android-app://com.msmsge.game`으로 시작(TWA가 여는 첫 화면)
  - 주소에 `app=android` 질의가 있음(런처 시작 주소)
  - 같은 탭의 `sessionStorage`에 표시가 남아 있음(새로 고침·로그인 왕복)
- 표시는 `sessionStorage`(`msmsge.app-channel`)와 `<html data-msmsge-app="android">`에 둔다.
  `sessionStorage`는 탭마다 따로라서 같은 휴대전화의 Chrome 탭에는 영향이 없다.
  주소의 `app=android` 질의는 지우지 않는다(라우터가 읽은 첫 주소와 어긋나지 않게).
- 표시가 없는 탭도 충전 창을 열 때 한 번 더 확인한다(`probeAndroidAppChannel()`). Google Play
  결제 서비스는 Play 결제를 넣은 앱 안에서만 응답하므로, 응답하면 앱으로 표시하고 Google
  결제 화면을 그린다. 알림이나 링크로 앱이 열려 referrer와 시작 주소가 모두 빠진 경우에
  토스 결제가 보이지 않게 하는 안전장치다. 확인이 끝나기 전에는 어느 결제 화면도 그리지 않는다.
- 서버 렌더링 화면의 웹 전용 링크는 `data-web-only` 속성과 전역 CSS 한 줄로 가린다
  (`html[data-msmsge-app="android"] [data-web-only] { display: none }`). 첫 그리기 전에
  적용되어 깜빡이지 않는다.
- 클라이언트 컴포넌트는 `useAndroidAppChannel()`로 같은 표시를 읽는다.
- 서버는 이 표시를 신뢰 근거로 쓰지 않는다. 지급은 Google 서버 검증만으로 결정한다.

### 4.2 설정

| 변수 | 값 | 의미 |
| --- | --- | --- |
| `GOOGLE_PLAY_BILLING_MODE` | `disabled`(기본)·`test`·`live` | 앱 결제 활성화 단계 |
| `GOOGLE_PLAY_PACKAGE_NAME` | `com.msmsge.game` | 검증 대상 패키지 |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | 서비스 계정 키 JSON | Android Publisher API 인증(SSM에만 저장) |

### 4.3 앱 화면의 충전

- 앱 접속에서는 충전 창에 토스 결제(`MuseunCoinCheckout`)를 그리지 않고
  `GooglePlayCoinCheckout`을 그린다.
- `disabled`: "충전 준비 중" 안내만. 코인 사용은 가능.
- `test`: 관리자·심사 계정에만 Google 결제 노출. 그 밖의 계정은 `disabled`와 같다.
- `live`: 로그인한 모든 이용자에게 노출.
- Digital Goods API를 쓸 수 없으면(오래된 Chrome, 다른 브라우저 엔진) 결제 단추 대신
  업데이트 안내를 보인다. 이때도 토스 결제는 그리지 않는다.
- 앱 상점에는 Google에서 받아 온 가격(`getDetails`)을 표시하고 웹 가격을 함께 보이지 않는다.
- 대문 하단의 상품 안내(`/products/museun-coin`) 링크는 앱 접속에서 가린다.

## 5. 데이터

`museun_coin_payment_orders`에 컬럼을 추가한다(마이그레이션 0199).

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `provider` | text not null default `'toss'` | `toss`·`google_play` |
| `purchase_token` | text null | Google 결제 토큰. 고유 인덱스 |
| `provider_order_id` | text null | Google 주문번호(`GPA.…`). 환불 API·관리자 조회용 |
| `consumed_at` | timestamp null | Google 소비 처리 완료 시각 |

- 기존 행은 기본값으로 `toss`가 된다. `provider` 값 검사 제약을 둔다.
- Google 주문의 `order_id`는 서버가 만든 `gp_<uuid>`, `payment_key`는 비워 두고 `method`는
  `Google Play`.
- 유료 로트·원장·환불 요청 테이블은 변경하지 않는다. 원장 이벤트 키:
  - 지급: `google-play:grant:<order_id>`
  - 무효 회수: `google-play:void-hold:<order_id>`, `google-play:void:<order_id>`
- 무효 구매 조회 체크포인트는 `ops_settings`의 `google-play-voided-checkpoint.v1` 키에
  `{ "startTimeMillis": number }`로 저장한다.

## 6. 구성 요소

| 단위 | 책임 |
| --- | --- |
| `src/lib/appChannel.ts` | 앱 판별 인라인 스크립트와 `useAndroidAppChannel()` |
| `src/lib/googlePlayCoinProducts.ts` | 앱 상품표(상품 ID·코인·가격) |
| `src/lib/server/googlePlayConfig.ts` | 환경 변수 읽기·검증 |
| `src/lib/server/googlePlayAuth.ts` | 서비스 계정 JWT(RS256)를 `node:crypto`로 서명해 액세스 토큰 발급·캐시 |
| `src/lib/server/googlePlayPublisher.ts` | Android Publisher API v3: `purchases.products.get`·`consume`, `voidedpurchases.list`, `orders.refund`. 오류를 명확/불명확으로 분류 |
| `src/lib/server/googlePlayBilling.ts` | 구매 검증·지급, 소비 재시도, 무효 회수. 저장소와 API를 주입받는다 |
| `src/adventure/v2/GooglePlayCoinCheckout.tsx` | Digital Goods API·Payment Request, 미처리 구매 복구 |
| `src/adventure/v2/MuseunCoinPaymentHistory.tsx` | 결제 내역·환불 요청(토스 결제 화면에서 분리, 두 화면 공용) |
| `GET·POST /api/v2/museun-coin-payments/google-play` | 사용 가능 여부, 구매 검증·지급 |
| `POST /api/v2/cron/google-play-billing` | 소비 재시도와 무효 구매 회수. EC2 crontab에서 1시간마다 |

환불은 `museunCoinRefunds.ts`가 주문의 `provider`에 따라 토스 취소 또는 Google 환불을 고른다.

## 7. 결제 흐름

1. 앱 상점이 `getDigitalGoodsService("https://play.google.com/billing")`로 서비스를
   얻고 `getDetails(["coin_1000", …])`로 가격을 표시한다.
2. 이용자가 상품을 고르면 `PaymentRequest`(`supportedMethods:
   "https://play.google.com/billing"`, `data: { sku }`)를 띄운다.
3. 응답의 `purchaseToken`과 `sku`를 검증 API로 보낸다.
4. 서버 처리:
   1. 로그인·상점 접근·`GOOGLE_PLAY_BILLING_MODE`(`test`면 관리자·심사 계정)를 확인한다.
   2. `sku`가 앱 상품표에 있는지 확인한다.
   3. 같은 `purchase_token`의 주문이 이미 있으면 Google을 다시 부르지 않는다. 주인이 같으면
      그 주문을 돌려주고(소비만 재시도), 다르면 `purchase_token_owned_by_other`(409).
   4. `purchases.products.get`으로 확인한다. `purchaseState` 0만 지급, 2는 `pending` 응답,
      1은 `not_purchased`(409). `productId`가 다르면 `invalid_purchase`. `quantity`가 2
      이상이면 `unsupported_quantity`. 이미 소비된 토큰인데 주문이 없으면
      `purchase_already_consumed`. `live`에서 `purchaseType` 0(테스트 구매)은
      `test_purchase_not_allowed`(403).
   5. 한 트랜잭션에서 `paid` 주문·유료 로트·지급 원장을 기록한다. 고유 인덱스 충돌(동시
      요청)은 3번과 같게 처리한다.
   6. 트랜잭션 후 `consume`을 호출하고 성공하면 `consumed_at`을 기록한다. 실패해도 지급은
      유지하고 정기 작업이 재시도한다(소비가 확인 처리도 겸해 3일 자동 환불을 막는다).
5. 응답 후 `paymentResponse.complete("success" | "fail")`를 호출하고 잔액을 새로 고친다.
6. 복구: 앱 충전 창을 열 때 `listPurchases()`로 남은 구매를 받아 검증 API로 다시 보낸다.

### 7.1 오류 처리

| 상황 | 처리 |
| --- | --- |
| 사용자가 결제창 취소 | 서버 호출 없음 |
| 대기(2) | 지급하지 않고 `pending`. 다음 충전 창 진입 때 복구 경로로 재확인 |
| Google API 불명확 오류(네트워크·5xx·429) | 지급하지 않고 `purchase_check_failed`(503). `listPurchases` 복구로 다시 처리 |
| Google API 명확 거부(토큰 없음 등) | `invalid_purchase`(400) |
| 지급 후 소비 실패 | 지급 유지, 정기 작업 재시도. 지급 후 48시간이 지나도 미소비면 운영 알림 |

## 8. 환불

### 8.1 Google 측 환불·차지백

- 정기 작업이 `voidedpurchases.list`(체크포인트에서 1시간 겹쳐서, `type=0`)를 조회한다.
- 각 무효 토큰의 주문에 대해 한 트랜잭션에서:
  - 로트에 남은 코인(사용 가능 + 환불 보류)을 회수하는 음수 원장을 남긴다.
  - 진행 중이던 환불 요청은 완료로 닫는다.
  - 회수량이 지급량과 같으면 주문 `canceled`.
  - 부족하면 주문 `review_required`(`failure_code = google_play_voided`), 계정
    `review_required_at`·`review_reason`(`google_play_voided_after_spend`) 기록. 무료 코인은
    차감하지 않는다.
- 이미 처리한 주문은 주문 상태와 원장 이벤트 키로 멱등 처리한다. 체크포인트는 조회 전체가
  성공한 뒤 전진한다.

### 8.2 앱 화면의 환불 요청

- 기존 환불 요청 흐름을 그대로 쓴다.
- 미사용 Google 주문: 로트를 보류한 뒤 `orders.refund(revoke=true)`를 호출하고, 성공하면
  기존 완료 처리로 코인을 차감한다. 이후 무효 구매 목록에 같은 토큰이 나타나도 주문이
  이미 `canceled`라 건너뛴다.
- 일부 사용 Google 주문: 기존처럼 `review_required`. Google API는 금액 부분 환불을 지원하지
  않으므로 운영자가 Play Console에서 부분 환불을 실행한 뒤 관리자 화면에서 승인하면
  해당 코인만 차감한다(외부 API 호출 없음).

## 9. 관리자·운영

- `/admin/payments` 목록에 결제 수단(토스·Google Play)과 Google 주문번호를 표시하고 Google
  주문번호로도 찾는다.
- `docs/museun-coin-payment-operations.md`에 Google 결제 활성화·서비스 계정·무효 회수·
  소비 실패 대응 절차를 추가한다.
- `deploy/crontab.txt`에 정기 작업을 추가한다(배포 시 오너 승인 하에 EC2 crontab 반영).

## 10. Android 패키지와 Play Console

- `twa-manifest.json`: `features.playBilling.enabled=true`, `alphaDependencies.enabled=true`,
  `startUrl=/?app=android`, `appVersionCode`·`appVersionName` 4, `minSdkVersion` 23
  (`androidbrowserhelper:billing:1.2.0`의 요구 사항, Play Billing Library 8.3). Android 프로젝트에 결제
  의존성과 매니페스트 항목을 반영한 뒤 versionCode 4 AAB를 서명 빌드한다(키 비밀번호는
  오너가 비공개 입력).
- 이 AAB를 내부 테스트 트랙에 올려 결제 권한을 등록한 뒤 인앱 상품 4종을 만든다.
- 콘솔 설문 답안:
  - 데이터 보안: `금융 정보 · 구매 내역` 수집(선택, 앱 기능·계정 관리)
  - 콘텐츠 등급: 디지털 구매 있음, 무작위 아이템(꾸미기 상자) 구매 있음
  - 앱 액세스: 심사 계정 안내(`docs/google-play-review-access.md`)
  - 스토어 등록정보: 인앱 상품 있음
- 오너 작업: Google Cloud 서비스 계정 생성·키 발급, Play Console 사용자 권한(재무 데이터
  보기·주문 및 구독 관리) 부여, 라이선스 테스터 등록, 인앱 상품 4종 등록, SSM에 환경 변수 3개.

## 11. 출시 전 확인

- 약관·개인정보처리방침에 앱 가격, Google Play 결제·환불 경로를 반영하고 시행 공지 일정을 정한다.
- 확률형 꾸미기 상자 확률 표시가 앱 상점에서도 그대로 보이는지 확인한다.
- 내부 테스트 트랙에서 라이선스 테스터로 결제·복구·환불·무효 회수를 실기기 검증한 뒤
  `GOOGLE_PLAY_BILLING_MODE=live` 전환을 별도 승인받는다.

## 12. 테스트

회귀 테스트를 먼저 작성한다.

- 앱 판별 스크립트: referrer·질의·세션 표시 각각, 일반 브라우저에서는 표시 없음
- 설정 읽기: 모드 3종, 키 누락·형식 오류
- JWT 서명: 고정 키로 헤더·클레임 형식과 서명 검증, 토큰 캐시
- API 래퍼: 주소·메서드, 오류의 명확/불명확 분류
- 구매 검증(가짜 저장소·API): 정상 지급, 같은 토큰 재전송 멱등, 다른 사용자 토큰 거부,
  대기·취소 상태, 테스트 구매 거부(`live`), 소비 실패 후 재시도
- 무효 회수: 미사용 전액 회수, 일부 사용 시 검토 표시, 재실행 멱등, 체크포인트 전진
- 환불 분기: 토스 기존 테스트 유지, Google 미사용 환불·부분 사용 수동 승인
- 스키마: 새 컬럼·제약·마이그레이션 문
- 컴포넌트: 앱 접속에서 토스 결제 UI를 그리지 않음, Digital Goods API 없음 안내, 구매·복구
- 실결제는 자동 테스트하지 않는다. 내부 테스트 트랙 수동 검증 항목은 운영 문서에 둔다.
