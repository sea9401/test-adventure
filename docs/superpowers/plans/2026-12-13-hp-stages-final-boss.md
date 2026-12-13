# HP 성장 단계와 미개척지 최종 우두머리 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 콘텐츠 다섯 곳의 목표로 여는 HP 성장 단계(0~5), 일곱째 개인 보스 "미답의 왕", 거기서 나오는 SP 열매 VII를 만든다.

**Architecture:** HP 단계는 순수 판정 함수와 `saves_kv` 키 하나로 두고, 레벨업 경로 넷이 열린 단계 수를 레벨업 HP 범위 계산에 넘긴다. 최종 우두머리는 기존 여섯 보스 표(`UNEXPLORED_BOSSES`)에 넣지 않고 별도 모듈로 정의해 개인 보스 틀(소환석, 위험도, 세션 체력, 수령)에 일곱째 종류로 등록한다. 새 전투 코드는 "세션 체력 구간으로 몬스터 프로필을 고른다" 하나다.

**Tech Stack:** TypeScript, Next.js(이 저장소 버전은 `node_modules/next/dist/docs/`를 먼저 읽는다), Drizzle(`saves_kv`), vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-hp-stages-final-boss-design.md`

## Global Constraints

- 브랜치는 `feat/skill-secrets` 위에 이어서 만든다(설계 5절). 작업 공간은 `/tmp/wt-skill-secrets`.
- DB 마이그레이션 없음. 새 저장은 `saves_kv` 키 `hp-growth-stages.v1`과 `character.v2`의 `unexplored.finalBoss`뿐이다.
- 기존 여섯 보스의 전투, 보상, 업적("개인 보스 6종 모두 처치"), 위험도 칭호 합계는 그대로여야 한다.
- 기존 몬스터 수치, MP 성장, 여섯 보스의 고유 기믹은 건드리지 않는다(설계 8절).
- 단계 수를 넘기지 않으면 레벨업 HP 범위가 지금과 같아야 한다(기본값 0).
- 플레이어 글: 마크다운, 줄표, "v2", 느낌표 금지. 능력치 이름은 통일 표기. 새 글씨는 `text-xs` 이상. 패널은 `SURFACE_*`. 잠긴 카드에 컨테이너 `opacity` 금지.
- 보스 그림(`public/images/monster/v2/unexplored-boss-unreached-king.webp`)이 오기 전에는 `image`를 비워 둔다. 참조하지만 없는 그림은 빌드 실패다.
- 운영 DB는 읽기 전용 조회만. 스냅숏은 이름·이메일 없이 받고 분석 뒤 지운다. 문서에 닉네임을 쓰지 않는다.
- 시험은 관련 범위만 돌리고 전체는 마지막 Task에서 돌린다. 푸시, 병합, 배포는 오너 지시 뒤에만.

## Review Focus

1. **저장이 없거나 깨진 계정.** 탑, 성소, 원정, 미개척지 저장 가운데 어느 것이 없어도 0단계로 읽고 오류가 나지 않는다 → Task 1, Task 3의 시험.
2. **기록이 줄어든 계정.** 한 번 열린 단계는 탑 기록이 내려가거나 저장이 지워져도 닫히지 않는다 → Task 1.
3. **레벨업 경로 하나가 빠진다.** 사냥, 경험치 책, 레벨 목표 지급, 개발자 지급 가운데 하나라도 단계 수를 넘기지 않으면 그 경로에서만 조용히 HP가 덜 오른다 → Task 3에서 경로마다 "단계 2일 때 범위가 넓다"를 시험.
4. **조건 없는 계정이 산 소환석을 쓴다.** 거부하고 소환석을 소비하지 않는다 → Task 7.
5. **수령이 두 번 온다.** 같은 세션을 다시 수령해도 열매와 천장 횟수가 한 번만 반영된다. 위험도로 최대 체력이 커진 세션에서도 구간 경계가 그 세션의 최대 체력 기준이다 → Task 6, Task 8.

---

## 설계에서 구체화한 점

- **최종 우두머리를 `UNEXPLORED_BOSSES`에 넣지 않는다.** 그 표의 키 목록(`UNEXPLORED_BOSS_IDS`)을 업적, 위험도 칭호 합계, 고유 장비 제작법, 무리 재료 보상, 탐사망 노드가 모두 돈다. 일곱째를 넣으면 "6종 모두 처치" 업적과 위험도 합계가 바뀐다. 설계 4.8의 "`uniqueDrops`를 없을 수 있음으로 넓힌다"는 그래서 하지 않는다.
- **처치 기록은 칭호 대신 미개척지 저장으로 읽는다.** 여섯 보스는 `character.v2`의 `unexplored.achievementIds`에 `defeat_<보스 id>`가 이미 남는다(소환 위험도 판정이 쓰는 값). 최종 우두머리는 `unexplored.finalBoss = { defeated, bestRisk, fruitPity }`에 남긴다. 설계의 `finalBossFruitPity`는 이 안의 `fruitPity`다.
- **캐릭터 화면의 재계산은 전용 GET 경로로 둔다.** `me/state`는 읽기 전용 묶음이라 저장을 쓰지 않는다. `GET /api/v2/me/hp-growth`가 다시 계산해 저장하고 진행도를 돌려준다. 알림이 한 번만 뜨도록 저장에 `notified`를 둔다.

---

### Task 1: HP 성장 단계 판정 (순수 함수)

**Files:**
- Create: `src/adventure/data/v2/hpGrowthStages.ts`
- Test: `src/adventure/data/v2/hpGrowthStages.test.ts`

**Interfaces:**
- Produces:
  - `HP_GROWTH_STAGE_IDS = ["tower", "sanctuary", "storm", "personal_boss", "final_boss"] as const`, `type HpGrowthStageId`
  - `HP_GROWTH_GOALS = { towerFloor: 70, sanctuaryClears: 80, stormClears: 100 }`
  - `type HpGrowthProgress = { towerBestFloor: number; sanctuaryClears: number; stormClears: number; personalBossDefeated: boolean; finalBossDefeated: boolean }`
  - `type HpGrowthSave = { unlocked: HpGrowthStageId[]; unlockedAt: Partial<Record<HpGrowthStageId, number>>; notified: HpGrowthStageId[] }`
  - `HP_GROWTH_SAVE_KEY = "hp-growth-stages.v1"`
  - `parseHpGrowthSave(raw: unknown): HpGrowthSave` (없거나 깨지면 빈 값, 모르는 id는 버림)
  - `hpGrowthStages(progress: HpGrowthProgress): HpGrowthStageId[]` (지금 기록만으로 이룬 단계)
  - `mergeHpGrowthStages(save: HpGrowthSave, progress: HpGrowthProgress, now: number): { save: HpGrowthSave; newlyUnlocked: HpGrowthStageId[] }` (합집합, 새로 열린 것만 `unlockedAt`에 기록)
  - `hpGrowthStageRows(save, progress): { id; label; current: number; goal: number; done: boolean }[]` (화면용. 라벨: 숙련의 탑, 태초의 성소, 폭풍 원정, 미개척지 개인 보스, 미답의 왕)

- [ ] **Step 1: 실패하는 시험을 쓴다**

```ts
const none = { towerBestFloor: 0, sanctuaryClears: 0, stormClears: 0, personalBossDefeated: false, finalBossDefeated: false };
it("경계값에서 열린다", () => {
  expect(hpGrowthStages({ ...none, towerBestFloor: 69 })).toEqual([]);
  expect(hpGrowthStages({ ...none, towerBestFloor: 70 })).toEqual(["tower"]);
  expect(hpGrowthStages({ ...none, sanctuaryClears: 79 })).toEqual([]);
  expect(hpGrowthStages({ ...none, sanctuaryClears: 80 })).toEqual(["sanctuary"]);
  expect(hpGrowthStages({ ...none, stormClears: 99 })).toEqual([]);
  expect(hpGrowthStages({ ...none, stormClears: 100 })).toEqual(["storm"]);
  expect(hpGrowthStages({ ...none, personalBossDefeated: true, finalBossDefeated: true })).toEqual(["personal_boss", "final_boss"]);
});
it("한 번 열린 단계는 기록이 줄어도 남는다", () => {
  const first = mergeHpGrowthStages(parseHpGrowthSave(undefined), { ...none, towerBestFloor: 70 }, 1000);
  expect(first.newlyUnlocked).toEqual(["tower"]);
  const second = mergeHpGrowthStages(first.save, none, 2000);
  expect(second.save.unlocked).toEqual(["tower"]);
  expect(second.save.unlockedAt.tower).toBe(1000);
  expect(second.newlyUnlocked).toEqual([]);
});
it("저장이 없거나 깨지면 0단계다", () => {
  for (const raw of [undefined, null, 3, "x", { unlocked: "tower" }, { unlocked: ["nope"] }]) expect(parseHpGrowthSave(raw).unlocked).toEqual([]);
});
```

- [ ] **Step 2:** `node_modules/.bin/vitest run src/adventure/data/v2/hpGrowthStages.test.ts` → 모듈 없음으로 실패.
- [ ] **Step 3:** 위 인터페이스대로 구현한다. 숫자 입력은 유한한 정수로 깎고 음수는 0으로 본다.
- [ ] **Step 4:** 같은 명령 → 통과.
- [ ] **Step 5:** 커밋 `feat: HP 성장 단계 판정`.

### Task 2: 레벨업 HP 범위에 단계 반영

**Files:**
- Modify: `src/adventure/data/v2/statGrowth.ts:58-87`(`lifeResourceRangesForProficiency`)
- Test: `src/adventure/data/v2/statGrowth.hpStages.test.ts`

**Interfaces:**
- Consumes: `statGrowthMasteryTotals`, `masteryGrowthTail`(`statGrowthMastery.ts:57`, m ÷ 200,000).
- Produces: `lifeResourceRangesForProficiency(prof, version = LIFE_RESOURCE_GROWTH_VERSION, hpGrowthStages = 0)`. `hpPerLevel`의 이동량(shift)에 `단계 수 × 여섯 스탯 masteryGrowthTail의 평균`을 더한다. 단계 수는 0~5 정수로 깎는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 여섯 스탯 숙련 합이 각각 600,000인 숙련 상태(기존 시험의 숙련 만들기 도우미를 쓴다)에서:
  - 단계 0과 인자 생략의 결과가 `toEqual`로 같다.
  - 단계 2면 `hpPerLevel.min`이 단계 0보다 6 크고(2 × 3.0), `hpPerLevel.mastery.shift`가 6 크다.
  - 단계 5면 30 크다. 단계 9는 5와 같다.
  - `mpPerLevel`, `baseHp`, `baseMp`는 모든 단계에서 같다.
- [ ] **Step 2:** 실행 → 셋째 인자가 없어 실패.
- [ ] **Step 3:** 구현한다. `masteryResourceRange`의 둘째 인자에 더하기만 한다.
- [ ] **Step 4:** 통과 확인. `src/adventure/data/v2/statGrowth*.test.ts`와 `lifeResourceGrowth*.test.ts`도 그대로 통과해야 한다.
- [ ] **Step 5:** 커밋 `feat: 레벨업 HP 범위에 HP 성장 단계 반영`.

### Task 3: 서버 재계산과 레벨업 경로

**Files:**
- Create: `src/lib/server/hpGrowthStages.ts`, `src/app/api/v2/me/hp-growth/route.ts`
- Modify: `src/app/api/v2/dungeon/hunt/huntProficiency.ts:58,152-162`, `src/app/api/v2/dungeon/hunt/huntExecution.ts:1048`, `src/lib/server/expTomeGrant.ts:35,78-84`, `src/lib/server/levelTargetGrant.ts:26,70-80`, 두 지급 함수를 부르는 경로(`src/app/api/v2/me/use-exp-tome/route.ts`, `src/app/api/v2/me/use-cash-item/route.ts`, `src/app/api/v2/dev/grant/route.ts`), `src/app/api/v2/me/state/stateSections.ts:623-632`
- Test: `src/lib/server/hpGrowthStages.test.ts`, 기존 `huntProficiency.test.ts`·`expTomeGrant.test.ts`·`levelTargetGrant.test.ts`에 추가, `src/app/api/v2/me/hp-growth/route.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 2. 저장 키 `MASTERY_TOWER_SAVE_KEY`(`lifetimeBestFloor`), `SANCTUARY_SAVE_KEY`·`STORM_EXPEDITION_SAVE_KEY`(`clears`), `character.v2`의 `unexplored`(`parseUnexploredSave` → `achievementIds`의 `defeat_*`, `finalBoss.defeated`는 Task 6에서 생김: 그 전에는 false).
- Produces:
  - `hpGrowthProgressFromSaves(saves: { tower?: unknown; sanctuary?: unknown; storm?: unknown; unexplored?: unknown }): HpGrowthProgress` (순수)
  - `resolveHpGrowthStages(executor: DbExecutor, userId: string, charSave: { unexplored?: unknown }, now: number): Promise<{ count: number; save: HpGrowthSave; progress: HpGrowthProgress; newlyUnlocked: HpGrowthStageId[] }>` (저장 넷을 읽고, 새로 열렸으면 `hp-growth-stages.v1`을 쓴다)
  - 세 레벨업 함수에 선택 인자 `hpGrowthStages?: number`(기본 0)
  - `GET /api/v2/me/hp-growth` → `{ ok: true, count, rows, newlyUnlocked }`. `newlyUnlocked`는 `unlocked − notified`이고, 돌려준 뒤 `notified`에 넣어 저장한다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `hpGrowthProgressFromSaves({})`가 전부 0·false다. 탑 저장의 `lifetimeBestFloor: 71`, 성소 `clears: 80`, 미개척지 `achievementIds: ["defeat_tracking_weapon"]`이면 각각 반영된다.
  - 세 레벨업 함수: 같은 시드로 `hpGrowthStages: 0`과 생략의 결과가 같고, 숙련이 있는 입력에서 `hpGrowthStages: 2`의 `hpGain`이 0보다 크게 늘어난다(같은 시드).
  - 경로: 로그인 없으면 401. 탑 70층 저장이 있으면 첫 호출 `newlyUnlocked: ["tower"]`, 둘째 호출 `[]`, `count`는 둘 다 1.
