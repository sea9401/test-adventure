import { db } from "@/db";
import {
  FARM_CROP_LIST,
  FARM_SAVE_KEY,
  FarmError,
  emptyFarmState,
  getFarmDeliveryRequests,
  getFarmShopItems,
  getFarmSpecialDeliveryRequests,
  getFarmWeeklyDeliveryRequests,
  normalizeFarmForDay,
  parseFarmState,
  uprootCrop,
  uprootCrops,
} from "@/adventure/v2/farm";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceFarmingRateLimit } from "@/lib/server/farmingRateLimit";
import { parseFarmPlotIds } from "@/lib/server/farmPlotIds";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";

export async function POST(request: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const guarded = enforceFarmingRateLimit(request, userId);
  if (guarded) return guarded;

  const body = (await request.json().catch(() => null)) as {
    plotId?: unknown;
    plotIds?: unknown;
  } | null;
  // plotIds 목록은 "모두 파내기": 자라는 중인 칸만 한 트랜잭션에서 비운다.
  const batch = Array.isArray(body?.plotIds);
  const plotIds = parseFarmPlotIds(body);
  if (!plotIds) {
    return Response.json({ ok: false, error: "bad_request" }, { status: 400 });
  }

  try {
    const now = Date.now();
    const { farm, uprooted } = await db.transaction(async (tx) => {
      const current = normalizeFarmForDay(
        parseFarmState(
          await lockSaveForUpdate(tx, userId, FARM_SAVE_KEY, emptyFarmState(now)),
        ),
        now,
      );
      const result = batch
        ? uprootCrops(current, plotIds, now)
        : { state: uprootCrop(current, plotIds[0], now), uprooted: 1 };
      await upsertSave(tx, userId, FARM_SAVE_KEY, result.state);
      return { farm: result.state, uprooted: result.uprooted };
    });

    return Response.json({
      ok: true,
      now,
      farm,
      ...(batch ? { uprootResult: { uprooted } } : { uprootedPlotId: plotIds[0] }),
      crops: FARM_CROP_LIST,
      deliveries: getFarmDeliveryRequests(),
      specialDeliveries: getFarmSpecialDeliveryRequests(),
      weeklyDeliveries: getFarmWeeklyDeliveryRequests(),
      shopItems: getFarmShopItems(),
    });
  } catch (error) {
    if (error instanceof FarmError) {
      return Response.json(
        { ok: false, error: error.code },
        { status: error.code === "plot_not_found" ? 404 : 409 },
      );
    }
    throw error;
  }
}
