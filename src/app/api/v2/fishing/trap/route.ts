import { db } from "@/db";
import { FISH } from "@/adventure/data/v2/fish";
import {
  FISHING_SPOTS,
  isFishingSpotId,
} from "@/adventure/data/v2/fishingSpots";
import { kstDailyKey } from "@/adventure/data/v2/v2RepeatQuests";
import { FISHING_CODEX_KEY } from "@/adventure/v2/fishingCodex";
import {
  FISHING_PROGRESS_KEY,
  emptyFishingProgression,
} from "@/adventure/v2/fishingProgression";
import { FISHING_STOCK_KEY, emptyFishingStock } from "@/adventure/v2/fishingStock";
import {
  FISHING_TRAP_CAPACITY,
  FISHING_TRAP_KEY,
  emptyFishingTrapState,
  fishingTrapCaughtCount,
  fishingTrapFullAt,
  parseFishingTrapState,
  rollFishingTrapHaul,
  type FishingTrapPlacement,
  type FishingTrapState,
} from "@/adventure/v2/fishingTrap";
import {
  recordCodexMasteryGameplayBatch,
  type CodexMasteryGameplayContext,
  type CodexMasteryGameplayEvent,
} from "@/lib/server/codexMasteryGameplay";
import { recordEconomyEventSoon } from "@/lib/server/economyLog";
import { ensureUser } from "@/lib/server/ensureUser";
import {
  FISHING_WALLET_KEY,
  fishingCatchCoinProgress,
} from "@/lib/server/fishing/coins";
import { settleFishingTrap } from "@/lib/server/fishing/trapSettlement";
import {
  lockSaveForUpdate,
  lockSavesForUpdate,
  readSave,
  upsertSave,
  upsertSaves,
} from "@/lib/server/savesKv";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";

function trapView(trap: FishingTrapPlacement | null, now: number) {
  if (!trap) return null;
  return {
    spotId: trap.spotId,
    spotName: FISHING_SPOTS[trap.spotId].name,
    placedAt: trap.placedAt,
    fullAt: fishingTrapFullAt(trap.placedAt),
    caught: fishingTrapCaughtCount(trap.placedAt, now),
    capacity: FISHING_TRAP_CAPACITY,
  };
}

function fail(error: string, status: number) {
  return Response.json({ ok: false, error }, { status });
}

// GET /api/v2/fishing/trap — 통발 상태. 담긴 수는 서버 시각으로 센다.
export async function GET() {
  const userId = await ensureUser();
  if (!userId) return fail("unauthorized", 401);
  const now = Date.now();
  const state = parseFishingTrapState(await readSave(db, userId, FISHING_TRAP_KEY, {}));
  return Response.json({ ok: true, serverNow: now, trap: trapView(state.trap, now) });
}

