import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { canAccessMuseunCoinShop } from "@/lib/server/museunCoinShopAccess";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import {
  lockSaveForUpdate,
  readSave,
  upsertSave,
} from "@/lib/server/savesKv";
import {
  MUSEUN_CASH_ITEMS,
  addMuseunCashItem,
  isMuseunShopItemId,
  parseMuseunCashItems,
  parseMuseunCoinShopPurchaseQuantity,
} from "@/adventure/data/v2/museunCashItems";
import {
  getMuseunCoinBalance,
  spendMuseunCoins,
} from "@/lib/server/museunCoinAccount";
import { parseMuseunCosmetics } from "@/adventure/data/v2/museunCosmetics";
import { isOneTimeGiftItemId } from "@/adventure/data/v2/museunShopGift";
import { findPendingShopGiftItemIds } from "@/lib/server/museunShopGiftStore";
import {
  PROFILE_BADGE_STAND_ITEM_ID,
  ownsProfileBadgeStand,
} from "@/adventure/profile/profileShowcase";
import {
  GROWTH_LEAP_PACKAGE_ITEM_ID,
  growthLeapSaleClosed,
  GROWTH_LEAP_PACKAGE_POTIONS,
  GROWTH_LEAP_SAVE_KEY,
  MONTHLY_STAMINA_BUNDLE_ITEM_ID,
  MONTHLY_STAMINA_BUNDLE_POTIONS,
  activateGrowthLeap,
  buyMonthlyStaminaBundle,
  growthLeapShopView,
} from "@/adventure/data/v2/growthLeap";
import {
  STAMINA_POTIONS_KEY,
  grantStaminaPotions,
  staminaPotionCount,
} from "@/adventure/v2/staminaPotions";
import {
  SEASON_PASS_SAVE_KEY,
  activateSeasonPassPremium,
  parseSeasonPassSave,
  seasonPassSeasonAt,
  startSeasonPass,
  type SeasonPassSave,
} from "@/adventure/data/v2/seasonPass";
import { seasonPassNewbie } from "@/adventure/data/v2/seasonPassNewbie";
import {
  creditAdventureCoins,
  getAdventureCoinBalance,
} from "@/lib/server/adventureCoinAccount";

type CharacterSave = {
  cashItems?: unknown;
  museunCosmetics?: unknown;
  [key: string]: unknown;
};

function bad(error: string, status = 400) {
  return Response.json({ ok: false, error }, { status });
}

function unavailable() {
  return new Response(null, { status: 404 });
}

/** 상점 화면이 프리미엄 칸을 그릴 때 쓰는 상태. 시즌이 없으면 칸을 숨긴다. */
function seasonPassShopView(save: SeasonPassSave, now: number) {
  const season = seasonPassSeasonAt(now);
  return {
    seasonPass: {
      active: season !== null,
      premium:
        season !== null &&
        save.seasons.some(
          (progress) => progress.seasonId === season.id && progress.premium,
        ),
    },
    // 성장 도약 패키지는 첫 시즌이 시작하면 팔지 않는다(시즌 패스 신규 줄이 대신한다).
    growthLeapClosed: growthLeapSaleClosed(now),
  };
}

