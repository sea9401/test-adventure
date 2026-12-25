import { db } from "@/db";
import {
  FARM_CROP_LIST,
  FARM_CROP_REQUIRED_SKILL_ID,
  FARM_SAVE_KEY,
  collectFarmRanch,
  emptyFarmState,
  getFarmDeliveryRequests,
  getFarmShopItems,
  getFarmSpecialDeliveryRequests,
  getFarmWeeklyDeliveryRequests,
  normalizeFarmForDay,
  parseFarmStateWithLevelMigration,
} from "@/adventure/v2/farm";
import { emptyV2SkillsState, parseV2SkillsState } from "@/adventure/data/v2/v2Skills";
import { lifeXpOverflow } from "@/adventure/v2/lifeMajor";
import { RanchError } from "@/adventure/v2/ranch";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceFarmingRateLimit } from "@/lib/server/farmingRateLimit";
import { applyLifeMajorProgress } from "@/lib/server/lifeMajor";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const guarded = enforceFarmingRateLimit(req, userId);
  if (guarded) return guarded;
  const now = Date.now();
  try {
    const result = await db.transaction(async (tx) => {
      const skills = parseV2SkillsState(await lockSaveForUpdate(tx, userId, "skills.v2", emptyV2SkillsState()));
      if (!skills.learned.includes(FARM_CROP_REQUIRED_SKILL_ID)) return { ok: false as const, error: "ranch_locked" as const };
      const parsedFarm = parseFarmStateWithLevelMigration(
        await lockSaveForUpdate(tx, userId, FARM_SAVE_KEY, emptyFarmState(now)),
        now,
      );
      const farm = normalizeFarmForDay(parsedFarm.state, now);
      const collected = collectFarmRanch(farm, now);
      await upsertSave(tx, userId, FARM_SAVE_KEY, collected.state);
      // 생활 전공 — 다른 세이브 잠금 뒤에 life-major.v1 을 잠근다. 명장 작물은 밭 수확의 몫이라 굴리지 않는다.
      const overflowXp = lifeXpOverflow({
        gained: collected.result.farmingXpGained,
        before: farm.stats.farmingXp,
        after: collected.state.stats.farmingXp,
      });
      if (overflowXp > 0) {
        await applyLifeMajorProgress(tx, userId, "farming", {
          overflowXp,
          successes: 0,
          rng: Math.random,
        });
      }
      return {
        ok: true as const,
        farm: collected.state,
        learnedSkillIds: skills.learned,
        ranchCollectResult: collected.result,
        ...(parsedFarm.levelCurveMigrated
          ? { levelCurveMigrated: true as const }
          : {}),
      };
    });
    if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: 400 });
    return Response.json({ now, ...result, crops: FARM_CROP_LIST, deliveries: getFarmDeliveryRequests(), specialDeliveries: getFarmSpecialDeliveryRequests(), weeklyDeliveries: getFarmWeeklyDeliveryRequests(), shopItems: getFarmShopItems() });
  } catch (error) {
    if (error instanceof RanchError) return Response.json({ ok: false, error: error.message }, { status: 409 });
    throw error;
  }
}
