# 프로필 모험 이력 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 내 프로필과 다른 모험가 프로필에 시작일과 굵직한 이력(7차 전직·기록 돌파·아레나 입상·전설 트로피·한정 칭호)을 보여 주는 "모험 이력" 카드를 더한다.

**Architecture:** 이력은 읽을 때 기존 기록(가입일, 칭호 획득 시각, 트로피 달성 시각, 아레나 대회 순위)에서 모은다. 어디에도 남지 않는 세 가지(캐릭터 생성, 7차 전직, 탑 100층)만 새 표 `character_milestones`에 그 순간 적는다. 모으기는 순수 함수 `buildProfileHistory`, DB 읽기는 `loadProfileHistorySources`, 화면은 `ProfileHistoryCard`가 새 API를 불러 그린다.

**Tech Stack:** Next.js route handlers, drizzle-orm(Postgres), React, Tailwind, vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-profile-adventure-history-design.md` · 시안 https://claude.ai/artifact/HbQnb5sW79zbLvVBuiraos ("가" 안)

## Global Constraints

- 날짜 표기 KST `2026.12.21`. "며칠째" = KST 날짜로 오늘 − 시작일 + 1.
- 베타 경계: 가입 시각이 `2026-08-01T00:00:00+09:00`보다 이르면 시작일 = 가입 시각, 문구 "베타 참여". 아니면 `character_created` → 없으면 가입 시각, 문구 "시작".
- 새 표 kind는 `character_created` | `tier7_job` | `mastery_tower_100` 셋뿐. `tier7_job`의 ref = 직업 id, 나머지 ref = `''`. 같은 (user_id, kind, ref)는 한 번만.
- 넣지 않음: 1~6차 전직, 토벌전, 주간 고탑 칭호, `pvp_champion` 칭호(아레나 줄과 겹침), `pre_open_regular`(머리 줄과 겹침), 트로피 전설 미만.
- 화면 문구: 카드 제목 `모험 이력`, 머리 줄 `{날짜} 시작 · {n}일째` / `{날짜} 베타 참여 · {n}일째`, 버튼 `모두 보기 ({전체 개수})` / `접기`, 묶음 줄 `날짜 기록 전 · {항목, 항목}`, 로딩 `불러오는 중…`, 실패 `모험 이력을 불러오지 못했어요.`
- UI: `Card`, `Inset`(=`SURFACE_INSET`), `Button variant="secondary" fullWidth`. 본문 14px, 날짜·아랫줄 12px, 12px 미만 글씨 금지. 이모지·그라데이션·반투명 금지(anti-slop-ui).
- 사용자 노출 문구에 "v2"·개발 용어 금지. 플레이버 텍스트에 줄표·마크다운 금지.
- 시안 "가"를 그대로 구현한다. 다르게 가야 하면 구현 전에 오너에게 묻는다.

## Review Focus

- 이력이 하나도 없고 날짜 기록 전만 있는 7차 고참: 접힌 상태에서도 "날짜 기록 전" 줄이 보여야 한다(Task 5 테스트).
- 6개 이상인데 날짜 기록 전도 있는 경우: 접힌 상태엔 5줄만, 펼쳤을 때 맨 아래에 묶음 줄(Task 5 테스트).
- 칭호 `obtainedAt`이 숫자가 아니거나 0인 옛 저장: 그 칭호를 건너뛰고 나머지는 정상(Task 2 테스트).
- 이름에 대소문자·공백이 섞인 조회와 차단한 상대: 기존 프로필 API와 똑같이 찾고 404를 낸다(Task 4 테스트).
- 같은 7차 직업으로 재전직: 기록이 두 번 생기지 않는다(Task 3 테스트, DB 고유 제약).

---

### Task 1: 새 표와 마이그레이션

**Files:**
- Modify: `src/db/schema.ts` (`serverFeed` 정의 아래에 `characterMilestones` 추가)
- Create: `drizzle/0198_character_milestones.sql` (drizzle-kit 생성 + 채우기 문장 추가), `drizzle/meta/0198_snapshot.json`, `drizzle/meta/_journal.json` 갱신
- Modify: `scripts/reset-game-progress-plan.mjs` (`RESET_TABLES`에 `"character_milestones"`를 알파벳 순서 자리에)
- Create: `src/lib/server/characterMilestones.ts`
- Test: `src/db/characterMilestonesMigration.test.ts` (DB 주소가 있을 때만 실행, 기존 `referralConversionKeepOnReferrerDeleteMigration.test.ts` 방식)

**Interfaces:**
- Produces: `characterMilestones` 테이블 객체(drizzle), `type CharacterMilestoneKind = "character_created" | "tier7_job" | "mastery_tower_100"`(`src/adventure/data/v2/profileHistory.ts`에 두고 여기서 import — Task 2가 먼저 타입만 만들어도 되고, 이 Task에서 파일을 만들며 타입만 넣어도 된다),
  `recordCharacterMilestone(executor: DbExecutor, userId: string, kind: CharacterMilestoneKind, ref?: string): Promise<void>` — `insert ... on conflict do nothing`, `occurred_at`은 DB 기본값.

- [ ] **Step 1: 스키마 추가**

```ts
export const characterMilestones = pgTable(
  "character_milestones",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    ref: text("ref").notNull().default(""),
    occurredAt: timestamp("occurred_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("character_milestones_user_kind_ref_uq").on(t.userId, t.kind, t.ref),
    check("character_milestones_kind_check",
      sql`${t.kind} in ('character_created', 'tier7_job', 'mastery_tower_100')`),
  ],
);
```

- [ ] **Step 2: `npm run db:generate`로 0198 생성, 파일 이름을 `0198_character_milestones`로 맞춘다(저널 tag 포함). 생성 SQL 끝에 채우기 문장을 붙인다**

```sql
--> statement-breakpoint
INSERT INTO "character_milestones" ("user_id", "kind", "ref", "occurred_at")
SELECT "user_id", 'character_created', '', min("created_at")
FROM "server_feed" WHERE "type" = 'newcomer'
GROUP BY "user_id"
ON CONFLICT DO NOTHING;
```

- [ ] **Step 3: 마이그레이션 테스트 작성** — 격리 스키마에 `users`, `server_feed`(id, user_id, actor_name, type, payload, created_at)를 만들고 newcomer 두 건(같은 사용자, 다른 시각)과 다른 종류 한 건을 넣은 뒤 0198을 적용한다. 단언:
  - `character_milestones`에 그 사용자 `character_created` 한 행, `occurred_at` = 더 이른 시각
  - newcomer가 없는 사용자는 행 없음
  - 같은 (user, kind, ref) 두 번째 insert는 고유 제약 위반
  - `kind = 'unknown'` insert는 check 위반
  - 사용자 삭제 시 행도 삭제

- [ ] **Step 4: 로컬 Postgres로 테스트 실행** — `CHARACTER_MILESTONES_MIGRATION_TEST_DATABASE_URL=postgresql://... npx vitest run src/db/characterMilestonesMigration.test.ts` → PASS. 로컬 Postgres는 `~/.local/opt/adventure-postgresql-16`의 initdb·pg_ctl로 scratchpad에 띄운다.

