# 게시판 세팅 공유

## 배경

오너 제안(2026-12-06). 세팅을 어려워하는 사람이 많은데, 지금 게시판 글은 제목과 본문 글자뿐이라 세팅을 알려 주려면
스킬 이름과 전투 패턴 조건을 손으로 옮겨 적어야 한다.

- 직업마다 가진 스킬이 달라서 세팅을 코드로 복사해 가져오는 기능은 쓸모가 작다. 보기 전용으로 한다.
- 전투 프리셋(`combat-loadout-presets.v1`)이 이미 스킬·전투 패턴·장비를 한 묶음으로 저장한다.
- 아레나 전투 템플릿 화면(`V2ArenaLoadoutTab`)이 같은 세 가지를 요약해 보여 주고 있고, 전투 패턴 조건을 문장으로
  바꾸는 함수(`arenaPatternActionSummary`)가 있다.
- 채팅 장비 공유(`src/lib/chat-item-link.ts`)가 장비를 개체 번호 없이 공개용으로 복사해 두는 형식을 이미 쓴다.
- 다른 모험가 정보 화면(`/character/<이름>`)에서 장착 장비와 레벨은 이미 공개다. 장착 스킬과 전투 패턴은 지금
  공개되지 않으며, 이 기능으로 글쓴이가 고른 글에서만 공개된다.

오너 결정(2026-12-06): 카드에 담는 범위는 전투 프리셋과 같은 스킬·전투 패턴·장비다.

## 목표

- 글을 쓸 때 내 세팅 하나를 붙이면, 글 상세에서 스킬·전투 패턴·장비가 카드 하나로 보인다.
- 붙인 세팅은 올린 시점의 복사본이다. 글쓴이가 나중에 세팅을 바꾸거나 장비를 팔아도 글은 그대로다.
- 세팅 내용은 서버가 글쓴이의 실제 저장 값에서 만든다. 클라이언트가 보낸 내용을 저장하지 않는다.

## 하지 않는 것

- 세팅 가져오기·복사 코드.
- 수행, 미개척지 노드, 능력치 수치 같은 성장 요소 표시.
- 보는 사람이 가진 스킬과 비교해 표시하는 기능.
- 세팅 전용 게시판이나 "세팅 글만 보기" 거르기. 목록 표시만 단다.
- 글 하나에 세팅 여러 개. 하나만 붙인다.
- 댓글에 세팅 붙이기.
- 올리기 전 카드 전체 미리보기. 고르는 창에서는 이름과 개수 요약만 보여 준다.

## 1. 흐름

1. 글쓰기 화면의 본문 위에 "내 세팅 첨부" 단추가 있다. 누르면 그 자리에 고르는 목록이 펼쳐진다.
2. 목록에는 "현재 세팅"과 저장해 둔 전투 프리셋이 줄로 나온다. 줄마다 이름과 "스킬 n개 · 전투 패턴 n줄 · 장비 n부위"가
   보인다. 개수는 글에 실제로 올라갈 내용으로 센다. 붙일 스킬도 장비도 없는 줄은 고를 수 없다.
   지원권이 끝나 잠긴 칸의 프리셋도 고를 수 있다(적용이 아니라 보여 주기라서).
3. 하나를 고르면 글쓰기 화면에 "첨부: 현재 세팅" 같은 줄과 떼기 단추가 생긴다.
4. 글을 올리면 서버가 그 순간의 세팅을 복사해 글과 함께 저장한다.
5. 글 상세에서는 본문 위에 세팅 카드가 보인다. 목록에서는 작성자 줄에 "세팅 · 직업 이름" 표시가 붙는다.
6. 글을 수정할 때는 붙어 있는 세팅을 그대로 두거나, 떼거나, 다시 골라 새로 복사할 수 있다.

공지사항에는 붙일 수 없다. 공지는 글쓴이를 "운영자"로 가리는데 세팅이 붙으면 운영자 캐릭터가 드러난다.
자유게시판, 공략·팁, 길드 전용 글에는 붙일 수 있다.

## 2. 저장 형식

`bulletin_posts`에 `build_share jsonb NULL` 열을 하나 더한다. 세팅이 없는 글은 NULL이다.
마이그레이션은 `drizzle/0196_bulletin_build_share.sql`이고 `npm run db:generate`로 만든다. 열을 더하기만 하므로
이전 버전 서버가 떠 있는 동안에도 문제가 없다.

