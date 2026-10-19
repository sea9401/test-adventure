# Android 앱 Google Play 결제(무슨 코인) 설계

- 작성일: 2026-10-20
- 상태: 대화 설계 승인 완료, 명세 검토 대기
- 대상: Android TWA 앱 `com.msmsge.game`
- 관련 문서: `docs/superpowers/specs/2026-09-04-web-card-payment-design.md`,
  `docs/museun-coin-payment-operations.md`, `docs/google-play-submission-checklist.md`

## 1. 배경

Android 앱은 `https://msmsge.com`을 띄우는 TWA라서 웹의 무슨 코인 상점과 토스 결제창이
앱 안에도 그대로 나타난다. Google Play 결제 정책상 Play로 배포한 앱이 디지털 재화를
판매하려면 Google Play 결제를 사용해야 하며, 앱 안에서 다른 결제 수단으로 연결하거나
유도하면 안 된다.

토스 가맹 심사는 1~2개월이 더 걸릴 수 있으므로, 앱에서는 Google Play 결제로 먼저 코인
충전을 열고 웹 상점은 토스 심사 완료 전까지 지금처럼 비공개(404)로 둔다.

## 2. 확정 사항

| 항목 | 결정 |
| --- | --- |
| 개발자 계정 | 조직 계정. 비공개 테스트 12명·14일 요건 없음 |
| 앱 결제 수단 | Google Play 결제만 사용. 앱 안에서 토스 결제는 노출·호출하지 않음 |
| 출시 순서 | 결제 권한을 넣은 AAB와 콘솔 설문을 먼저 심사에 올리고, 결제 검증 후 웹 배포로 앱 상점 공개 |
| 지갑 | 웹·앱 코인은 같은 계정·같은 유료 코인 원장. 유료 로트 FIFO 소비 규칙 유지 |
| 앱 가격 | 웹보다 10% 높음 |
| Google 측 환불 | 남은 유료 코인 회수, 이미 쓴 부족분은 계정 검토 표시 후 운영자 판단 |

앱 상품표:

| Play 상품 ID | 지급 코인 | 앱 가격 | 웹 가격(참고) |
| --- | ---: | ---: | ---: |
| `coin_1000` | 1,000 | 11,000원 | 10,000원 |
| `coin_2000` | 2,000 | 22,000원 | 20,000원 |
| `coin_3000` | 3,000 | 33,000원 | 30,000원 |
| `coin_5000` | 5,000 | 55,000원 | 50,000원 |

Play Console 인앱 상품은 위 ID·가격(한국 원화, 부가세 포함)의 소비성 상품으로 만든다.
서버는 앱 가격표를 상수로 보관해 주문 스냅샷의 `amount_krw`에 기록하고, 코인당 환불
환산이 정수(11원)로 떨어지는 현재 구조를 유지한다.

## 3. 제외 범위

- 한국 대체결제 프로그램(토스를 앱 안 선택지로 제공)
- 구독, 정기결제, 비소비성 상품
- 실시간 개발자 알림(RTDN)·Pub/Sub. 무효 구매는 하루 한 번 조회로 처리한다
- 웹 상점 공개와 토스 `live` 전환(별도 승인)
- 앱 안에서 웹 가격·웹 상품 페이지·외부 결제 안내 노출

## 4. 앱 접속 판별과 공개 게이트

### 4.1 앱 판별

- `android/twa-manifest.json`의 `startUrl`을 `/?app=android`로 바꾼다.
- Proxy가 `app=android` 질의를 보면 `msmsge_app=android` 쿠키(1년, `SameSite=Lax`,
  `Secure`, JS 읽기 가능)를 설정하고 질의를 제거한 주소로 리다이렉트한다.
- 클라이언트는 쿠키가 있고 `window.getDigitalGoodsService`가 있으면 앱 결제 채널로 본다.
  쿠키만 있고 Digital Goods API가 없으면 결제 버튼 대신 앱·Chrome 업데이트 안내를 보인다.
  어떤 경우에도 앱 쿠키가 있으면 토스 결제 UI를 그리지 않는다.
