# 게시판 세팅 공유 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 게시판 글에 글쓴이의 스킬·전투 패턴·장비 복사본을 붙이고 글 상세에서 카드로 보여 준다.

**Architecture:** `bulletin_posts.build_share`(jsonb, NULL 허용)에 올린 시점의 복사본을 저장한다. 복사·검증·보기 형식
변환은 순수 모듈 `src/lib/bulletinBuildShare.ts`가 맡고, 경로(`/api/bulletin`)는 그 함수를 부르기만 한다. 화면은
서버가 만들어 준 보기 형식(`BulletinBuildView`)만 그린다.

**Tech Stack:** Next.js(App Router), drizzle-orm(PostgreSQL), vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-06-bulletin-build-share-design.md`

## Global Constraints

- 세팅 내용은 서버가 세이브에서 만든다. 클라이언트가 보낸 스킬·장비 값은 저장하지 않는다.
- 공지사항(`category === "notice"`)에는 세팅을 붙일 수 없다(400).
- 저장 형식에 장비 개체 번호(iid), 잠금 여부, 프리셋 이름을 넣지 않는다.
- 새 화면 글씨는 `text-xs`(12px) 이상. `text-[10px]`·`text-[11px]`를 새로 쓰지 않는다.
- 카드·패널 배경은 `SURFACE_CARD`·`SURFACE_INSET`만 쓴다. 반투명 색을 직접 만들지 않는다.
- 플레이어에게 보이는 글에 마크다운 기호·"v2" 표현을 쓰지 않는다.
- 아레나 코드(`arenaLoadout.ts`, `V2ArenaLoadoutTab.tsx`)는 고치지 않는다.
- 타입 검사는 `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`.

## Review Focus

- 세팅 없이 올린 옛 글(`build_share` NULL)이 예전과 똑같이 보인다 → Task 1 `bulletinBuildView(null)`.
- 글을 올린 뒤 스킬·장비가 목록에서 사라져도 카드가 깨지지 않고 그 항목만 빠진다 → Task 1.
- 장비를 다 팔고 스킬도 잊은 프리셋을 고르면 글이 올라가지 않고 이유가 보인다 → Task 1, Task 3, Task 5.
- 세팅을 건드리지 않고 글만 수정하면 붙어 있던 세팅이 그대로 남는다 → Task 3.
- 클라이언트를 고쳐 공지사항에 `build`를 보내도 서버가 거절한다 → Task 3.
- 전투 패턴 16줄, 긴 조건 문장이 좁은 화면에서 가로로 넘치지 않는다 → Task 4(줄바꿈 클래스, 눈으로 확인).

---

### Task 1: 복사·검증·보기 형식 순수 모듈

**Files:**
- Create: `src/lib/bulletinBuildShare.ts`
- Test: `src/lib/bulletinBuildShare.test.ts`

**Interfaces:**
- Consumes: `parseV2SkillsState`, `V2_SKILLS`, `isLifestyleSkill`(`v2Skills`), `parseEquipmentSave`, `V2_EQUIPMENT`
  (`v2Equipment`), `parseCombatLoadoutPresets`, `eligiblePresetSkills`, `eligiblePresetEquipment`,
  `COMBAT_LOADOUT_EQUIPMENT_SLOTS`, `COMBAT_LOADOUT_PRESET_STORED_SLOTS`(`combatLoadoutPresets`),
  `parseCombatPattern`(`combatPattern`), `chatEquipmentLinkFromInstance`, `parseChatEquipmentLink`
  (`chat-item-link`), `arenaPatternActionSummary`(`arenaLoadout`).
- Produces:

```ts
export type BulletinBuildShare = {
  v: 1;
  jobName: string;
  level: number;
  skills: V2SkillId[];
  pattern: V2CombatPattern | null;
  equipment: Partial<Record<V2EquipSlot, ChatEquipmentLink>>;
};
export type BulletinBuildSource =
  | { source: "current" }
  | { source: "preset"; slot: number }; // 0부터, COMBAT_LOADOUT_PRESET_STORED_SLOTS 미만
export type BulletinBuildRequest =
  | { kind: "keep" }      // build 키 없음
  | { kind: "remove" }    // build: null
  | { kind: "capture"; source: BulletinBuildSource };
export type BulletinBuildView = {
  jobName: string;
  level: number;
  skills: { id: string; name: string; passive: boolean }[];
  patternActions: { key: string; name: string; condition: string }[];
  equipment: { slot: V2EquipSlot; link: ChatEquipmentLink | null }[]; // 여섯 칸 고정 순서
};
export type BulletinBuildCaptureError = "empty_preset" | "empty_build";

