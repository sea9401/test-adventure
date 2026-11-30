import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { marketplaceInbox, museunCoinLedger } from "@/db/schema";
import {
  isMuseunShopItemId,
  type MuseunShopItemId,
} from "@/adventure/data/v2/museunCashItems";
import { isOneTimeGiftItemId } from "@/adventure/data/v2/museunShopGift";
import { inboxValues } from "./inboxPayload";
import type { DbExecutor } from "./savesKv";

// 상점 선물의 DB 접근. 판단은 museunShopGift.ts 가 하고 여기는 읽고 쓰기만 한다.

/** 같은 선물 요청이 이미 처리됐는지 — 원장에 그 요청의 차감 기록이 있으면 그 id. */
export async function findShopGiftLedgerId(
  tx: DbExecutor,
  userId: string,
  eventKey: string,
): Promise<number | null> {
  const [row] = await tx
    .select({ id: museunCoinLedger.id })
    .from(museunCoinLedger)
    .where(
      and(
        eq(museunCoinLedger.eventKey, eventKey),
        eq(museunCoinLedger.userId, userId),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

/**
 * 우편함에 미수령으로 있는 한 번짜리 선물(성장 도약·전시대)의 상품 id.
 * 미수령 우편은 지울 수 없으므로 수령하기 전까지 여기에 잡힌다.
 */
export async function findPendingShopGiftItemIds(
  tx: DbExecutor,
  userId: string,
): Promise<MuseunShopItemId[]> {
  const rows = await tx
    .select({ payload: marketplaceInbox.payload })
    .from(marketplaceInbox)
    .where(
      and(
        eq(marketplaceInbox.userId, userId),
        eq(marketplaceInbox.kind, "shop_gift"),
        isNull(marketplaceInbox.claimedAt),
      ),
    );
  const pending = new Set<MuseunShopItemId>();
  for (const row of rows) {
    const itemId = (row.payload as { item_id?: unknown } | null)?.item_id;
    if (isMuseunShopItemId(itemId) && isOneTimeGiftItemId(itemId)) {
      pending.add(itemId);
    }
  }
  return [...pending];
}

export async function insertShopGiftMail(
  tx: DbExecutor,
  args: {
    recipientId: string;
    senderId: string;
    senderName: string;
    itemId: MuseunShopItemId;
    quantity: number;
    message: string | null;
  },
): Promise<void> {
  await tx.insert(marketplaceInbox).values(
    inboxValues({
      userId: args.recipientId,
      payload: {
        kind: "shop_gift",
        item_id: args.itemId,
        quantity: args.quantity,
      },
      message: args.message,
      fromUserId: args.senderId,
      fromName: args.senderName,
    }),
  );
}