```ts
type BulletinBuildShare = {
  v: 1;
  jobName: string;                 // 올린 시점의 직업 이름(jobDisplayName(class, specChoice))
  level: number;                   // 올린 시점의 레벨
  skills: V2SkillId[];             // 장착 순서 그대로
  pattern: V2CombatPattern | null; // null이면 기본 패턴
  equipment: Partial<Record<V2EquipSlot, ChatEquipmentLink>>;
};
```

- 장비는 채팅 장비 공유와 같은 `ChatEquipmentLink`로 담는다. 장비 종류, 옵션, 강화, 제작 품질, 제작자, 마법부여가
  들어가고 개체 번호·잠금 여부는 들어가지 않는다.
- 직업 이름은 캐릭터 정보 화면과 같은 해석(`character.v2`의 `class` + `specChoice`)으로 계산한다. 게시판 글의
  `className`(세이브의 옛 값)은 지금 직업을 따라가지 않아 쓰지 않는다.
- 생활 스킬은 담지 않는다. 배운 생활 패시브는 장착 목록에 늘 들어 있어서 전투 세팅을 읽는 데 방해가 된다.
- 프리셋 이름은 저장하지 않는다. 사용자가 쓴 글자가 새로 공개되는 곳을 늘리지 않으려는 것이다.
- 읽을 때는 `parseBulletinBuildShare`로 다시 검증한다. 목록에서 사라진 스킬·장비는 빠지고, 전투 패턴은
  `parseCombatPattern`, 장비는 `parseChatEquipmentLink`를 거친다. 형식이 깨졌으면 세팅이 없는 글로 본다.

### 복사하는 규칙

- 현재 세팅: `skills.v2`의 장착 스킬과 활성 전투 패턴, `equipment.v2`의 장착 장비.
- 전투 프리셋: 해당 칸의 스킬·전투 패턴과, 저장된 장비 번호 중 지금 보유한 개체만. 보유하지 않은 장비의 칸은
  비워 둔다. 지금 배우지 않은 스킬은 뺀다(`eligiblePresetSkills`, `eligiblePresetEquipment`).
- 스킬이 하나도 없고 장비도 하나도 없으면 400으로 거절한다.

## 3. API

`/api/bulletin`의 기존 세 동작에 얹고, 고르는 목록용 경로 하나를 더한다.

- `POST` 본문에 `build?: { source: "current" } | { source: "preset"; slot: number }`를 받는다. 공지사항에
  `build`가 오면 400이다. 빈 프리셋 칸이나 범위 밖 번호도 400이다. 복사는 글을 넣기 직전에 한다.
- `PATCH` 본문의 `build`가 없으면 붙어 있는 세팅을 그대로 둔다. `null`이면 뗀다. 값이 있으면 새로 복사한다.
- `GET`은 글마다 `build: BulletinBuildView | null`을 함께 준다. 목록은 이미 본문 전체(4,000자까지)를 주고 상세가
  그 값을 그대로 쓰므로 같은 방식으로 간다. 세팅 하나는 본문 한 편과 비슷한 크기다.

```ts
type BulletinBuildView = {
  jobName: string;
  level: number;
  skills: { id: string; name: string; passive: boolean }[];
  patternActions: { key: string; name: string; condition: string }[];
  equipment: { slot: V2EquipSlot; link: ChatEquipmentLink | null }[]; // 여섯 칸 고정 순서
};
```

스킬 이름과 전투 패턴 문장은 읽을 때 서버가 만든다. 이름이 나중에 바뀌어도 옛 글이 새 이름으로 보이고,
게시판 화면이 스킬 목록 전체를 내려받지 않아도 된다.

고르는 목록은 `GET /api/bulletin/build-sources`가 준다. 응답은
`{ rows: { source, label, skillCount, patternCount, equipmentCount, empty }[] }`이고, 글을 올릴 때와 같은 복사
함수로 세기 때문에 개수가 올라갈 내용과 같다. 기존 전투 프리셋 API의 값을 화면에서 세면 생활 스킬과 이미 판 장비가
섞이고, 거르려면 스킬 목록 전체를 내려받아야 해서 서버에서 센다.

오류 본문(모두 400): `invalid build`, `build not allowed`, `empty preset`, `empty build`.

## 4. 화면

