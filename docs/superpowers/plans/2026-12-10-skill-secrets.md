# 비결 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> 이 저장소에서는 오너가 서브에이전트를 요청하지 않았으므로 executing-plans로 인라인 실행한다(AGENTS.md).

**Goal:** 미개척지 무리별 `비결 탐색` 노드에서 비결을 얻고, 3칸에 끼워 스킬 하나의 규칙을 바꾸며, 합성·분해·제작·거래로 꾸준히 모으게 한다.

**Architecture:** 종류표와 순수 계산(드롭·합성·칸)은 `src/adventure/data/v2/skillSecret*.ts`에 두고 서버와 화면이 같이 쓴다. 저장은 `saves_kv`의 새 키 `skill-secrets.v1`이고, 전투는 `PlayerCombat.skillSecrets`에 실린 `{kindId, value}`를 엔진의 해당 스킬 판정 지점에서 읽는다. 서버 연결은 사냥(드롭), 새 API, 거래소, 프리셋 네 곳이다.

**Tech Stack:** Next.js App Router(이 저장소 버전, 코드 전에 `node_modules/next/dist/docs/` 확인), TypeScript, vitest(jsdom), Drizzle, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-10-skill-secrets-design.md`

## Global Constraints

- 작업 공간 `/tmp/wt-skill-secrets`, 브랜치 `feat/skill-secrets`. 푸시·PR·배포는 오너 지시 전 금지.
- 칸 3개, 같은 스킬 비결은 한 칸만, 대상 스킬을 장착하지 않으면 효과 없음, 아레나 포함 모든 전투.
- 드롭 1/1,500(비결 탐색 노드를 찍은 무리의 특화 몬스터 승리만), 등급 가중치 하급 7600 · 중급 2000 · 상급 400 · 극의 5, 무리 안 종류 균등, 수치 범위 안 균등. 다른 보상 노드·`rare_copy` 영향 없음.
- 합성 같은 무리·같은 등급 3개 → 위 등급 1개(종류·수치 무작위), 성공 20% / 5% / 1%, 실패 시 재료·비용 소멸, 결과는 묶이지 않음.
- 분해 조각 1 / 5 / 80 / 400, 제작 조각 40 / 150 / 280 / 8,000, 합성·제작 1회 골드 1,000,000 + 그 무리 특화 재료 10개(소지금 먼저, 모자라면 은행: `spendGoldWalletFirstWithBank`). 기록 `sink.skill_secret.merge` / `sink.skill_secret.craft`.
- 처음 낄 때 귀속(확인 문구 `끼면 계정에 묶여 거래할 수 없습니다.`), 보유 한도 500(거래소 구매·우편 수령·제작만 막고 드롭은 받음), 조각 한도 없음, 은행 보관 없음.
- 극의 획득(드롭·합성) 전체 소식: `<이름>님이 <종류 이름> 비결(극의)을 얻었습니다.`
- 화면은 시안 승인 뒤 구현한다(Task 14 게이트). 표면 `SURFACE_*`, 장비 그림 대신 선 아이콘, 문구에 "v2"·과장·줄표 연결 없음, 12px 미만 글씨 금지.
- 모듈 예산(`scripts/module-budgets.mjs`)을 올리지 않는다. 꽉 찬 파일(`combatShared.ts` 2,110, `huntExecution.ts` 1,280)에 줄을 더해야 하면 같은 커밋에서 옆의 독립 함수를 새 모듈로 옮겨 자리를 만든다.
- 비결이 없는 전투는 지금과 결과가 같아야 한다(고정 시드 비교).
- 수치는 시작값이고 Task 12 측정 뒤 확정표로 오너 승인을 받는다.

**스펙과 다르게 하는 것 하나:** 스펙 8절은 "정의" 종류를 전투 전에 스킬 정의 사본으로 바꾼다고 적었다. 그런데 엔진은 41곳에서 전역 `V2_SKILLS[id]`를 직접 읽어서, 사본을 쓰려면 그 41곳을 모두 고쳐야 한다. 그래서 "정의"·"판정" 모두 해당 스킬 값을 읽는 지점에서 `skillSecretValue(player.skillSecrets, kindId)`로 값을 바꾼다. 정의/판정 구분은 종류표 문서용으로만 남긴다.

## Review Focus

1. 비결을 낀 뒤 대상 스킬을 빼거나 직업을 바꾼 경우: 오류 없이 효과만 꺼지고, 화면에 장착 안내 한 줄이 나와야 한다. Task 5와 Task 9에서 시험한다.
2. 같은 비결을 두 요청이 동시에 합성·분해·등록하는 경우: 저장 행을 잠그고 읽으므로 두 번째 요청은 `not_found`로 실패해야 하고, 골드가 두 번 빠지면 안 된다. Task 8에서 시험한다.
3. 보유 500개에서 드롭이 나는 경우: 받아야 한다. 제작·구매·우편은 `cap`으로 막혀야 한다. Task 2, Task 7, Task 8, Task 11에서 시험한다.
4. 묶인·잠긴·장착 중인 비결을 거래소에 올리는 경우: 거부해야 한다. 거래소에 올린 비결은 목록·칸·합성 재료에서 빠져야 한다. Task 11에서 시험한다.
5. 프리셋을 불러올 때 저장된 비결이 이미 분해·판매·합성으로 없어졌거나 다른 칸과 스킬이 겹치는 경우: 그 칸만 비우고 나머지는 적용해야 한다. Task 10에서 시험한다.

---

### Task 1: 종류표와 상수

**Files:**
- Create: `src/adventure/data/v2/skillSecrets.ts`
- Test: `src/adventure/data/v2/skillSecrets.test.ts`

**Interfaces:**
- Produces:
  - `type SkillSecretGrade = "low" | "mid" | "high" | "apex"`, `SKILL_SECRET_GRADES`, `SKILL_SECRET_GRADE_LABEL` (`하급/중급/상급/극의`)
  - `type SkillSecretKindId` (아래 36개 문자열 합)
  - `type SkillSecretKind = { id; poolId: UnexploredPoolId; skillId: V2SkillId; name: string; mode: "definition" | "judgement"; ranges: Record<SkillSecretGrade, readonly [number, number]>; step: 1 | 0.1; lowerIsBetter?: true; effectText: (value: number) => string }`
  - `SKILL_SECRET_KINDS: readonly SkillSecretKind[]`, `skillSecretKind(id): SkillSecretKind | undefined`, `skillSecretKindsForPool(poolId): readonly SkillSecretKind[]`, `isSkillSecretKindId(value): value is SkillSecretKindId`
  - 상수 `SKILL_SECRET_SLOT_COUNT = 3`, `SKILL_SECRET_DROP_CHANCE = 1 / 1500`, `SKILL_SECRET_GRADE_WEIGHTS = { low: 7600, mid: 2000, high: 400, apex: 5 }`, `SKILL_SECRET_MERGE_SUCCESS = { low: 0.2, mid: 0.05, high: 0.01 }`, `SKILL_SECRET_DISMANTLE_FRAGMENTS = { low: 1, mid: 5, high: 80, apex: 400 }`, `SKILL_SECRET_CRAFT_FRAGMENTS = { low: 40, mid: 150, high: 280, apex: 8000 }`, `SKILL_SECRET_ACTION_GOLD = 1_000_000`, `SKILL_SECRET_ACTION_MATERIAL = 10`, `SKILL_SECRET_ITEM_CAP = 500`

종류 ID·대상 스킬·범위(스펙 4절 그대로, 한 값은 `[n, n]`):

| id | 이름 | 무리 | 대상 스킬 | 방식 | 하급 | 중급 | 상급 | 극의 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gyeolsa | 결사 | iron_legion | v2c_ruinblade_limitstrike | definition | 45 | 50 | 55~58 | 63~66 |
| cheolong | 철옹 | iron_legion | v2c_ironknight_guard | definition | 20~21 | 22~23 | 25~26 | 28~30 |
| ganpa | 간파 | iron_legion | v2c_veteran_armorinsight | judgement | 3 | 4 | 5~6 | 7~8 |
| bungnak | 붕락 | mana_barrier | v2c_archmage_collapse | definition | 18~19 | 21~22 | 24~26 | 29~32 |
| jaerim | 재림 | mana_barrier | v2c_lawguardian_inviolable | judgement | 30~34 | 40~44 | 50~55 | 65~70 |
| heungeum | 흉음 | mana_barrier | v2c_shaman_omen3 | judgement | 1 | 2 | 3 | 4~5 |
| geobyeom | 겁염 | regenerating_swarm | v2c_firemage_inferno | definition | 65~70 | 75~80 | 85~90 | 100~110 |
| hwaheun | 화흔 | regenerating_swarm | v2c_pyromancer_brand | definition | 16~17 | 18~19 | 20~22 | 24~26 |
| janbul | 잔불 | regenerating_swarm | v2c_infernomancer_collapse | definition | 40~45 | 55~60 | 70~75 | 90~100 |
| yeongnin | 역린 | red_berserkers | v2c_celestialdragon_combo | definition | 40~45 | 50~55 | 60~66 | 75~82 |
| sayeon | 사연 | red_berserkers | v2c_celestialdragon_breath | definition | 21~22 | 23~24 | 25~26 | 28~29 |
| heobo | 허보 | red_berserkers | v2c_dragonfist_footwork | judgement | 6~8 | 10~12 | 14~16 | 20~24 |
| ohaeng | 오행 | crystal_artillery | v2c_elementallord_surge | definition | 80~82 | 84~86 | 88~90 | 93~95 |
| ssangtan | 쌍탄 | crystal_artillery | v2c_mage_boltcast | definition | 52~53 | 54~55 | 56~58 | 60~63 |
| eungchuk | 응축 | crystal_artillery | v2c_stormbringer_burst | definition | 27~28 | 29~31 | 32~34 | 36~39 |
| gyeolbak | 결박 | precision_hunters | v2c_archer_volley | definition | 14 | 15~16 | 17~18 | 20~21 |
| cheonyang | 천양 | precision_hunters | v2c_marksman_insight | definition | 45~46 | 40~42 | 35~37 | 28~30 (lowerIsBetter) |
| seongno | 성로 | precision_hunters | v2c_heavenlybow_starpath | judgement | 8~9 | 10~11 | 12~13 | 15~16 |
| yeonroe | 연뢰 | runaway_machines | v2c_lightningmage_thunderbolt | judgement | 20~25 | 30~35 | 40~45 | 55~60 |
| bangjeon | 방전 | runaway_machines | v2c_electromancer_capacitor | judgement | 5~6 | 7~8 | 9~10 | 12~13 |
| gwajeon | 과전 | runaway_machines | v2c_lightningmage_overcharge | judgement | 7~8 | 9~10 | 11~12 | 14~15 |
| bunyeong | 분영 | shadow_stalkers | v2c_shadow_shadowstep | judgement | 40~45 | 50~55 | 62~68 | 80~85 |
| wolyeong | 월영 | shadow_stalkers | v2c_blackmoon_dominion | judgement | 6~8 | 10~12 | 14~16 | 20~24 |
| jamyeong | 잠영 | shadow_stalkers | v2c_phantom_stealth | judgement | 2 | 3 | 4 | 5~6 |
| samchim | 삼침 | venom_colony | v2c_rogue_poison | judgement | 25~30 | 40~48 | 60~70 | 90~100 |
| baldok | 발독 | venom_colony | v2c_myriadvenom_mutation | judgement | 50~60 | 70~80 | 90~100 | 120~135 |
| dokryu | 독류 | venom_colony | v2c_abaddon_abyss | judgement | 1 | 2 | 3 | 4 |
| yeolsang | 열상 | bloodstained_dead | v2c_beastwarrior_reopen | judgement | 25~30 | 40~48 | 60~70 | 90~100 |
| tamsik | 탐식 | bloodstained_dead | v2c_primalpredator_primalfeast | definition | 70~72 | 76~78 | 82~85 | 90~94 |
| hyeolhyang | 혈향 | bloodstained_dead | v2c_beastkin_bloodscent | judgement | 0.6 | 0.8 | 1.0~1.1 | 1.3~1.5 (step 0.1) |
| binswae | 빙쇄 | frozen_legion | v2c_frostmage_glacier | definition | 82~84 | 86~88 | 90~92 | 96~98 |
| donggyeol | 동결 | frozen_legion | v2c_cryomancer_freezingpoint | definition | 70~75 | 80~85 | 92~98 | 110~118 |
| yeongok | 영옥 | frozen_legion | v2c_frostsovereign_eternalprison | judgement | 18~20 | 24~27 | 32~36 | 45~50 |
| ambyeok | 암벽 | crushing_colossi | v2c_earthmage_tectonic | definition | 9 | 10~11 | 12~13 | 15~16 |
| budong | 부동 | crushing_colossi | v2c_tectomancer_ground | judgement | 15~16 | 17 | 18~19 | 20~22 |
| ilseom | 일섬 | crushing_colossi | v2c_swordsaint_transcendence | judgement | 10~12 | 14~16 | 19~21 | 25~28 |

`effectText`는 스펙 4절 효과 문구를 수치 자리만 바꿔 쓴다(예: 삼침 `독침이 25% 확률로 중독을 1중첩 더 쌓습니다.`). 스펙 4절 무리 머리글 아래 문장을 기준으로 한다.

- [ ] **Step 1: Write the failing test** `skillSecrets.test.ts`
  - `it("36종이고 무리마다 3종이다")`: `SKILL_SECRET_KINDS.length === 36`, `UNEXPLORED_MONSTER_POOLS` 12개 각각 `skillSecretKindsForPool(id).length === 3`.
  - `it("대상 스킬이 실제로 있고 겹치지 않는다")`: 모든 `skillId`가 `V2_SKILLS`에 있고 `new Set(skillIds).size === 36`, `mob_`으로 시작하지 않음.
  - `it("등급 범위가 겹치지 않고 높은 등급이 늘 낫다")`: 각 종류에서 `min <= max`, 일반 종류는 `ranges.low[1] < ranges.mid[0]` 식으로 오름차순, `lowerIsBetter`(천양)는 `ranges.low[0] > ranges.mid[1]` 식으로 내림차순.
  - `it("이름이 겹치지 않는다")`: 36개 이름 고유, 그리고 `V2_SKILLS` 이름과 겹치지 않음.
  - `it("범위 끝값이 단위에 맞는다")`: `step === 1`이면 정수, 혈향만 `step === 0.1`.
  - `it("효과 문구에 수치가 들어간다")`: 모든 종류에서 `effectText(ranges.high[1])`가 `String(ranges.high[1])`를 포함.
- [ ] **Step 2:** `npx vitest run src/adventure/data/v2/skillSecrets.test.ts` → 모듈 없음으로 FAIL.
- [ ] **Step 3:** 위 표대로 `skillSecrets.ts`를 구현한다.
- [ ] **Step 4:** 같은 명령 → PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 종류표와 상수`.

