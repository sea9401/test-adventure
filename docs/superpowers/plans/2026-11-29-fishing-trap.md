# 통발 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 낚시터에 놓아 두면 8시간 동안 90마리가 담기는 통발을 더한다. 손낚시의 규칙과 보상은 바꾸지 않는다.

**Architecture:** 통발 상태는 새 세이브 `fishing-trap.v1` 하나(놓은 낚시터와 시각)다. 담긴 수는 서버 시각으로 계산하고, 어종과 보상은 걷을 때 순수 함수로 한꺼번에 굴려 기존 낚시 세이브(어획물, 진행도, 어보, 지갑)에 더한다. 홈의 오늘의 모험 체크에 항목을 하나 더하면 하단 메뉴 상태와 할 일 점은 같은 자료에서 따라온다.

**Tech Stack:** Next.js(App Router, 이 레포의 `node_modules/next/dist/docs/` 기준), TypeScript, Drizzle + Postgres, Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-29-fishing-trap-design.md`

## Global Constraints

- 수치: 8시간(28,800,000ms), 90마리, 한 마리 320,000ms, 코인 마리당 2, 경험치 효율 0.7(합산 뒤 내림), 어획물 확률 15%.
- 어종은 낚시터의 흔함·보통 등급이고 `condition`이 없는 것만. 등급 비중은 기본값 40:28, 보정 없음.
- 낚시 코인 하루 한도 3,000과 어획물 하루 한도(일반 50, 신선한 35)는 손낚시와 같이 쓰고, 걷는 날(KST) 기준이다.
- 통발에 반영하지 않는 것: 주간 최대어 기록, 연속 낚시, 일일 과제와 의뢰, 진행도의 `catches`·`fishCounts`, 반복 퀘스트,
  직업 숙련도, 명장 산물, 현장 흔적, 길드 탐사, 협동 보스 소환, 작은 물고기 칭호, 핫타임·축제·식당·현장 보너스.
- 사람 확인 없음, 기기 푸시 없음, 마이그레이션·새 테이블·새 크론 없음.
- 플레이어에게 보이는 글에는 줄표와 마크다운을 쓰지 않는다. 새 글씨는 12px(`text-xs`) 이상만 쓴다.
- 레포가 공개 상태다. 커밋과 문서에 계정별 조회 내용을 적지 않는다.
- 모든 커밋은 `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`로 끝낸다. 푸시와 PR은 하지 않는다.

## Review Focus

1. 걷기 요청 두 개가 동시에 오면 한 번만 지급한다(통발 세이브 잠금 뒤 다시 읽기).
2. 코인 한도에 거의 닿은 날 걷으면 남은 만큼만 주고, 버린 몫을 응답에 싣는다(2,990 적립 상태에서 90마리 → 10만 지급).
3. 세이브의 낚시터 값이 틀리거나 `placedAt`이 숫자가 아니면 통발이 없는 것으로 읽는다. `placedAt`이 지금보다 뒤면 0마리다.
4. 자정을 넘겨 걷으면 새 날의 한도에서 차감한다.
5. 낚시 레벨이 한 번에 여러 단계 오르면 넘어간 레벨마다 레벨 보상을 준다. 최고 레벨 계정도 오류 없이 걷는다.

---

## File Structure

- Create `src/adventure/v2/fishingTrap.ts`: 상수, 세이브 읽기, 담긴 수, 낚시터별 어종, 어획 굴림. 화면과 서버가 같이 쓴다.
- Create `src/lib/server/fishing/trapSettlement.ts`: 걷기 한 번의 합산(순수 함수). 난수는 인자.
- Modify `src/lib/server/fishing/coins.ts`: 여러 코인을 한도 안에서 한 번에 더하는 `applyCappedCatchCoins`.
- Modify `src/adventure/v2/fishingStock.ts`: 확률을 인자로 받는 `awardFishingCatchItem`.
- Modify `src/adventure/v2/fishingProgression.ts`: 경험치만 더하는 `addFishingBonusXp`.
- Create `src/app/api/v2/fishing/trap/route.ts`: `GET` 상태, `POST` place·collect.
- Create `src/adventure/v2/FishingTrapCard.tsx`, `src/adventure/v2/useFishingTrap.ts`; Modify `src/app/(game)/town/fishing/page.tsx`.
- Create `src/app/dev/fishing-trap/page.tsx`: 로그인 없이 보는 미리보기.
- Modify `src/lib/server/adventureDashboard.ts`: `fishing_trap_ready` 항목.
- Modify `src/app/manual/content/pastimes.tsx`: 통발 문단.
- Create `docs/content-modification-records/2026-11-29-fishing-trap.md`.

---

### Task 1: 통발 순수 로직

**Files:**
- Create: `src/adventure/v2/fishingTrap.ts`
- Test: `src/adventure/v2/fishingTrap.test.ts`

**Interfaces:**
- Produces:
  - `FISHING_TRAP_KEY = "fishing-trap.v1"`, `FISHING_TRAP_DURATION_MS`, `FISHING_TRAP_CAPACITY = 90`, `FISHING_TRAP_MS_PER_FISH = 320_000`,
    `FISHING_TRAP_COIN_PER_FISH = 2`, `FISHING_TRAP_XP_EFFICIENCY = 0.7`, `FISHING_TRAP_CATCH_ITEM_CHANCE_PCT = 15`
  - `type FishingTrapState = { trap: { spotId: FishingSpotId; placedAt: number } | null }`
  - `parseFishingTrapState(raw: unknown): FishingTrapState`
  - `fishingTrapCaughtCount(placedAt: number, now: number): number`
  - `fishingTrapFullAt(placedAt: number): number`
  - `fishingTrapFishPool(spotId: FishingSpotId): FishId[]`
  - `type FishingTrapCatch = { fishId: FishId; size: number }`
  - `rollFishingTrapHaul(spotId: FishingSpotId, count: number, rng: () => number): FishingTrapCatch[]`

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("담긴 수는 320초에 한 마리씩 늘고 90에서 멈춘다", () => {
  expect(fishingTrapCaughtCount(0, 319_999)).toBe(0);
  expect(fishingTrapCaughtCount(0, 320_000)).toBe(1);
  expect(fishingTrapCaughtCount(0, FISHING_TRAP_DURATION_MS)).toBe(90);
  expect(fishingTrapCaughtCount(0, FISHING_TRAP_DURATION_MS * 3)).toBe(90);
  expect(fishingTrapCaughtCount(1_000, 0)).toBe(0); // 놓은 시각이 지금보다 뒤
});
it("여섯 낚시터 모두 흔함과 보통 등급 어종이 있고 물때 한정 어종은 없다", () => {
  for (const spotId of FISHING_SPOT_IDS) {
    const pool = fishingTrapFishPool(spotId);
    expect(pool.some((id) => FISH[id].tier === "common")).toBe(true);
    expect(pool.some((id) => FISH[id].tier === "uncommon")).toBe(true);
    expect(pool.every((id) => ["common", "uncommon"].includes(FISH[id].tier) && !FISH[id].condition)).toBe(true);
  }
});
it("굴린 어획은 요청한 수만큼이고 모두 그 낚시터의 통발 어종이다", () => { /* count 90, 고정 rng */ });
it("틀린 세이브는 통발 없음으로 읽는다", () => {
  expect(parseFishingTrapState({ trap: { spotId: "nowhere", placedAt: 1 } }).trap).toBeNull();
  expect(parseFishingTrapState({ trap: { spotId: "village_pier", placedAt: "x" } }).trap).toBeNull();
  expect(parseFishingTrapState(null).trap).toBeNull();
});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run src/adventure/v2/fishingTrap.test.ts` → 모듈 없음으로 실패.
- [ ] **Step 3: 구현** — 어종은 `pickFishId(rng, undefined, { allowedFishIds: pool })`, 크기는 `rollFishSize(fishId, rng)`(보정 없음). 낚시터 목록 상수가 없으면 `fishingSpots.ts`의 기존 내보내기를 쓴다.
- [ ] **Step 4: 통과 확인** — 같은 명령, PASS.
- [ ] **Step 5: 커밋** — `feat: 통발 순수 로직`

