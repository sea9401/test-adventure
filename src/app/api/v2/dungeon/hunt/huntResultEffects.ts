import { guildDiningMenu } from "@/adventure/data/v2/guildDining";
import type { V2EquipmentId } from "@/adventure/data/v2/v2Equipment";
import type { CodexMasteryGameplayEvent } from "@/lib/server/codexMasteryGameplay";
import { insertFeedEntry } from "@/lib/server/serverFeed";
import { apexSkillSecretDrops } from "@/lib/server/skillSecretDrops";

export { mergeUnexploredSummaries } from "@/lib/server/skillSecretDrops";

export function huntEquipmentCodexEvents(
  droppedEquipments: readonly V2EquipmentId[],
  droppedUniques: readonly V2EquipmentId[],
): CodexMasteryGameplayEvent[] {
  return [...droppedEquipments, ...droppedUniques].map((entryId) => ({
    category: "equipment",
    entryId,
    amount: 1,
    source: "equipment.drop",
  }));
}

/**
 * 결과 화면에 요리 효과분과 나란히 적는 길드 식당의 사냥 경험치 효과분.
 * 이 줄이 없으면 요리만 적용된 것처럼 보인다(건의 #906).
 */
export function huntDiningExpBuff(menuId: unknown, expBonus: number) {
  const menu = guildDiningMenu(menuId);
  return expBonus > 0 && menu && menu.effect.kind !== "recovery"
    ? { name: menu.name, expPct: menu.effect.bonusPct, expBonus }
    : null;
}

type HuntResultDrops = {
  result?: {
    droppedUnique?: V2EquipmentId | null;
    droppedUniques?: V2EquipmentId[];
    unexploredSummary?: { skillSecrets?: readonly unknown[] } | null;
  };
  batch?: {
    droppedUniques?: V2EquipmentId[];
    unexploredSummary?: { skillSecrets?: readonly unknown[] } | null;
  };
};

export async function broadcastHuntUniqueDrops(
  userId: string,
  result: HuntResultDrops,
): Promise<void> {
  const uniqueIds = result.batch
    ? (result.batch.droppedUniques ?? [])
    : (result.result?.droppedUniques ??
      (result.result?.droppedUnique ? [result.result.droppedUnique] : []));
  for (const itemId of uniqueIds) {
    await insertFeedEntry(userId, "unique_drop", { itemId });
  }
  for (const secret of apexSkillSecretDrops(result)) {
    await insertFeedEntry(userId, "skill_secret_apex", { kindId: secret.kindId });
  }
}