### Task 2: 저장 형식

**Files:**
- Create: `src/adventure/data/v2/skillSecretSave.ts`
- Test: `src/adventure/data/v2/skillSecretSave.test.ts`

**Interfaces:**
- Consumes: Task 1의 종류표·상수.
- Produces:
  - `SKILL_SECRETS_SAVE_KEY = "skill-secrets.v1"`
  - `type SkillSecretItem = { iid: string; kindId: SkillSecretKindId; grade: SkillSecretGrade; value: number; bound: boolean; locked: boolean; obtainedAt: string; seen: boolean }`
  - `type SkillSecretSave = { items: SkillSecretItem[]; fragments: number; slots: [string | null, string | null, string | null] }`
  - `parseSkillSecretSave(raw: unknown): SkillSecretSave`, `emptySkillSecretSave(): SkillSecretSave`
  - `skillSecretCapReached(save): boolean` (`items.length >= 500`)
  - `addSkillSecretItems(save, items: SkillSecretItem[]): SkillSecretSave` (드롭용, 한도 무시)
  - `isSkillSecretEquipped(save, iid): boolean`

- [ ] **Step 1: Write the failing test**
  - `parseSkillSecretSave(undefined)`가 `{ items: [], fragments: 0, slots: [null, null, null] }`.
  - 모르는 `kindId`·`grade`인 항목과 중복 `iid`는 버린다. 범위 밖 `value`는 그 등급 범위로 자른다. `fragments`가 음수나 숫자가 아니면 0.
  - `slots`가 없는 iid를 가리키면 그 칸만 `null`.
  - 500개인 저장에 `addSkillSecretItems`로 1개를 더하면 501개(드롭은 한도 무시)이고 `skillSecretCapReached`는 `true`.
