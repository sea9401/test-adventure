# 프로필 모험 이력

## 배경

2026-12-10 게시판에서 청하가 "오픈 멤버가 몇 명 남았나", "유저 게임 시작 날짜"를 물었다. 오너 제안: 유저 프로필에
캐릭터의 굵직한 이력을 보여 주자.

지금 남아 있는 기록(운영 DB와 main 24f69b379 확인):

- 가입 시각은 `users.created_at`에 있다. 캐릭터 생성 시각은 따로 저장하지 않는다. 최근 30일 기록으로는 388명 중
  382명이 가입하고 10분 안에 캐릭터를 만들었다.
- 캐릭터 생성은 `/api/profile/setup`이 전체 소식(`server_feed`)에 `newcomer`로 남기지만 전체 소식은 30일만 보관한다.
- 칭호는 `adventure-log.v2`의 `titles[id].obtainedAt`(ms)에 획득 시각이 있다. 운영 값을 보면 같은 분에 몰린 값이
  없어 일괄 채워 넣은 흔적이 없다.
- 트로피는 `codex_trophy_history.tier_achieved_at`에 등급별 달성 시각이 있다.
- 아레나 챔피언십 순위는 `pvp_tournaments.bracket.rewards[].placement`와 `completed_at`에 남는다. 30일 뒤에도 대진과
  순위 요약은 지우지 않는다.
- 전직 이력은 `proficiency.v2.jobHistory`(문자열 배열)에 순서만 있고 날짜가 없다. 업적 수령도 id 배열뿐이다.
- 숙련의 탑은 `mastery-tower` 저장의 `lifetimeBestFloor`만 있고 날짜가 없다.
- 2026-06-27~07-30은 베타였다. 07-31 재오픈 초기화가 카카오 계정은 남기고 캐릭터를 지웠다. 베타 계정이 오픈 뒤
  캐릭터를 다시 만든 시각은 어디에도 없다.

시안: https://claude.ai/artifact/HbQnb5sW79zbLvVBuiraos

## 오너 결정(2026-12-10)

- 날짜가 없는 지난 이력은 오늘부터 날짜를 기록하고, 지난 것은 날짜 없이 보여 준다(백업으로 날짜를 되살리지 않는다).
- 캐릭터 생성 날짜는 기록한다.
- 베타 계정의 시작일은 베타 참여일(가입일)로 보여 준다.
- 넣는 사건: 7차 전직(1~6차는 넣지 않음), 큰 기록 돌파, 대회 입상, 한정 칭호·트로피.
- 기록 방식: 보여 줄 때 기존 기록에서 모으고, 어디에도 남지 않는 것만 새 표에 적는다.
- 화면: 시안의 "가" 안. 기본 정보 카드 바로 아래 따로 카드.

## 목표

- 내 프로필과 다른 모험가 프로필에 같은 "모험 이력" 카드가 보인다.
- 카드 머리 줄에 시작일과 며칠째인지가 보인다. 베타 계정은 "베타 참여"로 적는다.
- 이력은 최근 것부터 5개를 보이고, 나머지는 "모두 보기"로 펼친다.
- 날짜가 없는 지난 이력은 펼친 목록 맨 아래 "날짜 기록 전" 한 줄로 묶는다.

## 하지 않는 것

- 1~6차 전직, 토벌전 순위, 주간 고탑 순위 칭호, 6차 업적 칭호.
- 백업이나 다른 기록으로 지난 날짜를 추정해 채우기.
- 이력 숨기기·공개 범위 설정, 이력 항목 고르기.
- 이력이 생길 때 알림이나 전체 소식 추가.
- 업적 칭호의 날짜를 "달성 시각"으로 바로잡기(수령 시각을 그대로 쓴다).

## 1. 넣는 사건과 문구

| 종류 | 출처 | 날짜 | 줄 제목 | 아랫줄 |
|---|---|---|---|---|
| 7차 전직 | 새 표 `tier7_job` | 전직한 순간 | `7차 {직업 이름} 전직` | 없음 |
| 7차 전직(지난 것) | `jobHistory`의 7차 직업 중 새 표에 없는 것 | 없음 | `7차 {직업 이름}` (날짜 기록 전) | |
| 숙련의 탑 100층 | 새 표 `mastery_tower_100` | 처음 깬 순간 | `숙련의 탑 100층` | 없음 |
| 숙련의 탑 100층(지난 것) | `lifetimeBestFloor >= 100`인데 새 표에 없음 | 없음 | `숙련의 탑 100층` (날짜 기록 전) | |
| 기록 돌파 | 칭호 획득 시각 | `obtainedAt` | 아래 칭호 표 | `칭호 {칭호 이름}` |
| 아레나 챔피언십 | `pvp_tournaments` 순위 1~3 | `completed_at` | `아레나 챔피언십 우승`·`준우승`·`3위` | 없음 |
| 트로피 | `codex_trophy_history` 전설 등급 | `tier_achieved_at.legendary` | `트로피 {트로피 이름}` | `전설 등급 달성` |
| 한정 칭호 | 칭호 획득 시각 | `obtainedAt` | 칭호 이름 | `한정 칭호 · {조건}` |