- [ ] **Step 5: `recordCharacterMilestone` 구현, 같은 테스트 파일에 실제 DB로 두 번 호출해도 한 행인지 단언 추가** — drizzle `executor.insert(characterMilestones).values({ userId, kind, ref }).onConflictDoNothing()`. 테스트에서는 격리 스키마용 drizzle 인스턴스를 만들어 호출한다.

- [ ] **Step 6: 초기화 분류와 저널 검사** — `npx vitest run src/db/migrationJournal.test.ts src/db/resetGameProgressPlan.test.ts` → PASS.

- [ ] **Step 7: Commit** `feat: 캐릭터 이력 기록 표 추가`

### Task 2: 이력 모으기(순수 함수)와 칭호 표

**Files:**
- Create: `src/adventure/data/v2/profileHistory.ts`
- Test: `src/adventure/data/v2/profileHistory.test.ts`

**Interfaces:**
- Consumes: `TITLES`(`@/adventure/data/titles`), `V2_JOB_CATALOG`, `codexMasteryTrophyDefinition`, `arenaChampionshipBadgeForPlacement`, `DEEP_STAGE_TITLE_IDS`, `UNEXPLORED_BOSS_RISK_TITLE_IDS`, `EXPLORATION_GRADE_TITLE_IDS`, `LIFE_GRAND_TITLE_ID`, `LIFE_GRAND_TOTAL_TITLE_ID`, `MASTERY_TOWER_MAX_FLOOR`.
- Produces:

```ts
export type CharacterMilestoneKind = "character_created" | "tier7_job" | "mastery_tower_100";
export type ProfileHistoryKind = "job" | "record" | "arena" | "trophy" | "limited";
export type ArenaMedal = "gold" | "silver" | "bronze";
export type ProfileHistoryEntry = {
  at: string; kind: ProfileHistoryKind; medal?: ArenaMedal; label: string; sub: string | null;
};
export type ProfileHistory = {
  start: { at: string; beta: boolean };
  entries: ProfileHistoryEntry[];   // 최신순
  undated: string[];
};
export type ProfileHistorySources = {
  userCreatedAt: Date;
  milestones: { kind: CharacterMilestoneKind; ref: string; occurredAt: Date }[];
  titles: Record<string, unknown>;          // adventure-log.v2 의 titles 그대로
  jobHistory: readonly string[];
  towerLifetimeBestFloor: number;
  trophies: { trophyId: string; legendaryAt: string | null }[];
  arena: { placement: string; completedAt: Date }[];
};
export const BETA_START_CUTOFF: Date;            // 2026-08-01T00:00:00+09:00
export const PROFILE_HISTORY_TITLES: Readonly<Record<string, { kind: "record" | "limited"; label: string }>>;
export function buildProfileHistory(src: ProfileHistorySources): ProfileHistory;
export function tier7MilestoneJobId(targetJobId: string, priorJobHistory: readonly string[]): string | null;
export function reachedMasteryTowerTop(prevBest: number, nextBest: number): boolean;
export function formatHistoryDate(iso: string): string;          // KST "2026.12.21"
export function daysSinceStart(startIso: string, now: Date): number;
```

칭호 표의 줄 제목(`label`). record 칭호의 아랫줄은 `칭호 {TITLES[id].name}`, limited는 줄 제목 = 칭호 이름, 아랫줄 = `한정 칭호 · {TITLES[id].condition}`:

| 칭호 id | kind | label |
|---|---|---|
| `v2_unexplored_tracking_weapon` | record | `추적 병기 처치` |
| `v2_unexplored_toxic_blood_lord` | record | `독혈 군주 처치` |
| `v2_unexplored_glacial_colossus` | record | `빙하 거수 처치` |
| `v2_unexplored_invincible_fortress` | record | `불괴의 성채 처치` |
| `v2_unexplored_immortal_berserker` | record | `불멸의 광전왕 처치` |
| `v2_unexplored_skyward_crystal_eye` | record | `천공의 수정안 처치` |
| `EXPLORATION_GRADE_TITLE_IDS[n]` | record | `미개척지 탐사 등급 {n}` |
| `UNEXPLORED_BOSS_RISK_TITLE_IDS[n]` | record | `미개척지 보스 위험도 {n}` |
| `DEEP_STAGE_TITLE_IDS.storm[n]` | record | `폭풍 원정 심층 {n}단계` |
| `DEEP_STAGE_TITLE_IDS.sanctuary[n]` | record | `태초의 성소 심층 {n}단계` |
| `ach_mastery_tower_peak` | record | `숙련의 탑 50층` |
| `ach_frontier_end` | record | `탐사 깊이 72` |
| `LIFE_GRAND_TITLE_ID[farming…cooking]` | record | `{농사·벌목·채광·낚시·요리} 거장 10등급` |
| `LIFE_GRAND_TOTAL_TITLE_ID` | record | `생활의 거장` |
| `winter_wanderer`, `winter_trailblazer`, `winter_finisher`, `xmas_waiting`, `xmas_tree_decorator`, `xmas_gift_wrapper` | limited | 칭호 이름 |

그 밖 문구: 7차 `7차 {직업 이름} 전직`(kind job), 탑 `숙련의 탑 100층`(kind record), 아레나 `1위`→`아레나 챔피언십 우승`/`2위`→`아레나 챔피언십 준우승`/`3위`→`아레나 챔피언십 3위`(kind arena, medal = `arenaChampionshipBadgeForPlacement`, 4위 이하 제외), 트로피 `트로피 {정의 title}`, 아랫줄 `전설 등급 달성`(정의가 없는 트로피 id는 제외). 날짜 기록 전: `7차 {직업 이름}`(jobHistory 순서), 그 뒤 `숙련의 탑 100층`.