- [ ] **Step 2:** `npx vitest run src/adventure/data/v2/skillSecretSave.test.ts` → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 저장 형식`.

### Task 3: 드롭 굴림

**Files:**
- Create: `src/adventure/data/v2/skillSecretRolls.ts`
- Test: `src/adventure/data/v2/skillSecretRolls.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces:
  - `type RolledSkillSecret = { kindId: SkillSecretKindId; grade: SkillSecretGrade; value: number }`
  - `rollSkillSecretDrop(input: { monsterKind: "base" | "special"; poolId: UnexploredPoolId | null; secretPoolIds: readonly UnexploredPoolId[] }, rng: () => number): RolledSkillSecret | null`
  - `rollSkillSecretGrade(rng): SkillSecretGrade`, `rollSkillSecretKind(poolId, rng): SkillSecretKind`, `rollSkillSecretValue(kind, grade, rng): number`
  - `mintSkillSecretItem(rolled: RolledSkillSecret, iid: string, now: Date): SkillSecretItem` (`bound: false, locked: false, seen: false`)

- [ ] **Step 1: Write the failing test**
  - 노드 없음(`secretPoolIds: []`)이면 `rng`가 늘 0이어도 `null`.
  - `monsterKind: "base"`면 `null`. 다른 무리 몬스터(`poolId`가 목록에 없음)면 `null`.
  - 첫 `rng()`가 `1/1500` 이상이면 `null`, 미만이면 결과가 나온다.
  - 고정 시드(`seededRng(42)` 같은 시험용 LCG를 시험 파일 안에 둔다) 1,000,000회 `rollSkillSecretGrade` 비율이 가중치 비율과 ±0.3%p 안.
  - `rollSkillSecretValue`가 혈향 `high`에서 `1.0`이나 `1.1`만, 결사 `apex`에서 63~66 정수만 낸다.
