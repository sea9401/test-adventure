import "server-only";
import {
  GROWTH_LEAP_PACKAGE_ITEM_ID,
  GROWTH_LEAP_SAVE_KEY,
  MONTHLY_STAMINA_BUNDLE_ITEM_ID,
  buyMonthlyStaminaBundle,
  parseGrowthLeapSave,
} from "@/adventure/data/v2/growthLeap";
import {
  MUSEUN_CASH_ITEMS,
  type MuseunShopItemId,
} from "@/adventure/data/v2/museunCashItems";
import {
  PROFILE_BADGE_STAND_ITEM_ID,
  ownsProfileBadgeStand,
} from "@/adventure/profile/profileShowcase";
import {
  getMuseunCoinBalance,
  spendMuseunCoins,
} from "./museunCoinAccount";
import {
  findPendingShopGiftItemIds,
  findShopGiftLedgerId,
  insertShopGiftMail,
} from "./museunShopGiftStore";
import {
  lockSaveForUpdate,
  upsertSave,
  type DbTransactionExecutor,
} from "./savesKv";
import { requireTradeParticipants } from "./tradeSuspension";

export type ShopGiftError =
  | "recipient_monthly_limit"
  | "recipient_already_owned"
  | "recipient_gift_pending"
  | "insufficient_coins"
  | "recipient_not_found";

export type ShopGiftResult =
  | { ok: true; coins: number; totalPrice: number; duplicate: boolean }
  | {
      ok: false;
      error: ShopGiftError;
      coins?: number;
      requiredCoins?: number;
    };

/**
 * 상점 상품 한 건을 다른 모험가에게 선물한다. 한 트랜잭션 안에서 부른다.
 *
 * 잠금 순서: users 행(거래 정지 확인) → 받는 사람 character.v2 → 받는 사람 growth-leap.v1
 * → 보낸 사람 코인 계정. 쓰기는 코인 차감이 성공한 뒤에만 한다 — 실패 결과를 돌려줄 때는
 * 아무것도 바뀌지 않은 상태다.
 */
export async function sendMuseunShopGift(
  tx: DbTransactionExecutor,
  input: {
    senderId: string;
    senderName: string;
    recipientId: string;
    itemId: MuseunShopItemId;
    quantity: number;
    message: string | null;
    purchaseId: string;
    now: number;
  },
): Promise<ShopGiftResult> {
  const { senderId, recipientId, itemId, quantity, now } = input;
  const totalPrice = MUSEUN_CASH_ITEMS[itemId].coinPrice * quantity;
  const eventKey = `shop-gift:${input.purchaseId}`;

  // 두 계정의 users 행을 id 순으로 잠근다. 서로에게 동시에 보내는 선물과 같은 요청의
  // 재전송이 여기서 줄을 선다.
  await requireTradeParticipants(tx, [senderId, recipientId], new Date(now));

  if ((await findShopGiftLedgerId(tx, senderId, eventKey)) !== null) {
    const balance = await getMuseunCoinBalance(tx, senderId);
    return { ok: true, coins: balance.coins, totalPrice, duplicate: true };
  }

  const recipientCharacter = await lockSaveForUpdate<Record<
    string,
    unknown
  > | null>(tx, recipientId, "character.v2", null);
  if (!recipientCharacter) return { ok: false, error: "recipient_not_found" };

  let nextGrowthLeap: unknown = null;
  if (itemId === PROFILE_BADGE_STAND_ITEM_ID) {
    if (ownsProfileBadgeStand(recipientCharacter)) {
      return { ok: false, error: "recipient_already_owned" };
    }
    if ((await findPendingShopGiftItemIds(tx, recipientId)).includes(itemId)) {
      return { ok: false, error: "recipient_gift_pending" };
    }
  } else if (itemId === MONTHLY_STAMINA_BUNDLE_ITEM_ID) {
    const growthLeap = await lockSaveForUpdate(
      tx,
      recipientId,
      GROWTH_LEAP_SAVE_KEY,
      {},
    );
    const purchase = buyMonthlyStaminaBundle(growthLeap, now);
    if (!purchase.ok) return { ok: false, error: "recipient_monthly_limit" };
    nextGrowthLeap = purchase.state;
  } else if (itemId === GROWTH_LEAP_PACKAGE_ITEM_ID) {
    const growthLeap = await lockSaveForUpdate(
      tx,
      recipientId,
      GROWTH_LEAP_SAVE_KEY,
      {},
    );
    if (parseGrowthLeapSave(growthLeap).mission) {
      return { ok: false, error: "recipient_already_owned" };
    }
    if ((await findPendingShopGiftItemIds(tx, recipientId)).includes(itemId)) {
      return { ok: false, error: "recipient_gift_pending" };
    }
  }

  const spend = await spendMuseunCoins(tx, {
    userId: senderId,
    coins: totalPrice,
    eventKey,
    kind: "shop_gift",
    sourceId: itemId,
    detail: { quantity, recipientUserId: recipientId },
  });
  if (!spend.ok) {
    return {
      ok: false,
      error: "insufficient_coins",
      coins: spend.coins,
      requiredCoins: totalPrice,
    };
  }
  if (spend.duplicate) {
    return { ok: true, coins: spend.coins, totalPrice, duplicate: true };
  }

  if (nextGrowthLeap) {
    await upsertSave(tx, recipientId, GROWTH_LEAP_SAVE_KEY, nextGrowthLeap);
  }
  await insertShopGiftMail(tx, {
    recipientId,
    senderId,
    senderName: input.senderName,
    itemId,
    quantity,
    message: input.message,
  });
  return { ok: true, coins: spend.coins, totalPrice, duplicate: false };
}