- [ ] **Step 2:** 실행해 실패를 확인한다.
- [ ] **Step 3:** 구현한다. 호출부는 레벨이 실제로 오를 때(`levelsGained > 0`)만 `resolveHpGrowthStages`를 부르고 그 `count`를 넘긴다. `stateSections.ts`는 저장된 `hp-growth-stages.v1`의 단계 수만 읽어 현재·다음 생 범위 표시에 넘긴다(쓰지 않는다).
- [ ] **Step 4:** 관련 시험 통과. `tsc --noEmit`.
- [ ] **Step 5:** 커밋 `feat: HP 성장 단계 서버 재계산과 레벨업 반영`.

### Task 4: HP 성장 단계 화면

**Files:**
- Create: `src/adventure/v2/HpGrowthStagesCard.tsx`, `src/adventure/v2/HpGrowthStagesCard.test.tsx`
- Modify: 캐릭터 성장 화면(레벨업 HP 범위를 보여 주는 컴포넌트. `stateSections.ts`의 `currentResourceRanges`를 받는 곳을 찾아 그 아래에 둔다), `/dev` 미리보기에 카드 추가

**Interfaces:**
- Consumes: `GET /api/v2/me/hp-growth`의 `{ count, rows, newlyUnlocked }`.
- Produces: `<HpGrowthStagesCard />`. 제목 "HP 성장 단계 n/5", 줄마다 라벨과 진행도(`64/70층`, `82/80회`, `처치`·`미처치`). 열린 줄은 `✓`. 새로 열린 단계가 있으면 `notifySystem("HP 성장 단계가 열렸습니다. 다음 레벨업부터 HP가 더 오릅니다.", "success")`를 한 번 띄운다.