- [ ] **Step 2:** FAIL 확인. **Step 3:** 구현. **Step 4:** PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 드롭 굴림`.

### Task 4: 합성·분해·제작

**Files:**
- Create: `src/adventure/data/v2/skillSecretWorkshop.ts`
- Test: `src/adventure/data/v2/skillSecretWorkshop.test.ts`

**Interfaces:**
- Consumes: Task 1~3.
- Produces:
  - `type SkillSecretWorkshopError = "not_found" | "locked" | "equipped" | "listed" | "mismatch" | "need_three" | "max_grade" | "cap" | "fragments"`
  - `pickMergeMaterials(save, poolId, grade): string[]` (3개 못 채우면 있는 만큼)
  - `mergeSkillSecrets(save, iids: readonly string[], rng, newIid: string, now: Date): { ok: true; save; success: boolean; poolId; fromGrade; item: SkillSecretItem | null } | { ok: false; error }`
  - `dismantleSkillSecrets(save, iids: readonly string[]): { ok: true; save; fragmentsGained: number } | { ok: false; error }`
  - `craftSkillSecret(save, kindId, grade, rng, newIid, now): { ok: true; save; item } | { ok: false; error }`
  - 거래소 등록 중인 비결은 저장 `items`에서 빠져 있으므로(Task 11) 이 모듈은 `listed`를 직접 판단하지 않는다. 오류 값은 API 응답 문구용으로만 남긴다.

- [ ] **Step 1: Write the failing test**
  - 합성: 다른 무리나 다른 등급 섞이면 `mismatch`, 3개가 아니면 `need_three`, 잠금 포함 `locked`, 장착 포함 `equipped`, 극의 3개 `max_grade`.
  - 합성 성공: `rng`가 `0.19`이면 하급에서 성공, 재료 3개 사라지고 같은 무리 중급 1개(묶이지 않음)가 생긴다. `0.2`이면 실패하고 재료만 사라진다. 중급 경계 `0.05`, 상급 경계 `0.01`.
  - 묶인 재료도 합성·분해에 쓸 수 있다.
  - `pickMergeMaterials`: 잠금·장착 제외, 가진 수가 많은 종류부터, 같은 종류는 수치 낮은 것부터.
  - 분해: 하급 2개 + 상급 1개 → 조각 `1 + 1 + 80 = 82`.
  - 제작: 조각 39로 하급 제작 `fragments`, 40이면 성공하고 조각 0, 결과 수치가 범위 안. 보유 500개면 `cap`.
- [ ] **Step 2:** FAIL. **Step 3:** 구현. **Step 4:** PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 합성·분해·제작 계산`.

### Task 5: 칸과 전투에 실을 효과

**Files:**
- Create: `src/adventure/data/v2/skillSecretLoadout.ts`
- Test: `src/adventure/data/v2/skillSecretLoadout.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces:
  - `type SkillSecretLoadoutError = "not_found" | "slot" | "same_skill" | "listed"`
  - `equipSkillSecret(save, slot: 0 | 1 | 2, iid): { ok: true; save; newlyBound: boolean } | { ok: false; error }` (처음 끼면 `bound: true`)
  - `unequipSkillSecret(save, slot): SkillSecretSave`, `setSkillSecretLocked(save, iid, locked): SkillSecretSave | null`, `markSkillSecretsSeen(save, iids): SkillSecretSave`
  - `type SkillSecretCombatEffect = { kindId: SkillSecretKindId; value: number }`
  - `activeSkillSecretEffects(save, equippedSkillIds: readonly string[]): SkillSecretCombatEffect[]` (칸 순서대로, 대상 스킬이 장착 목록에 없으면 뺌)
  - `skillSecretSlotStatus(save, equippedSkillIds): Array<{ iid: string | null; active: boolean; inactiveReason: string | null }>` (안내 문구 `<스킬 이름>을 장착해야 효과가 있습니다`, 받침 없으면 `를`)
  - `applyPresetSkillSecrets(save, presetSlots: readonly (string | null)[]): SkillSecretSave` (없는 iid·스킬 겹침은 그 칸만 비움, 처음 끼는 것은 귀속)

- [ ] **Step 1: Write the failing test**
  - 같은 대상 스킬 비결을 두 번째 칸에 끼우면 `same_skill`. 같은 칸에 바꿔 끼우는 것은 허용.
  - 처음 끼면 `newlyBound: true`, 다시 끼면 `false`.
  - 대상 스킬이 `equippedSkillIds`에 없으면 `activeSkillSecretEffects`에서 빠지고 `skillSecretSlotStatus`에 `"독침을 장착해야 효과가 있습니다"`.
  - 프리셋 슬롯 `[없는iid, A, A와 같은 스킬 B]` → 결과 `[null, A, null]`.
- [ ] **Step 2:** FAIL. **Step 3:** 구현. **Step 4:** PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 칸 규칙`.

