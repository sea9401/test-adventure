# 시즌 패스·모험 주화·주화 상점 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 게임에서 벌고 무슨 코인으로도 보탤 수 있는 모험 주화, 그 주화로 사는 주화 상점, 퀘스트 경험치로 올리는 8주 시즌 패스, 품질 재굴림권을 만든다.

**Architecture:** 주화 잔액은 새 테이블 둘(계정·장부)에 두고 장부의 사건 키로 중복 지급을 막는다. 상점 진열과 패스 진행은 `saves_kv` 키 하나씩에 두고, 규칙은 DB 없이 도는 순수 함수(`src/adventure/data/v2/`)로 만든 뒤 서버 경로가 잠금·지급·기록만 맡는다. 주간 주화는 화면을 열 때 이번 주 참여 보상을 바로 넣고(게으른 정산), 월요일 cron이 지난주 참여 보상의 남은 것과 순위 보너스를 넣는다.

**Tech Stack:** TypeScript, Next.js(이 저장소 버전은 `node_modules/next/dist/docs/`를 먼저 읽는다), Drizzle(PostgreSQL, `saves_kv`), vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-13-season-pass-currency-shop-design.md`

## Global Constraints

- 브랜치는 `feat/season-pass-adventure-coin`(`feat/skill-secrets` 053883531 위). 작업 공간은 `/tmp/wt-season-pass`. `/tmp/wt-skill-secrets`는 다른 세션이 쓰므로 건드리지 않는다.
- 푸시, 병합, 배포는 오너 지시 뒤에만. 운영 DB는 읽기 전용 조회만.
- 저장소가 공개다. 판매 수치, 결제자 수, 자동화 탐지 내용을 문서·코드에 적지 않는다.
- 이름: 모험 주화, 주화 상점, 시즌 패스, 협동 주화, 우두머리 핵, 룬 조각. "협동 코인", "미개척지 우두머리 핵"은 쓰지 않는다.
- 값은 설계 문서의 것을 그대로 쓴다. 참여 200·250, 순위 보너스 1위 250·2~3위 150·4~10위 100(축제 11~30위 50, 토벌전 길드 150·100·50), 새로고침 0·150·300·600(이후 600), 경험치 일일 20·주간 100·100이 1단계, 50 + 25단계, 프리미엄 2,500코인.
- 고정 상품은 계정 귀속(협동 주화만 예외, 아래 참고), 오늘의 상품 재료는 거래 가능. 주화와 주화 상품은 선물·거래 대상이 아니다.
- 지급과 구매는 같은 요청이 두 번 와도 한 번만 처리한다(장부 사건 키, 저장 잠금).
- 잠금 순서: `character.v2` → `adventure-coin-shop.v1` 또는 `season-pass.v1` → 주화 계정 행 → 나머지 저장(키 이름 순) → `stamina-potions.v1`(항상 마지막).
- 플레이어 글: 마크다운, 줄표, "v2", 느낌표, 화면 제목 아래 설명 부제 금지. 새 글씨는 `text-xs` 이상. 패널은 `SURFACE_*`·`Card`. 잠긴 칸에 컨테이너 `opacity` 금지. 새 그라데이션·이모지·반투명 금지.
- 승인된 시안(`src/app/dev/adventure-coin-shop/page.tsx`, 8차)의 구조·문구·순서를 그대로 구현한다.
- 무작위 결과가 있는 것(문장 상자, 품질 재굴림권, 오늘의 상품)은 확률이나 규칙을 화면과 매뉴얼에 적는다.
- 시험은 관련 범위만 돌리고 전체(`npx vitest run`, `tsc`, `eslint`)는 마지막 Task에서 돌린다. `tsc`는 `NODE_OPTIONS=--max-old-space-size=4096`.

### 설계 문서가 구현 계획에 맡긴 것(내 결정, 보고 때 알린다)

- 첫 시즌 시작: 2027-01-04(월) 0시(한국 시간). 상수 하나(`SEASON_PASS_FIRST_START_KST`)로 둔다. 시즌은 8주씩 이어서 자동으로 돈다.
- 신규 줄: 단계마다 귀속 스태미나 회복약 2개, 고비(5단계마다, 열 번)마다 숙련 증서 500개. 성장 도약 패키지의 의뢰 보상(증서 5,000)을 옮긴 것이다. 꾸미기 상자는 거래할 수 있는 아이템이라 귀속 보상인 패스에 넣지 않았다(구현하면서 바꿈). 성장 도약 패키지는 첫 시즌이 시작하면 새로 살 수 없다.
- 시즌 한정 칭호: 시즌 1은 "첫 시즌의 모험가"(`season_pass_1`). 칭호가 정의되지 않은 시즌에는 상점에 칭호 칸이 없다.
- 프리미엄 패스는 선물할 수 없다.
- 순위 보너스는 우편이 아니라 주화로 바로 넣고, 주화 얻는 곳 탭에 지난주에 받은 순위 보너스를 한 줄로 알린다.
- 패스 화면은 시안이 없다. 미리보기 페이지의 구조와 주화 상점 시안의 양식으로 만들고 캡처를 보여 확인받는다.

### 설계 문서와 다르게 가는 것(코드를 읽고 확인한 것, 보고 때 알린다)

- **경험치 적립 시점.** 일일·주간 퀘스트에는 퀘스트 하나씩 보상을 받는 경로가 없다(묶음 보상만 있고 완료 여부는 그때그때 계산한다). 그래서 "보상을 받을 때"가 아니라 퀘스트가 채워진 것을 서버가 볼 때(퀘스트 화면, 홈, 묶음 보상, 패스 화면) 넣고, 주기가 넘어가기 직전에 한 번 더 확인해 빠진 것을 넣는다. 한 번도 접속하지 않은 날에 채워진 것도 다음 접속 때 들어간다.
- **주화 지급 방식.** 토벌전 보상 수령은 3회 공격이 조건이라 1회 공격에 200주화를 실을 수 없다. 우편에 실으면 시안의 "주화 얻는 곳"이 주중에 채워지는 모습과도 맞지 않는다. 그래서 참여 보상은 조건을 채운 뒤 주화 상점이나 패스 화면을 열 때 바로 장부에 넣고, 순위 보너스와 못 받은 참여 보상은 월요일 정산이 넣는다.
- **협동 주화의 귀속.** 설계 문서는 협동 주화를 "원래 거래할 수 없다"고 적었지만 실제로는 거래소에서 거래되는 재료다. 귀속 사본을 만들려면 협동 상점, 가방, 거래소, 길드 창고를 같이 고쳐야 한다. 이번에는 일반 재료 그대로 주고 구매 확인 창에 거래 가능하다고 적는다(오늘의 상품과 같은 문구). 귀속으로 바꿀지, 상품에서 뺄지는 오너 결정으로 남긴다.

## Review Focus

1. **날짜가 바뀐 뒤 어제 진열을 보고 누른 구매.** 요청에 진열 키(`날짜:새로고침 횟수`)를 싣고, 서버 진열과 다르면 주화를 쓰지 않고 `display_changed`로 거절한다 → Task 4.
2. **같은 구매 요청이 새로고침 뒤에 다시 온다.** 재고가 다시 찼어도 같은 요청 번호면 한 번만 처리한다 → Task 4.
3. **길드가 없거나 아레나 기록이 없거나 탑을 안 오른 계정.** 주화 얻는 곳과 주간 정산이 0으로 읽고 오류가 나지 않는다 → Task 5.
4. **시즌 경계.** 시즌 마지막 날 채운 퀘스트는 그 시즌 경험치로 들어가고, 시즌이 끝난 뒤 7일 동안 받을 수 있으며, 그 뒤 채운 퀘스트는 새 시즌으로 간다. 유예가 끝난 시즌의 프리미엄 구매는 거절한다 → Task 6, Task 8.
5. **품질을 매길 수 없는 장비와 100% 장비.** 재굴림권을 쓰지 않고 거절한다. 결과 품질이 지금보다 낮으면 지금 굴림을 유지한다 → Task 9.

---

## 파일 구조

| 파일 | 맡는 일 |
|---|---|
| `src/db/schema.ts`, `drizzle/0199_adventure_coin.sql` | 테이블 넷: `adventure_coin_accounts`, `adventure_coin_ledger`, `adventure_coin_weeks`, `mastery_tower_weekly_bests` |
| `src/lib/server/adventureCoinAccount.ts` | 주화 잔액·장부(지급, 사용, 조회) |
| `src/adventure/data/v2/adventureRewards.ts` | 보상 종류 타입과 이름 문구(클라이언트 공용) |
| `src/lib/server/adventureRewardGrants.ts` | 보상을 저장에 넣는 한 곳 |
| `src/adventure/data/v2/adventureCoinShop.ts` | 상품표, 진열 상태, 새로고침·구매 규칙(순수) |
| `src/app/api/v2/adventure-coin-shop/route.ts` | 상점 조회·구매·새로고침 |
| `src/adventure/data/v2/adventureCoinWeekly.ts` | 참여 기준과 순위 보너스 표(순수) |
| `src/lib/server/adventureCoinWeekly.ts`(탑 주간 최고층 기록 `recordMasteryTowerWeeklyBest`도 여기) | 이번 주 진행 읽기, 게으른 정산, 주간 정산, 탑 주간 최고층 기록 |
| `src/adventure/data/v2/seasonPass.ts` | 시즌 일정, 단계표, 보상표, 경험치 적립·수령 규칙(순수) |
| `src/lib/server/seasonPass.ts`, `src/app/api/v2/season-pass/route.ts`, `.../claim/route.ts` | 경험치 적립 연결, 조회, 수령 |
| `src/adventure/data/v2/museunCashItems.ts`, `src/app/api/v2/museun-coin-shop/route.ts` | 주화 상품 넷, 프리미엄 패스, 품질 재굴림권 아이템 |
| `src/adventure/data/v2/qualityReroll.ts`, `src/app/api/v2/me/quality-reroll/route.ts` | 재굴림 규칙과 사용 |
| `src/adventure/v2/AdventureCoinShopView.tsx`, `src/app/(game)/town/coin-shop/page.tsx` | 주화 상점 화면 |
| `src/adventure/v2/SeasonPassView.tsx`, `src/app/(game)/quests/season-pass/page.tsx` | 시즌 패스 화면 |
| `src/app/manual/content/*`, `docs/patch-notes/2026-12-season-pass-draft.md` | 매뉴얼과 패치노트 초안 |

---

### Task 1: 주화 계정과 장부

**Files:**
- Modify: `src/db/schema.ts`(무슨 코인 테이블 뒤에 추가)
- Create: `drizzle/0199_adventure_coin.sql`(`npx drizzle-kit generate --name adventure_coin`으로 만들고 내용 확인), `src/db/adventureCoinMigration.test.ts`
- Create: `src/lib/server/adventureCoinAccount.ts`, `src/lib/server/adventureCoinAccount.test.ts`

**Interfaces:**
- Produces:
  - 테이블 `adventureCoinAccounts(userId pk → users cascade, balance int ≥ 0, createdAt, updatedAt)`
  - 테이블 `adventureCoinLedger(id serial, eventKey unique, userId → users set null, kind, sourceId, delta, balanceAfter ≥ 0, detail jsonb, createdAt)`, 색인 `(userId, id desc)`
  - 테이블 `adventureCoinWeeks(id text pk, settledAt, participants int, totalCoins int)`
  - 테이블 `masteryTowerWeeklyBests(weekId, userId → users cascade, bestFloor int, reachedAt, pk(weekId, userId))`, 색인 `(weekId, bestFloor desc, reachedAt)`
  - `type AdventureCoinKind = "coin_purchase" | "pass_level" | "weekly_participation" | "weekly_rank" | "shop_purchase" | "shop_refresh"`
  - `const ADVENTURE_COIN_EARNED_KINDS = ["pass_level", "weekly_participation", "weekly_rank"] as const`
  - `createAdventureCoinOperations(store: AdventureCoinStore)` → `{ credit, spend }`(시험용 저장소를 끼울 수 있게)
  - `creditAdventureCoins(tx, { userId, coins, eventKey, kind, sourceId?, detail? }): Promise<{ balance: number; duplicate: boolean }>`
  - `spendAdventureCoins(tx, 같은 입력): Promise<{ ok: true; balance: number; duplicate: boolean } | { ok: false; error: "insufficient_coins"; balance: number }>`
  - `getAdventureCoinBalance(executor, userId): Promise<number>`
  - `adventureCoinsEarnedBetween(executor, userId, from: Date, to: Date, kinds?: readonly AdventureCoinKind[]): Promise<number>`(양수 delta 합)

- [ ] **Step 1: 실패하는 시험 작성** (`adventureCoinAccount.test.ts`, 메모리 저장소로)
  - "지급하면 잔액과 장부가 같이 늘어난다": 0에서 200 지급 → `{ balance: 200, duplicate: false }`, 장부 한 줄 `delta 200, balanceAfter 200`.
  - "같은 사건 키는 한 번만 지급한다": 같은 `eventKey`로 두 번 → 둘째는 `{ balance: 200, duplicate: true }`, 장부 한 줄.
  - "잔액이 모자라면 쓰지 않는다": 잔액 100에서 150 사용 → `{ ok: false, error: "insufficient_coins", balance: 100 }`, 장부 변화 없음.
  - "같은 사건 키의 사용은 한 번만 뺀다": 500에서 200 사용 두 번 → 잔액 300, 둘째 `duplicate: true`.
  - "0 이하나 정수가 아닌 양은 던진다".
  - `adventureCoinMigration.test.ts`: SQL 파일에 테이블 넷과 `adventure_coin_ledger_event_key_unique`, `>= 0` 검사가 있다.
- [ ] **Step 2: 실패 확인** `npx vitest run src/lib/server/adventureCoinAccount.test.ts src/db/adventureCoinMigration.test.ts`
- [ ] **Step 3: 스키마 추가, 마이그레이션 생성, 연산 구현.** 계정 행은 `INSERT ... ON CONFLICT DO NOTHING` 뒤 `FOR UPDATE`로 잠그고, 장부를 사건 키로 먼저 찾아 있으면 `duplicate`로 돌려준다.
- [ ] **Step 4: 통과 확인** 같은 명령
- [ ] **Step 5: 커밋** `feat: 모험 주화 계정·장부 테이블과 지급·사용 연산`

### Task 2: 보상 지급 한 곳

**Files:**
- Create: `src/adventure/data/v2/adventureRewards.ts`, `.test.ts`
- Create: `src/lib/server/adventureRewardGrants.ts`, `.test.ts`
- Modify: `src/adventure/data/v2/museunCashItems.ts`(품질 재굴림권 아이템 `quality_reroll_ticket`: 가방 보관, 거래 불가, 값 0, 상점 비판매 목록에 추가, `effect: { kind: "quality_reroll" }`)

**Interfaces:**
- Produces:
  - `type AdventureReward = { kind: "bound_stamina_potion"; count: number } | { kind: "cash_item"; itemId: MuseunInventoryItemId; count: number } | { kind: "mastery_certificate"; count: number } | { kind: "material"; materialId: string; count: number } | { kind: "rune_fragment"; count: number } | { kind: "title"; titleId: string } | { kind: "adventure_support_days"; days: number }`
  - `adventureRewardLabel(reward): string`(예: "귀속 스태미나 회복약 3개", "마법부여서 1장", "숙련 증서 50개", "룬 조각 10개", "월간 모험 지원 7일")
  - `mergeAdventureRewards(rewards): AdventureReward[]`(같은 종류·같은 아이템끼리 합침)
  - `QUALITY_REROLL_TICKET_ITEM_ID = "quality_reroll_ticket"`
  - `grantAdventureRewardsInTx(tx, userId, rewards: readonly AdventureReward[], now: number): Promise<void>`

- [ ] **Step 1: 실패하는 시험** 종류마다 한 번씩: 귀속 회복약은 `stamina-potions.v1`의 귀속 수량에, 가방 아이템은 `character.v2.cashItems`에, 숙련 증서는 `inventory.v2`의 `MASTERY_CERTIFICATE_KEY`에, 재료는 `character.v2.materials`에, 룬 조각은 `skill-secrets.v1.fragments`에, 칭호는 `grantTitleIfMissingInTx` 호출로, 지원 기간은 `character.v2.adventureSupport`의 `activeUntil`이 7일 늘어난다. 빈 목록이면 아무 저장도 잠그지 않는다. 필요한 저장만 잠근다(회복약만 주면 `stamina-potions.v1`만).
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현.** 저장은 `lockSavesForUpdate`로 필요한 키만 한 번에 잠근다. 회복약 저장은 마지막에 따로 잠근다.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** `feat: 주화 상점·패스 보상을 저장에 넣는 공용 지급 함수`

### Task 3: 주화 상점 규칙

**Files:**
- Create: `src/adventure/data/v2/adventureCoinShop.ts`, `.test.ts`

**Interfaces:**
- Consumes: `AdventureReward`(Task 2)
- Produces:
  - `ADVENTURE_COIN_SHOP_SAVE_KEY = "adventure-coin-shop.v1"`, `ADVENTURE_COIN_SHOP_REFRESH_COSTS = [0, 150, 300, 600]`, `ADVENTURE_COIN_RANDOM_SLOTS = 3`
  - `type AdventureCoinGood = { id: string; name: string; price: number; stock: number; art: string; reward: AdventureReward; tradeable: boolean; accountLimit?: number }`
  - `ADVENTURE_COIN_FIXED_GOODS`(시안 순서 11종: `potion1` 50·1, `potion5` 250·1, `potion10` 500·1, `scroll` 200·2, `emblem1` 150·2, `emblem5` 750·1, `cert` 250·2, `reset` 150·1, `coop` 100·1, `rune` 200·2, `reroll` 2,000·1)
  - `adventureCoinSeasonTitleGood(seasonId: string | null): AdventureCoinGood | null`(id `title:<시즌>`, 1,000주화, `accountLimit: 1`)
  - `ADVENTURE_COIN_RANDOM_POOL`(14종: 무리 특화 재료 12종 각 10개 50주화, `v2_unexplored_boss_core` 10개 100, `v2_boss_summon_scroll` 20장 40, 전부 `tradeable: true`)
  - `type AdventureCoinShopState = { day: string; refreshes: number; bought: Record<string, number>; random: string[]; owned: Record<string, number> }`
  - `parseAdventureCoinShopState(raw): AdventureCoinShopState | null`
  - `ensureAdventureCoinShopDay(state, dayKey, rng): { state; changed: boolean }`(날짜가 다르면 `refreshes 0`, `bought {}`, 새 `random`, `owned` 유지)
  - `adventureCoinRefreshCost(refreshes): number`, `refreshAdventureCoinShop(state, rng): AdventureCoinShopState`
  - `adventureCoinShopDisplayKey(state): string`
  - `findAdventureCoinGood(state, goodId, titleGood): AdventureCoinGood | null`
  - `buyAdventureCoinGood(state, good): { ok: true; state } | { ok: false; error: "sold_out" | "already_owned" }`

- [ ] **Step 1: 실패하는 시험**
  - 상품표: 고정 상품 한 벌 값의 합이 3,400(재굴림권·칭호 제외), 무작위 후보 14종이고 모두 `tradeable`, 고정 상품은 협동 주화(`coop`)만 `tradeable: true`이고 나머지는 `false`.
  - 무작위: `drawAdventureCoinRandomGoods`가 서로 다른 셋을 뽑고, 후보마다 뽑힐 확률이 같다(rng를 0~1 고르게 돌려 14종이 같은 횟수).
  - 날짜 넘김: 다른 날짜면 `refreshes 0`, 구매 기록 비움, `owned` 유지.
  - 새로고침 값: 0, 150, 300, 600, 600, 600. 새로고침하면 재고가 다시 차고 `owned`는 그대로.
  - 구매: 재고가 0이면 `sold_out`, 칭호를 이미 샀으면 `already_owned`이고 새로고침 뒤에도 그대로.
  - 귀속: 고정 상품의 `cash_item` 보상은 `MUSEUN_CASH_ITEMS[id].tradeable === false`이고, 회복약은 귀속 종류다.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인** `npx vitest run src/adventure/data/v2/adventureCoinShop.test.ts`
- [ ] **Step 5: 커밋** `feat: 주화 상점 상품표와 진열·새로고침·구매 규칙`

### Task 4: 주화 상점 서버 경로

**Files:**
- Create: `src/app/api/v2/adventure-coin-shop/route.ts`, `route.test.ts`

**Interfaces:**
- Consumes: Task 1~3, `readWeeklyCoinEarnView`(Task 5에서 붙인다. 이 Task에서는 `earn: null`)
- Produces:
  - `GET` → `{ ok, coins, displayKey, refreshes, refreshCost, fixed: GoodView[], random: GoodView[], earn }`, `GoodView = { id, name, price, stock, left, art, tradeable, limitNote?: "계정당 1개", owned?: boolean }`. 날짜가 바뀌었으면 진열을 새로 뽑아 저장한다.
  - `POST { action: "buy", goodId, displayKey, requestId }` → 같은 모양 + `granted: AdventureReward`
  - `POST { action: "refresh", displayKey, requestId }` → 같은 모양
  - 오류: `invalid_json`, `invalid_request`(400), `unknown_good`(400), `display_changed`(409), `sold_out`(409), `already_owned`(409), `insufficient_coins`(400, `coins`, `requiredCoins`)

- [ ] **Step 1: 실패하는 시험** (저장·주화 연산을 흉내 내는 기존 코인 상점 시험과 같은 방식)
  - 마법부여서 구매: 200주화 사용, `character.v2.cashItems.enchant_scroll` 1, 남은 재고 1.
  - 회복약 10개: 귀속 회복약 10, 500주화.
  - 오늘의 상품(우두머리 핵 10개): `character.v2.materials.v2_unexplored_boss_core` 10 증가.
  - 진열 키가 다르면 `display_changed`이고 주화를 쓰지 않는다(Review Focus 1).
  - 같은 `requestId`가 새로고침 뒤에 다시 와도 한 번만 처리한다: 주화 연산이 `duplicate`를 돌려주면 재고와 가방을 건드리지 않는다(Review Focus 2).
  - 주화가 모자라면 `insufficient_coins`이고 재고가 줄지 않는다.
  - 새로고침: 첫 번째는 0주화, 다음은 150. 주화가 모자라면 거절.
  - 칭호: 두 번째 구매는 `already_owned`.
  - 날짜가 바뀐 뒤 `GET`: 진열이 새로 차고 저장된다.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**. 사건 키는 구매 `shop:<requestId>`, 새로고침 `shop-refresh:<requestId>`. 지급은 `grantAdventureRewardsInTx`. 끝난 뒤 `recordEconomyEventSoon`으로 `shop.adventure_coin.buy`, `shop.adventure_coin.refresh`를 남긴다.
- [ ] **Step 5: 커밋** `feat: 주화 상점 조회·구매·새로고침 경로`

### Task 5: 주간 주화

**Files:**
- Create: `src/adventure/data/v2/adventureCoinWeekly.ts`, `.test.ts`
- Create: `src/lib/server/adventureCoinWeekly.ts`, `.test.ts`, `src/lib/server/masteryTowerWeekly.ts`
- Modify: `src/app/api/v2/mastery-tower/attempt/route.ts`(층을 깼을 때 주간 최고층 기록), `src/app/api/cron/fishing-season-rewards/route.ts`(주간 정산 호출), `src/app/api/v2/adventure-coin-shop/route.ts`(`earn` 채움)

**Interfaces:**
- Produces:
  - `type WeeklyCoinContent = "raid" | "arena" | "tower" | "festival"`, `WEEKLY_COIN_CONTENTS`
  - `WEEKLY_PARTICIPATION_GOALS = { raid: [1, 5], arena: [5, 20], tower: [10, 50], festival: [1, 10] }`, `WEEKLY_PARTICIPATION_COINS = [200, 250]`, `WEEKLY_PARTICIPATION_MAX = 1000`
  - `weeklyParticipationCoins(content, value): 0 | 200 | 250`
  - `weeklyRankBonus(content, rank: number | null): number`
  - `type WeeklyCoinProgress = Record<WeeklyCoinContent, { value: number; rank: number | null }>`
  - `readWeeklyCoinProgress(executor, userId, now): Promise<WeeklyCoinProgress>`(토벌전 `value`는 이번 주 공격 횟수, `rank`는 길드 순위)
  - `syncWeeklyParticipationCoins(tx, userId, weekId, progress): Promise<number>`(사건 키 `weekly:<주>:<콘텐츠>:p1`은 200, `:p2`는 50)
  - `settleAdventureCoinWeek(weekId, now): Promise<{ kind: "ok"; participants: number; totalCoins: number } | { kind: "already" }>`(순위 보너스 사건 키 `weekly:<주>:<콘텐츠>:rank`)
  - `settlePreviousAdventureCoinWeek(now)`
  - `recordMasteryTowerWeeklyBest(tx, { userId, weekId, floor, now })`
  - `type WeeklyCoinEarnView = { weekId; earnedThisWeek: number; participation: number; passCoinsThisWeek: number; lastWeekRankBonus: number; rows: Record<WeeklyCoinContent, { value; rank; coins: 0 | 200 | 250 }> }`

- [ ] **Step 1: 실패하는 시험**
  - 표: 토벌전 0회 0, 1회 200, 4회 200, 5회 250. 아레나 4판 0, 5판 200, 20판 250. 탑 9층 0, 10층 200, 50층 250. 축제 0회 0, 1회 200, 10회 250.
  - 순위: 아레나·탑·축제 1위 250, 2·3위 150, 4·10위 100, 11위 0. 축제 11·30위 50, 31위 0. 토벌전 1위 150, 3위 100, 10위 50, 11위 0. 순위 없음 0.
  - 사람별 합계(설계 2절 표): 세 곳 꾸준히 750, 네 곳 최소 800, 네 곳 꾸준히 1,000, 네 곳 모두 1위 1,900.
  - 게으른 정산: 토벌전 3회면 `p1`만, 5회가 되면 `p2`만 더 넣는다. 다시 불러도 0.
  - 길드·아레나 기록·탑 기록·축제 점수가 없는 계정은 모든 값이 0이고 오류가 없다(Review Focus 3).
  - 주간 정산: 정지 중인 계정은 순위에서 빠지고 주화를 받지 않는다. 같은 주를 두 번 돌리면 `already`. 게으른 정산으로 이미 받은 참여 보상은 다시 주지 않는다.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**. 주간 정산은 토벌전을 먼저 정산시키고(`settleExpiredGuildRaids`) 계정마다 작은 트랜잭션으로 넣은 뒤 주 표식을 남긴다. 탑 순위는 최고층이 높은 순, 같으면 먼저 오른 순.
- [ ] **Step 5: 커밋** `feat: 토벌전·아레나·숙련의 탑·생활 축제 주간 주화(참여 보상과 순위 보너스)`

### Task 6: 시즌 패스 규칙

**Files:**
- Create: `src/adventure/data/v2/seasonPass.ts`, `.test.ts`

**Interfaces:**
- Consumes: `AdventureReward`, `RepeatSave`, `RepeatSignals`, `deriveRepeatViews`, `periodStartMs`
- Produces:
  - `SEASON_PASS_SAVE_KEY = "season-pass.v1"`, `SEASON_PASS_FIRST_START_KST = "2027-01-04"`, `SEASON_PASS_WEEKS = 8`, `SEASON_PASS_MAIN_LEVELS = 50`, `SEASON_PASS_MAX_LEVEL = 75`, `SEASON_PASS_XP_PER_LEVEL = 100`, `SEASON_PASS_QUEST_XP = { daily: 20, weekly: 100 }`, `SEASON_PASS_CLAIM_GRACE_MS`(7일), `SEASON_PASS_PREMIUM_PRICE = 2500`, `SEASON_PASS_PREMIUM_ITEM_ID = "season_pass_premium"`
  - `type SeasonPassSeason = { id: string; number: number; startsAt: number; endsAt: number; claimUntil: number }`
  - `seasonPassSeasonAt(now): SeasonPassSeason | null`, `seasonPassSeasonById(id)`, `seasonPassLaunched(now): boolean`, `seasonPassTitleId(seasonId): string | null`
  - `type SeasonPassTrack = "basic" | "premium" | "newbie"`
  - `seasonPassRewards(track, level): { coins: number; items: AdventureReward[] }`
  - `seasonPassLevel(xp): number`
  - `type SeasonPassProgress = { seasonId: string; xp: number; premium: boolean; newbie: boolean; claimed: Record<SeasonPassTrack, number[]>; credited: Record<"daily" | "weekly", { key: string; ids: string[] }> }`
  - `type SeasonPassSave = { seasons: SeasonPassProgress[] }`, `parseSeasonPassSave(raw)`
  - `creditSeasonPassXp({ save, before, after, signals, now, newbie }): { save; gained: number; changed: boolean }`
  - `claimSeasonPass(save, now): { save; grants: { seasonId; track; level; coins; items }[] }`
  - `activateSeasonPassPremium(save, now): { ok: true; save } | { ok: false; error: "no_season" | "already_premium" }`
  - `seasonPassView(save, now)` → 화면용(시즌 번호, 남은 날, 단계, 다음 단계까지 경험치, 줄별 단계 상태, 받을 수 있는 개수)

- [ ] **Step 1: 실패하는 시험**
  - 일정: 2027-01-04 0시(한국 시간) 전에는 시즌 없음, 그때부터 시즌 1, 8주 뒤 시즌 2. `claimUntil`은 끝난 뒤 7일.
  - 단계: 경험치 99는 0단계, 100은 1단계, 7,500 이상은 75단계.
  - 보상표: 기본 줄 50단계 합이 주화 2,500·마법부여서 10·귀속 회복약 30·숙련 증서 500·룬 조각 100·문장 상자 10, 꼬리 25단계 합이 주화 2,500. 프리미엄 합이 주화 2,000·마법부여서 10·회복약 30·숙련 증서 500·룬 조각 100·문장 상자 8·품질 재굴림권 2·지원 14일(1·26단계). 신규 줄 합이 귀속 회복약 100·숙련 증서 5,000·닉네임 상자 1(25단계)·테두리 상자 1(50단계).
  - 적립: 일일 퀘스트 하나를 채우면 20, 다시 불러도 0. 주간 하나 100. 주기가 넘어갈 때 넘어가기 전 주기에서 채운 것 중 아직 안 넣은 것을 넣는다.
  - 시즌 경계(Review Focus 4): 시즌 마지막 날 주기의 퀘스트는 그 시즌에, 새 시즌 첫날 주기의 퀘스트는 새 시즌에 들어간다. 시즌 전에는 적립하지 않는다.
  - 수령: 3단계에서 기본 줄 1~3단계를 받고 다시 받으면 빈 목록. 프리미엄을 5단계에서 켜면 프리미엄 1~5단계가 소급으로 나온다. 신규 대상이 아니면 신규 줄은 안 나온다. 유예가 지난 시즌은 수령할 수 없고 저장에서 빠진다.
  - 프리미엄: 시즌 중에만 켤 수 있고 두 번 켤 수 없다. 유예 기간(시즌 종료 뒤)에는 `no_season`.
  - 주간 경험치 표(설계 4절): 전부 1,780, 묶음 목표만 1,060, 가볍게 480.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**
- [ ] **Step 5: 커밋** `feat: 시즌 패스 일정·단계·보상표와 경험치 적립·수령 규칙`

### Task 7: 시즌 패스 서버 연결

**Files:**
- Create: `src/lib/server/seasonPass.ts`, `.test.ts`, `src/app/api/v2/season-pass/route.ts`, `src/app/api/v2/season-pass/claim/route.ts`, 두 경로의 `route.test.ts`
- Modify: `src/app/api/v2/me/quests/route.ts`, `src/app/api/v2/me/quests/claim-bundle/route.ts`, `src/lib/server/adventureDashboard.ts`(주기 넘김을 저장하기 전에 경험치 적립)

**Interfaces:**
- Consumes: Task 1, 2, 6
- Produces:
  - `syncSeasonPassXp(executor, userId, { before: RepeatSave; after: RepeatSave; signals: RepeatSignals; now: Date }): Promise<number>`(넣을 것이 있을 때만 트랜잭션을 열어 `season-pass.v1`을 잠근다. 신규 여부는 그 시즌 첫 적립 때 `proficiency.v2`의 직업 이력과 지금 직업에 6차 이상이 없는지로 정한다)
  - `GET /api/v2/season-pass` → `{ ok, coins, pass: seasonPassView 결과 }`(조회 때도 적립한다)
  - `POST /api/v2/season-pass/claim` → `{ ok, coins, granted: { coins: number; items: AdventureReward[] }, pass }`, 받을 것이 없으면 409 `nothing_to_claim`

- [ ] **Step 1: 실패하는 시험**: 퀘스트 조회 경로가 주기 넘김 전에 `syncSeasonPassXp`를 부른다. 수령 경로가 단계마다 `pass:<시즌>:<줄>:<단계>` 사건 키로 주화를 넣고 아이템을 한 번에 지급한다. 두 번째 수령은 `nothing_to_claim`. 시즌이 없으면 조회는 `pass: null`.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**
- [ ] **Step 5: 커밋** `feat: 퀘스트 완료를 시즌 패스 경험치로 적립하고 단계 보상을 수령하는 경로`

### Task 8: 무슨 코인 상점 상품

**Files:**
- Modify: `src/adventure/data/v2/museunCashItems.ts`, `src/adventure/data/v2/museunShopGift.ts`, `src/app/api/v2/museun-coin-shop/route.ts`(+시험), `src/adventure/v2/MuseunCoinShopView.tsx`

**Interfaces:**
- Produces: 상품 `adventure_coin_500`, `adventure_coin_1000`, `adventure_coin_3000`, `adventure_coin_5000`(`delivery: "adventure_coin"`, 값 = 주화 수), `season_pass_premium`(`delivery: "season_pass"`, 2,500). 응답에 `adventureCoins`, `seasonPass: { active: boolean; premium: boolean }`, `growthLeapClosed: boolean`.

- [ ] **Step 1: 실패하는 시험**
  - 모험 주화 1,000 구매: 코인 1,000 사용, 같은 트랜잭션에서 주화 1,000 지급(사건 키 `coin-purchase:<purchaseId>`, 종류 `coin_purchase`). 수량은 1만.
  - 시즌 패스 프리미엄: 시즌 중이면 `season-pass.v1`의 이번 시즌 `premium`이 켜진다. 이미 켰으면 409 `already_owned`이고 코인을 쓰지 않는다. 시즌이 없거나 유예 기간이면 409 `no_season`(Review Focus 4).
  - 선물: 주화 상품과 프리미엄 패스는 선물 대상이 아니다.
  - 성장 도약 패키지: 첫 시즌 시작 뒤에는 409 `closed`. 그 전에는 지금처럼 산다.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**. 화면은 시안대로 탭을 모험 지원 / 꾸미기 / 프로필·계정 / 모험 주화로 두고, 프리미엄 패스는 모험 지원 탭의 지원권 둘 다음에 "시즌당 1회" 설명과 함께 놓는다. 시즌이 없으면 프리미엄 칸을 숨긴다.
- [ ] **Step 5: 커밋** `feat: 무슨 코인 상점에 모험 주화 상품과 시즌 패스 프리미엄 추가, 성장 도약 패키지 판매 종료 시점`

### Task 9: 품질 재굴림권

**Files:**
- Create: `src/adventure/data/v2/qualityReroll.ts`, `.test.ts`, `src/app/api/v2/me/quality-reroll/route.ts`, `route.test.ts`
- Modify: 장비 상세 화면(사용 버튼), 가방 소모품 목록

**Interfaces:**
- Produces:
  - `rerollEquipQuality(item: V2Equipment, roll: V2EquipRoll, rng): { ok: true; roll: V2EquipRoll; before: number; after: number } | { ok: false; error: "no_quality" | "max_quality" }`
  - `POST /api/v2/me/quality-reroll { iid }` → `{ ok, before, after, roll, tickets }`, 오류 `no_ticket`, `unknown_item`, `no_quality`, `max_quality`

- [ ] **Step 1: 실패하는 시험**
  - 품질 50% 장비: 결과 품질이 50 이상이다(rng 0으로 돌려도). 각 능력치는 지금 품질 위치 이상에서 나온다.
  - 결과 품질이 반올림으로 낮아지는 경우 지금 굴림을 그대로 돌려준다.
  - 품질 100%는 `max_quality`, 변동 능력치가 없는 장비는 `no_quality`(Review Focus 5).
  - 폭풍 개량(`powerBase`)·강화 수치·제작 품질 같은 굴림 밖 값은 바뀌지 않는다.
  - 경로: 권이 없으면 `no_ticket`, 거절되면 권을 쓰지 않는다. 성공하면 권 1장이 줄고 장비 굴림이 바뀐다.
  - 측정(설계 6절): 최상위 티어 장비에서 50% → 80%까지 평균 2장 안쪽.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**. `rollItemStats(item, rng, { minimumQualityPct: 지금 품질 })`을 쓴다.
- [ ] **Step 5: 커밋** `feat: 품질 재굴림권(지금 품질 이상에서만 다시 굴림)`

### Task 10: 주화 상점 화면

**Files:**
- Create: `src/adventure/v2/AdventureCoinShopView.tsx`, `.test.tsx`, `src/app/(game)/town/coin-shop/page.tsx`
- Modify: `src/app/dev/adventure-coin-shop/page.tsx`(실제 화면을 예시 데이터로 그리게), `src/adventure/v2/V2TownHome.tsx`와 `src/app/(game)/town/page.tsx`(마을 메뉴에 주화 상점), 통합 교환소에서 가는 길

**Interfaces:**
- Consumes: Task 4·5 응답
- Produces: `AdventureCoinShopView({ preview?: 예시 응답 })`

- [ ] **Step 1: 실패하는 시험**: 보유 주화와 이번 주 모은 주화가 보인다. 품절 칸은 "품절", 주화가 모자란 칸은 "주화 부족", 칭호를 가졌으면 "보유 중". 새로고침이 무료면 "새로고침 무료". 구매 확인 창 문구가 귀속 상품과 거래 가능 재료에서 다르다. 주화 얻는 곳 탭의 줄 문구(시안의 "2회 더 공격하면 +50", "참여 보상 다 채움", "5판에 200, 20판에 250")와 "참여 보상 450 / 1,000"이 응답 숫자에서 만들어진다.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**. 시안의 마크업과 문구를 그대로 옮긴다.
- [ ] **Step 5: 화면 확인** 라이트·다크, 390·1280 폭 캡처. 시안과 나란히 본다.
- [ ] **Step 6: 커밋** `feat: 주화 상점 화면(상품·주화 얻는 곳)`

### Task 11: 시즌 패스 화면

**Files:**
- Create: `src/adventure/v2/SeasonPassView.tsx`, `.test.tsx`, `src/app/(game)/quests/season-pass/page.tsx`, `src/app/dev/season-pass/page.tsx`
- Modify: `src/adventure/v2/V2QuestView.tsx`(맨 위에 시즌 패스 줄), 주화 상점의 시즌 패스 줄에서 가는 길

- [ ] **Step 1: 실패하는 시험**: 단계와 다음 단계까지 경험치, 남은 날이 보인다. 받을 것이 있으면 "모두 받기"가 켜진다. 프리미엄이 없으면 프리미엄 줄 보상이 잠김으로 보이고 코인 상점으로 가는 버튼이 있다. 신규 대상이 아니면 신규 줄이 없다. 시즌 전에는 시작일을 알린다.
- [ ] **Step 2~4: 실패 확인, 구현, 통과 확인**. 구조: `SubViewHeader`(도움말에 규칙) → 상태 카드(단계, 경험치 막대, 남은 날, 모두 받기) → 단계 목록(한 카드 안의 줄, 줄마다 기본·프리미엄·신규 칸).
- [ ] **Step 5: 화면 확인** 라이트·다크, 390·1280 폭 캡처.
- [ ] **Step 6: 커밋** `feat: 시즌 패스 화면`

### Task 12: 매뉴얼·패치노트·확률 안내

**Files:**
- Modify: `src/app/manual/content/`의 상점·퀘스트 항목(또는 새 항목), `src/app/manual/current-content.test.tsx`
- Create: `docs/patch-notes/2026-12-season-pass-draft.md`

- [ ] **Step 1**: 매뉴얼에 모험 주화(얻는 곳 표는 코드 상수에서), 주화 상점(상품, 새로고침 값, 귀속, 오늘의 상품 후보 14종과 같은 확률), 시즌 패스(경험치, 단계, 줄 셋, 유예 7일), 품질 재굴림권(규칙), 문장 상자 확률을 적는다. 숫자는 상수를 가져와 쓴다.
- [ ] **Step 2**: 매뉴얼 시험에 새 항목이 실제 값과 맞는지 추가하고 통과 확인.
- [ ] **Step 3**: 패치노트 초안(세부 수치 포함, 운영자 코멘트 머리말 없이).
- [ ] **Step 4: 커밋** `docs: 모험 주화·주화 상점·시즌 패스 매뉴얼과 패치노트 초안`

### Task 13: 격차 측정과 전체 검증

**Files:**
- Create: `src/adventure/data/v2/seasonPassEconomy.test.ts`

- [ ] **Step 1**: 계산 시험(설계 5절 표). 무과금 꾸준히 한 시즌 약 13,000(패스 5,000 + 주간 1,000 × 8), 프리미엄만 15,000(1.2배 안쪽), 패스와 월 5,000주화 구매 25,000(3배 안쪽). 고정 상품 한 벌 3,400.
- [ ] **Step 2**: `npx vitest run`, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npx eslint src`, `npm run check-images`, `npm run check-asset-rights -- --strict`, `bash .claude/skills/anti-slop-ui/scan.sh origin/main`(후보 확인).
- [ ] **Step 3**: 로컬 DB에 마이그레이션을 올려 주화 상점 구매, 새로고침, 퀘스트 적립, 패스 수령을 한 번씩 눌러 본다(로컬 DB를 못 쓰면 그 사실을 보고한다).
- [ ] **Step 4: 커밋** `test: 시즌 패스·주화 격차 계산 시험`

---

## 구현하면서 바뀐 것(2026-12-14)

계획과 다르게 구현한 곳이다. 위 작업 설명과 어긋나면 이 절이 맞다.

- **패스 경험치 적립(Task 6·7)**: 주기를 넘기는 경로마다 적립을 끼워 넣지 않았다. `rolloverRepeatSave`가 넘어가는 주기의 완료 퀘스트를 퀘스트 저장의 `finished`(최대 16건)에 남기고, `creditSeasonPassXp`가 지난 주기 것과 지금 주기 것을 함께 읽어 넣는다. 낚시, 농장 수확, 겨울 말판처럼 퀘스트 화면 밖에서 주기가 넘어가는 경로를 계획이 놓쳤기 때문이다. 서버 함수는 `syncSeasonPass(userId, now, quests?)` 하나이고 `claim-bundle`과 `adventureDashboard`는 건드리지 않았다. 수령할 것이 없을 때의 응답은 400 `nothing_to_claim`이다.
- **장부 사건 키**: 패스 주화는 단계마다가 아니라 줄과 단계 범위마다 한 건(`pass:<시즌>:<줄>:<처음>-<끝>`)이다.
- **탑 주간 최고층 기록(Task 5)**: `masteryTowerWeekly.ts`를 따로 만들지 않고 `adventureCoinWeekly.ts`에 두었다.
- **신규 줄 보상과 칭호 이름**: 위 "설계 문서가 구현 계획에 맡긴 것"에 고쳐 적었다.
- **협동 주화(Task 3)**: 거래소에서 거래되는 재료라 귀속으로 줄 수 없다. 일반 재료로 준다(오너 결정 2026-12-14: 거래 가능한 채로 둔다).
- **프리미엄 패스 값 상수(Task 8)**: 순환 참조를 피하려고 `museunCashItems.ts`에 두었다. 주화 상품과 프리미엄 패스는 선물할 수 없다.
- **주화 상점 화면(Task 10)**: 조회 응답에 시즌 패스 요약(`pass`)을 실었다. 주화를 쓰는 새로고침은 먼저 묻는다(시안에는 없던 확인). 들어가는 길은 마을 메뉴와 하단 메뉴, 무슨 코인 상점의 모험 주화 탭이다. 통합 교환소에는 넣지 않았다.
- **시즌 패스 화면(Task 11)**: 단계 목록은 25단계씩 세 구간으로 나눠 표로 그린다. 신규 줄은 표의 세 번째 열이 아니라 요약 칸 하나다. 수령은 모두 받기 하나뿐이다. 오너가 "조금 더 깔끔하게"를 요청해(2026-12-14) 주화는 열 머리에 한 번만 적고 칸에는 아이템만 한 줄씩 두었으며, 주화만 주는 51~75 구간은 단계를 늘어놓지 않고 줄마다 한 줄로 요약한다.
- **패스 주화(Task 6)**: 오너 결정(2026-12-14)으로 기본 줄 20(꼬리 40), 프리미엄 줄 50(꼬리 100)으로 맞바꿨다. 어느 단계에서나 프리미엄 줄이 더 많아야 한다(시험으로 고정). 격차는 무과금 10,000, 프리미엄만 15,000(1.5배), 패스와 월 5,000주화 25,000(2.5배).
- **품질 재굴림권(Task 9)**: 가방의 장비 상세 창에서 쓴다. 소모품 탭의 사용 단추는 장비 탭으로 옮겨 준다.