/** 형식이 틀리면 null. undefined → keep, null → remove. */
export function parseBulletinBuildRequest(raw: unknown): BulletinBuildRequest | null;
export function captureBulletinBuildShare(input: {
  source: BulletinBuildSource;
  skillsRaw: unknown;
  equipmentRaw: unknown;
  presetsRaw: unknown;
  jobName: string;
  level: number;
}): { ok: true; build: BulletinBuildShare } | { ok: false; error: BulletinBuildCaptureError };
export function parseBulletinBuildShare(raw: unknown): BulletinBuildShare | null;
export function bulletinBuildView(raw: unknown): BulletinBuildView | null;
```

- [ ] **Step 1: 실패하는 테스트 작성** (`src/lib/bulletinBuildShare.test.ts`)

  실제 목록의 스킬·장비 id를 쓴다(`Object.keys(V2_SKILLS)`에서 전투 스킬 둘, 패시브 하나, 생활 스킬 하나를
  고르고 `V2_EQUIPMENT`에서 무기 하나, 갑옷 하나를 고른다). 테스트 이름과 단언:

  - `parseBulletinBuildRequest`: `undefined → {kind:"keep"}`, `null → {kind:"remove"}`,
    `{source:"current"} → capture`, `{source:"preset",slot:2} → capture`, `{source:"preset",slot:-1}`·
    `slot: 1.5`·`slot: COMBAT_LOADOUT_PRESET_STORED_SLOTS`·`{source:"x"}`·`"current"` → `null`.
  - `현재 세팅을 복사한다`: `skills`가 장착 순서 그대로, `equipment.weapon.itemId`가 장착 무기, 결과 JSON 문자열에
    장착 개체의 `iid`가 들어 있지 않다, `jobName`·`level`이 입력값과 같다.
  - `생활 스킬은 뺀다`: 장착 목록에 생활 스킬이 있어도 `skills`에 없다.
  - `프리셋을 복사하면 없는 장비와 안 배운 스킬이 빠진다`: 프리셋에 보유하지 않은 iid와 안 배운 스킬을 넣고,
    결과에 그 칸과 스킬이 없다.
  - `빈 프리셋 칸은 empty_preset`, `스킬도 장비도 없으면 empty_build`.
  - `level은 1 이상의 정수로, jobName은 40자로 자른다`: `level: 0 → 1`, `level: 12.7 → 12`.
  - `parseBulletinBuildShare`: `null`·`{}`·`{v:2,...}` → `null`. 모르는 스킬 id와 모르는 장비 id는 빠지고 나머지는
    남는다. 장비가 다른 칸에 들어 있으면(무기 id가 `armor` 칸) 그 칸은 버린다.
  - `bulletinBuildView(null) === null`. 정상 값이면 `equipment`가 정확히
    `["weapon","armor","gloves","boots","ring","necklace"]` 순서의 여섯 칸이고 빈 칸은 `link: null`,
    `skills[0].name`이 `V2_SKILLS[id].name`, 패시브는 `passive: true`, `pattern: null`이면 `patternActions`가 `[]`.

- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/bulletinBuildShare.test.ts` → 모듈이 없어서 FAIL.

- [ ] **Step 3: `src/lib/bulletinBuildShare.ts` 구현**

  - 현재 세팅: `parseV2SkillsState(skillsRaw)`의 `equipped`·`pattern ?? null`, `parseEquipmentSave(equipmentRaw)`의
    `equipped`(칸 → iid)를 `owned`에서 찾아 `chatEquipmentLinkFromInstance`.
  - 프리셋: `parseCombatLoadoutPresets(presetsRaw)[slot]`이 없으면 `empty_preset`. 스킬은
    `eligiblePresetSkills(preset, learned).skills`, 장비는 `eligiblePresetEquipment(preset, owned).equipment`.
  - 두 경우 모두 `isLifestyleSkill(V2_SKILLS[id])`인 스킬을 뺀다.
  - `bulletinBuildView`는 `parseBulletinBuildShare`를 거친 값으로 만든다. 패턴 문장은
    `arenaPatternActionSummary({ pattern })`.

- [ ] **Step 4: 통과 확인** — `npx vitest run src/lib/bulletinBuildShare.test.ts` → PASS.

- [ ] **Step 5: 커밋** — `feat: 게시판 세팅 공유 복사·검증 모듈`

---

### Task 2: 저장 칸과 서버 읽기

**Files:**
- Modify: `src/db/schema.ts`(`bulletinPosts`)
- Create: `drizzle/0196_bulletin_build_share.sql`(+ `drizzle/meta` 갱신분)
- Create: `src/lib/server/bulletinBuildShare.ts`
- Test: `src/lib/server/bulletinBuildShare.test.ts`