### Task 2: 한도와 경험치 도우미 넓히기

**Files:**
- Modify: `src/lib/server/fishing/coins.ts`, `src/adventure/v2/fishingStock.ts`, `src/adventure/v2/fishingProgression.ts`
- Test: 각 파일의 기존 테스트 파일에 추가(`coins.test.ts`, `fishingStock.test.ts`, `fishingProgression.test.ts`; 없으면 같은 자리에 만든다)

**Interfaces:**
- Produces:
  - `applyCappedCatchCoins(raw: unknown, amount: number, dayKey: string): { next: FishingWallet; awarded: number }`
  - `awardFishingCatchItem(stock: FishingStock, tier: FishTier, dayKey: string, rng: () => number, chancePct: number): FishingCatchStockRoll`
  - `addFishingBonusXp(state: FishingProgressionState, xp: number): { state: FishingProgressionState; xpGained: number; levelBefore: number; levelAfter: number }`

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("여러 코인을 한도 안에서만 더한다", () => {
  const raw = { coins: 100, catchDay: { date: "2026-11-29", earned: 2_990 } };
  const r = applyCappedCatchCoins(raw, 180, "2026-11-29");
  expect(r.awarded).toBe(10);
  expect(r.next).toEqual({ coins: 110, catchDay: { date: "2026-11-29", earned: 3_000 } });
  expect(applyCappedCatchCoins(raw, 180, "2026-11-30").awarded).toBe(180); // 날이 바뀌면 새 한도
});
it("확률을 받아 어획물을 굴리고 하루 한도를 지킨다", () => {
  const full = { version: 1, items: {}, daily: { date: "d", awarded: { catch_common: 50 } } } as const;
  expect(awardFishingCatchItem(full, "common", "d", () => 0, 15).reason).toBe("daily_cap");
  expect(awardFishingCatchItem(emptyFishingStock(), "common", "d", () => 0.149, 15).awarded).toBe(true);
  expect(awardFishingCatchItem(emptyFishingStock(), "common", "d", () => 0.15, 15).awarded).toBe(false);
});
it("경험치만 더하고 어획 수와 어종별 마릿수는 그대로 둔다", () => {
  const before = { ...emptyFishingProgression(), catches: 7, fishCounts: { carp: 3 } };
  const r = addFishingBonusXp(before, 215);
  expect(r.xpGained).toBe(215);
  expect(r.state.catches).toBe(7);
  expect(r.state.fishCounts).toEqual({ carp: 3 });
  expect(r.levelAfter).toBeGreaterThanOrEqual(r.levelBefore);
});
```

- [ ] **Step 2: 실패 확인** — 세 테스트 파일을 `npx vitest run`으로 실행, 내보내기 없음으로 실패.
- [ ] **Step 3: 구현** — `applyCatchCoin`은 `applyCappedCatchCoins`를, `rollFishingCatchToStock`은 `awardFishingCatchItem`을 부르게 바꾼다(동작 동일). `addFishingBonusXp`는 `addFishingCatchXp`와 같은 `applyLifeXpGain` 경로를 쓴다.
- [ ] **Step 4: 통과 확인** — 세 파일과 `src/app/api/v2/fishing` 아래 기존 테스트가 모두 PASS.
- [ ] **Step 5: 커밋** — `refactor: 낚시 코인·어획물 한도 계산을 여러 마리 단위로`

### Task 3: 걷기 합산

**Files:**
- Create: `src/lib/server/fishing/trapSettlement.ts`
- Test: `src/lib/server/fishing/trapSettlement.test.ts`

**Interfaces:**
- Consumes: Task 1의 `FishingTrapCatch`와 상수, Task 2의 세 함수, `recordCatch`, `fishingXpForCatch`, `fishingLevelRewardCoins`, `fishingWalletWithCoins`.
- Produces:

```ts
export type FishingTrapSettlement = {
  stock: FishingStock; progress: FishingProgressionState; codex: FishCodex; wallet: FishingWallet;
  fishCount: number;
  species: Array<{ fishId: FishId; count: number; bestSize: number; isNewSpecies: boolean }>;
  coinsGained: number; coinsLostToCap: number;
  xpGained: number; levelBefore: number; levelAfter: number; levelRewardCoins: number;
  catchItems: Array<{ id: FishingCatchItemId; name: string; quantity: number }>;
};
export function settleFishingTrap(args: {
  haul: readonly FishingTrapCatch[];
  stockRaw: unknown; progressRaw: unknown; codexRaw: unknown; walletRaw: unknown;
  dayKey: string; now: number; rng: () => number;
}): FishingTrapSettlement;
```

- [ ] **Step 1: 실패하는 테스트 작성** — 각 테스트는 손으로 만든 `haul`을 넣는다.
  - 흔함 2마리와 보통 1마리 → `coinsGained` 6, `xpGained` `Math.floor((3 + 3 + 4) * 0.7)` = 7.
  - 지갑이 `earned: 2_990`이면 90마리에서 `coinsGained` 10, `coinsLostToCap` 170.
  - 일반 어획물이 이미 50이면 흔함 어종에서 어획물이 나오지 않는다(`rng` 0 고정).
  - 어보에 없던 어종은 `isNewSpecies` 참이고 `codex.fish[id].totalCaught`가 마릿수만큼 늘며 `bestSize`는 가장 큰 값이다.
  - 진행도의 `catches`와 `fishCounts`는 바뀌지 않는다.
  - 레벨 1 계정에 경험치가 여러 레벨을 넘기면 `levelRewardCoins`는 넘어간 각 레벨의 `fishingLevelRewardCoins` 합이고, 지갑 코인에는 더해지되 `catchDay.earned`에는 더해지지 않는다.
  - 최고 레벨(`FISHING_LEVEL_CAP`) 진행도에서도 던지지 않고 `levelRewardCoins` 0.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/server/fishing/trapSettlement.test.ts`.