- 일반 브라우저에서 쿠키를 지우거나 붙여도 얻는 이점이 없도록 서버 검증은 쿠키를 신뢰
  근거로 쓰지 않는다. 쿠키는 노출 분기와 토스 주문 거부에만 쓴다.

### 4.2 설정

| 변수 | 값 | 의미 |
| --- | --- | --- |
| `GOOGLE_PLAY_BILLING_MODE` | `disabled`(기본)·`test`·`live` | 앱 결제 활성화 단계 |
| `GOOGLE_PLAY_PACKAGE_NAME` | `com.msmsge.game` | 검증 대상 패키지 |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | 서비스 계정 키 JSON | Android Publisher API 인증(SSM에만 저장) |

### 4.3 상점 공개 규칙

- 웹 접속: 기존 규칙 그대로(`NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN`, 관리자, 심사 계정).
- 앱 접속(쿠키):
  - `disabled`: 웹 규칙과 동일. 상점이 보이더라도 충전 버튼은 숨기고 코인 사용만 가능.
  - `test`: 관리자·심사 계정에만 상점과 Google 결제 노출.
  - `live`: 로그인한 모든 이용자에게 상점과 Google 결제 노출.
- Proxy의 상점 404 게이트(`canPassMuseunCoinShopProxy`)와 서버 접근 판단
  (`canAccessMuseunCoinShop`)에 같은 규칙을 넣는다. 판단 함수는 순수 함수로 두고 테스트한다.
- 토스 주문 생성 API(`/api/v2/museun-coin-payments/orders`)는 앱 쿠키가 있으면
  `app_channel_requires_play_billing`(409)으로 거부한다.

### 4.4 앱 안 문구

- 앱 상점에는 Google에서 받아 온 가격(`getDetails`)을 표시하고 웹 가격을 함께 보이지 않는다.
- 사이트 하단·설정의 상품 안내(`/products/museun-coin`) 링크는 앱 접속에서 숨긴다.
- 결제 내역과 환불 요청 화면은 앱에서도 쓰되 토스 전용 문구(결제수단 취소 등)는
  주문의 결제 제공자에 맞게 바꾼다.

## 5. 데이터

`museun_coin_payment_orders`에 컬럼을 추가한다(새 마이그레이션).

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `provider` | text not null default `'toss'` | `toss`·`google_play` |
| `purchase_token` | text null | Google 결제 토큰. 고유 인덱스 |
| `provider_order_id` | text null | Google 주문번호(`GPA.…`). 관리자 조회·대조용 |
| `consumed_at` | timestamp null | Google 소비 처리 완료 시각 |

- 기존 행은 기본값으로 `toss`가 된다. `provider` 값 검사 제약을 둔다.
- Google 주문의 `order_id`는 서버가 만든 `gp_<uuid>`이고 `payment_key`는 비워 둔다.
- 유료 로트·원장·환불 요청 테이블은 변경하지 않는다. 원장 이벤트 키:
  - 지급: `google-play:grant:<order_id>`
  - 무효 회수: `google-play:void:<order_id>`
- 무효 구매 조회 체크포인트는 기존 `ops_settings`의 `google_play_voided_checkpoint` 키에
  `{ "startTimeMillis": number }`로 저장한다. 새 테이블은 만들지 않는다.

## 6. 구성 요소

| 단위 | 책임 |
| --- | --- |
| `src/lib/server/googlePlayAuth.ts` | 서비스 계정 JWT(RS256)를 `node:crypto`로 서명해 OAuth 액세스 토큰 발급·캐시 |
| `src/lib/server/googlePlayPublisher.ts` | Android Publisher API v3 래퍼: `purchases.products.get`·`consume`, `voidedpurchases.list`, `orders.refund`. 오류를 명확/불명확으로 분류 |
| `src/lib/server/googlePlayBilling.ts` | 구매 검증·지급, 소비 재시도, 무효 회수 운영 로직. 저장소와 API 클라이언트를 주입받는 `create…Operations` 패턴(기존 `museunCoinPayments.ts`와 동일) |
| `src/lib/museunCoinChannel.ts` | 앱 쿠키 이름·판별과 공개 규칙 순수 함수 |
| `src/adventure/v2/GooglePlayCoinCheckout.tsx` | Digital Goods API·Payment Request 호출, 미처리 구매 복구 |
| API `POST /api/v2/museun-coin-payments/google-play/verify` | 로그인 사용자 기준 구매 검증·지급 |
| API `POST /api/v2/cron/google-play-billing` | 소비 재시도와 무효 구매 회수를 한 번에 수행. EC2 crontab에서 1시간마다 실행 |

