# 무슨 코인 상점 선물하기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 상점 상품을 코인으로 사서 이름으로 지정한 다른 모험가의 우편함으로 보내고, 받는 사람이 수령하면 적용되게 한다.

**Architecture:** 선물 보내기는 새 요청 하나(`POST /api/v2/museun-coin-shop/gift`)가 한 트랜잭션에서 받는 사람 한도 검사, 보낸 사람 코인 차감, 우편 적재를 끝낸다. 우편은 새 종류 `shop_gift`이고 기존 수령 요청이 상품별 효과를 적용한다. 한 번짜리 상품의 잠금은 받는 사람 우편함의 미수령 `shop_gift` 행으로 판단하고 별도 상태는 두지 않는다.

**Tech Stack:** Next.js(App Router) 요청 처리기, Drizzle + Postgres, React 클라이언트 컴포넌트, vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-coin-shop-gift-design.md`

## Global Constraints

- 코인 자체는 옮기지 않는다. 받는 사람에게 가는 것은 상품뿐이다.
- 선물할 수 있는 상품은 `MUSEUN_SHOP_ITEM_IDS` 전부다. 수량은 가방 상품(`delivery: "inventory"`) 1~99, 나머지 1.
- 선물 횟수·금액 제한, 새 계정 대기 기간을 넣지 않는다.
- 보낸 선물의 취소·회수·반송을 만들지 않는다.
- 데이터베이스 마이그레이션을 만들지 않는다.
- 잠금 순서: `users` 행(id 오름차순) → `character.v2` → `growth-leap.v1` → 코인 계정.
- 화면에 새로 넣는 글씨는 12px 이상(`text-xs` 이상). `text-[11px]` 같은 값을 새로 쓰지 않는다.
- 이용자에게 보이는 글에 느낌표·마크다운·줄표를 쓰지 않고, 장소·상품 이름은 메뉴와 `MUSEUN_CASH_ITEMS`의 이름을 그대로 쓴다.
- Next.js 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 안내를 읽는다(AGENTS.md).
- 작업마다 관련 테스트만이 아니라 `designSystemBudget` 테스트와 `npm run check-module-budgets`를 같이 돌린다.
- `tsc`는 `NODE_OPTIONS=--max-old-space-size=4096`으로 돌린다.

## Review Focus

1. 같은 선물 요청이 두 번 도착(재시도) → 코인은 한 번만 차감되고 우편도 한 통만 간다. (Task 2)
2. A가 B에게, B가 A에게 동시에 선물 → 교착 없이 둘 다 끝난다. `users` 행을 id 오름차순으로 먼저 잠그는 것으로 보장한다. (Task 2)
3. 선물을 받은 뒤 받는 사람이 보낸 사람을 차단 → 선물 우편은 계속 보이고 수령할 수 있다. `shop_gift`를 `PERSONAL_MESSAGE_KINDS`에 넣지 않는다. (Task 1)
4. "전체 수령"에 선물 우편과 다른 우편이 섞임 → 선물 효과가 다른 보상과 함께 적용되고, 이미 보유한 한 번짜리 선물이 섞여 있으면 그 우편만 남기고 나머지는 수령된다. (Task 4)
5. 받는 사람 이름의 대소문자·앞뒤 공백 → 쪽지 보내기와 같은 규칙으로 찾는다. (Task 2)

---

### Task 1: 선물 규칙과 우편 종류

**Files:**
- Create: `src/adventure/data/v2/museunShopGift.ts`
- Create: `src/adventure/data/v2/museunShopGift.test.ts`
- Modify: `src/lib/server/inboxPayload.ts` (union, `KINDS`, `parseInboxPayload`, `inboxClaimState`)
- Modify: `src/lib/server/inboxPayload.test.ts`
- Modify: `src/adventure/marketplace/api.ts` (`InboxItem["kind"]`)
- Modify: `src/adventure/v2/NotificationBell.tsx`, `src/adventure/v2/V2InboxView.tsx` (종류 라벨 표에 `shop_gift: "선물"`)

**Interfaces:**
- Produces:
  - `ONE_TIME_GIFT_ITEM_IDS: readonly MuseunShopItemId[]` = 성장 도약 패키지, 대표 배지 전시대
  - `isOneTimeGiftItemId(itemId: MuseunShopItemId): boolean`
  - `maxMuseunShopGiftQuantity(itemId: MuseunShopItemId): number` (가방 상품 99, 그 외 1)
  - `parseMuseunShopGiftQuantity(itemId: MuseunShopItemId, raw: unknown): number | null`
  - `type ShopGiftClaimEffects = { cashItems: { itemId: MuseunCashItemId; count: number }[]; boundStaminaPotions: number; activateGrowthLeap: boolean; grantBadgeStand: boolean }`
  - `shopGiftClaimEffects(itemId: MuseunShopItemId, quantity: number): ShopGiftClaimEffects`
  - `InboxPayload`에 `{ kind: "shop_gift"; item_id: MuseunShopItemId; quantity: number }`

- [ ] **Step 1: 실패하는 테스트 작성** (`museunShopGift.test.ts`)

```ts
it("가방 상품은 99개까지, 한도 상품과 전시대는 1개만 선물한다", () => {
  expect(maxMuseunShopGiftQuantity("adventure_support_30d")).toBe(99);
  expect(maxMuseunShopGiftQuantity(MONTHLY_STAMINA_BUNDLE_ITEM_ID)).toBe(1);
  expect(maxMuseunShopGiftQuantity(GROWTH_LEAP_PACKAGE_ITEM_ID)).toBe(1);
  expect(maxMuseunShopGiftQuantity(PROFILE_BADGE_STAND_ITEM_ID)).toBe(1);
  expect(parseMuseunShopGiftQuantity("adventure_support_30d", 100)).toBeNull();
  expect(parseMuseunShopGiftQuantity(GROWTH_LEAP_PACKAGE_ITEM_ID, 2)).toBeNull();
  expect(parseMuseunShopGiftQuantity("rename_permit", 3)).toBe(3);
});
it("상점의 모든 상품에 수령 효과가 정해져 있다", () => {
  for (const id of MUSEUN_SHOP_ITEM_IDS) {
    const e = shopGiftClaimEffects(id, 1);
    expect(
      e.cashItems.length > 0 || e.boundStaminaPotions > 0 || e.activateGrowthLeap || e.grantBadgeStand,
    ).toBe(true);
  }
});
it("상품별 수령 효과", () => {
  expect(shopGiftClaimEffects("rename_permit", 3)).toEqual({
    cashItems: [{ itemId: "rename_permit", count: 3 }],
    boundStaminaPotions: 0, activateGrowthLeap: false, grantBadgeStand: false,
  });
  expect(shopGiftClaimEffects(MONTHLY_STAMINA_BUNDLE_ITEM_ID, 1).boundStaminaPotions).toBe(20);
  expect(shopGiftClaimEffects(GROWTH_LEAP_PACKAGE_ITEM_ID, 1)).toEqual({
    cashItems: [
      { itemId: "chroma_name_box", count: 1 },
      { itemId: "profile_border_box", count: 1 },
    ],
    boundStaminaPotions: 30, activateGrowthLeap: true, grantBadgeStand: false,
  });
  expect(shopGiftClaimEffects(PROFILE_BADGE_STAND_ITEM_ID, 1).grantBadgeStand).toBe(true);
});
```

`inboxPayload.test.ts`에 추가:

```ts
it("shop_gift 우편을 읽고 수령 가능으로 본다", () => {
  expect(parseInboxPayload("shop_gift", { item_id: "rename_permit", quantity: 2 }))
    .toEqual({ kind: "shop_gift", item_id: "rename_permit", quantity: 2 });
  expect(parseInboxPayload("shop_gift", { item_id: "no_such_item", quantity: 1 })).toBeNull();
  expect(parseInboxPayload("shop_gift", { item_id: "rename_permit", quantity: 0 })).toBeNull();
  expect(inboxClaimState("shop_gift", { item_id: "rename_permit", quantity: 2 })).toBe("claimable");
});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run src/adventure/data/v2/museunShopGift.test.ts src/lib/server/inboxPayload.test.ts` → 새 테스트 FAIL.
- [ ] **Step 3: 구현.** 회복약 개수는 `MONTHLY_STAMINA_BUNDLE_POTIONS`·`GROWTH_LEAP_PACKAGE_POTIONS` 상수를 쓴다. `shop_gift`는 `PERSONAL_MESSAGE_KINDS`와 `ANONYMOUS_MARKETPLACE_MAIL_KINDS` 어디에도 넣지 않는다(보낸 사람 이름이 보이고, 차단해도 숨겨지지 않는다).
- [ ] **Step 4: 통과 확인** — 위 명령 PASS, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` 통과(라벨 표가 `Record<InboxItem["kind"], string>`라 빠뜨리면 여기서 걸린다).
- [ ] **Step 5: 커밋** — `feat(coin-shop): 선물 규칙과 shop_gift 우편 종류`