- [ ] **Step 3: 구현** — 진행도는 `parseFishingProgressionWithLevelMigration(...).state`로 읽는다. 어획물은 마리마다 `awardFishingCatchItem(..., FISHING_TRAP_CATCH_ITEM_CHANCE_PCT)`.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat: 통발 걷기 합산`

### Task 4: 통발 요청

**Files:**
- Create: `src/app/api/v2/fishing/trap/route.ts`
- Test: `src/app/api/v2/fishing/trap/route.test.ts`(같은 폴더의 `reel` 테스트가 쓰는 흉내 방식 그대로)

**Interfaces:**
- Consumes: Task 1, Task 3.
- Produces:
  - `GET` → `{ ok: true, serverNow, trap: { spotId, spotName, placedAt, fullAt, caught, capacity: 90 } | null }`
  - `POST { action: "place", spotId }` → 같은 상태 응답. 오류 `already_placed`(409), `bad_spot`(400).
  - `POST { action: "collect", replace?: boolean }` → `{ ok: true, serverNow, trap, result, dailyCatchCoins, progression }`.
    `result`는 `FishingTrapSettlement`에서 세이브 네 개를 뺀 값에 어종 이름을 더한 것이다. 오류 `no_trap`(409), `empty`(409).
  - 그 밖의 `action`은 `bad_request`(400), 로그인 없음은 401.

- [ ] **Step 1: 실패하는 테스트 작성** — 놓기, 이미 놓음, 틀린 낚시터, 통발 없음, 0마리, 중간 걷기(시간을 40마리 분량으로 맞춰 `fishCount` 40), `replace` 참이면 같은 낚시터에 `placedAt`이 지금으로 다시 놓임, 걷은 뒤 `replace` 없으면 `trap` null.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
  - `enforceUserAndIpRateLimit`(`action: "v2:fishing:trap"`, 사용자 30회·IP 180회·60초).
  - 걷기는 한 트랜잭션: `lockSaveForUpdate(FISHING_TRAP_KEY)` → 다시 읽어 담긴 수 계산 → `lockSavesForUpdate`로 어획물·진행도 → 어보 → 지갑 순서 → `settleFishingTrap` → `upsertSaves`.
  - 구현 전에 `grep -rn "FISHING_WALLET_KEY\|FISHING_STOCK_KEY\|FISHING_PROGRESS_KEY\|FISHING_CODEX_KEY" src/app/api src/lib/server`로 이 세이브를 잠그는 다른 요청의 순서를 확인하고, 엇갈리는 곳이 있으면 그 순서에 맞춘다.
  - 어보 숙련 기록: 어종별로 `recordCodexMasteryGameplayBatch`에 `{ category: "fish", entryId, amount: count, bestValue: bestSize, source: "fishing.catch" }`.
  - 경제 기록(`recordEconomyEventSoon`, 트랜잭션 뒤): `life.fishing.trap`(itemKind `activity`, itemId 낚시터, quantity 마릿수), 코인이 있으면 `currency.fishing.trap`(itemKind `fishing_coin`, itemId `trap`), 레벨 보상이 있으면 기존 `reward.fishing.level`, 어획물은 등급별로 `life.fishing.gather`에 `detail.source: "trap"`.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat: 통발 놓기와 걷기 요청`