- [ ] **Step 1:** 시험: 단계 2/5와 다섯 줄이 보인다. `newlyUnlocked`가 있으면 알림 문구가 한 번 호출된다. 불러오기 실패면 `LoadErrorBanner`.
- [ ] **Step 2~4:** 실패 확인 → 구현(`SURFACE_CARD`, `text-xs` 이상, 배지·색 추가 없음) → 통과.
- [ ] **Step 5:** `bash .claude/skills/anti-slop-ui/scan.sh`, `designSystemBudget.test.ts`, 모듈 예산. 라이트·다크 캡처를 세션 임시 폴더에 남긴다.
- [ ] **Step 6:** 커밋 `feat: HP 성장 단계 화면`.

### Task 5: SP 열매 VII

**Files:**
- Modify: `src/adventure/data/v2/spFruit.ts`(등급 목록, 정의, 재료, 머리말 주석의 "+20" → "+23"), 등급을 손으로 나열한 곳(`grep -rn "sp_fruit_6\|SP_FRUIT_TIERS\|spFruitUsed" src`로 찾는다: `V2CodexView.tsx`, `V2InventoryView.tsx`, `use-sp-fruit/route.ts`, `stateSections.ts`, `admin/stats/route.ts`, `admin/balance-telemetry/route.ts`, `v2Skills.ts` 등)
- Test: `src/adventure/data/v2/spFruit.test.ts`, `src/app/api/v2/me/use-sp-fruit/route.test.ts`