### Task 6: 미개척지 노드 12개

**Files:**
- Modify: `src/adventure/data/v2/unexploredTree.ts` (노드 효과 합, 풀 강화 구역 노드 추가, `UnexploredEffects`)
- Modify: `src/adventure/data/v2/unexploredTree.test.ts:20-40` (160 → 172, enhancer 48 → 60)
- Modify: `src/adventure/v2/V2UnexploredTreeView.tsx:118-129` (`nodeGlyph`에 `secret` 아이콘)

**Interfaces:**
- Produces: 노드 효과 `{ kind: "pool_secret"; poolId: UnexploredPoolId }`, 노드 ID `enh-${poolId}-secret`, 이름 `${pool.name} · 비결 탐색`, `UnexploredEffects.secretPoolIds: UnexploredPoolId[]`.
- 자리: 각 무리의 `enh-*-material`(왼쪽 바깥)과 `enh-*-focus`(오른쪽 바깥) 사이, `polar(745, baseAngle)`. 연결은 `enh-*-material`과 `enh-*-focus` 둘 다(어느 쪽에서도 1점으로 닿음). 기존 노드 ID·좌표는 바꾸지 않는다.
- 설명: `${pool.name} 특화 몬스터를 이기면 1/1,500 확률로 비결을 얻습니다. 종류: 결사·철옹·간파.` (종류 이름은 Task 1에서 가져옴)

- [ ] **Step 1: Write the failing test**
  - 구성 단언을 `172`, `enhancer: 60`으로 고친다.
  - `it("무리마다 비결 탐색 노드가 하나 있고 효과가 모인다")`: 12개 `enh-*-secret`, `deriveUnexploredEffects([... 경로, "enh-iron_legion-secret"]).secretPoolIds`가 `["iron_legion"]`.
  - `it("비결 탐색 노드는 기존 노드 좌표를 바꾸지 않는다")`: 이 작업 전 `UNEXPLORED_NODES`의 `id → {x, y}` 160개를 시험 파일에 스냅숏으로 고정하고 그대로인지 본다(작업 전에 뽑아 둔다).
  - `shortestUnexploredPath("enh-iron_legion-secret")`가 빈 배열이 아님.
- [ ] **Step 2:** FAIL. **Step 3:** 구현(노드 효과 `switch`에 `pool_secret` 분기 추가, 기존 저장된 노드 선택은 그대로 유효). **Step 4:** `npx vitest run src/adventure/data/v2/unexplored` 전부 PASS.
- [ ] **Step 5:** 커밋 `feat: 미개척지 비결 탐색 노드 12개`.

### Task 7: 사냥 드롭

**Files:**
- Create: `src/lib/server/skillSecretDrops.ts`
- Test: `src/lib/server/skillSecretDrops.test.ts`
- Modify: `src/app/api/v2/dungeon/hunt/huntBatchState.ts` (`skill-secrets.v1` 잠금 읽기·쓰기)
- Modify: `src/app/api/v2/dungeon/hunt/huntExecution.ts:784-806` (한 줄 호출, 예산 1,280 유지)
- Modify: 사냥 결과 응답 형식(`unexplored` 결과 블록에 `skillSecret` 필드)

**Interfaces:**
- Consumes: Task 2, Task 3, Task 6.
- Produces:
  - `grantUnexploredSkillSecret(params: { save: SkillSecretSave; runtime: Pick<UnexploredRuntimeMonster, "kind" | "poolId">; effects: Pick<UnexploredEffects, "secretPoolIds">; rng: () => number; now: Date; newIid: () => string }): { save: SkillSecretSave; item: SkillSecretItem | null }`
  - 사냥 결과 `unexplored.skillSecret?: { kindId; grade; value }`
  - 극의면 `insertFeedEntry(userId, "skill_secret_apex", { kindId, name })`. `FeedType`에 `skill_secret_apex`를 더하고 소식 문구는 Global Constraints 문구.
- 사냥 배치는 한 요청에 여러 판이므로 `HuntBatchState`에 `skillSecretSave`와 `skillSecretSaveDirty`를 두고 `flushHuntSaves`에서 한 번 쓴다.

- [ ] **Step 1: Write the failing test** (`skillSecretDrops.test.ts`)
  - 노드를 찍은 무리 특화 몬스터 승리 + `rng` 0 → 아이템 1개, `seen: false`.
  - 보유 500개여도 받는다.
  - 기본 몬스터·다른 무리면 저장이 그대로(같은 참조).
- [ ] **Step 2:** FAIL. **Step 3:** 구현하고 `huntExecution.ts`에 연결한다. 줄이 늘면 같은 파일의 독립 함수 하나를 `huntExecutionHelpers` 계열 새 파일로 옮겨 1,280 안에 둔다.
- [ ] **Step 4:** `npx vitest run src/lib/server/skillSecretDrops.test.ts src/app/api/v2/dungeon/hunt` PASS, `node scripts/module-budgets.mjs` 통과.
- [ ] **Step 5:** 커밋 `feat: 미개척지 사냥에서 비결 드롭`.

### Task 8: 비결 API