### Task 5: 통발 카드와 미리보기

**Files:**
- Create: `src/adventure/v2/FishingTrapCard.tsx`, `src/adventure/v2/useFishingTrap.ts`, `src/app/dev/fishing-trap/page.tsx`
- Modify: `src/app/(game)/town/fishing/page.tsx`, `src/app/dev/page.tsx`(미리보기 목록에 한 줄)
- Test: `src/adventure/v2/FishingTrapCard.test.tsx`

**Interfaces:**
- Consumes: Task 4의 응답 모양, Task 1의 상수와 `fishingTrapCaughtCount`.
- Produces:

```ts
export type FishingTrapView = { spotId: FishingSpotId; spotName: string; placedAt: number; fullAt: number } | null;
export type FishingTrapResultView = { /* Task 4의 result */ };
export function FishingTrapCard(props: {
  trap: FishingTrapView; result: FishingTrapResultView | null; loading: boolean;
  defaultSpotId: FishingSpotId;
  onPlace: (spotId: FishingSpotId) => Promise<void>;
  onCollect: (replace: boolean) => Promise<void>;
}): JSX.Element;
export function useFishingTrap(): { trap; result; loading; place; collect };
```

- [ ] **Step 1: 실패하는 테스트 작성** — 세 상태의 글과 버튼:
  - 통발 없음: "통발 놓기" 버튼과 낚시터 여섯 곳 선택.
  - 담기는 중: "지금까지 담긴 물고기 30마리 · 다 차면 90마리", "지금 걷고 다시 놓기". 0마리면 버튼이 꺼져 있다.
  - 가득 참: "통발이 가득 찼습니다", "걷고 다시 놓기", "걷기만".
  - 결과: "낚시 코인 +180", "낚시 경험치 +215", 어획물 이름과 개수, `coinsLostToCap`이 있으면 "오늘 낚시 코인 한도에 닿아 170코인은 받지 못했습니다."
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — `Card`, `Button`, `SURFACE_INSET`을 쓰고 `AutoGatheringCard`의 구조를 따른다. 시각은 응답의 `serverNow`로 기기 시각에 맞춘다(`correctedAutoGatheringReadyAt`와 같은 방식). 카드 아래 두 줄: "통발에 담기는 것: 흔함·보통 등급 어종, 낚시 코인, 낚시 경험치, 일반·신선한 어획물" / "손낚시로만 얻는 것: 희귀 등급 이상 어종과 어획물, 물때 특별 손님, 주간 최대어 기록". 낚시터 화면에서는 `FishingPanel` 아래에 같은 폭(`max-w-[720px]`)으로 두고, 화면 아래 고정 버튼에 가리지 않게 아래 여백을 준다. 12px보다 작은 글씨 금지.
- [ ] **Step 4: 통과 확인** — 카드 테스트와 `npx vitest run src/components/ui/designSystemBudget.test.ts`(이름이 다르면 `grep -rl designSystemBudget src`로 찾는다), `npm run check-module-budgets`.
- [ ] **Step 5: 커밋** — `feat: 낚시터 통발 카드`