**Interfaces:**
- Produces: `SP_FRUIT_TIERS = [1, 2, 3, 4, 5, 6, 7]`, `SP_FRUIT[7] = { materialId: "sp_fruit_7", name: "SP 열매 VII", useCap: 3, spPerUse: 1 }`, 재료 설명 "미답의 왕을 토벌하고 얻는 결정. 사용하면 SP 최대치가 영구히 +1 오른다(캐릭터당 3회). 거래 가능."

- [ ] **Step 1:** 시험: 사용 한도 합계가 23이다. 등급 7을 세 번 쓰면 SP 예산이 3 오르고 넷째는 거부된다. `spFruitUsed`에 `"7"`이 없는 옛 저장이 0으로 읽힌다. 모험의 서와 관리자 통계의 등급 목록에 VII가 있다.
- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과. `tsc`가 `Record<SpFruitTier, …>` 빠진 곳을 잡아 준다.
- [ ] **Step 5:** 커밋 `feat: SP 열매 VII`.

### Task 6: 최종 우두머리 정의 (순수 함수)

**Files:**
- Create: `src/adventure/data/v2/unexploredFinalBoss.ts`, `src/adventure/data/v2/unexploredFinalBoss.test.ts`
- Modify: `src/adventure/data/v2/unexploredState.ts:75-90,227,269`(`finalBoss` 필드와 파서)