**Interfaces:**
- Consumes: Task 1의 `captureBulletinBuildShare`, `BulletinBuildSource`; `readSave`, `DbExecutor`
  (`@/lib/server/savesKv`); `COMBAT_LOADOUT_PRESETS_KEY`(`@/lib/storage-keys`).
- Produces:

```ts
// schema: bulletinPosts.buildShare = jsonb("build_share")  (NULL 허용, 기본값 없음)
export async function captureBulletinBuildShareForUser(
  executor: DbExecutor,
  userId: string,
  source: BulletinBuildSource,
  jobName: string,
): Promise<ReturnType<typeof captureBulletinBuildShare>>;
```

- [ ] **Step 1: 실패하는 테스트** — `@/lib/server/savesKv`의 `readSave`를 키별 값을 돌려주는 가짜로 바꾸고:
  `현재 세팅이면 프리셋 세이브를 읽지 않는다`(`readSave` 호출 키에 `COMBAT_LOADOUT_PRESETS_KEY` 없음),
  `레벨은 character.v2에서 읽는다`(`{ level: 77 }` → `build.level === 77`), `프리셋이면 프리셋 세이브를 읽는다`.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/server/bulletinBuildShare.test.ts`.
- [ ] **Step 3: 구현** — `skills.v2`, `equipment.v2`, `character.v2`를 `Promise.all`로 읽고 Task 1 함수에 넘긴다.
- [ ] **Step 4: `schema.ts`에 열 추가 후 `npx drizzle-kit generate --name bulletin_build_share`**
  — 생성된 SQL이 `ALTER TABLE "bulletin_posts" ADD COLUMN "build_share" jsonb;` 한 줄뿐인지 확인한다. 다른 문장이
  섞여 나오면 그 문장은 이 작업과 무관한 차이이므로 멈추고 원인을 본다.
- [ ] **Step 5: 통과 확인** — 위 테스트 PASS, `git grep -n "0196" drizzle/meta/_journal.json`에 항목이 있다.
- [ ] **Step 6: 커밋** — `feat: 게시판 글에 세팅 복사본 저장 칸 추가`

---

### Task 3: `/api/bulletin` 반영

**Files:**
- Modify: `src/app/api/bulletin/route.ts`
- Test: `src/app/api/bulletin/route.test.ts`(새 파일)

**Interfaces:**
- Consumes: Task 1 `parseBulletinBuildRequest`, `bulletinBuildView`; Task 2 `captureBulletinBuildShareForUser`,
  `bulletinPosts.buildShare`.
- Produces (HTTP):
  - `POST` 본문 `build?: BulletinBuildSource | null`. 응답 글 객체에 `build: BulletinBuildView | null`.
  - `PATCH` 본문 `build?: BulletinBuildSource | null`. 응답에 세팅이 바뀐 경우에만 `build` 키가 있다.
  - `GET` 글마다 `build: BulletinBuildView | null`(공지사항은 항상 `null`).
  - 오류 본문(글자 그대로): `invalid build`, `build not allowed`, `empty preset`, `empty build`. 모두 400.

- [ ] **Step 1: 실패하는 테스트** — `@/db`를 연쇄 호출 가짜로 바꾼다(`select().from().where().orderBy().limit()`는
  준비한 행을 돌려주고, `insert().values(v).returning()`·`update().set(v).where().returning()`은 `v`를 기록).
  `ensureUser`·`resolveActor`·`requireCurrentUgcConsent`·`getViewerGuild`·게시판 활동·웹 푸시·
  `captureBulletinBuildShareForUser`는 `vi.mock`.

  - `POST: build가 없으면 buildShare는 null로 저장된다`
  - `POST: build가 있으면 복사본을 저장하고 응답에 보기 형식을 준다`(기록된 `values.buildShare`가 가짜 복사본과 같다)
  - `POST: 형식이 틀린 build는 400 invalid build`(복사 함수 호출 없음)
  - `POST: 공지사항에 build를 보내면 400 build not allowed`(관리자여도)
  - `POST: 복사 실패는 400이고 글을 넣지 않는다`(`empty build`, `insert` 호출 없음)
  - `PATCH: build 키가 없으면 set에 buildShare가 없다`
  - `PATCH: build가 null이면 buildShare를 null로 바꾼다`(응답 `build: null`)
  - `PATCH: build가 있으면 새로 복사한다`
  - `PATCH: 공지사항 글에 build를 보내면 400 build not allowed`

- [ ] **Step 2: 실패 확인** — `npx vitest run src/app/api/bulletin/route.test.ts`.
- [ ] **Step 3: 구현** — 형식 검사와 공지사항 검사는 본문·제목 검사 바로 뒤에서, 복사는 작성 간격 제한을 통과한 뒤
  `insert` 직전에 한다. `PATCH`의 직업 이름은 `resolveActor(userId).className`. `GET`은 `select`에
  `buildShare`를 더하고 `build: r.category === "notice" ? null : bulletinBuildView(r.buildShare)`.
- [ ] **Step 4: 통과 확인** — 위 테스트와 `npx vitest run src/app/api/bulletin` 전체 PASS.
- [ ] **Step 5: 커밋** — `feat: 게시판 글 작성·수정·목록에 세팅 첨부 반영`

---

### Task 4: 글 상세 카드와 목록 표시

**Files:**
- Create: `src/adventure/bulletin/BuildShareCard.tsx`
- Modify: `src/adventure/bulletin/types.ts`(`BulletinPost.build: BulletinBuildView | null`),
  `src/adventure/bulletin/PostDetailPage.tsx`, `src/adventure/bulletin/PostListRow.tsx`
- Test: `src/adventure/bulletin/BuildShareCard.test.tsx`, `src/adventure/bulletin/PostLayout.test.tsx`(목록 표시 추가)

**Interfaces:**
- Consumes: Task 1 `BulletinBuildView`(type만); `V2ItemCard`, `LiberationBadge`, `anchorOf`, `powerNameClass`
  (`@/adventure/v2/V2ItemCard`); `V2_EQUIPMENT`; `SURFACE_CARD`, `SURFACE_INSET`.
- Produces: `export function BuildShareCard({ build }: { build: BulletinBuildView })`(default export도 함께 —
  `next/dynamic`용).

- [ ] **Step 1: 실패하는 테스트** (`renderToStaticMarkup`, 기존 `BulletinActivityCard.test.tsx` 방식)
  - `직업·레벨과 세 구역 제목을 그린다`: `"Lv.77"`, 직업 이름, `"스킬"`, `"전투 패턴"`, `"장비"`,
    `"글을 올린 시점의 세팅"`이 들어 있다.
  - `패시브 스킬 옆에 항상이라고 적는다`.
  - `전투 패턴이 없으면 기본 패턴 사용이라고 적는다`.
  - `빈 장비 칸은 비어 있음으로 그린다`: 여섯 칸 이름(무기·갑옷·장갑·신발·반지·목걸이)이 모두 있다.
  - `12px 미만 글씨를 쓰지 않는다`: 결과에 `text-[10px]`, `text-[11px]`이 없다.
  - `PostListRow`: `build`가 있으면 `"세팅 · <직업 이름>"`, 없으면 없다.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/adventure/bulletin`.