### Task 2: 선물 보내기 요청

**Files:**
- Create: `src/lib/server/findUserByGameName.ts` (쪽지 보내기의 `findRecipientByName`을 옮김)
- Modify: `src/app/api/inbox/send/route.ts` (옮긴 함수 사용, 동작 변화 없음)
- Create: `src/lib/server/museunShopGift.ts`
- Create: `src/lib/server/museunShopGift.test.ts`
- Create: `src/app/api/v2/museun-coin-shop/gift/route.ts`
- Create: `src/app/api/v2/museun-coin-shop/gift/route.test.ts`

**Interfaces:**
- Consumes: Task 1의 `parseMuseunShopGiftQuantity`, `isOneTimeGiftItemId`, `shop_gift` 우편.
- Produces:
  - `findUserByGameName(name: string): Promise<{ id: string; name: string } | null>`
  - `findPendingShopGiftItemIds(tx: DbExecutor, userId: string): Promise<MuseunShopItemId[]>` — `marketplace_inbox`에서 `kind = 'shop_gift'`, `claimed_at IS NULL`, `payload->>'item_id'`가 한 번짜리 상품인 행의 상품 id(중복 제거).
  - `type ShopGiftError = "recipient_monthly_limit" | "recipient_already_owned" | "recipient_gift_pending" | "insufficient_coins" | "recipient_not_found"`
  - `sendMuseunShopGift(tx, input: { senderId: string; senderName: string; recipientId: string; itemId: MuseunShopItemId; quantity: number; message: string | null; purchaseId: string; now: number }): Promise<{ ok: true; coins: number; totalPrice: number; duplicate: boolean } | { ok: false; error: ShopGiftError; coins?: number; requiredCoins?: number }>`