**Interfaces:**
- Consumes: `UNEXPLORED_BOSSES`(여섯 보스의 `monster`), `UNEXPLORED_BOSS_IDS`, `UNEXPLORED_BOSS_CORE_MATERIAL`.
- Produces:
  - `UNEXPLORED_FINAL_BOSS_ID = "unreached_king"`, `UNEXPLORED_FINAL_BOSS = { id, name: "미답의 왕", summonMaterialId: "v2_unexplored_unreached_king_summon_stone", titleId: "v2_unexplored_unreached_king", sharedMaxHp: 63_180_000, anchorDepth: 120, traits }`
  - `UNEXPLORED_FINAL_BOSS_STONE_COST = { bossCore: 30, gold: 10_000_000 }`
  - `UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER = ["tracking_weapon", "toxic_blood_lord", "glacial_colossus", "invincible_fortress", "skyward_crystal_eye", "immortal_berserker"]`
  - `finalBossSegmentIndex(hp: number, maxHp: number): 0 | 1 | 2 | 3 | 4 | 5` = `min(5, floor((1 − hp ÷ maxHp) × 6))`, 잘못된 입력은 0
  - `finalBossSegmentMonster(index): Monster` (그 보스의 `monster`를 이름만 "미답의 왕"으로 바꿔 돌려준다)
  - `canSummonFinalBoss(achievementIds: readonly string[]): { ok: boolean; defeated: number }` (여섯 `defeat_*`가 모두 있으면 ok)
  - `FINAL_BOSS_FRUIT_BASE_PCT = 4`, `FINAL_BOSS_FRUIT_PER_RISK_PCT = 0.4`, `FINAL_BOSS_FRUIT_RISK_CAP = 10`, `FINAL_BOSS_FRUIT_PITY = 25`
  - `finalBossFruitChancePct(riskTier: number): number`
  - `rollFinalBossFruit(pity: number, riskTier: number, rng: () => number): { fruit: 0 | 1; pity: number }`
  - `type UnexploredFinalBossState = { defeated: boolean; bestRisk: number; fruitPity: number }`, `parseUnexploredFinalBoss(raw): UnexploredFinalBossState`, `UnexploredSave.finalBoss`