- [ ] **Step 3: 구현**
  - 카드: `SURFACE_CARD` 바깥, 구역마다 `SURFACE_INSET`. 스킬은 번호 붙은 줄 목록, 전투 패턴은
    "n순위 · 행동 이름"과 아래 줄 "조건: …"(`break-words`, `min-w-0`). 장비는 `grid grid-cols-2 sm:grid-cols-3`,
    칸을 누르면 `V2ItemCard`(roll·enhance·craftQuality·craftedBy·liberation 전달).
  - `PostDetailPage`: 본문(`BulletinMarkdown`) 바로 위에 `post.build`가 있을 때만
    `dynamic(() => import("./BuildShareCard"))`로 그린다.
  - `PostListRow`: 제목 줄, 길드 표시 옆. `text-xs`.
  - `BulletinPost`를 직접 만드는 다른 곳(테스트 포함)은 `build: null`을 채운다(tsc가 알려 준다).
- [ ] **Step 4: 통과 확인** — `npx vitest run src/adventure/bulletin src/components/ui/designSystemBudget.test.ts`.
- [ ] **Step 5: 커밋** — `feat: 게시판 글 상세에 세팅 카드, 목록에 세팅 표시`

---

### Task 5: 글쓰기 화면에서 세팅 고르기

**Files:**
- Create: `src/adventure/bulletin/BuildSharePicker.tsx`, `src/adventure/bulletin/buildShareCompose.ts`
- Modify: `src/adventure/bulletin/ComposePage.tsx`, `src/adventure/bulletin/api.ts`,
  `src/adventure/BulletinBoardView.tsx`
- Test: `src/adventure/bulletin/buildShareCompose.test.ts`

**Interfaces:**
- Consumes: `GET /api/v2/me/combat-loadout-presets`(응답 `presets`, `current`), Task 3의 HTTP 형식.
- Produces:

```ts
// buildShareCompose.ts — 화면 상태를 요청 값으로 바꾸는 순수 함수
export type BuildShareDraft =
  | { kind: "none" }                                   // 붙이지 않음(새 글) / 떼기(수정)
  | { kind: "keep" }                                   // 수정: 붙어 있는 세팅 그대로
  | { kind: "pick"; source: BulletinBuildSource; label: string };
/** 요청 본문의 build 값. undefined면 키를 보내지 않는다. */
export function buildShareRequestValue(
  draft: BuildShareDraft,
  mode: "create" | "edit",
): BulletinBuildSource | null | undefined;
export type BuildSharePickerRow = {
  key: string; source: BulletinBuildSource; label: string;
  skillCount: number; patternCount: number; equipmentCount: number;
};
export function buildSharePickerRows(response: unknown): BuildSharePickerRow[];
export function buildShareErrorMessage(serverText: string): string | null;
```

  - `buildShareRequestValue`: create에서 `none → undefined`, `pick → source`. edit에서 `keep → undefined`,
    `none → null`, `pick → source`.
  - `buildSharePickerRows`: 첫 줄은 `label: "현재 세팅"`, 이어서 비어 있지 않은 프리셋(이름 그대로, 칸 번호 순).
  - `buildShareErrorMessage`: `"empty build" → "붙일 스킬이나 장비가 없습니다."`,
    `"empty preset" → "고른 프리셋이 비어 있습니다."`,
    `"build not allowed" → "공지사항에는 세팅을 붙일 수 없습니다."`, 그 밖은 `null`.
  - `ComposePage`의 `onSubmit` 입력에 `build?: BulletinBuildSource | null` 추가, `editing`에
    `build: BulletinBuildView | null` 추가. `postPost`·`editPost` 입력에도 같은 필드, `editPost` 반환에
    `build?: BulletinBuildView | null`.

- [ ] **Step 1: 실패하는 테스트** — 위 세 함수의 표를 그대로 단언. `buildSharePickerRows`는 응답이 `ok`가 아니거나
  깨져 있으면 `[]`를 준다("현재 세팅" 줄도 없다).
- [ ] **Step 2: 실패 확인** — `npx vitest run src/adventure/bulletin/buildShareCompose.test.ts`.
- [ ] **Step 3: 구현**
  - `ComposePage`: 본문 입력 위에 "내 세팅 첨부" 단추(공지사항을 고르면 숨기고 고른 값도 비운다). 고른 뒤에는
    "첨부: <이름>" 줄과 "떼기". 수정에서 세팅이 붙어 있으면 처음 상태는 `keep`이고 "첨부된 세팅 유지"라고 보여 준다.
  - `BuildSharePicker`: 열릴 때 프리셋 목록을 받아 줄로 보여 준다. 불러오기 실패 시 다시 시도 단추.
  - `BulletinBoardView`: 작성·수정 요청에 `build` 전달, 수정 응답에 `build`가 있으면 글에 반영.
- [ ] **Step 4: 통과 확인** — `npx vitest run src/adventure/bulletin src/adventure/BulletinBoardView` 관련 테스트.
- [ ] **Step 5: 커밋** — `feat: 게시판 글쓰기에서 내 세팅 첨부`

---

### Task 6: 매뉴얼과 전체 점검

**Files:**
- Modify: `src/app/manual/content/plaza.tsx`(게시판 설명에 세팅 첨부 한 문단)

- [ ] **Step 1: 매뉴얼 문단 추가** — 글쓰기에서 현재 세팅이나 전투 프리셋을 붙일 수 있고, 올린 시점의 스킬·전투 패턴·
  장비가 글에 남으며, 공지사항에는 붙일 수 없다는 내용. 마크다운 기호 없이.
- [ ] **Step 2: 전체 점검**
  - `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` → 오류 0
  - `npx eslint src/lib/bulletinBuildShare.ts src/lib/server/bulletinBuildShare.ts src/app/api/bulletin src/adventure/bulletin src/adventure/BulletinBoardView.tsx src/app/manual/content/plaza.tsx` → 오류 0
  - `npm run check-module-budgets` → 통과
  - `npx vitest run src/components/ui/designSystemBudget.test.ts src/lib src/app/api/bulletin src/adventure/bulletin src/app/manual` → PASS
  - 개발 서버에서 좁은 화면·넓은 화면, 밝은 화면·어두운 화면으로 카드와 고르는 창을 눈으로 확인(패턴 16줄 포함).
- [ ] **Step 3: 커밋** — `docs: 매뉴얼에 게시판 세팅 첨부 안내`
