# 비결 완성판 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 비결을 대상 130개·종류 260종으로 넓히고, 무리마다 4칸짜리 비결 가지(탐색·표적 지정·정련·회수)와 탐색 숙련을 더한다.

**Architecture:** 종류는 "틀 + 매개변수"로 적는다. 정의 틀 넷은 스킬 정의(패시브 값, 액티브 효과)의 사본을 고치는 연산 목록이고, 판정 틀 아홉은 "채널 · 범위 · 조건" 수정자와 전투 중 사건 기록으로 처리한다. 전용 46종은 기존 36종처럼 종류마다 함수를 둔다. 가지와 숙련은 탐사망 프리셋과 떨어진 순수 계산 모듈에 두고 `skill-secrets.v1` 저장에 싣는다.

**Tech Stack:** TypeScript, Next.js(이 저장소 판은 `node_modules/next/dist/docs/`를 먼저 읽는다), vitest, Tailwind. 작업 공간 `/tmp/wt-skill-secrets`, 브랜치 `feat/skill-secrets`.

**Spec:** `docs/superpowers/specs/2026-12-12-skill-secrets-complete-design.md`(이하 "설계"). 종류표는 설계 6절이 원본이다. 앞선 설계 `2026-12-10-skill-secrets-design.md`와 확정표 `docs/superpowers/reports/2026-12-skill-secrets-measure.md`가 그대로 유효하다.

## Global Constraints