**Files:**
- Create: `src/app/api/v2/skill-secrets/route.ts`, `src/lib/server/skillSecretActions.ts`
- Test: `src/lib/server/skillSecretActions.test.ts`
- Modify: `src/admin/economyLabels.ts` (`sink.skill_secret.merge` 비결 합성 비용, `sink.skill_secret.craft` 비결 제작 비용)

**Interfaces:**
- Consumes: Task 2~5, `spendGoldWalletFirstWithBank`, `lockSaveForUpdate`/`upsertSave`, `recordEconomyEventSoon`, `insertFeedEntry`.
- Produces:
  - `GET /api/v2/skill-secrets` → `{ save: SkillSecretSave; slotStatus; equippedSkillIds }`
  - `POST /api/v2/skill-secrets` 본문 `{ action: "equip"; slot; iid } | { action: "unequip"; slot } | { action: "lock"; iid; locked } | { action: "seen"; iids } | { action: "dismantle"; iids } | { action: "merge"; iids } | { action: "craft"; kindId; grade }` → `{ ok: true; save; result? } | { ok: false; error }`
  - `runSkillSecretAction(tx, userId, body, deps: { rng; now; newIid }): Promise<SkillSecretActionResult>` (라우트는 인증·트랜잭션만)
- 합성·제작은 `character.v2`(골드), 은행 저장, `inventory.v2`(특화 재료)와 `skill-secrets.v1`을 모두 잠근 뒤 처리한다. 골드나 재료가 모자라면 `gold` / `material` 오류이고 아무것도 바뀌지 않는다.

- [ ] **Step 1: Write the failing test** (DB 대신 기존 서버 시험의 메모리 실행기 방식을 따른다. `src/lib/server/marketplaceEscrow.test.ts`의 준비 방식을 먼저 본다)
  - 합성 성공·실패 모두 골드 1,000,000과 재료 10개가 빠지고 `sink.skill_secret.merge` 기록이 남는다.
  - 소지금 300,000 + 은행 900,000이면 소지금 0, 은행 200,000.
  - 같은 iid로 분해를 두 번 하면 두 번째는 `not_found`, 조각은 한 번만 오른다.
  - 극의 합성 성공 시 소식이 한 번 남는다.
  - 제작은 보유 500개에서 `cap`.
