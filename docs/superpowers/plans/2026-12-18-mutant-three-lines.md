# 변이자 신규 세 갈래 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 변이자에 알라우네·충인·공생자 세 계보 18직업과 39스킬을 추가하고 홀씨·허물·공생체 규칙을 PvE·PvP에 같은 계산으로 연결한다.

**Architecture:** 스킬 정의의 `mutantLine` 선언 하나를 점수·칩·전투가 함께 읽는다. 전투 판정은 순수 모듈 `mutantLineCombat.ts`에 두고, PvE·PvP 어댑터가 피해와 로그를 붙인다. 엔진 파일에는 한 줄 연결만 넣는다.

**Tech Stack:** TypeScript, Next.js, Vitest

**Spec:** `docs/superpowers/specs/2026-12-18-mutant-three-lines-design.md`

## Global Constraints

- 배포·푸시·PR은 하지 않는다. 서브에이전트를 쓰지 않는다.
- `currentJobId`를 검사하지 않는다. DB 마이그레이션을 만들지 않는다.
- 새 스킬을 장착하지 않은 전투는 난수 소비와 로그가 바뀌지 않는다.
- 모듈 크기 상한(`scripts/module-budgets.mjs`)을 지킨다. 올려야 하면 이유를 주석으로 남긴다.
- 플레이어 문구에 "v2", 대시, 마크다운을 쓰지 않는다.
- SP 할인과 수동 SP를 쓰지 않는다.

## Review Focus

- 만개나 공생체 공격으로 적이 죽으면 그 자리에서 승리해야 한다. → Task 4·5
- 스킬이 안 나가고 평타만 친 행동도 홀씨의 남은 행동을 줄여야 한다. → Task 4
- 허물·공생 핵심 패시브 없이 액티브만 장착하면 전용 효과가 없고 오류도 없어야 한다. → Task 2
- 공생체가 아무리 빨라도 전투가 무한 반복되지 않아야 한다(간격 하한 30틱, 전투 틱 상한). → Task 5
- 아레나에서 공생체 공격으로 양쪽 중 하나가 쓰러질 때 불굴·영겁 같은 생존 효과가 한 번만 작동해야 한다. → Task 5

---

### Task 1: 선언 타입과 성능 점수, 상세 칩

**Files:** Create `src/adventure/data/v2/mutantLines.ts`, `mutantLines.test.ts`. Modify `src/adventure/data/v2/v2Skills.ts`(정의 필드, 점수, 칩).

**Interfaces — Produces:**
- `type MutantLineMechanic`(필드는 설계 5~8절 효과 하나당 하나), 상수 `SPORE_BASE_CAP=6`, `SPORE_BLOOM_ACTIONS=3`, `HUSK_MAX=3`, `MOLT_MAX=3`, `BOND_MAX=3`
- `mutantLineActivePower(m, directPower): number`, `mutantLinePassivePower(m): number`
- `mutantLineChips(m): { label: string; tone: ... }[]`
- `V2SkillDefinition.mutantLine?: MutantLineMechanic`

- [ ] 실패하는 테스트: 빈 선언의 점수 0, 홀씨 2개 심기 점수 > 0, 핵심 패시브 점수가 1 SP(0.1)보다 큼, 칩 문구에 수치 포함
- [ ] 구현 후 `npx vitest run src/adventure/data/v2/mutantLines.test.ts` 통과, 커밋

### Task 2: 순수 전투 판정

**Files:** Create `src/adventure/v2/combat/mutantLineCombat.ts`, `mutantLineCombat.test.ts`.

**Interfaces — Produces:**
- `type MutantLineState = { husk?: { layers; molts; actions }; spores?: { count; actionsLeft }; symbiont?: { nextTick; bond; followUp } }`
- `initialMutantLine(equipped): { mutantLine?: MutantLineState }`
- `resolveMutantLineCast({ state, active, equipped }): { damagePct, piercePct, hastePct, lifestealPct }`
- `settleMutantLineAction({ state, equipped, active, landed, statusBlocked }): { state, bloom?: { count, powerPct, piercePct, healPct, hastePct }, strikePct?, events }`
- `moltFromHit(state)`, `mutantLineSpeedMultiplier(state, equipped)`, `mutantLineDamageTakenReductionPct(state, equipped)`
- `symbiontIntervalTicks(luk, equipped)`, `consumeSymbiontStrike(state, equipped)`