### Task 6: 오늘의 모험 체크

**Files:**
- Modify: `src/lib/server/adventureDashboard.ts`
- Test: `src/lib/server/adventureDashboard.test.ts`

**Interfaces:**
- Consumes: Task 1의 `FISHING_TRAP_KEY`, `parseFishingTrapState`, `fishingTrapCaughtCount`, `fishingTrapFullAt`.
- Produces: 활동 `fishing_trap_ready`(group `ready`, tab `life`, title `통발`, href `/town/fishing`, defaultEnabled true).

- [ ] **Step 1: 실패하는 테스트 작성**
  - 통발 없음 → state `completed`, detail "놓은 통발 없음".
  - 담기는 중 → state `in_progress`, detail은 `minutesRemaining` 형식, `readyAt`은 가득 차는 시각.
  - 가득 참 → state `actionable`, detail "통발이 가득 찼습니다".
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — `ADVENTURE_DASHBOARD_SAVE_FALLBACKS`와 `ADVENTURE_ACTIVITY_IDS`에 더하고 `peddlerActivity` 옆에 `fishingTrapActivity(saves, now)`를 둔다. `grep -rn "peddler_ready" src`로 활동 id를 나열한 다른 곳(체크 목록 화면, 테스트)을 찾아 같이 더한다.
- [ ] **Step 4: 통과 확인** — 대시보드 테스트와 `src/adventure/v2/AdventureActivityChecklist.test.tsx`, `src/adventure/v2/MainTabNav` 테스트.
- [ ] **Step 5: 커밋** — `feat: 오늘의 모험 체크에 통발`