요청 본문 `{ itemId, quantity, recipientName, message?, purchaseId }`. `purchaseId`는 필수이고 `/^[A-Za-z0-9_-]{8,80}$/`.

`sendMuseunShopGift`의 처리 순서(명세 4절):

1. 원장에 `event_key = 'shop-gift:<purchaseId>'`이고 `user_id = senderId`인 행이 있으면 아무것도 바꾸지 않고 `{ ok: true, duplicate: true, coins: 현재 잔액, totalPrice }`.
2. `requireTradeParticipants(tx, [senderId, recipientId])`.
3. 받는 사람 `character.v2`를 잠근다. 행이 없으면 `recipient_not_found`.
4. 전시대: `ownsProfileBadgeStand`면 `recipient_already_owned`, 미수령 선물에 있으면 `recipient_gift_pending`.
5. 회복약 세트: 받는 사람 `growth-leap.v1`을 잠그고 `buyMonthlyStaminaBundle` 실패면 `recipient_monthly_limit`, 성공이면 그 상태를 저장한다.
6. 성장 도약: 받는 사람 `growth-leap.v1`을 잠그고 `mission`이 있으면 `recipient_already_owned`, 미수령 선물에 있으면 `recipient_gift_pending`.
7. `spendMuseunCoins(tx, { userId: senderId, coins, eventKey: "shop-gift:<purchaseId>", kind: "shop_gift", sourceId: itemId, detail: { quantity, recipientUserId } })`. 부족하면 `insufficient_coins`. 5번에서 저장한 횟수는 트랜잭션이 되돌려야 하므로, 실패 결과는 요청 처리기에서 예외로 바꿔 트랜잭션을 되돌린 뒤 응답한다.
8. `inboxValues({ userId: recipientId, payload: { kind: "shop_gift", item_id, quantity }, message, fromUserId: senderId, fromName: senderName })`를 넣는다.

요청 처리기의 검사 순서와 응답:

