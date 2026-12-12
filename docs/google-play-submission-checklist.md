# Google Play 등록 체크리스트

기준일: 2026-12-13

이 문서는 무슨무슨게임 Android TWA를 Play Console에 제출할 때 코드 상태와 콘솔 입력을 일치시키기 위한 운영 체크리스트다. 계정 비밀번호, 심사 계정 비밀번호, 키스토어 정보는 이 문서나 Git에 기록하지 않는다.

## 0. 2026-12-13 현재 상태

- 개발자 계정: 조직 계정 전환과 D-U-N-S 발급 완료(오너 확인). 조직 계정에는 비공개 테스트
  12명·14일 요건이 없다.
- 결제: 웹은 토스, 앱은 Google Play 결제로 정액 상품 4종만 판다(오너 결정 2026-12-13).
  구현은 `feat/google-play-billing`, 설계는
  `docs/superpowers/specs/2026-10-20-google-play-billing-design.md`.
- Google의 결제 선택 프로그램(자체 결제 병행·웹 결제 링크)은 한국 적용이 2026-12-31까지로
  예고되어 있다. 한국 수수료율이 나오면 앱 가격(웹 +10%)을 다시 검토한다.

오너가 할 일(순서대로):

1. versionCode 4 AAB 서명 빌드 후 내부 테스트 트랙 업로드(`android/README.md`)
2. 서비스 계정·API 권한, 인앱 상품 4종, 라이선스 테스터 등록
   (`docs/museun-coin-payment-operations.md`의 "Android 앱의 Google Play 결제")
3. SSM에 `GOOGLE_PLAY_*` 환경 변수 3개 등록, `test` 모드로 배포해 실기기 확인
4. 약관·개인정보처리방침 개정안 확정과 시행 공지(아래 7절)
5. 콘솔 설문(앱 액세스·데이터 보안·콘텐츠 등급)과 스토어 등록정보 입력, 스크린샷 교체
6. `live` 전환 승인 후 프로덕션 심사 제출

## 1. 앱 안에서 준비할 항목

- [x] 게시글·댓글·채팅·쪽지·공개 프로필·길드 정보·사용자 채팅방에서 콘텐츠 신고와 사용자 신고를 구분해 접수
- [x] 사용자 차단 및 차단 해제, 차단한 작성자의 게시글·댓글·채팅 숨김
- [x] 차단 관계 사이의 새 쪽지와 채팅방 초대 차단
- [x] 신고 당시 원문·이미지 식별자와 문맥 보존, 중복·과다 신고 제한
- [x] 관리자 신고함, 원본 콘텐츠 삭제, 대상 사용자 제재 화면 연결, 관리자 감사 기록
- [x] 신규 신고 접수 시 개인정보를 제외한 운영 웹훅 알림과 내부 알림 이력 기록
- [x] 최초 캐릭터명부터 프로필 이미지·길드·게시판·채팅 UGC 작성 전 커뮤니티 정책 명시 동의 및 정책 버전·동의 시각 저장
- [x] 앱 안의 회원 탈퇴 기능
- [x] 외부 계정 삭제 안내 URL 운영 반영: `https://msmsge.com/account-deletion` (2026-08-08 운영 HTTP 200 확인)
- [x] 이용약관·운영정책·개인정보처리방침에 신고, 차단, UGC 동의, 신고 기록 보유 기간 반영
- [ ] 실제 기기에서 신고 → 관리자 처리 → 차단 해제 전체 흐름 점검
- [x] 앱으로 연 탭에서 토스 결제·금액 직접 입력·웹 가격·웹 상품 링크를 가림
- [x] 앱 충전 창의 Google Play 결제, 서버 구매 검증, 소비 재시도, 무효 구매 회수
- [ ] 내부 테스트 트랙에서 라이선스 테스터로 결제·복구·환불·무효 회수 확인

