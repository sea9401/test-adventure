import { db } from "@/db";
import {
  ADVENTURE_COIN_SHOP_SAVE_KEY,
  adventureCoinRefreshCost,
  adventureCoinSeasonTitleGood,
  adventureCoinShopDisplayKey,
  adventureCoinShopRequestSeen,
  adventureCoinShopView,
  buyAdventureCoinGood,
  ensureAdventureCoinShopDay,
  findAdventureCoinGood,
  parseAdventureCoinShopState,
  refreshAdventureCoinShop,
  rememberAdventureCoinShopRequest,
  type AdventureCoinGood,
  type AdventureCoinShopState,
} from "@/adventure/data/v2/adventureCoinShop";
import type { WeeklyCoinEarnView } from "@/adventure/data/v2/adventureCoinWeekly";
import {
  seasonPassSeasonAt,
  seasonPassSummary,
  seasonPassTitleId,
  seasonPassView,
  type SeasonPassSummary,
} from "@/adventure/data/v2/seasonPass";
import { kstDayKey } from "@/lib/kst";
import {
  getAdventureCoinBalance,
  spendAdventureCoins,
} from "@/lib/server/adventureCoinAccount";
import { syncAndReadWeeklyCoinEarn } from "@/lib/server/adventureCoinWeekly";
import { grantAdventureRewardsInTx } from "@/lib/server/adventureRewardGrants";
import { recordEconomyEventSoon } from "@/lib/server/economyLog";
import { ensureUser } from "@/lib/server/ensureUser";
import { syncSeasonPass } from "@/lib/server/seasonPass";
import {
  lockSaveForUpdate,
  readSave,
  upsertSave,
  type DbExecutor,
} from "@/lib/server/savesKv";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";

// 주화 상점 — 모험 주화로 사는 상점.
//
// GET                                              → 보유 주화, 오늘 진열, 이번 주 수입, 시즌 패스 요약
// POST { action: "buy", goodId, displayKey, requestId }  → 구매
// POST { action: "refresh", displayKey, requestId }      → 새로고침(재고 다시 채움, 오늘의 상품 다시 뽑기)
//
// displayKey 는 화면이 보고 있던 진열(날짜:새로고침 횟수)이다. 서버의 진열과 다르면 주화를
// 쓰지 않고 새 진열을 돌려준다. requestId 는 같은 요청이 두 번 처리되지 않게 한다.
//
// 잠금 순서: character.v2 → 상점 저장 → 주화 계정 → 보상 저장들(회복약 저장이 마지막).

function bad(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return Response.json({ ok: false, error, ...extra }, { status });
}

function titleGoodAt(now: number): AdventureCoinGood | null {
  const season = seasonPassSeasonAt(now);
  return adventureCoinSeasonTitleGood(
    season?.id ?? null,
    season ? seasonPassTitleId(season.id) : null,
  );
}

/** 캐릭터 저장을 먼저 잠가 같은 계정의 요청을 줄 세운 뒤, 오늘 진열로 맞춘 상점 상태를 돌려준다. */
async function lockShopState(
  tx: DbExecutor,
  userId: string,
  dayKey: string,
): Promise<AdventureCoinShopState> {
  await lockSaveForUpdate<unknown>(tx, userId, "character.v2", {});
  const ensured = ensureAdventureCoinShopDay(
    parseAdventureCoinShopState(
      await lockSaveForUpdate<unknown>(
        tx,
        userId,
        ADVENTURE_COIN_SHOP_SAVE_KEY,
        null,
      ),
    ),
    dayKey,
    Math.random,
  );
  if (ensured.changed) {
    await upsertSave(tx, userId, ADVENTURE_COIN_SHOP_SAVE_KEY, ensured.state);
  }
  return ensured.state;
}

export async function GET() {
  const userId = await ensureUser();
  if (!userId) return bad("unauthorized", 401);

  const now = new Date();
  const dayKey = kstDayKey(now);
  let state = parseAdventureCoinShopState(
    await readSave<unknown>(db, userId, ADVENTURE_COIN_SHOP_SAVE_KEY, null),
  );
  if (!state || ensureAdventureCoinShopDay(state, dayKey, Math.random).changed) {
    state = await db.transaction((tx) => lockShopState(tx, userId, dayKey));
  }

  // 조건을 채운 참여 보상은 상점을 여는 순간 들어온다. 읽기에 실패해도 상점은 연다.
  let earn: WeeklyCoinEarnView | null = null;
  try {
    earn = await syncAndReadWeeklyCoinEarn(userId, now);
  } catch (error) {
    console.error("[adventure-coin-shop] 주간 주화 읽기 실패", error);
  }
  // 주화 얻는 곳의 시즌 패스 줄. 패스 화면과 같은 값이 보이게 경험치를 맞춘 뒤 읽는다.
  let pass: SeasonPassSummary | null = null;
  try {
    pass = seasonPassSummary(
      seasonPassView(await syncSeasonPass(userId, now.getTime()), now.getTime()),
    );
  } catch (error) {
    console.error("[adventure-coin-shop] 시즌 패스 읽기 실패", error);
  }
  const coins = await getAdventureCoinBalance(db, userId);

  return Response.json({
    ok: true,
    coins,
    ...adventureCoinShopView(state, titleGoodAt(now.getTime())),
    earn,
    pass,
  });
}