기록 돌파로 넣는 칭호(줄 제목):

- 미개척지 개인 보스 최초 처치 칭호 6종(`v2_unexplored_*`): `{보스 이름} 처치`
- 탐사 등급 칭호(`EXPLORATION_GRADE_TITLE_IDS` 10·50·100): `미개척지 탐사 등급 {n}`
- 보스 위험도 칭호(`UNEXPLORED_BOSS_RISK_TITLE_IDS` 30·60): `미개척지 보스 위험도 {n}`
- 원정·성소 심층 칭호(`DEEP_STAGE_TITLE_IDS` 10·20·30): `폭풍 원정 심층 {n}단계`, `태초의 성소 심층 {n}단계`
- `ach_mastery_tower_peak`: `숙련의 탑 50층`
- `ach_frontier_end`: `탐사 깊이 72`
- 생활 거장 칭호(`LIFE_GRAND_TITLE_ID` 5종, `LIFE_GRAND_TOTAL_TITLE_ID`): `{생활} 거장 10등급`, `생활의 거장`

한정 칭호: 조건이 기간 한정 이벤트 보상인 칭호. 지금은 겨울 이벤트 3종(`winter_*`)과 크리스마스 빙고 3종(`xmas_*`)이고,
둘 다 조건이 `2026 `처럼 연도로 시작한다.
`pvp_champion`은 아레나 순위 줄과 겹치므로 넣지 않는다. `pre_open_regular`(베타 참여)도 머리 줄과 겹치므로 넣지 않는다.

트로피는 전설 등급만 넣는다(내 판단, 시안에서 오너에게 알림). 동~다이아까지 넣으면 트로피 하나가 여섯 줄이 된다.

줄마다 종류 아이콘을 단다: 전직(위 겹화살), 기록(깃발), 대회(메달, 순위별 금·은·동 색), 한정 칭호(리본), 트로피(컵).
아이콘은 선 SVG라 은신·터미널 모드에서도 그대로 둔다.

## 2. 시작일

1. `users.created_at`이 `2026-08-01 00:00 KST`보다 이르면 그 시각을 "베타 참여"로 적는다(베타 마지막 가입 07-30 22:06,
   정식 오픈 첫 가입 08-01 16:32 KST).
2. 아니면 새 표의 `character_created`가 있으면 그 시각.
3. 없으면 `users.created_at`.

최근 30일 안에 만든 캐릭터는 정확한 시각을 쓰도록, 마이그레이션에서 지금 남아 있는 `server_feed`의 `newcomer` 기록으로
`character_created`를 채운다(사용자당 가장 이른 것). 그보다 오래된 캐릭터는 3번으로 간다.

날짜는 KST로 `2026.12.21`처럼 적는다. "며칠째"는 KST 날짜로 오늘 − 시작일 + 1.

## 3. 저장

새 표 `character_milestones`:

```
id           serial primary key
user_id      text not null references users(id) on delete cascade
kind         text not null   -- 'character_created' | 'tier7_job' | 'mastery_tower_100'
ref          text not null default ''   -- tier7_job은 직업 id, 나머지는 ''
occurred_at  timestamp not null default now()
unique (user_id, kind, ref)
check (kind in ('character_created','tier7_job','mastery_tower_100'))
```

쓰는 곳(같은 트랜잭션 안에서 `insert ... on conflict do nothing`):

- `/api/profile/setup` 신규 캐릭터 분기: `character_created`.
- `/api/v2/me/advance-class`: 대상 직업이 7차이고 그 직업이 전직 전 `jobHistory`에 없을 때 `tier7_job`(ref=직업 id).
- `/api/v2/mastery-tower/attempt`: 100층을 깨서 `lifetimeBestFloor`가 100 미만에서 100이 될 때 `mastery_tower_100`.

함께 고칠 것:

- `scripts/reset-game-progress-plan.mjs`의 표 분류에 새 표를 넣는다(초기화 대상).
- 회원 탈퇴는 외래 키 삭제로 따라 지워진다. 행이 사용자당 몇 개뿐이라 탈퇴 잠금 문제(2026-12-07)와 무관하다.
- 운영 보관 정리(`ops-retention`)에는 넣지 않는다.

## 4. 읽기

- 새 API `GET /api/v2/player/[name]/history`. 로그인 필요. 이름으로 대상을 찾는 쿼리는 `GET /api/v2/player/[name]`의
  것을 함수로 뽑아 함께 쓴다(못 찾으면 404).
- 응답:

```
{ ok: true,
  start: { at: ISO, beta: boolean },
  entries: [{ at: ISO, kind: 'job'|'record'|'arena'|'trophy'|'limited', medal?: 'gold'|'silver'|'bronze',
              label: string, sub: string | null }],   // 최신순
  undated: string[] }                                   // 예: ['7차 무영검신', '숙련의 탑 100층']
```

- 모으기는 순수 함수 `buildProfileHistory(sources, now)`가 맡고, DB 읽기는 `loadProfileHistorySources(tx, userId)`가
  맡는다. 읽는 곳: `users`, `character_milestones`, `saves_kv`(`adventure-log.v2`, `proficiency.v2`, 탑 저장),
  `codex_trophy_history`, 완료된 `pvp_tournaments`.
- 칭호·문구 표는 `src/adventure/data/v2/profileHistory.ts` 하나에 둔다.

## 5. 화면

- 부품 `src/adventure/v2/ProfileHistoryCard.tsx`. `V2CharacterScreen`에서 `V2CharacterBasics` 바로 아래, 내 프로필과
  다른 모험가 프로필 모두에 넣는다. 이름으로 위 API를 부른다.
- 시안 "가" 그대로: `Card` 하나, 머리 줄 "모험 이력" + 오른쪽 `2026.08.02 시작 · 149일째`, 줄 목록(아이콘·제목·날짜,
  아랫줄은 작게), 5개 넘으면 "모두 보기 (n)" 보조 버튼(펼치면 "접기"), 펼쳤을 때만 맨 아래 `SURFACE_INSET` 한 줄
  "날짜 기록 전 · …".
- 이력이 없으면 목록 없이 머리 줄만. 접힌 상태에서도 날짜 있는 줄이 없고 날짜 기록 전만 있으면 그 한 줄을 보인다.
- 불러오는 중에는 머리 줄 아래 "불러오는 중…", 실패하면 "모험 이력을 불러오지 못했어요."(다른 카드와 같은 모양).
- 글씨는 본문 14px, 날짜·아랫줄 12px. 12px 미만 글씨를 새로 쓰지 않는다.
- 매뉴얼의 프로필 설명에 모험 이력이 무엇을 보여 주는지 한두 문장을 더한다.

## 6. 검증

- `buildProfileHistory` 단위 테스트: 최신순 정렬, 시작일 우선순위와 베타 경계, KST 날짜, 칭호 목록 밖 칭호 무시,
  트로피 전설만, 아레나 1~3위만, 지난 7차·탑 100층이 undated로 가고 기록된 것은 중복되지 않음.
- 칭호 표 테스트: 표의 칭호 id가 모두 `TITLES`에 있음, 조건이 연도(`/^\d{4} /`)로 시작하는 칭호는 모두 한정 칭호 표에
  있음(새 이벤트 칭호를 빠뜨리지 않게).
- 쓰기 지점 테스트: 신규 캐릭터에 `character_created` 한 번, 7차 첫 전직에만 `tier7_job`, 같은 7차 재전직은 추가 없음,
  6차 이하 전직은 기록 없음, 탑 100층 첫 클리어에만 `mastery_tower_100`.
- API 테스트: 없는 이름 404, 비로그인 401, 응답 모양.
- 마이그레이션: 새 표와 `newcomer` 채우기. 초기화 분류 테스트 통과.
- 화면 테스트: 5개+모두 보기, 펼침과 날짜 기록 전, 베타 문구, 빈 이력.
- 공용 검사: `designSystemBudget`, `darkSurfaceAudit`, 전체 vitest, `tsc`, 390px·1280px 라이트·다크 캡처를 시안과 나란히
  비교.

## 알아 둘 점

- 업적 보상 칭호(탑 50층, 탐사 깊이 72)의 날짜는 업적을 달성한 때가 아니라 보상을 받은 때다.
- 시작일은 로그인한 다른 모험가 누구나 볼 수 있는 새 공개 정보가 된다.
- 지금 7차 전직자와 탑 100층 도달자의 지난 기록은 계속 "날짜 기록 전"으로 남는다.