| 조건 | 상태 | 본문 |
|---|---|---|
| 로그인 없음 / 상점 접근 불가 | 구매 요청과 같음 | |
| `itemId`·`quantity`·`purchaseId` 형식 오류 | 400 | `invalid_item` / `invalid_quantity` / `invalid_purchase_id` |
| 한마디가 200자 초과 | 400 | `message_too_long` |
| 한마디가 있는데 이용자 제작 콘텐츠 동의 없음 | 403 | `requireCurrentUgcConsent`의 응답 그대로 |
| 이름으로 못 찾음 | 404 | `recipient_not_found` |
| 자기 자신 | 400 | `self_gift` |
| `usersCannotInteract` | 403 | `cannot_gift` |
| 거래 정지 | 403 | `tradeSuspendedResponse` |
| `sendMuseunShopGift` 실패 | 409 (`insufficient_coins`는 400) | 그 오류 코드 |
| 성공 | 200 | `{ ok: true, coins, itemId, itemName, quantity, totalPrice, recipientName, duplicate? }` |

요청 제한은 `action: "v2:museun-coin-shop:gift"`, `userLimit: 30`, `ipLimit: 180`, `windowMs: 60_000`.

- [ ] **Step 1: 실패하는 테스트 작성.** `route.test.ts`는 `src/app/api/v2/museun-coin-shop/route.test.ts`의 mock 구성을 따른다. 경우:
  - 가방 상품 3개 선물 → 200, `spendMuseunCoins`가 `kind: "shop_gift"`, `eventKey: "shop-gift:<id>"`, `detail: { quantity: 3, recipientUserId }`로 한 번 불리고 우편 한 통이 `fromUserId`·`fromName`·`message`와 함께 들어간다.
  - 회복약 세트: 받는 사람 이번 달 2회 → 200이고 받는 사람 `growth-leap.v1`의 `monthlyPurchases`가 3. 3회 → 409 `recipient_monthly_limit`, 차감·우편 없음.
  - 성장 도약: 받는 사람이 이미 구매 → 409 `recipient_already_owned`. 미수령 선물 있음 → 409 `recipient_gift_pending`.
  - 전시대: 보유 → `recipient_already_owned`, 미수령 → `recipient_gift_pending`.
  - 코인 부족 → 400 `insufficient_coins`이고 회복약 세트 횟수가 저장되지 않는다(트랜잭션이 예외로 끝남).
  - 같은 `purchaseId` 재전송 → 200 `duplicate: true`, 차감·우편·횟수 변화 없음. (Review Focus 1)
  - 자기 자신 `self_gift`, 차단 `cannot_gift`, 없는 이름 `recipient_not_found`, 201자 한마디 `message_too_long`, 수량 100 `invalid_quantity`.
  - 받는 사람 이름 `"  또바기 "` → 앞뒤 공백을 떼고 `findUserByGameName("또바기")`로 찾는다. (Review Focus 5)
  - `museunShopGift.test.ts`: `sendMuseunShopGift`가 `requireTradeParticipants`를 받는 사람 저장 잠금보다 먼저 부른다(호출 순서 단언). (Review Focus 2)
- [ ] **Step 2: 실패 확인** — `npx vitest run src/app/api/v2/museun-coin-shop/gift src/lib/server/museunShopGift.test.ts`
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — 위 명령과 `npx vitest run src/app/api/inbox/send` PASS.
- [ ] **Step 5: 커밋** — `feat(coin-shop): 선물 보내기 요청`

### Task 3: 본인 구매의 미수령 선물 잠금

**Files:**
- Modify: `src/app/api/v2/museun-coin-shop/route.ts`
- Modify: `src/app/api/v2/museun-coin-shop/route.test.ts`

**Interfaces:**
- Consumes: `findPendingShopGiftItemIds`.
- Produces: `GET` 응답에 `pendingGiftItemIds: MuseunShopItemId[]`. `POST`는 성장 도약·전시대 구매 때 미수령 선물이 있으면 409 `{ ok: false, error: "gift_pending" }`.

