# 2026-12-17 미배포 변경 통합(전투 프리셋 연결·순서 변경·아레나 룬 저장·사냥 화면 지도 조합·성소 연습 모드)

## 기록 상태

- 상태: `recorded`
- 사용자 지정 묶음: `release/pending-20261217` 브랜치. 병합 기록은 이 브랜치에 남기고 PR은 스쿼시 병합한다.
- 이 문서는 내부 변경 기록이며 공식 내용수정신고 접수 증빙은 아니다.
- 사용자 요청: 2026-12-17 운영자가 배포 대기 목록을 보고 보류한 것을 뺀 나머지를 한 묶음으로 배포하고, 완료되면
  점검 모드를 해제하라고 지시했다. 사냥 화면 지도 조합은 쌓인 조각의 영향을 안내한 뒤 포함하기로 했다.
- 제외: 흉조 마법 취약 12중첩(`feat/magic-vuln-cap-12`, 건의 #966, 12월 21일 이후 배포), 연타 타격별 방어력
  (`feat/multihit-per-hit-defense`, 임시 커밋), 홍보 전화번호 확인(`feat/referral-phone-identity`, 운영자 보류),
  PvE 난이도 설계 초안(`sim/hp-growth-tail`, 문서).

## 변경 내용

1. 전투 프리셋에 스킬 프리셋과 패턴 프리셋을 연결하고, 스킬 패턴 화면의 패턴 프리셋을 위쪽으로 이동
   (건의 #971, `feat/linked-combat-presets-971`, `2026-12-17-feedback-971-linked-combat-presets.md`,
   `2026-12-17-feedback-971-pattern-preset-top.md`).
2. 전투 프리셋 순서를 위아래로 변경(건의 #973, `feat/combat-preset-reorder-973`,
   `2026-12-17-feedback-973-combat-preset-reorder.md`). 코드는 1번 브랜치에 포함되어 함께 병합됐다.
3. 아레나 전투 세팅에 룬도 함께 저장하고 표시(건의 #970, `feat/arena-loadout-runes-970`,
   `2026-12-17-feedback-970-arena-loadout-runes.md`). 기존 세팅은 다시 저장해야 룬이 고정된다.
4. 사냥 화면에서 찢어진 지도 조각으로 희귀 지도 조합(건의 #972, `feat/hunt-map-combine-972`,
   `2026-12-17-feedback-972-hunt-map-combine.md`).
5. 태초의 성소 연습 모드(건의 #974, `feat/sanctuary-practice-974`,
   `2026-12-17-feedback-974-sanctuary-practice.md`).

6. 그림 변환 라이브러리 `sharp`가 쓰는 `semver`를 7.8.5에서 7.8.6으로 올림(GHSA-rfgr-cjwv-66j6, 2026-12-15 공개,
   아주 긴 버전 범위 문자열을 해석할 때 CPU를 오래 쓰는 문제). 플레이어에게 보이는 변화는 없다.

## 바뀌지 않는 것

- 전투 프리셋 칸 수와 적용 규칙, 룬 수치, 지도 조합 비용과 확률, 보유 한도, 성소 실전의 입장 횟수와 보상.

## 검증 및 운영 영향

- 병합 충돌은 없었다. 전체 vitest, 운영 빌드, 브라우저 E2E는 합친 상태로 CI에서 돌린다.
- DB 마이그레이션, 새 크론, 환경 변수, 새 그림은 없다. 의존성은 위 `semver` 패치 하나만 바뀐다.
- 저장 형식은 선택 필드만 늘었다(`combat-loadout-presets.v1`의 `links`, `arena-loadouts.v2`의 `skillSecrets`).
  이전 버전으로 되돌리면 이 필드를 무시한다.
- 배포 전 7일 접속자 211명이 가진 지도 조각은 지도 약 16,000장 분량이다. 조합이 편해져 보상이 한꺼번에 늘 수
  있어 배포 뒤 조합 요청 수를 본다.