- [ ] **Step 1: 실패하는 시험을 쓴다**

```ts
it("세션 체력 구간", () => {
  const max = 63_180_000;
  expect(finalBossSegmentIndex(max, max)).toBe(0);
  expect(finalBossSegmentIndex(max - max / 6 + 1, max)).toBe(0);
  expect(finalBossSegmentIndex(max - max / 6, max)).toBe(1);
  expect(finalBossSegmentIndex(1, max)).toBe(5);
  expect(finalBossSegmentIndex(0, max)).toBe(5);
  expect(finalBossSegmentIndex(max * 1.5, max * 1.5)).toBe(0); // 위험도로 커진 세션
  expect(new Set([0, 1, 2, 3, 4, 5].map((i) => finalBossSegmentMonster(i).atk)).size).toBeGreaterThan(1);
});
it("소환 조건", () => {
  expect(canSummonFinalBoss([])).toEqual({ ok: false, defeated: 0 });
  expect(canSummonFinalBoss(UNEXPLORED_BOSS_IDS.slice(0, 5).map((id) => `defeat_${id}`))).toEqual({ ok: false, defeated: 5 });
  expect(canSummonFinalBoss(UNEXPLORED_BOSS_IDS.map((id) => `defeat_${id}`)).ok).toBe(true);
});
it("열매 확률과 천장", () => {
  expect(finalBossFruitChancePct(0)).toBe(4);
  expect(finalBossFruitChancePct(10)).toBe(8);
  expect(finalBossFruitChancePct(60)).toBe(8);
  expect(rollFinalBossFruit(0, 0, () => 0.99)).toEqual({ fruit: 0, pity: 1 });
  expect(rollFinalBossFruit(24, 0, () => 0.99)).toEqual({ fruit: 0, pity: 25 });
  expect(rollFinalBossFruit(25, 0, () => 0.99)).toEqual({ fruit: 1, pity: 0 });
  expect(rollFinalBossFruit(7, 0, () => 0.01)).toEqual({ fruit: 1, pity: 0 });
});
it("저장에 finalBoss가 없으면 처치 전이다", () => {
  expect(parseUnexploredSave({}).finalBoss).toEqual({ defeated: false, bestRisk: 0, fruitPity: 0 });
});
```

- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과. `unexploredState` 시험과 `UNEXPLORED_BOSS_IDS.length === 6` 시험이 그대로 통과해야 한다.
- [ ] **Step 5:** Task 3의 `hpGrowthProgressFromSaves`가 `finalBoss.defeated`를 읽게 잇고 시험 한 줄을 더한다.
- [ ] **Step 6:** 커밋 `feat: 미개척지 최종 우두머리 정의`.

### Task 7: 소환석 제작과 소환

**Files:**
- Modify: `src/adventure/data/v2/unexploredBosses.ts`(소환석 재료 등록), `src/adventure/data/v2/coopBosses.ts:1163-1196`(일곱째 종류 등록), `src/lib/server/unexploredBossCraft.ts`, `src/app/api/v2/unexplored/craft/route.ts`, `src/app/api/v2/unexplored/summon/route.ts:46-110`
- Test: 각 경로의 `route.test.ts`, `src/lib/server/unexploredBossCraft.test.ts`, `src/adventure/data/v2/coopBosses.test.ts`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - 재료 `v2_unexplored_unreached_king_summon_stone`(이름 "미답의 왕 소환석", 거래 가능).
  - 개인 보스 종류 `unreached_king`: `rewardMode: "unexplored_personal"`, `visibilityLocked: true`, `sharedMaxHp: 63_180_000`, `uniqueIds: []`, `enrageStages: []`, `segments: UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER`(새 선택 필드).
  - `craftUnexploredFinalBossStone(character, requestId)`: 우두머리 핵 30개와 골드 1,000만(소지금 + 은행). 탐사망 노드 조건 없음. 오류는 `insufficient_material` · `insufficient_gold` · `request_conflict`.
  - 소환: `bossId: "unreached_king"`이면 `canSummonFinalBoss`가 false일 때 403 `final_boss_locked`와 `defeated`를 돌려주고 소환석을 쓰지 않는다. 위험도 한도는 `maxSelectableBossRisk({ defeated: finalBoss.defeated, best: finalBoss.bestRisk })`.