- [ ] **Step 1: 실패하는 테스트** — 미수령 성장 도약 선물이 있을 때 `POST` 성장 도약 → 409 `gift_pending`, 차감 없음. 전시대도 같다. 회복약 세트와 가방 상품은 영향 없음. `GET`은 `pendingGiftItemIds`를 돌려준다.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/app/api/v2/museun-coin-shop/route.test.ts`
- [ ] **Step 3: 구현.** 검사는 `character.v2`를 잠근 뒤, 코인 차감 전에 한다.
- [ ] **Step 4: 통과 확인.**
- [ ] **Step 5: 커밋** — `feat(coin-shop): 미수령 선물이 있는 한 번짜리 상품 구매 잠금`

### Task 4: 수령

**Files:**
- Modify: `src/app/api/marketplace/inbox/claim/route.ts`
- Create: `src/app/api/marketplace/inbox/claim/shopGiftClaim.ts`
- Create: `src/app/api/marketplace/inbox/claim/shopGiftClaim.test.ts`

**Interfaces:**
- Consumes: `shopGiftClaimEffects`, `activateGrowthLeap`, `ownsProfileBadgeStand`.
- Produces: `planShopGiftClaims(input: { gifts: { inboxId: number; itemId: MuseunShopItemId; quantity: number }[]; ownsBadgeStand: boolean; growthLeapOwned: boolean }): { apply: ShopGiftClaimEffects[]; skippedInboxIds: number[]; activateGrowthLeap: boolean; grantBadgeStand: boolean }`

`planShopGiftClaims`의 규칙: 한 번짜리 상품은 이미 보유했거나 같은 요청 안에서 앞선 우편이 먼저 적용했으면 건너뛴다. 건너뛴 우편은 `skippedInboxIds`에 넣고 `claimed_at`을 채우지 않는다.

수령 요청에서의 적용:
- `apply`의 `cashItems` → 기존 `museunCashItemTotals`에 합산. `boundStaminaPotions` → `staminaPotionsTotal`과 `boundStaminaPotionsTotal`에 합산.
- `activateGrowthLeap`이면 `growth-leap.v1`을 잠그고 `activateGrowthLeap(state, Date.now())` 결과를 저장한다.
- `grantBadgeStand`이면 `character.v2`에 `profileBadgeStandOwned: true`.
- `character.v2`를 잠그는 조건식에 선물 효과가 있는 경우를 더한다.
- `skippedInboxIds`가 있으면 `console.error("[inbox-claim] shop_gift_already_owned", { userId, inboxIds })`를 남기고, 응답에 `skippedIds`를 더한다. 나머지 우편은 정상 수령한다. (Review Focus 4)
- 보유 여부는 `character.v2`와 `growth-leap.v1`을 잠근 뒤에 읽는다.

- [ ] **Step 1: 실패하는 테스트** (`shopGiftClaim.test.ts`)

```ts
it("가방 상품과 회복약 세트는 그대로 적용한다", () => {
  const plan = planShopGiftClaims({
    gifts: [
      { inboxId: 1, itemId: "rename_permit", quantity: 2 },
      { inboxId: 2, itemId: MONTHLY_STAMINA_BUNDLE_ITEM_ID, quantity: 1 },
    ],
    ownsBadgeStand: false, growthLeapOwned: false,
  });
  expect(plan.skippedInboxIds).toEqual([]);
  expect(plan.apply).toHaveLength(2);
});
it("이미 보유한 한 번짜리 선물은 남기고 나머지는 적용한다", () => {
  const plan = planShopGiftClaims({
    gifts: [
      { inboxId: 1, itemId: GROWTH_LEAP_PACKAGE_ITEM_ID, quantity: 1 },
      { inboxId: 2, itemId: PROFILE_BADGE_STAND_ITEM_ID, quantity: 1 },
      { inboxId: 3, itemId: "rename_permit", quantity: 1 },
    ],
    ownsBadgeStand: true, growthLeapOwned: true,
  });
  expect(plan.skippedInboxIds).toEqual([1, 2]);
  expect(plan.apply).toHaveLength(1);
  expect(plan.activateGrowthLeap).toBe(false);
  expect(plan.grantBadgeStand).toBe(false);
});
it("같은 요청에 같은 한 번짜리 선물이 둘이면 뒤의 것을 남긴다", () => {
  const plan = planShopGiftClaims({
    gifts: [
      { inboxId: 1, itemId: GROWTH_LEAP_PACKAGE_ITEM_ID, quantity: 1 },
      { inboxId: 2, itemId: GROWTH_LEAP_PACKAGE_ITEM_ID, quantity: 1 },
    ],
    ownsBadgeStand: false, growthLeapOwned: false,
  });
  expect(plan.skippedInboxIds).toEqual([2]);
  expect(plan.activateGrowthLeap).toBe(true);
});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run src/app/api/marketplace/inbox/claim`
- [ ] **Step 3: 구현.** 수령 요청 파일은 962줄이므로 판단은 `shopGiftClaim.ts`에 두고 요청 파일에는 합산과 저장만 더한다.
- [ ] **Step 4: 통과 확인** — 위 명령과 `npx vitest run src/lib/server/inboxClaimSeasonReward.test.ts` PASS.
- [ ] **Step 5: 커밋** — `feat(coin-shop): 선물 우편 수령`

### Task 5: 선물 한마디 신고

**Files:**
- Modify: `src/lib/server/ugcSafety.ts` (`inbox_message` 분기)
- Modify: `src/lib/server/ugcSafety.inbox.test.ts`

- [ ] **Step 1: 실패하는 테스트** — `kind: "shop_gift"`이고 `message`가 있는 우편은 받는 사람이 신고할 수 있고 `contentSnapshot`이 그 한마디다. `message`가 비어 있으면 `null`(신고할 글이 없음).
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/server/ugcSafety.inbox.test.ts`
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인.**
- [ ] **Step 5: 커밋** — `feat(coin-shop): 선물 한마디를 신고 대상에 추가`

