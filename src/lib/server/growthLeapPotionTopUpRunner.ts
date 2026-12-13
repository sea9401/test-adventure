import { eq } from "drizzle-orm";
import type { db } from "@/db";
import { marketplaceInbox, savesKv } from "@/db/schema";
import {
  GROWTH_LEAP_SAVE_KEY,
  growthLeapMissionView,
  growthLeapPotionTopUp,
  parseGrowthLeapSave,
} from "@/adventure/data/v2/growthLeap";
import {
  STAMINA_POTIONS_KEY,
  grantStaminaPotions,
} from "@/adventure/v2/staminaPotions";
import { recordEconomyEvent } from "./economyLog";
import {
  growthLeapPotionTopUpNotice,
  type GrowthLeapPotionTopUpRuntime,
} from "./growthLeapPotionTopUp";
import { inboxValues } from "./inboxPayload";
import { lockSaveForUpdate, upsertSave } from "./savesKv";

export function createGrowthLeapPotionTopUpRuntime(
  database: typeof db,
  now: () => number = Date.now,
): GrowthLeapPotionTopUpRuntime {
  return {
    async listCandidates() {
      const rows = await database
        .select({ userId: savesKv.userId, value: savesKv.value })
        .from(savesKv)
        .where(eq(savesKv.key, GROWTH_LEAP_SAVE_KEY))
        .orderBy(savesKv.userId);
      return rows
        .filter((row) => parseGrowthLeapSave(row.value).mission !== undefined)
        .map((row) => ({
          userId: row.userId,
          potions: growthLeapPotionTopUp(row.value).potions,
        }));
    },

    async topUpUser(userId) {
      // 잠금 순서는 단계 보상 수령·상점 구매와 같다: growth-leap.v1 → stamina-potions.v1.
      const potions = await database.transaction(async (tx) => {
        const growthLeap = await lockSaveForUpdate(
          tx,
          userId,
          GROWTH_LEAP_SAVE_KEY,
          {},
        );
        const topUp = growthLeapPotionTopUp(growthLeap);
        if (topUp.potions <= 0) return 0;
        const currentPotions = await lockSaveForUpdate(
          tx,
          userId,
          STAMINA_POTIONS_KEY,
          { count: 0, boundCount: 0 },
        );
        await upsertSave(
          tx,
          userId,
          STAMINA_POTIONS_KEY,
          grantStaminaPotions(currentPotions, topUp.potions, { bound: true }),
        );
        await upsertSave(tx, userId, GROWTH_LEAP_SAVE_KEY, topUp.state);
        const view = growthLeapMissionView(topUp.state, now());
        const hasUnclaimedPotionMilestone =
          view.status !== "not_purchased" &&
          view.status !== "expired" &&
          view.milestones.some(
            (milestone) => !milestone.claimed && milestone.staminaPotions > 0,
          );
        await tx.insert(marketplaceInbox).values(
          inboxValues({
            userId,
            payload: {
              kind: "user_message",
              text: growthLeapPotionTopUpNotice(
                topUp.potions,
                hasUnclaimedPotionMilestone,
              ),
            },
            fromName: "운영자",
          }),
        );
        return topUp.potions;
      });
      if (potions > 0) {
        await recordEconomyEvent({
          userId,
          eventType: "reward.growth_leap.stamina_potion_top_up",
          itemKind: "stamina_potion",
          quantity: potions,
          detail: { bound: true },
        });
      }
      return { potions };
    },
  };
}