- [ ] **Step 1:** 시험: 핵 29개면 제작 거부, 30개와 골드면 성공하고 핵 30·골드 1,000만이 빠진다. 같은 요청 id 재시도는 한 번만 만든다. 다섯 보스만 잡은 계정의 소환은 403이고 소환석 수가 그대로다. 여섯을 잡은 계정은 세션이 생기고 소환석이 1 줄어든다. 처치 전에는 위험도 1을 고를 수 없다. 기존 여섯 보스의 제작·소환 시험은 그대로 통과한다.
- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과.
- [ ] **Step 5:** 커밋 `feat: 미답의 왕 소환석과 소환`.

### Task 8: 구간 전투와 수령

**Files:**
- Modify: `src/adventure/data/v2/coopBosses.ts:1550-1575`(`coopBossForBattle`), `src/app/api/v2/coop/claim/route.ts:163-300`
- Test: `src/adventure/data/v2/coopBosses.finalBoss.test.ts`, `src/app/api/v2/coop/claim/route.finalBoss.test.ts`

**Interfaces:**
- Consumes: Task 5~7, Task 3의 `resolveHpGrowthStages`.
- Produces:
  - `coopBossForBattle`: 종류에 `segments`가 있으면 `kind.base` 대신 `finalBossSegmentMonster(finalBossSegmentIndex(currentHp, sharedMaxHp))`를 쓴다. 나머지 계산(위험도 배율, 남은 체력에서 시작)은 그대로다. 돌려주는 값에 `segment?: number`(1~6)를 더한다.
  - 수령: 종류가 `unreached_king`이면 여섯 보스 분기 앞에서 따로 처리한다. `rollFinalBossFruit(finalBoss.fruitPity, riskTier, Math.random)` → 열매면 `sp_fruit_7` 1개. `finalBoss = { defeated: true, bestRisk: max(이전, riskTier), fruitPity }`. 칭호 `v2_unexplored_unreached_king`. `adventure-log.v2`의 `coopBossKinds`에 추가. 우두머리 핵·무리 재료·고유 장비는 주지 않는다. 끝에 `resolveHpGrowthStages`를 불러 다섯째 단계를 연다.
  - 수령 기록 `{ rewardMode: "unexplored_personal", final: true, riskTier, spFruit: 0 | 1, fruitPity }`.

- [ ] **Step 1:** 시험: 체력이 구간 경계를 넘으면 전투 몬스터의 수치가 바뀌고 `segment`가 2가 된다. 여섯 보스 종류는 `segment`가 없고 결과가 이전과 `toEqual`로 같다(대표 한 종류). 수령: 난수 0.01이면 열매 1개와 `fruitPity: 0`, 0.99면 열매 없이 `fruitPity + 1`. 같은 세션을 다시 수령하면 `alreadyClaimed`이고 재료와 `fruitPity`가 그대로다. 수령 뒤 `hp-growth-stages.v1`에 `final_boss`가 있다. 소환자가 아닌 계정은 403.
- [ ] **Step 2~4:** 실패 확인 → 구현 → 통과. 수령 경로가 길어지면 최종 우두머리 분기를 `src/lib/server/unexploredFinalBossClaim.ts`로 뺀다(모듈 예산).
- [ ] **Step 5:** 커밋 `feat: 미답의 왕 구간 전투와 보상`.

### Task 9: 최종 우두머리 화면

**Files:**
- Create: `src/adventure/v2/unexplored/UnexploredFinalBossCard.tsx`(+ 시험)
- Modify: `src/adventure/v2/V2UnexploredTreeView.tsx:1149,1311`(목록과 제작 구역에 한 줄씩), `src/adventure/v2/coop/CoopRewardTable.tsx`, `src/adventure/v2/coop/V2CoopBossDetailView.tsx`(구간 표시), `src/adventure/v2/coop/V2CoopBossListView.tsx`, `/dev` 미리보기

