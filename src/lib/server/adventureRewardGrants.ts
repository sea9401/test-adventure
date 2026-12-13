import "server-only";

import {
  mergeAdventureRewards,
  type AdventureReward,
} from "@/adventure/data/v2/adventureRewards";
import { grantAdventureSupport } from "@/adventure/data/v2/adventureSupport";
import { MASTERY_CERTIFICATE_KEY } from "@/adventure/data/v2/masteryTower";
import { addMuseunCashItem } from "@/adventure/data/v2/museunCashItems";
import {
  SKILL_SECRETS_SAVE_KEY,
  parseSkillSecretSave,
} from "@/adventure/data/v2/skillSecretSave";
import {
  STAMINA_POTIONS_KEY,
  grantStaminaPotions,
} from "@/adventure/v2/staminaPotions";
import { grantTitleIfMissingInTx } from "./grantTitle";
import { lockSaveForUpdate, upsertSave, type DbExecutor } from "./savesKv";

type SaveRecord = Record<string, unknown>;

function record(value: unknown): SaveRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as SaveRecord)
    : {};
}

function count(value: unknown): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function amountOf(reward: AdventureReward): number {
  if (reward.kind === "title") return 1;
  return reward.kind === "adventure_support_days" ? reward.days : reward.count;
}

/**
 * 주화 상점 구매와 시즌 패스 수령의 보상을 저장에 넣는다. 필요한 저장만 잠그며 순서는
 * character.v2 → (칭호) → inventory.v2 → 룬 저장 → 회복약 저장(항상 마지막)이다.
 * 호출부는 이 함수가 끝난 뒤 같은 저장의 옛 값을 덮어쓰면 안 된다.
 */
export async function grantAdventureRewardsInTx(
  tx: DbExecutor,
  userId: string,
  rewards: readonly AdventureReward[],
  now: number,
): Promise<void> {
  const merged = mergeAdventureRewards(rewards);
  for (const reward of merged) {
    const amount = amountOf(reward);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error("invalid_reward_amount");
    }
  }

  const characterRewards = merged.filter(
    (reward) =>
      reward.kind === "cash_item" ||
      reward.kind === "material" ||
      reward.kind === "adventure_support_days",
  );
  if (characterRewards.length > 0) {
    const character = record(
      await lockSaveForUpdate<unknown>(tx, userId, "character.v2", {}),
    );
    let cashItems = character.cashItems;
    let materials: SaveRecord | null = null;
    let adventureSupport = character.adventureSupport;
    for (const reward of characterRewards) {
      if (reward.kind === "cash_item") {
        cashItems = addMuseunCashItem(cashItems, reward.itemId, reward.count);
      } else if (reward.kind === "material") {
        materials ??= { ...record(character.materials) };
        materials[reward.materialId] =
          count(materials[reward.materialId]) + reward.count;
      } else if (reward.kind === "adventure_support_days") {
        const grant = grantAdventureSupport(adventureSupport, reward.days, now);
        if (!grant) throw new Error("invalid_reward_amount");
        adventureSupport = grant.state;
      }
    }
    await upsertSave(tx, userId, "character.v2", {
      ...character,
      ...(cashItems !== undefined ? { cashItems } : {}),
      ...(materials ? { materials } : {}),
      ...(adventureSupport !== undefined ? { adventureSupport } : {}),
    });
  }

  for (const reward of merged) {
    if (reward.kind === "title") {
      await grantTitleIfMissingInTx(tx, userId, reward.titleId, now);
    }
  }

  const certificates = merged.find(
    (reward) => reward.kind === "mastery_certificate",
  );
  if (certificates?.kind === "mastery_certificate") {
    const inventory = record(
      await lockSaveForUpdate<unknown>(tx, userId, "inventory.v2", {}),
    );
    await upsertSave(tx, userId, "inventory.v2", {
      ...inventory,
      [MASTERY_CERTIFICATE_KEY]:
        count(inventory[MASTERY_CERTIFICATE_KEY]) + certificates.count,
    });
  }

  const fragments = merged.find((reward) => reward.kind === "rune_fragment");
  if (fragments?.kind === "rune_fragment") {
    const raw = await lockSaveForUpdate<unknown>(
      tx,
      userId,
      SKILL_SECRETS_SAVE_KEY,
      {},
    );
    const save = parseSkillSecretSave(raw);
    await upsertSave(tx, userId, SKILL_SECRETS_SAVE_KEY, {
      ...save,
      fragments: save.fragments + fragments.count,
    });
  }

  const potions = merged.find(
    (reward) => reward.kind === "bound_stamina_potion",
  );
  if (potions?.kind === "bound_stamina_potion") {
    const raw = await lockSaveForUpdate<unknown>(
      tx,
      userId,
      STAMINA_POTIONS_KEY,
      {},
    );
    await upsertSave(
      tx,
      userId,
      STAMINA_POTIONS_KEY,
      grantStaminaPotions(raw, potions.count, { bound: true }),
    );
  }
}
