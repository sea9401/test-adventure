# 2026-12-19 미배포 변경 통합(건의 #975·#978~#985, 흉조 마법취약 12중첩, 변이자 세 갈래 18직업)

## 기록 상태

- 상태: `recorded`
- 사용자 지정 묶음: `release/pending-20261219` 브랜치. 병합 기록은 이 브랜치에 남기고 PR은 스쿼시 병합한다.
- 이 문서는 내부 변경 기록이며 공식 내용수정신고 접수 증빙은 아니다.
- 사용자 요청: 2026-12-19 운영자가 배포 대기 목록을 보고 승인된 건의 작업, 흉조 마법취약 12중첩, 변이자 새 직업을
  한 묶음으로 배포하고 완료되면 점검 모드를 해제하라고 지시했다. 기한이 있는 #980·#985도 함께 넣기로 했다.
- 제외: 연타 타격별 방어력(`feat/multihit-per-hit-defense`, 임시 커밋), 홍보 전화번호 확인(운영자 보류),
  PvE 난이도 설계 초안(`sim/hp-growth-tail`, 문서), 토벌 격차 측정 스크립트(`sim/raid-physical-gap`, 도구).

## 변경 내용

1. 2027년 1월 출석판의 보스 소환서 7장 → 45장(10·15·20), 찢어진 지도 조각 10개 → 30개. 출석판·토벌전·안내서에
   남은 "숙련의 증표" 표기를 같은 아이템 이름인 "숙련 증서"로 통일(건의 #980, `feat/attendance-scroll-fragment-980`).
   진행 중인 12월판은 그대로다.
2. 요리 직업 숙련도를 조리 경험치 대신 만든 요리 1개당 1로(건의 #985, `fix/cooking-mastery-per-dish-985`,
   `2026-12-19-feedback-985-cooking-mastery-per-dish.md`). 운영 데이터 정정은 그 문서에 적었다. 배포 직전
   (12-19 04:00 KST) 12-19 02:00 KST 백업과 비교해 요리 직업 숙련도가 다시 몰려 오른 계정은 없었다(한 계정 +1,708).
3. 스킬 목록 조건을 여러 개 함께 고르기(건의 #975, `feat/skill-filter-multi-975`). 즐겨찾기·장착 상태·종류 세
   묶음은 모두 만족해야 하고, 같은 묶음 안에서는 하나만 맞으면 보인다.
4. 낚시에서 나오지 않는 지도 조각 확률 문구를 물때 효과에서 지움(건의 #978, `fix/tide-fragment-label-978`).
   월광 물때는 크기 +2%만, 별빛 물때는 코인 +1로 바꿨다.
5. 협동 1~4T 장비 상자에서 장비 도감에 없고 갖고 있지도 않은 종류를 먼저 고름(건의 #979,
   `feat/coop-box-unregistered-first-979`, `2026-12-18-feedback-979-coop-box-unacquired-first.md`).
6. 스킬 프리셋·전투 프리셋의 스킬 개수에서 늘 함께 적용되는 생활 스킬을 뺌(건의 #981,
   `fix/skill-preset-count-981`). 표시만 바뀌고 저장·적용은 그대로다.
7. 혈전 반격 세트의 응징을 얻을 때와 쓸 때 전투 기록에 줄을 남김(건의 #982, `fix/battle-revenge-log-982`).
   전투 결과는 바뀌지 않는다.
8. 행상 교역로 등급에 묶인 교환 품목 다섯 가지(건의 #983, `feat/peddler-route-rank-items-983`,
   `2026-12-19-feedback-983-peddler-route-rank-items.md`).
9. 상단 바에 지금 프리셋 이름 표시(건의 #984, `feat/topbar-active-preset-984`). 1280px보다 좁은 화면은 상단 바
   아래 줄에 둔다. 표시용 조회 `GET /api/v2/me/active-preset`과 `me/state`의 `hasLoadoutPresets`가 늘었다.
10. 흉조 계열 마법취약 최대 10 → 12중첩, 11·12중첩은 마법 피해에만(건의 #966, `feat/magic-vuln-cap-12`,
    `2026-12-15-magic-vuln-twelve-stacks.md`). 12-21 토벌 주가 바뀌기 전에 나가지만 운영자가 이번 묶음에 넣기로 했다.
11. 변이자 새 세 갈래 알라우네·충인·공생자 1~6차 18직업과 스킬 39종(`feat/mutant-three-lines`,
    `docs/superpowers/specs/2026-12-18-mutant-three-lines-design.md`). 7차는 없다.

## 바뀌지 않는 것

- 출석판 12월판, 행상 기존 품목과 한도, 협동 5T·6T 상자, 고유 장비 드롭, 농사 직업 숙련도.
- 기존 변이자 수인·골렘 갈래와 다른 직업의 수치.
- 흉조 중첩당 증가량, 부여 확률, 출혈·중독·주문 중첩 상한.

## 병합

- 충돌은 `V2LoadoutPresetsPanel.tsx`의 import 한 곳(#981 `combatSkillCount`와 #984 `notifyLoadoutChanged`)뿐이었고
  둘 다 남겼다.
- `feat/magic-vuln-cap-12`는 2026-12-15 main(8f6f21b2c) 기준이라 이후 main과 변이자 브랜치의 전투 엔진 파일
  (`combatShared.ts`, `engine.playerSkills.ts`, `engine.pvpSkills.ts`)과 함께 합쳤다. 글자 충돌은 없었다.

## 검증 및 운영 영향

- DB 마이그레이션, 새 크론, 환경 변수, 의존성 변경, 새 그림은 없다.
- 저장 형식은 그대로다. 행상 길드 명성 품목은 길드 활동 기록 종류 `peddler_fame_purchase`를 새로 쓴다(text 열).
- 합친 상태에서 tsc, 바뀐 파일 eslint, 그림 참조 검사, 전체 vitest를 로컬에서 돌리고, 운영 빌드와 브라우저 E2E는
  CI에서 돌린다.