export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return process.env.NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN === "true"
      ? bad("unauthorized", 401)
      : unavailable();
  }
  if (!(await canAccessMuseunCoinShop(userId))) return unavailable();

  const [
    balance,
    character,
    growthLeap,
    pendingGiftItemIds,
    adventureCoins,
    seasonPassRaw,
  ] = await Promise.all([
    getMuseunCoinBalance(db, userId),
    readSave<CharacterSave>(db, userId, "character.v2", {}),
    readSave(db, userId, GROWTH_LEAP_SAVE_KEY, {}),
    findPendingShopGiftItemIds(db, userId),
    getAdventureCoinBalance(db, userId),
    readSave<unknown>(db, userId, SEASON_PASS_SAVE_KEY, null),
  ]);
  const now = Date.now();
  return Response.json({
    ok: true,
    coins: balance.coins,
    adventureCoins,
    ...seasonPassShopView(parseSeasonPassSave(seasonPassRaw), now),
    cashItems: parseMuseunCashItems(character.cashItems),
    cosmetics: parseMuseunCosmetics(character.museunCosmetics),
    profileBadgeStandOwned: ownsProfileBadgeStand(character),
    // 우편함에 미수령 선물로 와 있는 한 번짜리 상품 — 수령 전까지 본인 구매가 잠긴다.
    pendingGiftItemIds,
    ...growthLeapShopView(growthLeap, now),
  });
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return process.env.NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN === "true"
      ? bad("unauthorized", 401)
      : unavailable();
  }
  if (!(await canAccessMuseunCoinShop(userId))) return unavailable();
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:museun-coin-shop:buy",
    userLimit: 30,
    ipLimit: 180,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: { itemId?: unknown; quantity?: unknown; purchaseId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return bad("invalid_json");
  }
  if (!isMuseunShopItemId(body.itemId)) return bad("invalid_item");
  const quantity = parseMuseunCoinShopPurchaseQuantity(body.quantity ?? 1);
  if (quantity === null) return bad("invalid_quantity");
  if (
    body.purchaseId !== undefined &&
    (typeof body.purchaseId !== "string" ||
      !/^[A-Za-z0-9_-]{8,80}$/.test(body.purchaseId))
  ) {
    return bad("invalid_purchase_id");
  }
  const itemId = body.itemId;
  const item = MUSEUN_CASH_ITEMS[itemId];
  if (item.delivery !== "inventory" && quantity !== 1) {
    return bad("invalid_quantity");
  }
  const totalPrice = item.coinPrice * quantity;
  const now = Date.now();
  const purchaseId = body.purchaseId ?? randomUUID();
  if (itemId === GROWTH_LEAP_PACKAGE_ITEM_ID && growthLeapSaleClosed(now)) {
    return bad("closed", 409);
  }
  if (item.delivery === "season_pass" && !seasonPassSeasonAt(now)) {
    return bad("no_season", 409);
  }

  const result = await db.transaction(async (tx) => {
    // 게임 내 공통 잠금 순서에 맞춰 캐릭터를 먼저 잠근다.
    const character = await lockSaveForUpdate<CharacterSave>(
      tx,
      userId,
      "character.v2",
      {},
    );
    const currentCashItems = parseMuseunCashItems(character.cashItems);
    if (
      itemId === PROFILE_BADGE_STAND_ITEM_ID &&
      ownsProfileBadgeStand(character)
    ) {
      return {
        status: 400,
        body: { ok: false as const, error: "already_owned" },
      };
    }
    // 같은 상품이 선물로 와서 미수령이면 사지 못한다. 선물 보내기도 이 캐릭터 행을 먼저
    // 잠그고 같은 검사를 하므로 구매와 선물이 엇갈려 둘 다 통과하는 일이 없다.
    if (
      isOneTimeGiftItemId(itemId) &&
      (await findPendingShopGiftItemIds(tx, userId)).includes(itemId)
    ) {
      return {
        status: 409,
        body: { ok: false as const, error: "gift_pending" },
      };
    }
    const shared = () => ({
      ok: true as const,
      itemId,
      itemName: item.name,
      quantity: 1,
      totalPrice,
      cashItems: currentCashItems,
      cosmetics: parseMuseunCosmetics(character.museunCosmetics),
      profileBadgeStandOwned: ownsProfileBadgeStand(character),
      delivery: item.delivery,
    });
    const shortOfCoins = (coins: number) => ({
      status: 400,
      body: {
        ok: false as const,
        error: "insufficient_coins",
        coins,
        requiredCoins: totalPrice,
      },
    });

    // 시즌 패스 프리미엄 — 이번 시즌의 프리미엄 줄을 연다. 잠금 순서: 캐릭터 → 패스 → 코인.
    if (item.delivery === "season_pass") {
      let pass = parseSeasonPassSave(
        await lockSaveForUpdate<unknown>(
          tx,
          userId,
          SEASON_PASS_SAVE_KEY,
          null,
        ),
      );
      // 패스 화면을 아직 열지 않은 계정이면 여기서 시즌을 시작시킨다.
      pass = startSeasonPass(
        pass,
        now,
        seasonPassNewbie(
          character,
          await readSave<unknown>(tx, userId, "proficiency.v2", {}),
        ),
      );
      const activated = activateSeasonPassPremium(pass, now);
      if (!activated.ok) {
        return {
          status: 409,
          body: {
            ok: false as const,
            error:
              activated.error === "already_premium"
                ? "already_owned"
                : "no_season",
          },
        };
      }
      const spend = await spendMuseunCoins(tx, {
        userId,
        coins: totalPrice,
        eventKey: `shop:${purchaseId}`,
        kind: "shop_purchase",
        sourceId: itemId,
        detail: { quantity, seasonId: seasonPassSeasonAt(now)?.id },
      });
      if (!spend.ok) return shortOfCoins(spend.coins);
      if (!spend.duplicate) {
        await upsertSave(tx, userId, SEASON_PASS_SAVE_KEY, activated.save);
      }
      return {
        status: 200,
        body: {
          ...shared(),
          coins: spend.coins,
          ...(spend.duplicate ? { duplicate: true as const } : {}),
          ...seasonPassShopView(spend.duplicate ? pass : activated.save, now),
        },
      };
    }

    // 모험 주화 — 코인을 쓰고 같은 트랜잭션에서 주화 장부에 넣는다.
    if (item.delivery === "adventure_coin") {
      const spend = await spendMuseunCoins(tx, {
        userId,
        coins: totalPrice,
        eventKey: `shop:${purchaseId}`,
        kind: "shop_purchase",
        sourceId: itemId,
        detail: { quantity },
      });
      if (!spend.ok) return shortOfCoins(spend.coins);
      const adventureCoins = spend.duplicate
        ? await getAdventureCoinBalance(tx, userId)
        : (
            await creditAdventureCoins(tx, {
              userId,
              coins: item.effect.coins,
              eventKey: `coin-purchase:${purchaseId}`,
              kind: "coin_purchase",
              sourceId: itemId,
              detail: { museunCoins: totalPrice },
            })
          ).balance;
      return {
        status: 200,
        body: {
          ...shared(),
          coins: spend.coins,
          adventureCoins,
          ...(spend.duplicate ? { duplicate: true as const } : {}),
        },
      };
    }

    if (item.delivery === "bundle") {
      const growthLeap = await lockSaveForUpdate(
        tx,
        userId,
        GROWTH_LEAP_SAVE_KEY,
        {},
      );
      const purchase =
        itemId === MONTHLY_STAMINA_BUNDLE_ITEM_ID
          ? buyMonthlyStaminaBundle(growthLeap, now)
          : activateGrowthLeap(growthLeap, now);
      if (!purchase.ok) {
        return {
          status: 409,
          body: { ok: false as const, error: purchase.error },
        };
      }
      const spend = await spendMuseunCoins(tx, {
        userId,
        coins: totalPrice,
        eventKey: `shop:${purchaseId}`,
        kind: "shop_purchase",
        sourceId: itemId,
        detail: { quantity },
      });
      if (!spend.ok) {
        return {
          status: 400,
          body: {
            ok: false as const,
            error: "insufficient_coins",
            coins: spend.coins,
            requiredCoins: totalPrice,
          },
        };
      }
      const nextCoins = spend.coins;
      const currentPotions = await lockSaveForUpdate(
        tx,
        userId,
        STAMINA_POTIONS_KEY,
        { count: 0, boundCount: 0 },
      );
      const potionGrant =
        itemId === MONTHLY_STAMINA_BUNDLE_ITEM_ID
          ? MONTHLY_STAMINA_BUNDLE_POTIONS
          : GROWTH_LEAP_PACKAGE_POTIONS;
      const potions = grantStaminaPotions(currentPotions, potionGrant, {
        bound: true,
      });
      if (spend.duplicate) {
        return {
          status: 200,
          body: {
            ok: true as const,
            itemId,
            itemName: item.name,
            quantity: 1,
            totalPrice,
            coins: nextCoins,
            cashItems: currentCashItems,
            cosmetics: parseMuseunCosmetics(character.museunCosmetics),
            profileBadgeStandOwned: ownsProfileBadgeStand(character),
            delivery: item.delivery,
            duplicate: true as const,
            staminaPotions: staminaPotionCount(currentPotions),
            ...growthLeapShopView(growthLeap, now),
          },
        };
      }
      let cashItems = currentCashItems;
      if (itemId === GROWTH_LEAP_PACKAGE_ITEM_ID) {
        cashItems = addMuseunCashItem(cashItems, "chroma_name_box", 1);
        cashItems = addMuseunCashItem(cashItems, "profile_border_box", 1);
        await upsertSave(tx, userId, "character.v2", {
          ...character,
          cashItems,
        });
      }
      await upsertSave(tx, userId, GROWTH_LEAP_SAVE_KEY, purchase.state);
      await upsertSave(tx, userId, STAMINA_POTIONS_KEY, potions);
      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          itemName: item.name,
          quantity: 1,
          totalPrice,
          coins: nextCoins,
          cashItems,
          cosmetics: parseMuseunCosmetics(character.museunCosmetics),
          profileBadgeStandOwned: ownsProfileBadgeStand(character),
          delivery: item.delivery,
          // 화면이 가진 회복약 보유 수를 새로고침 없이 고치도록 지급 뒤 총수량을 돌려준다.
          staminaPotions: potions.count,
          ...growthLeapShopView(purchase.state, now),
        },
      };
    }

    const spend = await spendMuseunCoins(tx, {
      userId,
      coins: totalPrice,
      eventKey: `shop:${purchaseId}`,
      kind: "shop_purchase",
      sourceId: itemId,
      detail: { quantity },
    });
    if (!spend.ok) {
      return {
        status: 400,
        body: {
          ok: false as const,
          error: "insufficient_coins",
          coins: spend.coins,
          requiredCoins: totalPrice,
        },
      };
    }
    const nextCoins = spend.coins;
    if (spend.duplicate) {
      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          itemName: item.name,
          quantity,
          totalPrice,
          coins: nextCoins,
          cashItems: currentCashItems,
          cosmetics: parseMuseunCosmetics(character.museunCosmetics),
          profileBadgeStandOwned: ownsProfileBadgeStand(character),
          delivery: item.delivery,
          duplicate: true as const,
        },
      };
    }
    const cashItems =
      item.delivery === "inventory"
        ? addMuseunCashItem(currentCashItems, itemId, quantity)
        : currentCashItems;
    const cosmetics = parseMuseunCosmetics(character.museunCosmetics);
    const profileBadgeStandOwned =
      itemId === PROFILE_BADGE_STAND_ITEM_ID
        ? true
        : ownsProfileBadgeStand(character);
    await upsertSave(tx, userId, "character.v2", {
      ...character,
      cashItems,
      museunCosmetics: cosmetics,
      ...(profileBadgeStandOwned ? { profileBadgeStandOwned: true } : {}),
    });
    return {
      status: 200,
      body: {
        ok: true as const,
        itemId,
        itemName: item.name,
        quantity,
        totalPrice,
        coins: nextCoins,
        cashItems,
        cosmetics,
        profileBadgeStandOwned,
        delivery: item.delivery,
      },
    };
  });

  return Response.json(result.body, { status: result.status });
}