- [ ] **Step 2:** FAIL. **Step 3:** 구현. **Step 4:** PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 끼기·합성·분해·제작 API`.

### Task 9: 전투 연결

**Files:**
- Modify: `src/adventure/v2/combat/engineState.ts` (`PlayerCombat.skillSecrets?: readonly SkillSecretCombatEffect[]`)
- Create: `src/adventure/v2/combat/skillSecretEffects.ts` (`skillSecretValue(effects, kindId): number | undefined`, 판정 종류의 전투 내 상태 `SkillSecretRuntime`와 순수 전이 함수)
- Modify: `src/lib/server/derivePlayerCombatV2.ts`, `derivePlayerCombatV2FromSaves.ts`, `derivePlayerCombatV2Pure.ts` (`skill-secrets.v1`를 읽어 `activeSkillSecretEffects`로 실음, `preloaded.skillSecretsRaw` 추가)
- Modify: 사냥 배치(`huntBatchState.ts`)가 미리 읽은 저장을 넘기도록
- Test: `src/adventure/v2/combat/skillSecretEffects.test.ts`, `src/lib/server/derivePlayerCombatV2.skillSecrets.test.ts`

**Interfaces:**
- Consumes: Task 5 `activeSkillSecretEffects`.
- Produces: `player.skillSecrets`(PvE)와 `side.player.skillSecrets`(PvP)가 같은 값이다. 아레나·토벌·협동·탑·던전이 모두 `derivePlayerCombatV2`를 거치므로 따로 연결하지 않는다(시험으로 확인).

- [ ] **Step 1: Write the failing test**
  - 저장에 삼침 비결을 끼고 독침을 장착하면 `derivePlayerCombatV2FromSaves(...).skillSecrets`가 `[{ kindId: "samchim", value }]`, 독침을 빼면 `undefined`.
  - `it("비결이 없으면 전투 결과가 같다")`: 기존 골든 전투 시험(`src/adventure/v2/combat/*golden*`)을 비결 없이 다시 돌려 같은 결과.
- [ ] **Step 2:** FAIL. **Step 3:** 구현. **Step 4:** PASS + `npx vitest run src/adventure/v2/combat` 전부 PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 효과를 전투 능력치에 싣기`.

### Task 10: 프리셋에 비결 칸

**Files:**
- Modify: `src/adventure/data/v2/combatLoadoutPresets.ts` (`CombatLoadoutPreset.skillSecrets?: (string | null)[]`, 파싱)
- Modify: `src/app/api/v2/me/combat-loadout-presets/route.ts` (저장 시 현재 칸, 불러올 때 `applyPresetSkillSecrets`)
- Test: 기존 `combatLoadoutPresets.test.ts`와 라우트 시험에 추가

- [ ] **Step 1:** 시험: 저장하면 칸 3개가 들어가고, 옛 프리셋(필드 없음)을 불러오면 비결 칸은 그대로 둔다. 저장한 비결이 분해된 뒤 불러오면 그 칸만 비고 스킬·장비는 적용된다.
- [ ] **Step 2:** FAIL. **Step 3:** 구현. **Step 4:** PASS.
- [ ] **Step 5:** 커밋 `feat: 전투 프리셋에 비결 칸 저장`.

### Task 11: 거래소

**Files:**
- Modify: 희귀 지도를 다루는 거래소 지점 전부(`grep -rn "restoreMarketplaceRareMap\|rareMap" src/lib/server/marketplace* src/app/api/marketplace`로 찾는다: 등록 시 저장에서 빼기, 배달, 반환, 우편 수령)
- Create: `src/lib/server/marketplaceSkillSecrets.ts` (`skillSecretListingItemId(kindId) = "skill_secret:" + kindId`, `skillSecretListingPayload(item)`, `restoreMarketplaceSkillSecret(payload, iid, now)`)
- Test: `src/lib/server/marketplaceSkillSecrets.test.ts`

**Interfaces:**
- 등록 종류는 기존 `"consumable"`, `quantity: 1`, `instancePayload: { grade; value; obtainedAt }`. 희귀 지도와 같은 방식이라 DB 변경이 없다.
- 거래소 화면 분류 `비결`(장비 분류 아래)과 무리·등급·대상 스킬 거르기는 Task 14 화면에서 한다.

- [ ] **Step 1:** 시험: 묶인·잠긴·장착 비결 등록 거부, 등록하면 저장에서 빠짐, 구매하면 묶이지 않은 새 iid로 들어옴(`seen: false`), 구매자가 500개면 `skill_secret_cap`으로 거부되고 골드가 빠지지 않음, 등록 취소·만료 반환 시 원래 등급·수치 그대로.
- [ ] **Step 2:** FAIL. **Step 3:** 구현. **Step 4:** `npx vitest run src/lib/server/marketplace` 전부 PASS.
- [ ] **Step 5:** 커밋 `feat: 비결 거래소 등록과 구매`.

### Task 12: 종류별 전투 효과 36종

무리 하나(3종)가 커밋 하나다. 순서는 표 순서. 무리마다 같은 단계를 밟는다.

**Files (무리마다):**
- Modify: 해당 스킬 값을 읽는 엔진 지점(PvE `engine.*.ts`, PvP `engine.pvp*.ts`). 찾는 법: `grep -rn "<스킬 ID>\|<바꾸는 필드 이름>" src/adventure/v2/combat src/adventure/data/v2`.
- Test: `src/adventure/v2/combat/skillSecrets.<poolId>.test.ts`

**규칙:**
- 값은 `skillSecretValue(player.skillSecrets, "<kindId>")`로 읽고, 없으면 지금 동작 그대로다.
- 전투 기록에 바뀐 판정이 보이게 기존 기록 문구 끝에 `(비결)`을 붙이지 않는다. 기존 문구의 수치만 바뀐 값으로 나온다. 새로 생기는 판정(연뢰 추가 낙뢰, 독류 추가 중독 등)은 `[<종류 이름> 비결] …` 한 줄을 남긴다.
- 전투당 한 번(재림·분영)과 충전(방전) 같은 상태는 Task 9의 `SkillSecretRuntime`에 둔다.

**시험 (무리마다 종류 셋 × PvE·PvP):** 종류마다 "비결 없음"과 "극의 최댓값"으로 같은 시드 전투 두 번을 돌려, 아래 관찰 값이 바뀌는지 본다. 기존 해당 스킬 시험 파일의 준비 함수를 그대로 쓴다.

| 종류 | 관찰 값 |
| --- | --- |
| 결사 | 적 HP 66%에서 극한일격 처형 판정이 켜짐(없으면 40% 아래만) |
| 철옹 | 철벽 태세 충전 4회, 받는 피해 감소 30% |
| 간파 | 마법 스킬 피해에도 적 마법 방어 −8% 적용 |
| 붕락 | 비전 붕괴 뒤 적 행동 지연 없음, 관통 32% |
| 재림 | 만법불침 두 번째 발동이 70% 확률로 일어남 |
| 흉음 | 마법 취약 중첩마다 중독·화상·출혈 틱 +5% |
| 겁염 | 홍련술 화상 2중첩, 중첩당 110% |
| 화흔 | 지속 피해 취약 5행동, 26% |
| 잔불 | 겁화의 심장 없이 겁화 붕괴가 화상 100%를 남김 |
| 역린 | 천룡난무 뒤 행동 지연 없음, 5타 +82% |
| 사연 | 천룡의 호흡이 3타마다, 29% |
| 허보 | 회피 직후 다음 물리 스킬 +24% |
| 오행 | 다섯 주문 중 하나가 없어도 개벽 변형이 95%로 발동 |
| 쌍탄 | 마력탄 2발, 발당 63% |
| 응축 | 템페스트 버스트가 중첩당 가속 15%를 없애고 피해 중첩당 39% |
| 결박 | 속박 사격 취약 5행동, 21% |
| 천양 | 명궁의 안목 적중 기준 28 |
| 성로 | 성도 조준 치명 피해 +30%가 빠지고 치명이 아닌 스킬 적중 +16% |
| 연뢰 | 천뢰격 60% 확률로 30% 낙뢰 한 번 더 |
| 방전 | 치명 아닌 스킬마다 충전(최대 3), 다음 치명에 충전당 치명 피해 +13% |
| 과전 | MP 50% 이상일 때 마법 스킬 피해 +15%(없으면 +5%) |
| 분영 | 그림자 도약 두 번째 발동 85% |
| 월영 | 회피 뒤 다음 스킬 치명 피해 +24% |
| 잠영 | 회피마다 적 적중 −6(3중첩까지) |
| 삼침 | 독침이 100% 확률로 중독 1중첩 더 |
| 발독 | 만독개화 적중 시 중독 틱 하나를 즉시 135%로 |
| 독류 | 무저갱 개방 뒤 중독 4중첩 추가 |
| 열상 | 상처 덧내기가 100% 확률로 출혈 2중첩 |
| 탐식 | 원시 포식 bleedHunt 조건 8중첩, 효과 94% |
| 혈향 | 기본 공격에도 중첩당 1.5% |
| 빙쇄 | 빙하진 냉기 3, 피해 98% |
| 동결 | 빙결 행동 지연 40%가 빠지고 빙결 피해 118% |
| 영옥 | 영겁빙옥 냉기 조건 2, 빙결 적에게 +50% |
| 암벽 | 지각진 뒤 행동 지연 없음, 보호막 16% |
| 부동 | 보호막이 깨진 뒤 1행동 유지, 22% |
| 일섬 | 2타 물리 스킬에도 25% |

- [ ] **Step 1 (무리마다):** 위 표의 세 줄을 PvE·PvP 시험 6개로 쓴다.
- [ ] **Step 2:** `npx vitest run src/adventure/v2/combat/skillSecrets.<poolId>.test.ts` FAIL.
- [ ] **Step 3:** 엔진 지점에 연결한다. 꽉 찬 파일은 Global Constraints대로 자리를 만든다.
- [ ] **Step 4:** 그 파일 PASS + `npx vitest run src/adventure/v2/combat` 전부 PASS + `node scripts/module-budgets.mjs` 통과.
- [ ] **Step 5:** 커밋 `feat: 비결 전투 효과 · <무리 이름>`.

### Task 13: 측정과 확정표 (오너 게이트)

**Files:**
- Create: `scripts/measure-skill-secrets.ts` (기존 `scripts/sim-unexplored-live-top.ts`, `scripts/compare-combat-builds.ts`, `scripts/sim-guild-raid-boss.ts`의 준비 함수를 가져다 쓴다)
- Create: `src/adventure/data/v2/skillSecretBalance.test.ts` (측정 결과를 상한 회귀 시험으로 고정)
- Create: `docs/superpowers/reports/2026-12-skill-secrets-measure.md`

- [ ] **Step 1:** 종류마다 그 스킬을 쓰는 운영 상위 빌드(운영 DB 읽기 전용 조회, `md5(user_id)` 스냅숏, 분석 뒤 파일 삭제)로 미개척지 120 처치 속도·받은 피해·사망, 토벌 피해, 아레나 승률을 "비결 없음 / 하급 최솟값 / 등급별 최댓값"으로 잰다. 세 칸 조합은 무리 상위 조합 몇 개만.
- [ ] **Step 2:** 드롭 속도 시뮬: 하루 승리 수 p25 3,900 · p50 7,700 · p75 13,900 · p90 19,300, 노드 1개 기준으로 스펙 5.3 목표(하루 1~2개, 목표 무리 상급 약 2주, 원하는 종류 상급 1~2달, 세 칸 3~4달, 서버 극의 월 1~2개)와 비교한다. 특화 재료 재고와 골드 분포도 함께 조회한다.
- [ ] **Step 3:** 상한(3.1절)을 넘는 종류는 범위를 고치고 Task 1 표·시험을 갱신한다. 하급 최솟값이 비결 없음보다 나쁜 종류도 고친다.
- [ ] **Step 4:** 확정표를 보고서와 `skillSecretBalance.test.ts`(상한 초과 시 실패)에 남기고 커밋 `test: 비결 측정 확정표`.
- [ ] **Step 5:** 확정표를 오너에게 보이고 승인을 받는다. Task 14 시안과 한 번에 묻는다.

### Task 14: 시안 (오너 게이트)

- [ ] **Step 1:** 비결 화면(칸·목록·상세·합성·제작·빈 상태), 트리 노드 상세, 사냥 결과 줄, 프리셋 화면, 거래소 `비결` 분류를 기존 화면 틀(`V2InventoryView`, 문장 화면, `TwoPane`, `EntryList`, `TabBar`)로 그린 시안을 만든다. 라이트·다크, 390·1280 폭, 클래식·금빛. 그림은 `/dev` 미리보기 경로로 실제 컴포넌트를 써서 찍는다.
- [ ] **Step 2:** 시안을 확정표와 함께 오너에게 보인다. 승인 전에는 Task 15를 시작하지 않는다.

### Task 15: 화면 구현 (승인된 시안 그대로)

**Files:**
- Create: `src/adventure/v2/V2SkillSecretsView.tsx` 및 하위 컴포넌트(`src/adventure/v2/skillSecrets/`)
- Modify: 캐릭터 메뉴 진입점, `V2UnexploredTreeView.tsx` 노드 상세, 사냥 결과 보상 줄, 프리셋 화면, 거래소 분류
- Test: 화면 시험(빈 상태, 효과 없음 표시, 합성 확인 창, 첫 끼기 귀속 확인 창)

- [ ] **Step 1:** 화면 시험 작성 → FAIL. **Step 2:** 시안대로 구현 → PASS. **Step 3:** `bash .claude/skills/anti-slop-ui/scan.sh origin/main`, `npx vitest run src/components/ui/designSystemBudget.test.ts src/components/ui/darkSurfaceAudit.test.ts src/components/ui/surfaces.test.ts`. **Step 4:** 네 조합 스크린숏을 시안과 대조. **Step 5:** 커밋 `feat: 비결 화면`.

### Task 16: 매뉴얼·패치노트 초안·전체 검증

- [ ] **Step 1:** 매뉴얼에 비결 절(얻는 법, 칸 규칙, 합성·분해·제작 수치, 거래·귀속, 종류표)을 더한다. 수치는 Task 1 상수를 import한다.
- [ ] **Step 2:** 패치노트 초안(세부 수치 전부, 운영자 코멘트 머리말 없음)을 `docs/patch-notes/` 관례 위치에 둔다.
- [ ] **Step 3:** 전체 검증: `npx vitest run`, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npx eslint`(바뀐 파일), `node scripts/module-budgets.mjs`, `npm run check-images`. 실패는 이름째 보고한다.
- [ ] **Step 4:** 커밋 `docs: 비결 매뉴얼과 패치노트 초안`.