- [ ] 실패하는 테스트: 설계 5~7절 규칙 각각(처음 심은 행동 제외 3행동, 최대치, 즉시 만개, 잔존 2개, 탈피 상한, 재생해도 탈피 유지, 교감 소모, 간격 하한 30, 핵심 패시브 없으면 무반응)
- [ ] 구현, 통과 확인, 커밋

### Task 3: 직업 18종과 스킬 39종 등록

**Files:** Create `src/adventure/data/v2/mutantLineSkills.ts`, `mutantLineJobs.test.ts`. Modify `v2JobCatalog.ts`, `proficiency.ts`, `v2SkillsByJob.ts`, `v2Skills.ts`, 수·목록을 고정한 기존 테스트와 스냅숏.

**Interfaces — Consumes:** Task 1의 `mutantLine`. **Produces:** 스킬 id `v2c_<jobId>_<x>`.

- [ ] 실패하는 테스트: 18직업의 이름·선행·해금 숙련도·보너스·수행, 스킬 배치(1차 3개, 나머지 2개), 패키지 성능·SP가 설계 10절 범위
- [ ] 구현, 관련 기존 테스트 갱신, 통과 확인, 커밋

### Task 4: PvE·PvP 시전과 피격 연결

**Files:** Create `mutantLinePve.ts`, `mutantLinePvp.ts`, `mutantLineEngine.test.ts`(모두 `src/adventure/v2/combat/`). Modify 설계 9절 표의 파일.

**Interfaces — Consumes:** Task 2. **Produces:**
- `settleMutantLineActionPve(state, player, playerName, skillId, landed): { state, hastePct }`, `settleMutantLineActionPvP(state, key, skillId, landed, statusBlocked): { state, hastePct }`
- `moltPlayerHuskPve(state)`, `moltHuskPvP(state, key)`
- `symbiontStrikePve(state, player, playerName, powerPct)`, `symbiontStrikePvP(state, key, powerPct)`

- [ ] 실패하는 엔진 테스트: 평타 행동도 카운트다운, 만개 처치 시 승리, 방어 1회 차감, 피격 탈피와 속도 변화, 회피 시 탈피 없음, 미장착 전투 로그 동일
- [ ] 구현, `combatGolden`·`weightCycleEngine` 통과 확인, 커밋

### Task 5: 공생체 박자

**Files:** Modify `engine.atb.ts`, `engine.pvp-atb.ts`. Test `mutantLineSymbiont.test.ts`.

- [ ] 실패하는 테스트: 내 행동 사이에 공격, 턴 수 불변, 맥박 나누기로 다음 행동 앞당김, 처치 시 종료, 허수아비 피해 합계, 아레나 생존 효과 1회
- [ ] 구현, ATB 관련 기존 테스트 통과 확인, 커밋

### Task 6: 패턴 자원과 전투 화면

**Files:** Modify `combatPattern.ts`, `combatShared.ts`, `V2CombatPatternView.tsx`, `BattleScene.tsx`. Test 기존 패턴 테스트에 추가.

- [ ] 패턴 자원 `spores`·`husk`·`molt`·`bond`의 정규화·평가 테스트, 화면 표시 테스트 → 구현 → 커밋

### Task 7: 밸런스 시뮬레이션과 수치 확정

**Files:** Create `scripts/sim-v2-mutant-lines.ts`, `mutantLineBalance.test.ts`. Modify 스킬 수치, 설계 13절.

- [ ] 동차 직업과 장기전·짧은 사냥·아레나 비교, 점수 가정(평균 홀씨·탈피 비율·공생체 타수) 실측 대조
- [ ] 수치 조정, 설계 13절 확정 수치 기록, 커밋

### Task 8: 설명과 전체 검증

**Files:** Modify `src/app/manual/jobManualGuides.ts`, `src/app/manual/content/skills.tsx`, 직업 검색 태그·로드맵 테스트.

- [ ] 매뉴얼 갱신, 타입 검사·린트·전체 단위 테스트·모듈 예산 통과 확인, 커밋