**Interfaces:**
- Consumes: Task 6~8.
- Produces: `<UnexploredFinalBossCard defeatedCount maxRiskTier stones onCraft onSummon />`.
  - 조건 전: 잠긴 카드(배경 불투명, 글자 색으로 표시), "여섯 우두머리를 모두 처치하면 열립니다 (n/6)". 소환석 제작은 조건 전에도 할 수 있다.
  - 보상표: "SP 열매 VII 4% (위험도 1마다 +0.4%p, 위험도 10에서 8%) · 25번 연속으로 못 얻으면 다음 처치에서 확정", "첫 처치: HP 성장 단계".
  - 전투 화면: "구간 n/6 · <그 구간 보스 이름>의 모습".

- [ ] **Step 1~4:** 시험(잠김 문구, 조건 뒤 소환 버튼, 보상표 문구, 구간 표시) → 구현 → 통과.
- [ ] **Step 5:** 슬롭 검사, `designSystemBudget`, 모듈 예산(`V2UnexploredTreeView.tsx`는 빠듯하므로 줄 수를 확인한다), 라이트·다크·휴대폰 폭 캡처.
- [ ] **Step 6:** 커밋 `feat: 미답의 왕 화면`.

### Task 10: 측정과 확정표

**Files:**
- Create: `scripts/sim-hp-growth-stages.ts`(`sim/hp-growth-tail` 브랜치의 `scripts/sim-hp-growth-tail.ts`를 가져와 단계 수를 받게 고친다), `docs/superpowers/reports/2026-12-hp-stages-final-boss-measure.md`
- Modify: 확정값에 따라 `hpGrowthStages.ts`의 목표, `unexploredFinalBoss.ts`의 수치

- [ ] **HP 단계(설계 3.5):** 단계 1~5의 다음 생 Lv.100 HP(지금, 180일 뒤). 성소 최고 가산치, 투기장 한 방 비율, 탑·미개척지·협동 보스 영향. 직업 밸런스 기준 시뮬 셋(`tier7ExpansionBalanceSim`, `lightningRuneBalanceSim`, `unexploredSpecialtyBalanceSim`). 한 단계 넘게 뛰는 지표가 있으면 단계당 폭을 줄인다(설계 9절).
- [ ] **목표 숫자:** 7일 접속 Lv.100의 탑 최고 층, 성소·원정 누적 완주 분포를 읽기 전용으로 다시 조회해 70층·80회·100회가 절반 선인지 본다.
- [ ] **최종 우두머리 난이도(설계 4.3):** 여섯 보스를 모두 잡은 계정(익명 스냅숏)으로 위험도 0과 10의 처치 여부와 드는 공격 수를 잰다. 절반 이상이 위험도 0을 잡도록 세션 체력을 맞춘다.
- [ ] **소환 속도(설계 4.4):** 우두머리 핵 재고와 하루 수급을 조회해 핵 30개가 "2~3일에 한 번"인지 본다. 첫 열매까지 한 달, 세 개까지 석 달이 되는지 확률과 천장으로 계산한다.
- [ ] **SP +3:** 비결 측정의 대표 빌드에 SP +3 구성을 넣어 처치 속도·토벌·아레나 변화를 잰다.
- [ ] 확정표를 보고서에 쓰고 회귀 시험(`hpGrowthStages.test.ts`, `unexploredFinalBoss.test.ts`의 상수)을 맞춘다. 스냅숏 파일을 지운다. 오너에게 보인다.
- [ ] 커밋 `feat: HP 성장 단계·미답의 왕 수치 확정`.

### Task 11: 문서, main 반영, 전체 시험

- [ ] 안내서: 성장 공식에 HP 성장 단계의 식과 다섯 목표(수치는 코드 상수를 import), 미개척지 개인 보스에 미답의 왕, SP 열매 표에 VII. 내용 수정 기록.
- [ ] 패치노트 초안(`docs/patch-notes/2026-12-skill-secrets-draft.md`에 2·3묶음 절을 더한다. 세부 수치 공개, 운영자 코멘트는 머리말 없이).
- [ ] 보스 그림 사양을 오너에게 전한다(설계 4.7). 그림이 오면 `image`를 채우고 `npm run check-images`.
- [ ] `git merge origin/main` 뒤 충돌 정리.
- [ ] 전체: `npx vitest run`, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npx eslint .`, 모듈 예산, `designSystemBudget`, 슬롭 검사, `npm run check-images`.
- [ ] 커밋. 푸시, 병합, 배포는 오너 지시를 기다린다.