- `BuildShareCard`(새 파일): 글 상세의 본문 위. 머리줄에 "직업 이름 · Lv.n"과 "글을 올린 시점의 세팅" 안내.
  아래로 세 구역.
  - 스킬: 장착 순서대로 번호와 이름. 패시브는 "항상"이라고 옆에 적는다.
  - 전투 패턴: 순위, 행동 이름, 조건 문장. 패턴이 없으면 "기본 패턴 사용".
  - 장비: 여섯 줄(부위 · 이름 · 강화 수치 · 마법부여 배지). 누르면 기존 장비 상세 창(`V2ItemCard`)으로 옵션을 본다.
    빈 칸은 "비어 있음".
- `BuildSharePicker`(새 파일): 글쓰기 화면의 첨부 줄(`BuildShareAttach`)과 그 자리에 펼쳐지는 고르는 목록.
  수정에서는 "그대로 두기", "떼기", "다시 고르기"를 준다.
- `ComposePage`: 첨부 줄을 본문 편집 영역 위에 둔다. 공지사항을 고르면 숨긴다.
- `PostListRow`: 작성자 줄에 "세팅 · 직업 이름" 표시(알약 없이 아이콘과 글자).
- 세팅 카드는 글 카드 안에 놓이므로 `SURFACE_INSET` 한 단계만 쓰고 구역은 구분선으로 나눈다(카드 안에 카드를
  겹치지 않는 규칙). 새 글씨는 12px(`text-xs`) 이상으로 쓴다. 아레나 화면의 10px 글씨는 가져오지 않는다
  (작은 글씨 한도가 꽉 차 있다).
- 장비 상세 창은 장비 목록 전체를 쓰므로 카드를 `next/dynamic`으로 불러와 게시판 첫 화면 크기를 늘리지 않는다.

## 5. 구성

| 파일 | 하는 일 |
|---|---|
| `src/lib/bulletinBuildShare.ts`(새 파일) | 형식, `parseBulletinBuildShare`, 복사 함수(세이브 값 → 저장 형식), 보기 형식 변환, 고르는 목록 줄 |
| `src/lib/server/bulletinBuildShare.ts`(새 파일) | 글쓴이의 세이브를 읽어 복사본과 고르는 목록을 만든다 |
| `src/app/api/bulletin/build-sources/route.ts`(새 파일) | 고르는 목록 |
| `src/app/dev/bulletin-build-share/`(새 파일) | 로그인 없이 보는 개발용 미리보기 |
| `src/db/schema.ts`, `drizzle/0196_*` | `build_share` 열 |
| `src/app/api/bulletin/route.ts` | `GET`·`POST`·`PATCH`에 반영 |
| `src/adventure/bulletin/` | `BuildShareCard`, `BuildSharePicker`, `buildShareCompose.ts`, `ComposePage`, `PostDetailPage`, `PostListRow`, `api.ts`, `types.ts` |
| `src/adventure/BulletinBoardView.tsx` | 작성·수정 요청에 `build` 전달 |
| `src/app/manual/content/plaza.tsx` | 게시판 설명에 세팅 첨부 한 문단 |

전투 패턴 문장은 `arenaLoadout.ts`의 `arenaPatternActionSummary`를 서버에서 그대로 부른다. 아레나 코드는 고치지 않는다.

## 6. 오류와 경계

- 로그인 안 됨 401, 잘못된 `build` 400, 남의 글 수정 404는 기존 규칙 그대로다.
- 세팅 복사에 실패하면 글도 올리지 않는다. 글만 올라가고 세팅이 빠지는 일은 없다.
- 글을 지우면 세팅도 같은 행이라 함께 지워진다. 신고·차단은 글 단위 그대로다.
- 게시판 활동 점수, 글 작성 간격 제한(1분)은 바뀌지 않는다.

## 7. 테스트

- `bulletinBuildShare` 단위 테스트: 현재 세팅 복사, 프리셋 복사(없는 장비·안 배운 스킬 빠짐), 깨진 값 읽기,
  사라진 스킬·장비 정리, 보기 형식 변환.
- 경로 테스트: 세팅 붙여 작성, 프리셋 번호로 작성, 공지사항 거절, 빈 세팅 거절, 수정에서 유지·떼기·다시 복사,
  목록 응답에 `build` 포함.
- 화면 테스트: `BuildShareCard`가 세 구역과 빈 칸·기본 패턴을 그리는지, `PostListRow` 표시.
- 마무리 점검: `designSystemBudget.test.ts`, `npm run check-module-budgets`, `tsc`, `eslint`.

## 내가 정한 것(오너가 바꿀 수 있음)

- 세팅 카드는 본문 위에 둔다.
- 공지사항에는 붙일 수 없다.
- 프리셋 이름은 공개하지 않는다.
- 올리기 전 카드 전체 미리보기는 없다.