type Outcome = {
  status: number;
  body: Record<string, unknown>;
  log?: Parameters<typeof recordEconomyEventSoon>[0];
};

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return bad("unauthorized", 401);
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:adventure-coin-shop",
    userLimit: 60,
    ipLimit: 240,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: {
    action?: unknown;
    goodId?: unknown;
    displayKey?: unknown;
    requestId?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return bad("invalid_json");
  }
  const { action, goodId, displayKey, requestId } = body;
  if (
    (action !== "buy" && action !== "refresh") ||
    typeof requestId !== "string" ||
    !/^[A-Za-z0-9_-]{8,80}$/.test(requestId) ||
    typeof displayKey !== "string" ||
    displayKey.length > 40 ||
    (action === "buy" && (typeof goodId !== "string" || goodId.length > 80))
  ) {
    return bad("invalid_request");
  }

  const now = Date.now();
  const dayKey = kstDayKey(new Date(now));
  const titleGood = titleGoodAt(now);

  const outcome = await db.transaction(async (tx): Promise<Outcome> => {
    let state = await lockShopState(tx, userId, dayKey);
    const view = () => adventureCoinShopView(state, titleGood);
    const ok = (coins: number, extra: Record<string, unknown> = {}): Outcome => ({
      status: 200,
      body: { ok: true, coins, ...view(), ...extra },
    });
    const fail = (
      status: number,
      error: string,
      extra: Record<string, unknown> = {},
    ): Outcome => ({ status, body: { ok: false, error, ...extra } });
    const save = async (next: AdventureCoinShopState) => {
      state = next;
      await upsertSave(tx, userId, ADVENTURE_COIN_SHOP_SAVE_KEY, next);
    };

    // 이미 처리한 요청이면 진열이 바뀌었어도 지금 상태를 성공으로 돌려준다.
    if (adventureCoinShopRequestSeen(state, requestId)) {
      return ok(await getAdventureCoinBalance(tx, userId), { duplicate: true });
    }
    if (displayKey !== adventureCoinShopDisplayKey(state)) {
      return fail(409, "display_changed", {
        coins: await getAdventureCoinBalance(tx, userId),
        ...view(),
      });
    }

    if (action === "refresh") {
      const cost = adventureCoinRefreshCost(state.refreshes);
      let coins: number;
      if (cost > 0) {
        const spend = await spendAdventureCoins(tx, {
          userId,
          coins: cost,
          eventKey: `shop-refresh:${requestId}`,
          kind: "shop_refresh",
          sourceId: displayKey,
        });
        if (!spend.ok) {
          return fail(400, "insufficient_coins", {
            coins: spend.balance,
            requiredCoins: cost,
          });
        }
        if (spend.duplicate) return ok(spend.balance, { duplicate: true });
        coins = spend.balance;
      } else {
        coins = await getAdventureCoinBalance(tx, userId);
      }
      await save(
        rememberAdventureCoinShopRequest(
          refreshAdventureCoinShop(state, Math.random),
          requestId,
        ),
      );
      return {
        ...ok(coins),
        log: {
          userId,
          eventType: "shop.adventure_coin.refresh",
          itemKind: "adventure_coin",
          quantity: cost,
          detail: { refreshes: state.refreshes },
        },
      };
    }

    const good = findAdventureCoinGood(goodId as string, titleGood);
    if (!good) return fail(400, "unknown_good");
    const bought = buyAdventureCoinGood(state, good);
    if (!bought.ok) {
      return fail(409, bought.error, {
        coins: await getAdventureCoinBalance(tx, userId),
        ...view(),
      });
    }
    const spend = await spendAdventureCoins(tx, {
      userId,
      coins: good.price,
      eventKey: `shop:${requestId}`,
      kind: "shop_purchase",
      sourceId: good.id,
      detail: { displayKey },
    });
    if (!spend.ok) {
      return fail(400, "insufficient_coins", {
        coins: spend.balance,
        requiredCoins: good.price,
      });
    }
    // 장부에는 있는데 상점 저장이 기억하지 못한 요청(오래된 재시도). 다시 주지 않는다.
    if (spend.duplicate) return ok(spend.balance, { duplicate: true });
    await save(rememberAdventureCoinShopRequest(bought.state, requestId));
    await grantAdventureRewardsInTx(tx, userId, [good.reward], now);
    return {
      ...ok(spend.balance, { granted: good.reward }),
      log: {
        userId,
        eventType: "shop.adventure_coin.buy",
        itemKind: "adventure_coin_good",
        itemId: good.id,
        quantity: 1,
        detail: { price: good.price },
      },
    };
  });

  if (outcome.log) recordEconomyEventSoon(outcome.log);
  return Response.json(outcome.body, { status: outcome.status });
}