결제 제공자별 환불 실행은 `museunCoinRefunds.ts`의 `toss` 의존성을 제공자 인터페이스로
바꿔 토스·Google 구현을 주입한다.

## 7. 결제 흐름

1. 앱 상점이 `getDigitalGoodsService("https://play.google.com/billing")`로 서비스를
   얻고 `getDetails(["coin_1000", …])`로 가격을 표시한다.
2. 이용자가 상품을 고르면 `PaymentRequest`(`supportedMethods:
   "https://play.google.com/billing"`, `data: { sku }`)를 띄운다.
3. 응답의 `purchaseToken`과 `sku`를 verify API로 보낸다.
4. 서버 처리:
   1. 요청 사용자의 상점 접근 권한과 `GOOGLE_PLAY_BILLING_MODE`를 확인한다.
   2. `sku`가 앱 상품표에 있는지 확인한다.
   3. `purchases.products.get`으로 `purchaseState=0`(구매 완료), `productId` 일치,
      `consumptionState`를 확인한다. `test` 모드가 아닐 때 `purchaseType=0`(테스트 구매)
      이면 거부한다.
   4. 한 트랜잭션에서 `purchase_token`으로 기존 주문을 찾고, 없으면 `paid` 주문·유료 로트·
      지급 원장을 기록한다. 같은 토큰을 다른 사용자가 보내면 `purchase_token_owned_by_other`
      (409)로 거부하고 지급하지 않는다.
   5. 트랜잭션 후 `consume`를 호출하고 성공 시 `consumed_at`을 기록한다. 실패해도 지급은
      유지하고 정기 작업이 재시도한다(소비 시 확인 처리도 함께 되어 3일 자동 환불을 막음).
5. 서버 응답 후 `paymentResponse.complete("success" | "fail")`를 호출하고 잔액을 새로 고친다.
6. 복구: 앱 상점을 열 때 `listPurchases()`로 남은 구매를 받아 verify API로 다시 보낸다.
   이미 지급된 토큰은 기존 주문을 그대로 돌려주고 소비만 재시도한다.

### 7.1 오류 처리

| 상황 | 처리 |
| --- | --- |
| 사용자가 결제창 취소 | 서버 호출 없음, 안내만 표시 |
| `purchaseState` 대기(1)·취소(2) | 지급하지 않고 `pending`/`not_purchased` 응답. 대기 구매는 다음 상점 진입 시 복구 경로로 재확인 |
| Google API 불명확 오류(네트워크·5xx) | 지급하지 않고 재시도 가능 오류 응답. 결제는 `listPurchases` 복구로 다시 처리 |
| Google API 명확 거부(토큰 없음 등) | `invalid_purchase`(400) |
| 지급 후 소비 실패 | 지급 유지, `consumed_at` 비움, 정기 작업 재시도. 지급 후 48시간이 지나도 미소비면 `opsAlert`로 운영 알림 |

## 8. 환불

### 8.1 Google 측 환불·차지백

- 정기 작업(1시간 간격)이 `voidedpurchases.list`(마지막 체크포인트 이후, `type=0` 인앱 상품)를 조회한다.
- 각 무효 토큰의 주문에 대해 한 트랜잭션에서:
  - 로트의 `available_coins`만큼 유료 코인을 회수하는 음수 원장을 남긴다.
  - 회수량이 지급량과 같으면 주문 `canceled`.
  - 부족하면 주문 `review_required`, 계정 `review_required_at`·`review_reason`
    (`google_play_voided_after_spend`) 기록. 무료 코인은 차감하지 않는다.
- 이미 처리한 토큰은 원장 이벤트 키로 멱등 처리한다. 체크포인트는 처리 성공 후 전진한다.

### 8.2 앱 화면의 환불 요청