// POST /api/v2/fishing/trap — 통발 놓기(place)와 걷기(collect).
//
// 걷기는 통발 세이브를 먼저 잠근 뒤 다시 읽어 담긴 수를 센다. 같은 통발을 두 번 걷는 요청이
// 겹쳐도 뒤 요청은 비워졌거나 새로 놓인 통발을 보게 된다. 그 뒤의 잠금 순서(어획물·진행도 →
// 어보 → 지갑)는 손낚시 챔질 라우트와 같다.
// 아직 한 마리도 없는 통발도 걷을 수 있다. 받는 것 없이 통발만 치운다(잘못 놓았을 때 손낚시로
// 바로 돌아갈 수 있게). 걷으면서 다시 놓는 동작은 없다. 걷은 뒤 화면에서 다시 놓는다.
export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return fail("unauthorized", 401);
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:fishing:trap",
    userLimit: 30,
    ipLimit: 180,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const body = (await req.json().catch(() => null)) as {
    action?: unknown;
    spotId?: unknown;
  } | null;
  const now = Date.now();

  if (body?.action === "place") {
    const spotId = typeof body.spotId === "string" ? body.spotId : "";
    if (!isFishingSpotId(spotId)) return fail("bad_spot", 400);
    const placed = await db.transaction(async (tx) => {
      const current = parseFishingTrapState(
        await lockSaveForUpdate(tx, userId, FISHING_TRAP_KEY, {}),
      );
      if (current.trap) return null;
      const next: FishingTrapState = { trap: { spotId, placedAt: now } };
      await upsertSave(tx, userId, FISHING_TRAP_KEY, next);
      return next.trap;
    });
    if (!placed) return fail("already_placed", 409);
    return Response.json({ ok: true, serverNow: now, trap: trapView(placed, now) });
  }

  if (body?.action !== "collect") return fail("bad_request", 400);
  const dayKey = kstDailyKey(new Date(now));

  const outcome = await db.transaction(async (tx) => {
    const current = parseFishingTrapState(
      await lockSaveForUpdate(tx, userId, FISHING_TRAP_KEY, {}),
    );
    if (!current.trap) return { ok: false as const, error: "no_trap" };
    const spotId = current.trap.spotId;
    const caught = fishingTrapCaughtCount(current.trap.placedAt, now);
    if (caught <= 0) {
      await upsertSave(tx, userId, FISHING_TRAP_KEY, emptyFishingTrapState());
      return { ok: true as const, settlement: null };
    }

    const fishingSaves = await lockSavesForUpdate(tx, userId, {
      [FISHING_STOCK_KEY]: emptyFishingStock(),
      [FISHING_PROGRESS_KEY]: emptyFishingProgression(),
    });
    const codexRaw = await lockSaveForUpdate(tx, userId, FISHING_CODEX_KEY, {});
    const walletRaw = await lockSaveForUpdate(tx, userId, FISHING_WALLET_KEY, {});

    const settlement = settleFishingTrap({
      haul: rollFishingTrapHaul(spotId, caught, Math.random),
      stockRaw: fishingSaves[FISHING_STOCK_KEY],
      progressRaw: fishingSaves[FISHING_PROGRESS_KEY],
      codexRaw,
      walletRaw,
      dayKey,
      now,
      rng: Math.random,
    });
    await upsertSaves(tx, userId, {
      [FISHING_TRAP_KEY]: emptyFishingTrapState(),
      [FISHING_STOCK_KEY]: settlement.stock,
      [FISHING_PROGRESS_KEY]: settlement.progress,
      [FISHING_CODEX_KEY]: settlement.codex,
      [FISHING_WALLET_KEY]: settlement.wallet,
    });

    const masteryContext: CodexMasteryGameplayContext = {};
    const masteryEvents: CodexMasteryGameplayEvent[] = settlement.species.map((row) => ({
      category: "fish",
      entryId: row.fishId,
      amount: row.count,
      bestValue: row.bestSize,
      source: "fishing.catch",
    }));
    await recordCodexMasteryGameplayBatch(
      tx,
      userId,
      masteryEvents,
      new Date(now),
      masteryContext,
    );
    return { ok: true as const, spotId, settlement };
  });

  if (!outcome.ok) return fail(outcome.error, 409);
  if (!outcome.settlement) {
    return Response.json({ ok: true, serverNow: now, trap: null, result: null });
  }
  const { spotId, settlement } = outcome;
  const spotName = FISHING_SPOTS[spotId].name;

  recordEconomyEventSoon({
    userId,
    eventType: "life.fishing.trap",
    itemKind: "activity",
    itemId: spotId,
    quantity: settlement.fishCount,
    detail: {
      xpGained: settlement.xpGained,
      coinsGained: settlement.coinsGained,
      coinsLostToCap: settlement.coinsLostToCap,
    },
  });
  if (settlement.coinsGained > 0) {
    recordEconomyEventSoon({
      userId,
      eventType: "currency.fishing.trap",
      itemKind: "fishing_coin",
      itemId: "trap",
      quantity: settlement.coinsGained,
      detail: { spotId, fishCount: settlement.fishCount },
    });
  }
  if (settlement.levelRewardCoins > 0) {
    recordEconomyEventSoon({
      userId,
      eventType: "reward.fishing.level",
      itemKind: "fishing_coin",
      itemId: "level_reward",
      quantity: settlement.levelRewardCoins,
      detail: { fishingLevel: settlement.levelAfter, source: "trap" },
    });
  }
  for (const item of settlement.catchItems) {
    recordEconomyEventSoon({
      userId,
      eventType: "life.fishing.gather",
      itemKind: "material",
      itemId: item.id,
      quantity: item.quantity,
      detail: { activity: "fishing", sourceId: spotId, source: "trap", materialName: item.name },
    });
  }

  return Response.json({
    ok: true,
    serverNow: now,
    trap: null,
    result: {
      spotId,
      spotName,
      fishCount: settlement.fishCount,
      species: settlement.species.map((row) => ({ ...row, name: FISH[row.fishId].name })),
      coinsGained: settlement.coinsGained,
      coinsLostToCap: settlement.coinsLostToCap,
      xpGained: settlement.xpGained,
      levelBefore: settlement.levelBefore,
      levelAfter: settlement.levelAfter,
      levelRewardCoins: settlement.levelRewardCoins,
      catchItems: settlement.catchItems,
    },
    coins: settlement.wallet.coins,
    dailyCatchCoins: fishingCatchCoinProgress(settlement.wallet, dayKey),
  });
}
