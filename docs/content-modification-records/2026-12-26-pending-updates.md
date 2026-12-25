# 2026-12-26 미배포 변경 통합(건의 #1012~#1018, 사냥 전투 계산 스레드 분리)

## 기록 상태

- 상태: `recorded`
- 사용자 지정 묶음: `release/pending-20261226` 브랜치. 병합 기록은 이 브랜치에 남기고 PR은 스쿼시 병합한다.
- 이 문서는 내부 변경 기록이며 공식 내용수정신고 접수 증빙은 아니다.
- 사용자 요청: 2026-12-26 운영자가 미배포 작업 목록(브랜치 여덟 개)을 보고 모두 배포하고 완료되면 점검 모드를
  해제하라고 지시했다.
- 제외: 홍보 이벤트 전화번호 확인, PvP 연타 타당 방어력, PvE 난이도 설계 초안, 측정용 `sim/*` 브랜치.

## 변경 내용

1. 건의 #1012(`feat/feedback-1012-enhance-sort-skill-order`): 장비 목록에 강화순 정렬, 스킬 세팅에 차수 높은순
   정렬, 스킬 습득 화면에 맨 위로 버튼. 직접 정한 스킬 순서는 바꾸지 않는다.
2. 건의 #1013(`feat/feedback-1013-arena-combat-body`): 아레나에서 마지막 Lv.100 전투 직업 상태로 싸운다.
   세부는 `2026-12-26-feedback-1013-arena-combat-body.md`.
3. 건의 #1014(`feat/peddler-rank-rewards-1014`): 행상 등급마다 증표 3%, 주간 한도 상향.
   세부는 `2026-12-26-feedback-1014-peddler-rank-rewards.md`.
4. 건의 #1015(`fix/feedback-1015-hide-zero-stat-term`): 스킬 피해 공식의 "힘×0" 항을 표시하지 않는다. 계산은 그대로다.
5. 건의 #1016(`fix/feedback-1016-ranch-master-xp`): 목장 수거 경험치를 명장 경험치에 연결.
   세부는 `2026-12-26-feedback-1016-ranch-master-xp.md`.
6. 건의 #1017(`feat/feedback-1017-spirit-accuracy`): 근원공명에 정신 500 초과분만큼 적중도 증가.
   세부는 `2026-12-26-primordial-resonance-spirit-accuracy.md`.
7. 건의 #1018(`fix/feedback-1018-bingo-login-label`): 빙고의 "출석" 칸 이름을 "접속"으로 변경. 집계는 그대로다.
8. 사냥 전투 계산을 별도 스레드로 분리(`perf/battle-worker-thread`). 전투 규칙과 결과는 그대로다. 스레드가 죽으면
   요청 스레드에서 계산한다. 서비스 메모리 한도를 1200/1536MB에서 1536/1920MB로 올린다.

## 검증 및 운영 영향

- DB 마이그레이션, 새 크론, 의존성, 새 그림은 없다. 선택 환경 변수 `HUNT_BATTLE_WORKER=off`는 문제가 생겼을 때만 넣는다.
- 여덟 브랜치 모두 origin/main ad9f9f4b5 기준이며 병합 충돌은 없었다.
- 합친 상태에서 tsc, lint, 전체 vitest를 로컬에서 돌리고, 운영 빌드와 브라우저 E2E는 CI에서 돌린다.
- 배포 뒤 볼 것: `[hunt-battle-worker]` 오류 기록, `eventLoopDelayMs`, 서비스 메모리, 아레나 방어자 Lv.1 비율.