### Task 6: 화면

**Files:**
- Create: `src/adventure/v2/CoinShopGiftDialog.tsx`
- Create: `src/adventure/v2/CoinShopGiftDialog.test.tsx`
- Modify: `src/adventure/v2/MuseunCoinShopView.tsx` (상세 창의 구매 단추 아래 "선물" 단추, 선물 창 열기, 미수령 선물 안내)
- Modify: `src/adventure/v2/V2InboxView.tsx` (선물 우편 본문, 한마디 신고 단추 조건)
- Modify: `src/adventure/v2/MuseunCoinShopView.test.ts` 또는 `MuseunCoinShopView.tabs.test.tsx`

**Interfaces:**
- Consumes: `POST /api/v2/museun-coin-shop/gift`, `GET`의 `pendingGiftItemIds`, `maxMuseunShopGiftQuantity`.
- Produces: `CoinShopGiftDialog({ itemId, coins, onSent(nextCoins: number, message: string), onClose })`, `shopGiftErrorMessage(error: string | undefined): string`.

화면 문구(그대로 쓴다):

| 자리 | 문구 |
|---|---|
| 상세 창 단추 | 선물 |
| 선물 창 제목 | ○○ 선물하기 (○○는 상품 이름) |
| 받는 사람 칸 | 받는 사람 / 안내 글 "모험가 이름" |
| 한마디 칸 | 한마디 (선택) |
| 안내 | 선물은 받는 분의 우편함으로 도착합니다. 보낸 선물은 취소하거나 되돌릴 수 없습니다. |
| 확인 단추 | 선물 보내기 / 보내는 중… / 코인 부족 |
| 성공 알림 | ✓ ○○ 님에게 △△ N개를 선물했습니다. (수량 1 고정 상품은 "N개" 없이) |
| 미수령 선물 안내(상세 창, 구매 단추 자리) | 우편함에 선물이 도착해 있습니다 |
| 우편 본문 | △△ N개 선물 |

오류 문구: `recipient_not_found` 그 이름의 모험가를 찾을 수 없습니다. / `self_gift` 자신에게는 선물할 수 없습니다. / `cannot_gift` 이 모험가에게는 선물할 수 없습니다. / `recipient_monthly_limit` 이 모험가는 이번 달 회복약 세트를 모두 받았습니다. / `recipient_already_owned` 이 모험가는 이미 가지고 있는 상품입니다. / `recipient_gift_pending` 이 모험가의 우편함에 같은 선물이 이미 있습니다. / `insufficient_coins` 무슨 코인이 부족합니다. / 그 밖 선물을 보내지 못했습니다.

- 선물 창의 모양과 수량 조절은 `CashItemPurchaseConfirmDialog`를 따른다(같은 오버레이·패널 클래스, `useModalA11y`, `useEscapeKey`).
- 창을 열 때 `purchaseId`를 `crypto.randomUUID()`로 한 번 만들고, 보내기가 실패해 다시 누를 때도 같은 값을 쓴다. 오류 응답을 받은 뒤 입력을 고치면 새 값으로 바꾼다.
- 선물 단추는 본인이 그 상품을 이미 가졌거나 한도를 다 써도 누를 수 있다. 막는 것은 코인 부족뿐이다.
- 본인 구매가 `gift_pending`으로 거절되면 "우편함에 선물이 도착해 있습니다" 알림을 띄운다.
- 우편함: 선물 우편에 한마디가 있으면 쪽지와 같은 신고 단추를 보인다. 보낸 우편 탭에는 서버가 이미 `shop_gift`를 포함해 내려 준다(익명 종류가 아님).