- 기존 36종의 종류 ID, 등급 범위, 전투 결과를 바꾸지 않는다. 기존 시험(`skillSecrets.<무리>.test.ts` 12개)이 그대로 통과해야 한다.
- 비결이 없으면 전투 결과가 지금과 같다. 틀 함수는 걸리는 비결이 없으면 받은 객체를 그대로 돌려준다.
- 넣지 않는 효과: 행동 속도 직접 증가, 사망 방지·무적, 회복량 증가, 적을 묶는 효과 증가, 전투 첫 공격만 강화(설계 4.2).
- 종류 ID는 이름의 로마자 표기다. 겹치면 뒤에 대상 스킬의 짧은 이름을 붙인다. 한 번 커밋한 ID는 바꾸지 않는다.
- 수치(등급 범위)는 Task 25의 측정이 정한다. 그 전에는 임시 범위를 넣되, 하급 최솟값이 "끼기 전과 같은 값"이 되게 적는다.
- 한 파일은 950줄 예산 안에 둔다. 12px 미만 글씨를 늘리지 않는다. 패널·카드는 `src/components/ui/surfaces.ts`의 불투명 표면을 쓴다.
- 플레이어에게 보이는 글에 마크다운, 줄표, "v2"를 쓰지 않는다. 능력치 이름은 `feat/explain-clarity-terms-rules`에서 통일한 표기(적중도 등)를 따른다.
- PvE와 PvP 엔진은 코드가 따로다. 전투 연결은 항상 양쪽(`engine.playerSkills.ts`/`engine.pvpSkills.ts`, `engine.enemyPhase.ts`/`engine.pvpOperations.ts`)에 넣고 양쪽을 시험한다.
- 서브에이전트를 쓰지 않는다. 푸시·병합·배포는 하지 않는다. 커밋 메시지 끝에 `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- 시험은 `npx vitest run <파일>`로 해당 파일만 돌리고, Task 26에서 전체를 돌린다(동시 세션 메모리 문제로 평소에는 전체를 돌리지 않는다).

## Review Focus

1. **같은 계열을 두 단계 장착:** 근력 I과 근력 III을 함께 장착하고 계열 비결을 끼면 가장 높은 단계 하나에만 걸려야 한다. → Task 1 시험.
2. **대상 스킬의 값이 다른 출처와 합쳐진 뒤 빼기:** "버리고 얻기"가 패시브 값을 뺄 때, 같은 수치를 주는 다른 스킬·장비 몫까지 빼면 안 된다. → Task 2 시험(같은 키를 주는 스킬 둘을 장착).
3. **조건이 전투 중에 바뀜:** 체력 조건부 종류가 한 전투 안에서 켜졌다 꺼졌다 해야 한다. 전투 시작 값으로 굳으면 안 된다. → Task 4 시험.
4. **"다음 행동" 표시가 남음:** 회피 뒤 다음 공격 강화가 빗나간 공격이나 회복 스킬에 소모되는지, 전투가 바뀌면 지워지는지. → Task 5 시험.
5. **가지를 되돌린 뒤 표적이 남음:** 표적 지정을 되돌리면 그 무리의 표적이 드롭에 걸리지 않아야 한다. → Task 19·20 시험.

---

## 파일 구조

| 파일 | 책임 |
| --- | --- |
| `src/adventure/data/v2/skillSecrets.ts` (수정) | 상수·등급·타입, 종류표를 모아 내보냄 |
| `src/adventure/data/v2/skillSecretTargets.ts` (새) | 대상 130개 |
| `src/adventure/data/v2/skillSecretFrames.ts` (새) | 틀 타입, 연산·수정자 타입, 문장 만드는 함수 |
| `src/adventure/data/v2/skillSecretKinds/<poolId>.ts` 12개 (새) | 무리별 종류표 |
| `src/adventure/data/v2/skillSecretKinds/legacy.ts` (새) | 기존 36종(본문을 `skillSecrets.ts`에서 옮김) |
| `src/adventure/data/v2/skillSecretBranch.ts` (새) | 가지 노드 48개, 가지 상수 |
| `src/adventure/data/v2/skillSecretMastery.ts` (새) | 숙련 점수, 포인트 계산, 가지 찍기·되돌리기 |
| `src/adventure/v2/combat/skillSecretFrameDefinitions.ts` (새) | 정의 틀: 패시브·액티브 사본 고치기 |
| `src/adventure/v2/combat/skillSecretModifiers.ts` (새) | 판정 틀: 수정자 평가, 사건 기록 |
| `src/adventure/v2/combat/skillSecretCustom/<poolId>.ts` (새, 필요한 무리만) | 전용 종류 |
| 기존 `skillSecretRolls.ts`, `skillSecretWorkshop.ts`, `skillSecretLoadout.ts`, `skillSecretSave.ts` (수정) | 표적·정련·회수·숙련·같은 대상 |
| `src/lib/server/skillSecretDrops.ts`, `skillSecretActions.ts`, `src/app/api/v2/skill-secrets/route.ts` (수정) | 서버 |
| `src/adventure/v2/skillSecrets/*`, `V2SkillSecretsView.tsx`, `V2UnexploredTreeView.tsx` (수정·분리) | 화면 |

## 구현하며 달라진 점 (2026-12-12)

Task 1~6을 구현하면서 아래를 계획과 다르게 했다. 뒤 Task는 이 절을 따른다.

- **틀은 "이름 + 부품"이다.** 틀 이름은 설명용 분류이고 처리는 부품(패시브 연산·효과 연산·수정자)이 정한다.
  부품이 없으면 전용 함수가 처리한다. 부품과 전용 처리를 함께 쓰는 종류도 있다(만전·패도).
- **중첩 바꾸기는 공통 부품이 없다.** 무리 Task에서 전용으로 만든다.
- **지속 피해 수정자는 종류를 가리지 않는다.** 독·화상별 증가는 패시브 수치로 올린다.
- **치명타 확률·치명타 피해 수정자는 스킬 치명타에만 걸린다.**
- **패시브 연산에 move가 있다.** 방어력 증가는 합계 30%를 넘으면 초과분이 0.4배로 줄어든다. 그래서
  "마법 방어력을 올리지 않고"는 빼는 방식이 아니라 물리 방어력에만 걸리는 몫(`physicalDefPct`)으로
  옮기는 방식으로 만든다. 최대 체력·방어력처럼 감쇠가 있는 수치를 다룰 때 같은 점을 확인한다.
- **수정자 조건에 표시(flag)와 사망 극복(deathDefy)이 있다.** "다음 행동"은 표시를 쓰고, 표시는 직접 피해를
  준 다음 스킬이 쓴다.
- **피격 반응은 `resolveFortressReaction`이 맞는 쪽의 비결을 받는다.** 직접 공격을 받을 때 생기는 보호막과
  추가 발동은 이 결과의 `secretShieldGain`으로 네 호출 지점(PvE 셋, PvP 하나)에 반영된다. 뒤 무리의
  "직접 공격을 받을 때" 종류도 여기에 넣는다.
- **전 종류 공통 검사**는 `src/adventure/v2/combat/skillSecretKindParts.test.ts`에 있다(부품이 대상 스킬
  정의와 맞는지, 넣지 않는 효과, 수치 자리 오타, 전용 처리 유무, 문장과 범위). 무리 시험은 전용 종류만 다룬다.
- **채널별 엔진 시험**은 `skillSecretModifiers.channels.test.ts`, 표시 시험은 `skillSecretFlags.test.ts`다.
- 문장을 고친 종류(철갑 군단): 천갑·편수·견수·호위·분기·철골·헌신·항심·완충·패도·패기. 종류표 페이지를
  다시 올릴 때 함께 바꾼다.

Task 7~11(마력 방벽체·재생 군체·붉은 광전대·수정 포격대·정밀 사냥단)에서 더한 것.

- **전용 처리는 `src/adventure/v2/combat/skillSecretCustom/<무리>.ts`에 둔다.** 엔진은 `skillSecretHooks.ts`에서
  가져와 이미 있는 줄 안에서 표현식만 감싼다. 엔진 파일의 줄 수 예산이 거의 차 있어서다
  (`node scripts/module-budgets.mjs`). 확률은 `combatRandom()`으로 굴린다(재현 실행).
- **수정자 조건이 늘었다.** 마나 실드 잔여(selfBarrier), 성역(sanctuary), 성력(holyPower), 적의 지속 피해
  취약(enemyDotVuln), 적의 취약(enemyVuln), 기류 가득(windFull), 회복 스킬을 쓴 뒤 몇 행동(since).
  표시에 공격 스킬이 빗나간 뒤(afterMiss), 비례 기준에 잇달아 맞은 횟수(hitStreak)가 있다.
- **효과 연산에 const, 패시브 연산에 focusStat이 있다.** focusStat은 가장 많이 기른 능력치(성장분 기준)에
  몰아 주며, 전투 능력치를 구할 때만 적용된다.
- **기본 패턴은 카탈로그 정의를 본다.** 비결로 정의가 바뀌어도 기본 조건은 그대로다. 기막을 껴도 명상은
  "MP가 낮을 때"만 쓰이므로 패턴을 직접 고쳐야 한다(비결 화면 안내 대상, Task 22). 농류만은 패턴 조건이
  가득 찬 기류를 3으로 보게 해서 템페스트 버스트의 기본 조건이 그대로 맞는다.
- **회복 스킬 16개 가운데 10개는 잃은 체력의 일부를 회복해 넘치지 않는다.** 그래서 자광은 "넘친 회복량"이
  아니라 "회복한 체력의 n%"다. 성막(넘친 회복량)은 치유 계열 네 개와 함께 써야 값이 난다.
- **MP를 쓰는 스킬의 마나 회복은 쓴 MP까지만 돌아온다.** 환원은 오원소 폭주의 그 상한도 n% 늘린다. 즉 쓴
  MP보다 n% 더 돌려받는다(측정 때 확인할 것).
- **재막은 "마나 실드의 내구도가 n% 늘어난다"로 단순화했다.**
- 문장을 고친 종류: (마력 방벽체) 관마·침마·심리·명철·총혜·재막·정좌·지봉 / (재생 군체) 낙염·소생·서원·자광 /
  (붉은 광전대) 조식·침경·진파·금신·유수·극일·일극·육합·중용·인고·내성 / (수정 포격대) 선풍·선류·폭의·공진 /
  (정밀 사냥단) 심안·응시·선견·기민·사시·추흔·연마. 설계 6절 표와 종류표 페이지는 Task 26에서 한 번에 맞춘다.

Task 12~18에서 더 달라진 점:

- **수정자 조건이 더 늘었다.** 고통이 쌓여 있는 동안(pain), 내게 지속 피해가 걸려 있는 동안(selfDot), 적에게
  내가 건 약화가 남아 있는 동안(enemyDebuffed), 적을 빙결시킨 뒤 몇 행동(since의 freeze 표시). 비례 기준에
  치명타가 잇달아 난 횟수(critStreak)와 치명타가 나지 않은 횟수(critDrought)가 있다.
- **능력치 몰아 주기(focusStat)는 민첩을 고르지 않는다.** 민첩은 행동 속도에 닿는다(설계 4.2).
- **효과 연산 scale에 plus가 있다.** "n% 늘어난다"를 (100 + n)%로 적는다.
- **장착 패시브의 출혈 사냥 효과는 `equippedBleedHunt` 한 곳에서 읽는다.** 스킬 시전과 출혈 틱 회복 세 곳이
  같은 값을 쓴다. 피 냄새의 20% 상한 계산은 `bloodScentBonusPct`로 옮겼다.
- **완전식의 값은 `formulaBonus`를 거친다.** 엔진에 적혀 있던 사냥·탑 35/50/20, 아레나 20/30/12를 그대로 넘기고,
  약식·정식이 같은 비율로 바꾼다. 약식은 2단계 주문 한 번으로 매번 완성되므로 측정 때 먼저 볼 것.
- **사냥 숙달 지급이 낀 비결을 읽는다**(`applyHuntProficiency`의 `skillSecrets`). 수련의 전념·면려가 쓴다.
- **보호막·흡혈·출혈 틱 지점을 새로 건드리는 종류는 조건부 수정자로 바꿨다.** 엔진 세 곳에 같은 처리를 넣어야
  하는 것을 피했다. 아래 "문장을 고친 종류"에 든다.
- 문장을 고친 종류(이어서): (폭주 기계) 누전·임계·뇌후·예감·단각·귀검·합기·용음·역혈·인갑 / (그림자 추적자)
  습영·점혈·파혈·천운·편검·흑약 / (맹독 군체) 농침·무간·축독·부란·독기·숙영·비축·지혈·봉합·완치·명의 /
  (피에 물든 망자) 파상·탐지·예후·혈막·혈식·대속·응혈·마신 / (빙결 군단) 한파·여한·빙관·냉철·귀원·명동·초변·
  초극·면려 / (분쇄 거상) 반석·무념·여세·분출·파편·지기·재기·구명·사력·배수.

진행: 철갑 군단 35c8b1971 · 마력 방벽체 5d2eb00f2 · 재생 군체 3019a8605 · 붉은 광전대 e9d41b7ba ·
수정 포격대 1b92da50a · 정밀 사냥단 9af0f0c73 · 폭주 기계 d21b532e9 · 그림자 추적자 ca967ad69 ·
맹독 군체 e2cfba7ae · 피에 물든 망자 d84e5c6d3 · 빙결 군단 20c9fede3 · 분쇄 거상 0b9255d01 ·
종류표 전체 검사(Task 18) e5c2b01f1. 종류 260·대상 130이 모두 들어갔다. 다음은 Task 19(가지와 탐색 숙련).


Task 19~24에서 더 달라진 점(커밋 a77fa4fb8, ecb696e98, 5a85cccbd, 77ee7feba, 5507b5276, 282c95e46):

- 탐사망의 옛 비결 탐색 노드 12개는 Task 19가 아니라 Task 20에서 뺐다(드롭이 가지를 읽게 된 뒤에 빼야 중간 커밋에서 드롭이 끊기지 않는다).
- `mergeSkillSecrets`와 `dismantleSkillSecrets`는 인자를 더 받지 않고 저장의 가지(`secretBranchState(save)`)를 읽는다. 분해는 `rng`를 받아 회수 몫의 소수를 확률로 올린다.
- 사냥 드롭은 확률(1/1,500)을 먼저 굴리고, 든 판에서만 비결 저장을 잠그고 읽어 가지를 본다. 사냥마다 읽기가 늘지 않는다.
- 가지 칸은 설계의 "바깥쪽"이 아니라 무리 강화 묶음 사이에서 안쪽으로 뻗는 자리에 둔다(무리 기준 반지름 탐색 696, 표적·정련 660 ∓3.6°, 회수 644). 바깥쪽에는 중간 노드로 가는 간선과 중간 노드의 이름표가 있다. 노드 간격 10 이상과 이름표를 가리지 않는지를 `skillSecretBranch.test.ts`가 본다.
- 탐사망 지도는 다시 160노드이고, 가지 48칸은 `data-secret-branch-node`로 따로 그린다. 프리셋에 남은 옛 노드 ID는 `parseUnexploredSave`가 버린다.
- 가지 되돌리기는 칸당 골드 50만(탐사망 노드 되돌리기와 같은 `UNEXPLORED_REFUND_GOLD_COST`)이다. 탐색은 그 무리의 나머지 칸을 먼저 되돌려야 한다.
- 탐사망 화면은 스냅숏을 직접 읽을 때만 비결 저장도 읽는다(`initialSnapshot`을 받은 화면·시험은 `initialSecretView`를 함께 받는다).
- 숙련 증가량은 사냥 요약에 필드를 더하지 않고 얻은 비결의 등급에서 계산해 보인다.
- 거래소 비결 분류의 대상 스킬 선택 상자를 찾기 입력으로 바꿨다(스킬·비결 이름, 계열 대상은 계열에 든 스킬 이름도). 최근 거래 찾기도 같은 기준이다.
- 옛 `SkillSecretPoolKinds.tsx`(탐사망 노드 상세의 무리 종류 목록)는 쓰는 곳이 없어 지웠다. 무리별 종류는 비결 화면의 비결 목록에서 본다.

---

### Task 1: 대상과 종류 데이터 구조

**Files:**
- Create: `src/adventure/data/v2/skillSecretTargets.ts`, `src/adventure/data/v2/skillSecretFrames.ts`, `src/adventure/data/v2/skillSecretKinds/legacy.ts`, `src/adventure/data/v2/skillSecretKinds/index.ts`
- Modify: `src/adventure/data/v2/skillSecrets.ts`, `src/adventure/data/v2/skillSecretLoadout.ts`
- Test: `src/adventure/data/v2/skillSecretTargets.test.ts`, 기존 `skillSecrets.test.ts`, `skillSecretLoadout.test.ts`

**Interfaces:**
- Produces:
  - `type SkillSecretTarget = { id: string; poolId: UnexploredPoolId; name: string; skillIds: readonly V2SkillId[] }` — 계열은 `skillIds`가 낮은 단계부터 높은 단계 순이다.
  - `SKILL_SECRET_TARGETS: readonly SkillSecretTarget[]`, `skillSecretTarget(id: string)`, `skillSecretTargetOfSkill(skillId: string): SkillSecretTarget | undefined`
  - `SkillSecretKind`에 `targetId: string`, `type: "convert" | "boost"`, `frame: SkillSecretFrame`을 더한다. `skillId`는 지우고 `skillSecretKindSkillIds(kind): readonly V2SkillId[]`로 읽는다.
  - `activeSkillSecretTargetSkill(kind, equippedSkillIds): V2SkillId | undefined` — 장착한 것 가운데 가장 높은 단계.
  - `SkillSecretCombatEffect`에 `skillId: V2SkillId`(실제로 걸린 스킬)를 더한다.
  - `SkillSecretLoadoutError`의 `"same_skill"`은 `"same_target"`으로 바꾼다.

- [x] **Step 1: 실패하는 시험을 쓴다** (`skillSecretTargets.test.ts`)
  - 기존 36종이 대상 36개에 하나씩 매달려 있고 종류 ID 36개가 지금과 같다(`SKILL_SECRET_KIND_IDS`의 앞 36개).
  - `skillSecretTargetOfSkill("v2c_veteran_armorinsight")`의 `skillIds`에 갑주 간파 I·II·III이 모두 있다.
  - 한 스킬이 두 대상에 들어가지 않는다. 대상의 모든 `skillIds`가 `V2_SKILLS`에 있다.
  - Review Focus 1: 근력 I·III을 장착하면 `activeSkillSecretTargetSkill`이 III을 돌려준다.
  - 같은 대상의 전환형과 강화형을 함께 끼면 `"same_target"`.
- [x] **Step 2:** `npx vitest run src/adventure/data/v2/skillSecretTargets.test.ts` → 모듈 없음으로 실패.
- [x] **Step 3: 구현.** 기존 36종 정의를 `skillSecretKinds/legacy.ts`로 옮기고 `frame: { frame: "custom" }`, `type`(설계 6절 표의 자리)을 붙인다. 계열로 넓어진 간파·흉음·잠영은 문장의 스킬 이름을 계열 이름으로 바꾼다. `SkillSecretKindId`는 리터럴 유니온에서 `string` 브랜드로 바꾸고 `isSkillSecretKindId`가 지킨다.
- [x] **Step 4:** 위 시험과 기존 `skillSecrets.test.ts`, `skillSecretLoadout.test.ts`, `skillSecrets.*.test.ts` 12개, `derivePlayerCombatV2.skillSecrets.test.ts`가 통과한다. `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` 통과.
- [x] **Step 5:** 커밋 `refactor: 비결 종류를 대상·틀 구조로 옮김`.

### Task 2: 정의 틀 — 패시브 고치기

**Files:**
- Create: `src/adventure/v2/combat/skillSecretFrameDefinitions.ts`
- Modify: `src/adventure/data/v2/skillSecretFrames.ts`, `src/adventure/data/v2/v2Skills.ts`(`aggregateEquippedPassives`), `src/lib/server/derivePlayerCombatV2FromSaves.ts`
- Test: `src/adventure/v2/combat/skillSecretFrameDefinitions.test.ts`

**Interfaces:**
- Produces:
  - `type PassiveOp = { op: "drop"; key: string } | { op: "scale"; key: string; pct: number } | { op: "set"; key: string } | { op: "add"; key: string } | { op: "addFrom"; key: string; from: string; }` — `key`는 패시브 경로(`"defPct"`, `"statPct.str"`). `set`·`add`·`addFrom`은 비결 수치 n을 쓴다(`addFrom`은 `from` 값의 n%를 `key`에 더함).
  - 틀: `{ frame: "trade" | "split" | "widen"; passive: readonly PassiveOp[] }`
  - `rewriteSecretPassive(skillId: V2SkillId, passive: V2PassiveSkillEffect, secrets: readonly SkillSecretCombatEffect[] | undefined): V2PassiveSkillEffect`
  - `aggregateEquippedPassives(equipped, jobId?, rewrite?: (skillId, passive) => passive)` — 셋째 인자가 없으면 지금과 같다.
- Consumes: Task 1의 `SkillSecretCombatEffect.skillId`.

- [x] **Step 1: 실패하는 시험.** 시험용 종류를 직접 만들어 넣는다(종류표에 의존하지 않는다).
  - `trade`: 기사도(`statPct.str 10`, `defPct 10`)에 `[drop defPct, set statPct.str]`, n=14 → `{ statPct: { str: 14 } }`, `defPct` 없음.
  - `split`: 근력에 `[scale statPct.str 50, add physicalSkillDamagePct]`, n=4 → 힘 증가가 절반, 물리 스킬 피해 +4.
  - Review Focus 2: 방벽과 기사도를 함께 장착하고 방벽에만 `drop defPct`를 걸면 집계 `defPct`가 기사도 몫 10으로 남는다.
  - 걸리는 비결이 없으면 `rewriteSecretPassive`가 받은 객체를 그대로(`toBe`) 돌려준다.
  - 없는 키를 `drop`하는 연산은 종류표 시험에서 걸러지므로 여기서는 무시한다.
- [x] **Step 2:** 실행 → 실패.
- [x] **Step 3: 구현.** 패시브 객체를 얕게 복사해 경로별로 고친다. `derivePlayerCombatV2FromSaves.ts`가 `activeSkillSecretEffects` 결과로 `rewrite`를 만들어 `aggregateEquippedPassives`에 넘긴다. 엔진 안의 `aggregateEquippedPassives` 호출 넷(`tripleWardRank`만 읽음)은 그대로 둔다.
- [x] **Step 4:** 시험 통과, `derivePlayerCombatV2.skillSecrets.test.ts` 통과.
- [x] **Step 5:** 커밋 `feat: 비결 정의 틀(패시브)`.

### Task 3: 정의 틀 — 액티브 효과 고치기와 중첩 바꾸기

**Files:**
- Modify: `src/adventure/v2/combat/skillSecretFrameDefinitions.ts`, `src/adventure/v2/combat/skillSecretDefinitions.ts`(끝의 `default`에서 틀 처리로 넘김)
- Test: 같은 시험 파일

**Interfaces:**
- Produces:
  - `type EffectOp = { op: "remove"; kind: V2SkillEffect["kind"] } | { op: "setField"; kind: V2SkillEffect["kind"]; field: string } | { op: "scaleField"; kind: ...; field: string; pct: number } | { op: "damagePct" } | { op: "setTurns"; kind: ...; turns: number }`
  - 틀: `{ frame: "trade" | "split" | "widen"; effects: readonly EffectOp[] }`, `{ frame: "stacks"; maxStacks: number; passiveKey: string }`
  - `rewriteSecretSkillDefinition(def: V2SkillDefinition, secrets): V2SkillDefinition` — `skillSecretDefinition`이 전용 분기에 안 걸린 스킬에 부른다.
- 중첩 상한은 엔진이 스킬마다 다르게 읽는다. `stacks` 틀이 닿는 여섯 종류(심흉, 응역, 농류, 혈취, 조준 응시, 치명타 예감)의 상한 읽는 자리를 이 Task에서 찾아 `secretMaxStacks(secrets, kindId, 기본값)` 하나로 통일한다.

- [x] **Step 1: 실패하는 시험.**
  - 지각진 사본에 `[remove enemyDelay, setField shield pctMaxHp]`, n=9 → 지연 효과 없음, 보호막 9. (기존 암벽과 같은 결과가 나오는지로 틀을 검증한다.)
  - `damagePct`: 직접 피해 효과에 `damagePct: n`이 붙는다.
  - `stacks`: `secretMaxStacks`가 비결이 있으면 틀의 상한, 없으면 기본값.
- [x] **Step 2~4:** 실패 확인 → 구현 → 통과. 기존 12개 무리 시험 통과.
- [x] **Step 5:** 커밋 `feat: 비결 정의 틀(액티브·중첩)`.

### Task 4: 판정 틀 — 수정자(조건부 증가, 범위 넓히기, 피해 대응, 전투 흐름)

**Files:**
- Create: `src/adventure/v2/combat/skillSecretModifiers.ts`
- Modify: `skillSecretFrames.ts`, 엔진 연결 지점(PvE `engine.playerSkills.ts`·`engine.playerPhase.ts`·`engine.enemyPhase.ts`, PvP `engine.pvpSkills.ts`·`engine.pvpPhase.ts`·`engine.pvpOperations.ts`)
- Test: `src/adventure/v2/combat/skillSecretModifiers.test.ts`, `skillSecretModifiers.engine.test.ts`

**Interfaces:**
- Produces:
  - `type SecretChannel = "damagePct" | "critPct" | "critDmgPct" | "accuracyPct" | "penetrationPct" | "damageTakenReductionPct" | "statusDamageTakenReductionPct"`
  - `type SecretScope = { attack: "any" | "basic" | "skill" | "physicalSkill" | "magicSkill" | "dot"; ownSkillOnly?: boolean }` — `ownSkillOnly`면 대상 스킬을 시전할 때만.
  - `type SecretCondition = { kind: "always" } | { kind: "selfHp" | "selfMp" | "enemyHp"; op: "gte" | "lte"; pct: number } | { kind: "selfShield" } | { kind: "enemyStatus"; tag: "poison" | "bleed" | "burn" | "chill" | "frozen" | "vuln" | "magicVuln" | "weaken"; minStacks: number } | { kind: "crit" } | { kind: "flag"; flag: SecretFlag } | { kind: "actionsElapsed"; op: "lte" | "gte"; count: number } | { kind: "scaleBy"; source: "selfHp" | "selfMp" | "actionsElapsed"; cap: number }`
  - 틀: `{ frame: "conditional" | "extend" | "guard" | "flow"; channel: SecretChannel; scope: SecretScope; when: SecretCondition }`
  - `type SecretContext = { castSkillId?: V2SkillId; attack: "basic" | "physicalSkill" | "magicSkill" | "dot"; isCrit?: boolean; selfHpPct: number; selfMpPct: number; selfShield: boolean; enemyHpPct: number; enemyStacks: Partial<Record<...>>; flags: ReadonlySet<SecretFlag>; actionsElapsed: number; incoming?: { isCrit: boolean; kind: "direct" | "status"; repeatedKind: boolean; attackerChilled: boolean } }`
  - `secretModifierTotal(secrets, channel, ctx): number` — 조건이 맞는 틀 종류의 n 합(없으면 0).
- 엔진 연결(양쪽 엔진에 같은 자리):
  - `damagePct`: 기존 `skillSecretCastDamagePct`를 더하는 줄과 기본 공격의 `hyeolhyangBasicAttackMult` 줄.
  - `critDmgPct`: 기존 `skillSecretCritDmgPct` 줄. `critPct`·`accuracyPct`·`penetrationPct`: 해당 판정 직전.
  - `damageTakenReductionPct`: 적 공격 피해를 확정하는 자리(패시브 받는 피해 감소를 곱하는 줄 옆).

- [x] **Step 1: 실패하는 시험(순수).** 조건 종류마다 참·거짓 한 쌍, `scaleBy`의 상한, 범위(`ownSkillOnly`, 물리/마법), 비결이 없으면 0.
- [x] **Step 2: 실패하는 시험(엔진).** 고정 시드 전투 두 판을 비교한다.
  - Review Focus 3: `selfHp gte 50` 조건의 `damagePct` 종류를 끼고, 체력이 50% 아래로 내려간 뒤의 타격에는 보너스가 없다(전투 기록의 피해로 확인). PvE와 PvP 각각.
  - `damageTakenReductionPct` + `selfHp lte 50`: 체력이 낮을 때 받는 피해가 준다.
  - 비결이 없을 때 전투 기록이 이 Task 전과 같다(스냅숏 비교).
- [x] **Step 3~4:** 구현 → 통과. 기존 12개 무리 시험 통과.
- [x] **Step 5:** 커밋 `feat: 비결 판정 틀(수정자)`.

### Task 5: 판정 틀 — 사건(다음 행동, 추가 발동, 한 번 더, 보호막 바꾸기, MP 환류)

**Files:**
- Modify: `skillSecretModifiers.ts`, `skillSecretEffects.ts`(`SkillSecretRuntime`), 엔진 연결 지점
- Test: `skillSecretModifiers.events.test.ts`

**Interfaces:**
- Produces:
  - `type SecretFlag = "afterDodge" | "afterCrit" | "afterBasicCrit" | "afterHeal" | "afterMiss" | "afterPhysicalSkill" | "afterMagicSkill" | "afterStatusHit"`
  - `SkillSecretRuntime`에 `flags?: SecretFlag[]`, `actionsElapsed?: number`, `onceUsed?: string[]`을 더한다.
  - `secretRuntimeAfterEvent(runtime, secrets, event: SecretFlag): SkillSecretRuntime` — 그 사건을 쓰는 비결이 있을 때만 표시를 남긴다.
  - `secretRuntimeAfterAction(runtime, used: { dealtDirectDamage: boolean }): SkillSecretRuntime` — 직접 피해를 준 행동이 표시를 소모한다. 빗나간 공격과 회복·버프 스킬은 소모하지 않는다.
  - 틀: `{ frame: "next"; trigger: SecretFlag; channel: SecretChannel; scope: SecretScope }`, `{ frame: "extra"; target: ExtraTarget }`, `{ frame: "again"; skillEffect: "heal" | "shield" | "barrier" }`, `{ frame: "shield"; mode: "replaceHeal" | "overflow" | "onEvent"; base: "maxHp" | "maxMp" | "amount"; turns?: number; trigger?: SecretFlag }`, `{ frame: "refund"; trigger: "skillCrit" | "windConsume" | "cast"; base: "spentMp" | "maxMp" }`
  - `secretHealOutcome(secrets, castSkillId, { heal: number; overflow: number; maxHp: number; maxMp: number }): { heal: number; shield: number; shieldTurns: number }`
  - `secretMpRefund(secrets, ctx): number`
  - `secretExtraProc(secrets, kindId, rng): boolean` — 추가 발동 일곱 종류는 발동 자리가 스킬마다 달라, 자리는 Task 6~17의 무리 작업에서 잇고 여기서는 확률 판정만 둔다.

- [x] **Step 1: 실패하는 시험.**
  - Review Focus 4: `afterDodge` 표시가 (가) 빗나간 공격으로는 남고, (나) 적중한 직접 피해 스킬로 소모되고, (다) 회복 스킬로는 남고, (라) 새 전투에서는 없다.
  - `replaceHeal`: 회복이 0이 되고 보호막이 n%만큼 생긴다. `overflow`: 넘친 회복의 n%만 보호막이 된다. 회복량 자체는 늘지 않는다.
  - `again`: 전투당 한 번 스킬의 두 번째 사용이 n% 위력이다(기존 `onceSkillSecondUseValue`를 틀로 일반화).
  - `refund`: 돌려받는 MP가 최대 MP를 넘기지 않는다.
- [x] **Step 2~4:** 실패 확인 → 구현(PvE·PvP 양쪽 연결) → 통과.
- [x] **Step 5:** 커밋 `feat: 비결 판정 틀(사건)`.

### Task 6~17: 무리별 종류 채우기 (무리 하나가 Task 하나)

순서: iron_legion, mana_barrier, regenerating_swarm, red_berserkers, crystal_artillery, precision_hunters, runaway_machines, shadow_stalkers, venom_colony, bloodstained_dead, frozen_legion, crushing_colossi.

**Files (무리마다):**
- Create: `src/adventure/data/v2/skillSecretKinds/<poolId>.ts`, 전용이 있으면 `src/adventure/v2/combat/skillSecretCustom/<poolId>.ts`
- Modify: `skillSecretTargets.ts`(그 무리의 대상), `skillSecretKinds/index.ts`
- Test: `src/adventure/v2/combat/skillSecretKinds.<poolId>.test.ts`

**Interfaces:**
- Consumes: Task 1~5의 틀. 종류 한 줄은 `kind(id, targetId, name, type, frame, ranges, text)`.
- Produces: 그 무리의 새 종류 전부(설계 6절 표의 그 무리 칸).

**무리마다 같은 절차:**

- [x] **Step 1: 실패하는 시험.** 표로 돌리는 시험 하나와 전용 종류마다 시험 하나.
  - 표 시험: 그 무리의 틀 종류 전부에 대해 (가) 건드리는 패시브 키·효과 종류가 대상 스킬 정의에 실제로 있고, (나) 극의 최댓값으로 끼웠을 때 패시브 집계·스킬 정의·수정자 합 가운데 하나가 끼기 전과 다르고, (다) 대상 스킬을 빼면 같다.
  - 전용 시험: 규칙 문장이 말하는 변화 하나를 고정 시드 전투나 순수 함수로 확인한다. PvE와 PvP 각각.
- [x] **Step 2:** 실행 → 실패.
- [x] **Step 3: 구현.** 설계 6절의 문장을 그대로 옮긴다. 아래 "문장을 고치는 규칙"에 걸리면 문장을 고치고, 고친 줄을 설계 6절 표에도 반영한다.
- [x] **Step 4:** 그 무리 시험과 `skillSecretTargets.test.ts`(이름·ID 겹침, 대상마다 전환형 하나·강화형 하나) 통과.
- [x] **Step 5:** 커밋 `feat: <무리 이름> 비결 <n>종`.

**문장을 고치는 규칙 (설계 6절 초안 → 구현):**

- 조건부 증가 종류가 "능력치 증가가 늘어난다"고 쓴 줄은 같은 뜻의 전투 채널로 바꾼다. 능력치는 전투 전에 굳어서 전투 중 조건으로 바꿀 수 없고, 민첩은 행동 속도에 닿아 설계 4.2에 걸린다.
  - 힘·지능 → 물리/마법 직접 피해 n%. 활력·방어력 → 받는 피해 n% 감소. 민첩 → 적중도 n%. 행운 → 치명타 확률 n%p.
  - 해당: 분기, 총혜, 금신, 기민, 중용, 견수, 호위, 역혈, 지기, 임계(이미 채널), 축독·부란(이미 채널).
- "가장 높은 능력치 하나"를 고르는 줄(극일, 일극, 편검, 단각)은 전투 전 능력치로 한 번 정한다. `derivePlayerCombatV2FromSaves.ts`의 패시브 고치기 단계에서 기본 능력치를 보고 키를 고른다.
- 문장이 말하는 효과를 엔진이 따로 세지 않아 자리를 찾을 수 없으면(예: "넘친 흡혈량") 그 종류는 전용으로 옮기고, 그래도 안 되면 같은 대상의 다른 규칙으로 바꾼 뒤 진행 기록에 적는다. 바꾼 종류는 오너 보고 목록에 넣는다.
- 면려(수련)는 전투 밖 효과다. 사냥 보상에서 숙달 포인트를 주는 자리(`profPerKillBonus`를 읽는 곳)에 확률 판정을 넣는다.

**무리별 수 (설계 6절):** 철갑 군단 대상 12(새 21종) · 마력 방벽체 12(21) · 재생 군체 12(21) · 붉은 광전대 10(17) · 수정 포격대 10(17) · 정밀 사냥단 10(17) · 폭주 기계 11(19) · 그림자 추적자 8(13) · 맹독 군락 12(21) · 혈흔 망자 12(21) · 혹한 군단 10(17) · 파쇄 거수 11(19). 합 224.

### Task 18: 종류표 전체 시험

**Files:** Test: `src/adventure/data/v2/skillSecrets.test.ts`

- [x] 종류 260, 대상 130, 대상마다 전환형 1·강화형 1, ID·이름 유일, 이름이 `V2_SKILLS`·장비·몬스터 이름과 겹치지 않음, 등급 범위가 등급 순서대로 겹치지 않음, 규칙 문장에 수치 자리가 있음, 무리당 16~24종.
- [x] 금지 효과 검사: 틀 종류의 채널·연산에 행동 속도(`spd`, `haste`), 회복량(`healPowerPct`, `lifestealPct`, `pctLostHp`를 키우는 연산), 지연(`enemyDelay`를 키우는 연산)이 없다.
- [x] 커밋 `test: 비결 종류표 전체 검사`.

### Task 19: 가지 데이터와 탐색 숙련

**Files:**
- Create: `src/adventure/data/v2/skillSecretBranch.ts`, `src/adventure/data/v2/skillSecretMastery.ts`
- Modify: `src/adventure/data/v2/unexploredTree.ts`(`pool_secret` 노드 12개와 효과 종류를 뺌, 노드 수 단언 172 → 160), `skillSecretSave.ts`
- Test: `skillSecretBranch.test.ts`, `skillSecretMastery.test.ts`, 기존 `unexploredTree` 시험

**Interfaces:**
- Produces:
  - `type SecretBranchNodeKind = "search" | "target" | "refine" | "salvage"`; `secretBranchNodeId(poolId, kind): string`(`secret-<poolId>-<kind>`); `SECRET_BRANCH_NODES`(48개, `{ id, poolId, kind, x, y }`, 탐색 노드 좌표는 지금 `enh-<pool>-secret` 자리)
  - 상수: `SECRET_TARGET_SHARE = 0.6`, `SECRET_REFINE_WEIGHT_MULT = 1.5`, `SECRET_SALVAGE_BONUS = 0.3`, `SECRET_START_POINTS = 2`, `SECRET_MASTERY_SCORE = { low: 1, mid: 3, high: 10, apex: 50 }`
  - `secretPointsForMastery(mastery: number): number` — 처음 2 + 누적 숙련으로 얻은 포인트(k번째에 4 + k, Task 25 측정에서 2 + 3k로 확정).
  - `secretMasteryProgress(mastery): { points: number; intoNext: number; needNext: number }`
  - `SkillSecretSave`에 `mastery: number`, `branch: string[]`, `targets: Partial<Record<UnexploredPoolId, string>>`, `discovered: string[]`
  - `allocateSecretBranch(save, nodeId): SkillSecretSave | { error: "unknown" | "no_points" | "needs_search" | "already" }`, `refundSecretBranch(save, nodeId): SkillSecretSave | { error: "unknown" | "not_allocated" | "has_children" }`, `setSecretTarget(save, poolId, targetId | null): SkillSecretSave | { error: "no_target_node" | "wrong_pool" }`
  - `secretBranchState(save): { searchPoolIds: UnexploredPoolId[]; targetOf(poolId): string | undefined; refined(poolId): boolean; salvage(poolId): boolean; pointsLeft: number }`

- [x] **Step 1: 실패하는 시험.**
  - 포인트: 숙련 0 → 2, 17 → 4, 18 → 5, 68 → 10, 243 → 20, 1265 → 48(설계 7.2의 표). Task 25 뒤: 23 → 4, 24 → 5, 124 → 10, 549 → 20, 3335 → 48.
  - 탐색 없이 표적·정련·회수를 찍으면 `"needs_search"`. 포인트가 없으면 `"no_points"`.
  - 탐색을 되돌리려면 나머지 칸을 먼저 되돌려야 한다(`"has_children"`).
  - Review Focus 5: 표적 지정을 되돌리면 `targetOf(poolId)`가 `undefined`다(저장의 `targets`에서도 지운다).
  - 새 필드가 없는 저장을 읽으면 숙련 0, 가지 없음.
- [x] **Step 2~4:** 실패 확인 → 구현 → 통과. 탐사망 시험에서 노드 160개, 프리셋에 `enh-*-secret`이 남아 있으면 읽을 때 버린다.
- [x] **Step 5:** 커밋 `feat: 비결 가지와 탐색 숙련`.

### Task 20: 드롭·합성·분해에 가지 반영

**Files:**
- Modify: `skillSecretRolls.ts`, `skillSecretWorkshop.ts`, `src/lib/server/skillSecretDrops.ts`, `skillSecretActions.ts`
- Test: 기존 `skillSecretRolls.test.ts`, `skillSecretWorkshop.test.ts`, `skillSecretDrops.test.ts`

**Interfaces:**
- Consumes: Task 19의 `secretBranchState`.
- Produces:
  - `rollSkillSecretDrop(input: { monsterKind; poolId; branch: ReturnType<typeof secretBranchState> }, rng)` — `secretPoolIds` 인자를 `branch`로 바꾼다.
  - `rollSkillSecretKind(poolId, rng, targetId?: string)` — 표적이 있으면 `SECRET_TARGET_SHARE` 확률로 표적의 두 종류 가운데 하나.
  - `rollSkillSecretGrade(rng, refined = false)`
  - `mergeSkillSecrets(..., targetId?)`, `dismantleSkillSecrets(..., salvagePoolIds)`
  - `grantSecretMastery(save, grade): SkillSecretSave` — 드롭에서만 부른다.

- [x] **Step 1: 실패하는 시험.** 고정 난수 열로:
  - 표적이 있으면 1만 번 가운데 표적 스킬 종류가 60% ± 2%p + 나머지 몫, 표적이 없으면 고르다.
  - 정련: 등급 가중치 7,600 : 3,000 : 600 : 3.
  - Review Focus 5: 표적은 저장에 남아 있어도 표적 지정 노드가 없으면 걸리지 않는다.
  - 회수: 하급 10개 분해 → 조각 10 + 확률 올림(난수 고정으로 13).
  - 숙련은 드롭에서만 오른다. 합성·제작·거래 수령·분해 뒤에는 그대로다.
  - 드롭한 종류가 `discovered`에 들어간다(합성·제작·구매로 얻은 것도 넣는다).
- [x] **Step 2~4:** 실패 확인 → 구현 → 통과.
- [x] **Step 5:** 커밋 `feat: 비결 표적·정련·회수와 숙련 적립`.

### Task 21: API

**Files:**
- Modify: `src/app/api/v2/skill-secrets/route.ts`, `src/lib/server/skillSecretActions.ts`
- Test: `skillSecretActions.test.ts`

**Interfaces:**
- Produces: 액션 `branch_allocate { nodeId }`, `branch_refund { nodeId }`, `set_target { poolId, targetId | null }`. 응답 상태에 `mastery`, `points`, `pointsLeft`, `branch`, `targets`, `discovered`.
- 되돌리기 비용과 제한은 탐사망 노드 되돌리기와 같은 규칙을 쓴다. 구현 전에 탐사망 되돌리기 API를 읽고 같은 함수를 부른다.

- [x] 시험: 잘못된 노드·무리·대상 거부, 다른 무리의 대상을 표적으로 못 정함, 동시 요청에서 포인트가 두 번 쓰이지 않음(저장 revision 검사). → 구현 → 통과 → 커밋 `feat: 비결 가지 API`.

### Task 22: 비결 화면

**Files:**
- Modify: `src/adventure/v2/V2SkillSecretsView.tsx`, `src/adventure/v2/skillSecrets/*`, `skillSecretViewModel.ts`
- Create: `src/adventure/v2/skillSecrets/SkillSecretCatalogPanel.tsx`, `SkillSecretFilterBar.tsx`
- Modify: `src/app/dev/skill-secrets/page.tsx`
- Test: `V2SkillSecretsView.test.tsx`, `skillSecretViewModel.test.ts`

**Interfaces:**
- Produces(뷰 모델): `ownedSecretRows(save, equippedSkillIds, filter: { view: "equipped" | "all"; query: string; groupBy: "pool" | "target" | "grade" })`, `secretCatalog(save.discovered)`(무리별 260종과 얻음 표시), `craftChoices(poolId)`(대상 → 전환형/강화형 → 등급).

- [x] 시험: 기본 보기에 장착 스킬의 비결만 보임, 찾기는 스킬 이름·비결 이름에 걸림, 비결 목록의 얻음 표시, 제작 흐름 네 단계, 빈 상태 문구. → 구현(12-10 시안 양식, 불투명 표면) → 통과 → 커밋 `feat: 비결 화면 보기·목록·제작 흐름`.

### Task 23: 탐사망 가지 화면, 스킬 상세, 사냥 결과

**Files:**
- Create: `src/adventure/v2/unexplored/SecretBranchLayer.tsx`, `SecretTargetDialog.tsx`, `SecretMasteryBar.tsx`
- Modify: `src/adventure/v2/V2UnexploredTreeView.tsx`(가지 그리기를 위 컴포넌트에 맡김), 스킬 상세 컴포넌트, `SkillSecretHuntRewards.tsx`
- Test: 각 컴포넌트 시험

- [x] 시험: 가지 노드 네 종류가 무리마다 보임, 탐색 전에는 나머지 칸이 잠김(글자 색으로, 카드 전체 투명도 금지), 표적 창에 장착 스킬이 위에 옴, 숙련 막대의 "다음 포인트까지 a/b", 스킬 상세에 대상 스킬이면 두 줄·아니면 없음, 사냥 결과에 숙련 증가량. → 구현 → 통과 → `/dev/skill-secrets`와 탐사망 미리보기로 캡처(오너 확인 ③) → 커밋 `feat: 탐사망 비결 가지 화면`.

### Task 24: 거래소와 미뤄 둔 셋

**Files:** `src/lib/server/marketplaceSkillSecrets.ts`, 거래소 화면의 비결 분류

- [x] 시험과 구현: 대상 스킬 이름으로 찾기, 등록 오류 문구의 "장비"를 "비결"로, 판매 목록 등급 색, 최근 거래의 비결 분류. → 커밋 `feat: 거래소 비결 찾기와 표기 정리`.

### Task 25: 측정과 확정표

**Files:**
- Modify: `scripts/measure-skill-secrets.ts`(대상별로 나눠 돌리기, 본전값·상한값 찾기, 무승부율, 가지·숙련 시뮬레이션)
- Create: `docs/superpowers/reports/2026-12-skill-secrets-complete-measure.md`
- Modify: `skillSecretKinds/*.ts`(범위), `skillSecretBranch.ts`(상수), `skillSecretBalance.test.ts`

- [x] 설계 11절의 다섯 단계를 돌린다. 운영 스냅숏은 이름·이메일 없이 받는다(읽기 전용).
- [x] 종류마다 본전값·상한값 → 등급 범위(하급 0~10, 중급 20~30, 상급 45~55, 극의 85~100). 상한을 못 맞추는 종류는 규칙을 고치고 목록에 적는다.
- [x] 얻는 속도: 표적 60%·정련 1.5배·회수 30%·숙련 필요량을 설계 7.2·7.3의 목표에 맞춘다.
- [x] 확정표를 보고서에 쓰고 오너에게 보인다(오너 확인 ②). 상한을 회귀 시험으로 남긴다.
- [x] 커밋 `feat: 비결 완성판 수치 확정`.

### Task 26: 문서, main 반영, 전체 시험

- [x] 안내서(비결 종류표를 무리별로, 가지와 탐색 숙련), 패치노트 초안(`docs/patch-notes/2026-12-skill-secrets-draft.md`를 260종 기준으로 다시 씀, 세부 수치 포함), 내용 수정 기록.
- [x] 설계 6절 표와 검토 페이지를 구현에서 바뀐 문장으로 맞춘다.
- [x] `git merge origin/main` 뒤 충돌 정리.
- [x] 전체: `npx vitest run`, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npx eslint .`, 모듈 예산, `designSystemBudget`, 슬롭 검사, `npm run check-images`. 다른 세션이 돌고 있지 않을 때 돌린다.
- [x] 커밋. 푸시·병합·배포는 오너 지시를 기다린다.

**Task 25~26에서 달라진 점(12-12~13):**
- 극의 하나의 상한을 +5%에서 **+3%**로 낮춰 잡았다. +5%로 맞추면 세 칸 합이 +13~15%였다(설계 4.4절, 보고서 3.1).
- 규칙을 고친 종류 셋: 열조, 초변, 정좌(보고서 3.1). 정풍은 상한을 넘는 채로 맞바꿈에 두었다.
- 확정표 회귀 시험은 `skillSecretBalance.test.ts`가 아니라 새 파일 `skillSecretBalanceComplete.test.ts`에 두었다(첫 묶음 시험은 그대로).
- `skillSecretBranch.ts`의 상수(표적 60%, 정련 1.5배, 회수 30%)는 바꾸지 않았고, 숙련 필요량만 2 + 3k로 바꿨다.
- 첫 묶음 36종은 범위를 바꾸지 않았다. 지금 스냅숏으로 다시 재니 7종이 상한을 넘는다(보고서 3.9, 오너 결정 대기).
- 패치노트 초안의 "오르는 폭" 줄은 첫 묶음 재조정 여부가 정해지면 확정한다(초안에 표시).
- 전체 검사(병합 뒤): vitest 1,685파일 14,683개 통과, tsc·eslint·모듈 예산·이미지 검사 통과.