- 기존 환불 요청 흐름을 그대로 쓴다.
- 미사용 Google 주문: 로트를 보류한 뒤 `orders.refund(revoke=true)`를 호출하고, 성공하면
  기존 완료 처리로 코인을 차감한다. 이후 무효 구매 목록에 같은 토큰이 나타나도 멱등 처리된다.
- 일부 사용 Google 주문: 기존처럼 `review_required`. Google API는 부분 환불을 지원하지
  않으므로 운영자가 Play Console에서 부분 환불을 실행한 뒤 관리자 화면에서 `Play Console
  환불 완료`로 승인하면 해당 코인만 차감한다(외부 API 호출 없음).

## 9. 관리자·운영

- `/admin/payments` 목록과 상세에 제공자, Google 주문번호, 소비 여부를 표시하고 주문번호
  외에 Google 주문번호로도 조회한다.
- `docs/museun-coin-payment-operations.md`에 Google 결제 활성화·서비스 계정·무효 회수·
  소비 실패 대응 절차를 추가한다.
- `deploy/crontab.txt`에 정기 작업을 추가한다(배포 시 오너 승인 하에 EC2 crontab 반영).

## 10. Android 패키지와 Play Console

- `twa-manifest.json`: `features.playBilling.enabled=true`, `alphaDependencies.enabled=true`,
  `startUrl=/?app=android`, `appVersionCode`·`appVersionName` 4. Bubblewrap 갱신 후
  versionCode 4 AAB를 서명 빌드한다(키 비밀번호는 오너가 비공개 입력).
- 이 AAB를 내부 테스트 트랙에 올려 결제 권한을 등록한 뒤 인앱 상품 4종을 만든다.
- 콘솔 설문 답안 갱신:
  - 데이터 보안: `금융 정보 · 구매 내역` 수집(필수 아님, 앱 기능·계정 관리)
  - 콘텐츠 등급: 디지털 구매 있음, 무작위 아이템(꾸미기 상자) 구매 있음
  - 앱 액세스: 심사 계정 안내(`docs/google-play-review-access.md`)
  - 스토어 등록정보: 인앱 상품 있음, "유료 상품 없음" 문구 삭제
- 오너 작업: Google Cloud 서비스 계정 생성·키 발급, Play Console 사용자 권한(재무 데이터
  보기·주문 및 구독 관리) 부여, 수수료 15% 프로그램 가입, 라이선스 테스터 등록.

## 11. 출시 전 확인

- 약관·운영정책에 앱 가격, Google Play 결제·환불 경로를 반영하고 시행 공지 일정을 정한다.
- 확률형 꾸미기 상자 확률 표시가 앱 상점에서도 그대로 보이는지 확인한다.
- 웹 등급분류(12세이용가) 내용정보 변경 절차 필요 여부를 확인한다(앱은 IARC 설문으로 등급).
- 내부 테스트 트랙에서 라이선스 테스터로 결제·복구·환불·무효 회수를 실기기 검증한 뒤
  `GOOGLE_PLAY_BILLING_MODE=live` 전환을 별도 승인받는다.

## 12. 테스트

회귀 테스트를 먼저 작성한다.

- 공개 규칙 순수 함수: 모드 3종 × 웹/앱 × 관리자/심사/일반 계정
- Proxy: 앱 질의 → 쿠키 설정·리다이렉트, 앱 쿠키 + 토스 주문 거부
- JWT 서명: 고정 키로 헤더·클레임 형식 검증
- 구매 검증 운영 로직(가짜 저장소·API): 정상 지급, 동일 토큰 재전송 멱등, 다른 사용자
  토큰 거부, 대기·취소 상태, 테스트 구매 거부(`live`), 소비 실패 후 재시도
- 무효 회수: 미사용 전액 회수, 일부 사용 시 검토 표시, 재실행 멱등, 체크포인트 전진
- 환불 제공자 분기: 토스 기존 테스트 유지, Google 미사용 환불·부분 사용 수동 승인
- 통합 테스트(테스트 DB): 마이그레이션 후 기존 토스 주문 `provider='toss'`, 고유 제약
- 컴포넌트: 앱 채널에서 토스 결제 UI 미렌더, Digital Goods API 없음 안내
- 실결제는 자동 테스트하지 않는다. 내부 테스트 트랙 수동 검증 항목은 운영 문서에 둔다.