관련 Google 정책: [사용자 제작 콘텐츠](https://support.google.com/googleplay/android-developer/answer/12923286), [계정 삭제 요구사항](https://support.google.com/googleplay/android-developer/answer/13327111)

## 2. 앱 액세스와 심사 계정

- [ ] Play Console의 ‘앱 액세스’에서 로그인이 필요하다고 표시
- [ ] 만료되지 않는 심사 전용 계정과 로그인 절차 입력
- [ ] 심사 계정에 실제 심사에 필요한 게임 상태·권한이 있는지 확인
- [ ] OTP, 지역 제한, 한 기기 세션 제한 등 심사를 막을 조건과 해결 절차 기재
- [ ] 심사 계정 자격 증명은 Play Console에만 입력하고 저장소에는 남기지 않기

관련 안내: [앱 액세스 준비](https://support.google.com/googleplay/android-developer/answer/15748846)

## 3. 데이터 보안 양식

실제 코드와 인프라 설정을 기준으로 답한다. 아래 항목은 최소 검토 대상이며, SDK나 운영 구성이 바뀌면 다시 조사한다.

- [ ] 계정 식별자: OAuth 회원 식별자, 이메일, 게임 닉네임
- [ ] 사용자 콘텐츠: 게시글, 댓글, 채팅, 쪽지, 프로필·길드·문의 이미지
- [ ] 앱 활동: 게임 진행, 전투, 거래, 길드, 신고·차단과 운영 기록
- [ ] 기기 또는 기타 식별자: 활성 세션·푸시 구독 식별값
- [ ] 진단·보안 정보: IP, 요청·오류·이상행동 기록
- [ ] 모든 전송 구간 암호화 여부 확인
- [ ] 계정 삭제 요청 경로와 데이터 삭제 정책 표시
- [ ] 광고·분석 SDK가 실제로 없는지 AAB 기준 재확인
- [ ] 개인정보처리방침 URL을 `https://msmsge.com/privacy`로 입력

관련 안내: [데이터 보안 양식](https://support.google.com/googleplay/android-developer/answer/10787469)

## 4. 콘텐츠 및 대상층

- [ ] 콘텐츠 등급 설문을 게임의 실제 채팅·UGC, 판타지 전투, 사용자 상호작용 기준으로 답변
- [ ] 대상 연령과 아동 대상 여부를 실제 운영 방침과 일치시킴
- [ ] 광고 포함 여부를 실제 빌드와 일치시킴
- [ ] 뉴스·건강·금융·정부·도박 등 해당되는 선언이 없는지 검토

관련 안내: [콘텐츠 등급](https://support.google.com/googleplay/android-developer/answer/9859655)

## 5. 스토어 등록정보와 Android 패키지

- [ ] 앱 이름, 짧은 설명, 전체 설명 최종 교정
- [x] 앱 아이콘 512×512 준비: `android/store_icon.png`
- [x] 그래픽 이미지 1024×500 준비: `android/store-assets/feature-graphic.png`
- [ ] 휴대전화 스크린샷 준비: `android/store-assets/phone/`의 6장은 2026-10-20 화면이라
  2026-11-28 디자인 개편(하단 메뉴 바·홈) 뒤 모습으로 다시 찍어야 한다
- [ ] 스크린샷이 현재 UI와 일치하고 로그인 정보·개인정보를 포함하지 않는지 확인
- [ ] 지원 이메일과 웹사이트 입력
- [ ] AAB의 패키지명, versionCode, versionName 확인(versionCode 4, minSdk 23)
- [x] `compileSdk`/`targetSdk` 36 설정
- [x] Google Play 결제 구성 요소(`com.android.vending.BILLING` 권한, 결제 액티비티·서비스)
  포함. 디버그 빌드로 확인(2026-12-13)
- [ ] Play Console 인앱 상품 4종 등록·활성화
- [x] Play App Signing 인증서 지문을 Digital Asset Links와 TWA 설정에 반영
- [x] `https://msmsge.com/.well-known/assetlinks.json`의 현재 지문을 Play App Signing SHA-256과 대조 (2026-08-04 `Play-signed Android app` 등록 이력 및 운영 응답 일치)
- [x] `android/twa-manifest.json`의 `fingerprints`를 확인된 Play App Signing 지문으로 갱신
- [ ] 내부 테스트 트랙에서 설치, 로그인, 뒤로 가기, 딥링크, 푸시, 파일 업로드 점검

관련 안내: [스토어 등록정보 그래픽 자산](https://support.google.com/googleplay/android-developer/answer/9866151)

## 6. 테스트와 출시 전 최종 확인

- [x] 비공개 테스트 12명·14일 요건: 조직 계정이라 해당 없음
- [ ] 사전 출시 보고서의 충돌, ANR, 접근성, 보안 경고 검토
- [ ] 프로덕션 제출 직전 개인정보처리방침, Data safety, 실제 AAB 동작을 다시 대조
- [ ] 릴리스 노트 작성
- [ ] 제출 후 정책 메일을 받을 연락처 확인

관련 안내: [개인 개발자 계정 테스트 요구사항](https://support.google.com/googleplay/android-developer/answer/14151465)

## 7. 약관·개인정보처리방침 개정 초안

앱 결제를 `live`로 켜기 전에 반영하고 시행일을 공지한다. 문구는 오너 검토 후 확정한다.
이 브랜치는 약관·개인정보처리방침 화면을 바꾸지 않았다.

이용약관(유료 무슨 코인 조항에 추가):

> Android 앱에서 구매하는 유료 무슨 코인은 Google Play 결제로 결제하며, 결제가 확인된 뒤
> 계정에 지급됩니다. 앱에서 판매하는 상품의 종류와 가격은 웹과 다를 수 있으며, 구매 전
> 앱 결제 화면에 표시된 가격이 적용됩니다.
>
> Google Play 결제로 구매한 유료 코인의 환불은 게임 안 결제 내역의 환불 요청 또는 Google
> Play의 환불 절차로 진행합니다. Google Play에서 결제가 환불·취소되면 해당 결제로 지급된
> 유료 코인 중 남은 수량을 회수하며, 이미 사용한 수량이 있으면 이용 내역을 확인한 뒤
> 개별 안내합니다.

개인정보처리방침:

- 수집 항목(유료 결제): Google Play 주문번호, 구매 토큰, 상품·금액·코인 수량, 승인·환불
  상태와 시각. 카드번호 등 결제 수단 정보는 Google이 처리하며 운영자는 받지 않는다.
- 처리 위탁·제3자: Google LLC(Google Play 결제의 승인·환불, 구매 확인).