- [ ] **Step 1: 실패하는 테스트** (`CoinShopGiftDialog.test.tsx`)
  - 이름을 적지 않으면 확인 단추가 비활성.
  - 가방 상품은 수량 칸이 있고 최대가 `min(99, floor(coins / 가격))`, 성장 도약은 수량 칸이 없다.
  - 확인을 누르면 `{ itemId, quantity, recipientName, message, purchaseId }`로 요청하고, 성공 응답에서 `onSent(coins, "✓ 또바기 님에게 개명 허가증 2개를 선물했습니다.")`를 부른다.
  - 오류 코드마다 위 문구가 나오고 창은 닫히지 않는다.
  - 같은 창에서 다시 보내면 같은 `purchaseId`를 쓴다.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/adventure/v2/CoinShopGiftDialog.test.tsx`
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — 위 명령, `npx vitest run src/adventure/v2/MuseunCoinShopView src/adventure/v2/V2InboxView`, `designSystemBudget` 테스트, `npm run check-module-budgets`.
- [ ] **Step 5: 커밋** — `feat(coin-shop): 선물 창과 우편함 표시`

### Task 7: 약관·안내서·운영 문서

**Files:**
- Modify: `src/app/terms/page.tsx` (제7조 4항 다음에 새 항)
- Modify: `src/app/policy-pages.test.tsx`
- Modify: `src/app/manual/content/economy.tsx` (무슨 코인 상점 항목)
- Modify: `docs/museun-coin-payment-operations.md`
- Create: `docs/content-modification-records/2026-11-30-coin-shop-gift.md`

약관 새 항(그대로): "회원은 무슨 코인으로 구매하는 상품을 다른 회원에게 선물할 수 있습니다. 선물에 사용한 코인은 사용한 것으로 보며, 보낸 선물은 취소하거나 회수할 수 없습니다. 코인 자체는 선물할 수 없습니다."

- [ ] **Step 1: 실패하는 테스트** — `policy-pages.test.tsx`에 약관이 위 문장을 포함하고, 기존 "유료 코인은 회원 간 양도하거나 다른 계정으로 이전할 수 없습니다"도 그대로 포함하는지.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/app/policy-pages.test.tsx`
- [ ] **Step 3: 작성.** 안내서는 짧게: 보내는 방법, 우편 수령, 상품별 규칙 네 줄(명세 2절 표), 취소 불가. 운영 문서에는 `museun_coin_ledger`에서 `kind = 'shop_gift'`와 `detail->>'recipientUserId'`로 선물을 찾는 방법, 결제 취소 뒤 받은 상품을 조정하는 순서, 상품별 판매 집계에 `shop_gift`를 같이 세야 한다는 점을 적는다.
- [ ] **Step 4: 통과 확인.**
- [ ] **Step 5: 커밋** — `docs(coin-shop): 선물하기 약관·안내서·운영 문서`

### Task 8: 전체 검증과 실제 화면

- [ ] **Step 1:** `npx vitest run`(전체), `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npx eslint`, `npm run check-module-budgets`. 전체 테스트에서 부하성 실패가 나면 그 파일만 단독으로 다시 돌려 확인한다.
- [ ] **Step 2:** 로컬 DB(UTC)로 앱을 띄우고 계정 두 개로 확인한다.
  - 가방 상품 선물 → 받는 계정 우편함에 보낸 사람·한마디·상품이 보이고, 수령하면 가방 수량이 는다.
  - 회복약 세트 선물 → 받는 계정 상점의 이번 달 남은 횟수가 줄고, 수령하면 귀속 회복약 20개.
  - 성장 도약 선물 → 받는 계정 상점에 "우편함에 선물이 도착해 있습니다", 수령하면 성장 의뢰가 시작되고 상점이 구매 완료로 바뀐다.
  - 보낸 우편 탭에 선물과 확인 여부가 보인다.
  - 휴대폰 폭(360)과 넓은 폭(1280), 밝은 화면과 어두운 화면에서 선물 창을 캡처해 구매 확인 창과 나란히 본다.
- [ ] **Step 3:** 확인에 쓴 로컬 우편·매물을 지운다(로컬 시험 DB에 남은 자료가 접근성 검사를 깨뜨린 적이 있다).
- [ ] **Step 4:** 패치노트에 넣을 항목 초안과 건의 #895 답변 최종본을 정리한다.