### Task 7: 안내서와 변경 기록

**Files:**
- Modify: `src/app/manual/content/pastimes.tsx`(낚시 절)
- Create: `docs/content-modification-records/2026-11-29-fishing-trap.md`(같은 폴더의 `2026-11-23-auto-gathering-reservation.md` 형식)
- Test: `src/app/manual/current-content.test.tsx`

- [ ] **Step 1: 실패하는 테스트 작성** — 안내서 낚시 절에 "통발"과 "8시간", "90마리"가 나오는지.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — 문단 하나와 목록 하나. 수치는 `fishingTrap.ts`의 상수에서 읽어 쓴다. 내용: 낚시터에 놓으면 8시간 동안 90마리, 흔함·보통 등급 어종과 마리당 2코인·경험치 70%·일반과 신선한 어획물 15%, 한도는 손낚시와 같이 씀, 통발로는 얻지 못하는 것.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `docs: 안내서에 통발`

### Task 8: 전체 점검과 실제 동작 확인

- [ ] **Step 1:** `npx vitest run src/adventure/v2 src/lib/server/fishing src/lib/server/adventureDashboard.test.ts src/app/api/v2/fishing src/app/manual` → 모두 PASS.
- [ ] **Step 2:** `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npx eslint`(바뀐 파일), `npm run check-module-budgets`, 디자인 한도 테스트 → 통과.
- [ ] **Step 3:** `/dev/fishing-trap`을 390과 1280 폭, 밝은 화면과 어두운 화면으로 찍어 시안과 나란히 본다.
- [ ] **Step 4:** 임시 Postgres에서 놓기 → 중간 걷기 → 다시 놓기 → 가득 찬 뒤 걷기 → 한도에 닿은 날 걷기 → 동시에 걷기 두 번(한 번만 지급)을 실제 라우트로 확인한다. 임시 테스트 파일은 커밋하지 않는다.
- [ ] **Step 5:** `next dev`가 고친 `AGENTS.md`를 되돌리고 `git status`가 깨끗한지 확인한다.