- [ ] **Step 1: 실패하는 테스트 작성** (기준 시각은 고정 Date)
  - `시작일: 가입이 베타 경계 이전이면 가입 시각·beta true` — `userCreatedAt=2026-06-27T04:44:00Z`, character_created가 있어도 무시 → `{ at: "2026-06-27T04:44:00.000Z", beta: true }`
  - `시작일: 경계 이후면 character_created 우선, 없으면 가입 시각` — 두 경우 각각
  - `칭호: 표에 있는 것만, obtainedAt 숫자만` — titles에 `winter_finisher`(유효), `level_100`(표 밖), `v2_unexplored_skyward_crystal_eye`(obtainedAt `"x"`) → entries 1개, label `겨울을 완주한 모험가`, sub `한정 칭호 · 2026 겨울 이벤트 말판 15바퀴 보상`, kind `limited`
  - `record 칭호 아랫줄` — `EXPLORATION_GRADE_TITLE_IDS[10]` → label `미개척지 탐사 등급 10`, sub `칭호 미개척지 길잡이`
  - `아레나: 1~3위만, 메달 색` — placements `1위`,`2위`,`3위`,`4위` → 3개, medal gold/silver/bronze, label 우승/준우승/3위
  - `트로피: 전설만, 정의 없는 id 제외` — `{trophyId:"mastery:overall", legendaryAt:ISO}`, `{trophyId:"mastery:fish", legendaryAt:null}`, `{trophyId:"research:2026-11", legendaryAt:ISO}` → 1개 `트로피 모험왕의 대서`
  - `7차: 기록된 것은 날짜와, 나머지 jobHistory 7차는 undated` — jobHistory에 6차 직업 1개, 7차 `shadowblade`, `aegis`; milestone `tier7_job/aegis` → entries에 `7차 이지스 전직`, undated `["7차 무영검신"]`
  - `탑 100층: 기록 있으면 entry, 없고 best>=100이면 undated, 99면 없음`
  - `정렬: 최신순`
  - `tier7MilestoneJobId` — `("aegis", [])` → `"aegis"`, `("aegis", ["aegis"])` → null, 6차 직업 id → null, 없는 id → null
  - `reachedMasteryTowerTop` — (99,100) true, (100,100) false, (98,99) false
  - `formatHistoryDate("2026-12-20T15:30:00Z")` → `"2026.12.21"`; `daysSinceStart("2026-08-01T15:00:00Z", new Date("2026-12-27T15:30:00Z"))` → 149 (KST 8/2 시작, 12/28 오늘)
  - `칭호 표 무결성` — `PROFILE_HISTORY_TITLES`의 모든 id가 `TITLES`에 있고, `TITLES` 중 condition이 `/^\d{4} /`로 시작하는 칭호는 모두 표에 kind `limited`로 있음
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run src/adventure/data/v2/profileHistory.test.ts` → FAIL(모듈 없음)
- [ ] **Step 3: 구현** — 칭호 표는 상수 객체(위 id 상수들을 계산된 키로). 같은 at이면 kind 순서 job, arena, record, trophy, limited로 정렬해 결과가 흔들리지 않게 한다.
- [ ] **Step 4: 다시 실행** → PASS
- [ ] **Step 5: Commit** `feat: 프로필 모험 이력 모으기`

### Task 3: 기록 남기는 세 곳

**Files:**
- Modify: `src/app/api/profile/setup/route.ts` (신규 분기, `attributeReferral` 직전)
- Modify: `src/app/api/v2/me/advance-class/route.ts` (`addJobHistory` 호출 근처, 같은 tx)
- Modify: `src/app/api/v2/mastery-tower/attempt/route.ts` (성공 분기 `clearMasteryTowerFloor` 앞뒤)
- Test: `src/db/characterMilestonesMigration.test.ts`에 재전직 시나리오 추가(실제 DB)

**Interfaces:**
- Consumes: `recordCharacterMilestone`(Task 1), `tier7MilestoneJobId`, `reachedMasteryTowerTop`(Task 2)

- [ ] **Step 1: 실패하는 테스트 추가** — 실제 DB로 `recordCharacterMilestone(tx, u, "tier7_job", "aegis")`를 두 번(재전직 흉내) 호출 → 한 행. Task 2의 `tier7MilestoneJobId("aegis", ["aegis"])`가 null이라 라우트는 두 번째에 호출조차 하지 않는다는 점은 Task 2 테스트가 맡는다.
- [ ] **Step 2: 연결**
  - setup: `await recordCharacterMilestone(tx, uid, "character_created")`
  - advance-class: `const tier7Job = tier7MilestoneJobId(targetJobId, prof.jobHistory ?? [])`(addJobHistory 전의 이력 기준), 있으면 같은 tx에서 `recordCharacterMilestone(tx, userId, "tier7_job", tier7Job)`. 실제 전직이 확정되는 지점(저장 직전)에서만 호출한다.
  - tower: 성공 시 `const prevBest = tower.lifetimeBestFloor` → `clearMasteryTowerFloor` → `reachedMasteryTowerTop(prevBest, tower.lifetimeBestFloor)`이면 `recordCharacterMilestone(tx, userId, "mastery_tower_100")`
- [ ] **Step 3: 검사** — `npx vitest run src/db/characterMilestonesMigration.test.ts src/app/api/v2/mastery-tower` 와 `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` → 통과
- [ ] **Step 4: Commit** `feat: 캐릭터 생성·7차 전직·탑 100층 기록`

### Task 4: 이력 API

**Files:**
- Create: `src/lib/server/publicPlayerLookup.ts` — `GET /api/v2/player/[name]`의 이름 조회 SQL과 차단 확인을 옮긴다
- Modify: `src/app/api/v2/player/[name]/route.ts` — 옮긴 함수 사용(동작 같음)
- Create: `src/lib/server/profileHistorySources.ts`
- Create: `src/app/api/v2/player/[name]/history/route.ts`
- Test: `src/app/api/v2/player/[name]/history/route.test.ts`

**Interfaces:**
- Produces:
  - `resolvePublicPlayer(viewerId: string, lookupName: string): Promise<{ userId: string; email: string | null; displayName: string } | null>` — 못 찾거나 차단이면 null
  - `loadProfileHistorySources(userId: string): Promise<ProfileHistorySources | null>` — users 행이 없으면 null. 시각 컬럼은 drizzle select로 읽는다(시간대 없는 timestamp를 UTC로 해석). 아레나는 `db.select({ rewards: sql\`${pvpTournaments.bracket}->'rewards'\`, completedAt: pvpTournaments.completedAt })`로 완료된 대회만 읽고 JS에서 userId로 거른다(대진 전체를 읽지 않는다). 트로피는 `codex_trophy_history`에서 `tierAchievedAt.legendary`만. 저장은 `adventure-log.v2`(titles), `proficiency.v2`(`parseProficiency`로 jobHistory), `mastery-tower.v1`(`parseMasteryTowerState`로 lifetimeBestFloor).
  - `GET /api/v2/player/[name]/history` → 401 `{ok:false,error:"unauthorized"}` / 400 bad_request / 404 not_found / 200 `{ ok: true, ...ProfileHistory }`
- [ ] **Step 1: 실패하는 라우트 테스트** — `@/lib/server/ensureUser`, `@/lib/server/publicPlayerLookup`, `@/lib/server/profileHistorySources`를 목으로: 비로그인 401, 빈 이름 400, 조회 null 404, 정상이면 200과 `start`·`entries`·`undated` 모양(목 소스로 `buildProfileHistory` 결과 확인)
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현** — 라우트는 `ensureUser` → 이름 trim → `resolvePublicPlayer` → `loadProfileHistorySources` → `buildProfileHistory`
- [ ] **Step 4: 기존 프로필 API 테스트 포함 실행** — `npx vitest run "src/app/api/v2/player"` → PASS(기존 route.test.ts가 옮긴 뒤에도 그대로 통과해야 함)
- [ ] **Step 5: 실제 DB로 읽기 확인** — Task 1의 로컬 Postgres에 사용자·칭호 저장·트로피 행·완료 대회 1건을 넣고 `loadProfileHistorySources`를 부르는 DB 한정 테스트를 `src/db/characterMilestonesMigration.test.ts`에 추가 → 아레나 순위와 시각이 맞게 나오는지 단언
- [ ] **Step 6: Commit** `feat: 프로필 모험 이력 API`

### Task 5: 모험 이력 카드와 매뉴얼

**Files:**
- Create: `src/adventure/v2/ProfileHistoryCard.tsx`
- Modify: `src/adventure/v2/V2CharacterScreen.tsx` (`V2CharacterBasics` 바로 아래, `character`가 있을 때 `<ProfileHistoryCard name={character.name} />`)
- Modify: `src/app/manual/content/controls.tsx` ("꾸미기" 절 다음에 `<H2>모험 이력</H2>` 문단)
- Test: `src/adventure/v2/ProfileHistoryCard.test.tsx`

**Interfaces:**
- Consumes: API(Task 4), `formatHistoryDate`, `daysSinceStart`, 타입(Task 2)
- Produces: `ProfileHistoryCard({ name }: { name: string })` — 내부에서 fetch. 표시 전용 `ProfileHistoryView({ history, now }: { history: ProfileHistory; now: Date })`를 함께 내보내 테스트한다.

매뉴얼 문단(그대로): `프로필의 모험 이력에는 시작한 날과 7차 전직, 미개척지·탑·생활의 큰 기록, 아레나 챔피언십 입상, 전설 트로피, 이벤트 한정 칭호가 날짜순으로 남습니다. 다른 모험가의 프로필에서도 같은 이력을 볼 수 있습니다. 기록을 시작하기 전에 달성한 7차 전직과 숙련의 탑 100층은 날짜 없이 따로 표시됩니다.`

- [ ] **Step 1: 실패하는 화면 테스트** (`ProfileHistoryView`로, now 고정)
  - 머리 줄 `2026.08.02 시작 · 149일째`, 베타면 `2026.06.27 베타 참여 · 185일째`
  - entries 11개 → 줄 5개와 버튼 `모두 보기 (11)`, "날짜 기록 전" 없음
  - 버튼을 누르면 줄 11개, 맨 아래 `날짜 기록 전 · 7차 무영검신`, 버튼 `접기`
  - entries 0개, undated 없음 → 목록·버튼 없음(머리 줄만)
  - entries 0개, undated `["7차 무영검신"]` → 접힌 상태에서도 묶음 줄 보임, 버튼 없음
  - 아레나 줄은 메달 아이콘에 금·은·동 구분이 있다(`data-medal` 속성으로 단언)
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현** — 시안 "가" 그대로: 머리 줄(제목 왼쪽, 시작일 오른쪽 12px), `ol` 줄마다 20px 아이콘 열 + 제목(14px 굵게) + 오른쪽 날짜(12px, tabular-nums) + 아랫줄(12px). 아이콘은 시안의 선 SVG 다섯 종(전직 겹화살, 깃발, 메달, 리본, 컵), 아레나 메달만 금 `#d4a017`·은 `#a1a1aa`·동 `#b4683a` 채움. 묶음 줄은 `Inset`. 로딩·실패 문구는 Global Constraints대로, 실패 시 다른 카드와 같은 `text-rose-600 dark:text-rose-400`.
- [ ] **Step 4: 화면·공용 검사 실행** — `npx vitest run src/adventure/v2/ProfileHistoryCard.test.tsx src/components/ui/designSystemBudget.test.ts src/components/ui/darkSurfaceAudit.test.ts src/components/ui/surfaces.test.ts src/app/manual` → PASS
- [ ] **Step 5: 시안과 나란히 비교** — 로컬 로그인 화면(ui-visual-verification-env 절차)에서 캐릭터 정보 화면을 390px 라이트·다크, 1280px로 찍어 시안 "가"와 비교. 다른 점이 보이면 고친다. `bash .claude/skills/anti-slop-ui/scan.sh origin/main` 후보를 하나씩 판단.
- [ ] **Step 6: Commit** `feat: 프로필 모험 이력 카드`

### Task 6: 마무리 검증

- [ ] **Step 1:** `npx vitest run` 전체 → 실패 0 (DB 한정 테스트는 로컬 Postgres 주소를 넣어 한 번 더)
- [ ] **Step 2:** `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` → 0, `npx eslint` 변경 파일 → 0
- [ ] **Step 3:** `npm run build`(prebuild의 check-images 포함) → 성공. `next dev`/build가 AGENTS.md를 고쳤으면 `git checkout -- AGENTS.md`
- [ ] **Step 4:** 브랜치에 남긴 커밋 목록과 미배포 상태를 오너에게 보고(푸시·PR·배포는 오너 요청 시에만)
