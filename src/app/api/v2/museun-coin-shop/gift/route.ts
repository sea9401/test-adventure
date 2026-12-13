import { db } from "@/db";
import {
  MUSEUN_CASH_ITEMS,
  isMuseunShopItemId,
} from "@/adventure/data/v2/museunCashItems";
import {
  isGiftableMuseunShopItemId,
  parseMuseunShopGiftQuantity,
} from "@/adventure/data/v2/museunShopGift";
import { GROWTH_LEAP_PACKAGE_ITEM_ID } from "@/adventure/data/v2/growthLeap";
import { seasonPassLaunched } from "@/adventure/data/v2/seasonPass";
import { USER_MESSAGE_MAX_LENGTH } from "@/lib/inbox-config";
import { ensureUser } from "@/lib/server/ensureUser";
import {
  findUserByGameName,
  readUserGameName,
} from "@/lib/server/findUserByGameName";
import { canAccessMuseunCoinShop } from "@/lib/server/museunCoinShopAccess";
import {
  sendMuseunShopGift,
  type ShopGiftResult,
} from "@/lib/server/museunShopGift";
import {
  TradeSuspendedError,
  tradeSuspendedResponse,
} from "@/lib/server/tradeSuspension";
import {
  requireCurrentUgcConsent,
  usersCannotInteract,
} from "@/lib/server/ugcSafety";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";

type GiftFailure = Extract<ShopGiftResult, { ok: false }>;

// 선물이 거절되면 트랜잭션을 되돌리기 위해 던진다. 응답은 바깥에서 만든다.
class ShopGiftRejected extends Error {
  constructor(readonly failure: GiftFailure) {
    super(failure.error);
  }
}

function bad(error: string, status = 400) {
  return Response.json({ ok: false, error }, { status });
}

function failureStatus(error: GiftFailure["error"]): number {
  if (error === "insufficient_coins") return 400;
  if (error === "recipient_not_found") return 404;
  return 409;
}

// POST /api/v2/museun-coin-shop/gift
//   body: { itemId, quantity, recipientName, message?, purchaseId }
// 상점 상품을 사서 이름으로 지정한 다른 모험가의 우편함으로 보낸다. 코인은 보낸 사람
// 계정에서만 빠지고 받는 사람에게는 상품만 간다(코인 자체는 옮기지 않는다).
export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return process.env.NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN === "true"
      ? bad("unauthorized", 401)
      : new Response(null, { status: 404 });
  }
  if (!(await canAccessMuseunCoinShop(userId))) {
    return new Response(null, { status: 404 });
  }
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:museun-coin-shop:gift",
    userLimit: 30,
    ipLimit: 180,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: {
    itemId?: unknown;
    quantity?: unknown;
    recipientName?: unknown;
    message?: unknown;
    purchaseId?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return bad("invalid_json");
  }
  if (!isMuseunShopItemId(body.itemId)) return bad("invalid_item");
  const itemId = body.itemId;
  // 모험 주화와 시즌 패스 프리미엄은 산 계정에만 들어간다.
  if (!isGiftableMuseunShopItemId(itemId)) return bad("not_giftable");
  // 성장 도약 패키지는 첫 시즌이 시작하면 팔지 않는다. 선물로도 살 수 없다.
  if (itemId === GROWTH_LEAP_PACKAGE_ITEM_ID && seasonPassLaunched(Date.now())) {
    return bad("closed", 409);
  }
  const quantity = parseMuseunShopGiftQuantity(itemId, body.quantity);
  if (quantity === null) return bad("invalid_quantity");
  if (
    typeof body.purchaseId !== "string" ||
    !/^[A-Za-z0-9_-]{8,80}$/.test(body.purchaseId)
  ) {
    return bad("invalid_purchase_id");
  }
  const purchaseId = body.purchaseId;
  const messageText =
    typeof body.message === "string" ? body.message.trim() : "";
  if (messageText.length > USER_MESSAGE_MAX_LENGTH) {
    return bad("message_too_long");
  }
  const message = messageText.length > 0 ? messageText : null;
  const recipientName =
    typeof body.recipientName === "string" ? body.recipientName.trim() : "";
  if (!recipientName) return bad("recipient_not_found", 404);

  if (message) {
    const consentFailure = await requireCurrentUgcConsent(userId);
    if (consentFailure) return consentFailure;
  }
  const recipient = await findUserByGameName(recipientName);
  if (!recipient) return bad("recipient_not_found", 404);
  if (recipient.id === userId) return bad("self_gift");
  // 어느 쪽이 차단했는지는 밝히지 않는다.
  if (await usersCannotInteract(userId, recipient.id)) {
    return bad("cannot_gift", 403);
  }
  const senderName = await readUserGameName(userId);
  if (!senderName) return bad("no_sender_name");

  const now = Date.now();
  try {
    const result = await db.transaction(async (tx) => {
      const sent = await sendMuseunShopGift(tx, {
        senderId: userId,
        senderName,
        recipientId: recipient.id,
        itemId,
        quantity,
        message,
        purchaseId,
        now,
      });
      if (!sent.ok) throw new ShopGiftRejected(sent);
      return sent;
    });
    return Response.json({
      ok: true,
      coins: result.coins,
      itemId,
      itemName: MUSEUN_CASH_ITEMS[itemId].name,
      quantity,
      totalPrice: result.totalPrice,
      recipientName: recipient.name,
      ...(result.duplicate ? { duplicate: true } : {}),
    });
  } catch (error) {
    if (error instanceof ShopGiftRejected) {
      return Response.json(error.failure, {
        status: failureStatus(error.failure.error),
      });
    }
    if (error instanceof TradeSuspendedError) {
      return tradeSuspendedResponse(error);
    }
    throw error;
  }
}
