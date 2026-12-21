import { db } from "@/db";
import { randomInt, randomUUID } from "node:crypto";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";
import {
  MUSEUN_CASH_ITEMS,
  addMuseunCashItem,
  isMuseunCashItemId,
  removeMuseunCashItem,
} from "@/adventure/data/v2/museunCashItems";
import {
  cultivationResetGoldCost,
  emptyProficiency,
  parseProficiencyForChar,
  resetCultivation,
  totalCapGains,
  usablePoints,
  type V2ProficiencyState,
} from "@/adventure/data/v2/proficiency";
import {
  PREMIUM_ADVENTURE_SUPPORT_PASS,
  adventureSupportTier,
  grantAdventureSupport,
  grantPremiumAdventureSupport,
} from "@/adventure/data/v2/adventureSupport";
import {
  applyRegen,
  parseStaminaFromSave,
  staminaConfigForCharacter,
} from "@/adventure/v2/stamina";
import {
  CHAT_BADGE_VARIANTS,
  CHROMA_NAME_VARIANTS,
  PROFILE_BORDER_VARIANTS,
  chatBadgeDrawWeight,
  chromaNameDrawWeight,
  drawChatBadgeByRoll,
  drawChromaNameByRoll,
  drawProfileBorderByRoll,
  extendMuseunCosmeticAccess,
  grantChromaName,
  isMuseunCosmeticAccessId,
  profileBorderDrawWeight,
  unlockMuseunCosmetic,
  unownedChatBadges,
  unownedChromaNames,
  unownedProfileBorders,
} from "@/adventure/data/v2/museunCosmetics";
import { applyLevelTargetGrant } from "@/lib/server/levelTargetGrant";
import { resolveHpGrowthStages } from "@/lib/server/hpGrowthStages";
import { parseEmblemState, rollEmblemBox } from "@/adventure/data/v2/emblems";
import { V2_EQUIPMENT_LIBERATION } from "@/adventure/data/v2/coreLoopConfig";
import { deriveEquippedLiberationEffects } from "@/adventure/data/v2/equipmentLiberationEffects";
import { applyLiberationLevelGrowth } from "@/lib/server/equipmentLiberationLevelGrowth";
import { openSantaGiftSack } from "@/lib/server/santaGiftSackOpen";
import { recordEconomyEventSoon } from "@/lib/server/economyLog";

type CharacterSave = {
  class?: unknown;
  level?: unknown;
  cashItems?: unknown;
  adventureSupport?: unknown;
  stamina?: unknown;
  museunCosmetics?: unknown;
  [key: string]: unknown;
};

function bad(error: string, status = 400) {
  return Response.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return bad("unauthorized", 401);
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:me:use-cash-item",
    userLimit: 30,
    ipLimit: 180,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: { itemId?: unknown; targetId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return bad("invalid_json");
  }
  if (!isMuseunCashItemId(body.itemId)) return bad("invalid_item");
  const itemId = body.itemId;
  const item = MUSEUN_CASH_ITEMS[itemId];
  if (item.effect.kind === "enchant_scroll") {
    return bad("use_at_enchant_workbench");
  }
  if (item.effect.kind === "emblem_box") {
    const result = await db.transaction(async (tx) => {
      const character = await lockSaveForUpdate<CharacterSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const cashItems = removeMuseunCashItem(character.cashItems, itemId, 1);
      if (!cashItems) {
        return {
          status: 403,
          body: { ok: false as const, error: "not_owned" as const },
        };
      }
      const emblem = rollEmblemBox(randomUUID());
      const current = parseEmblemState(character.emblems);
      const emblems = {
        ...current,
        owned: [...current.owned, emblem],
        revision: current.revision + 1,
      };
      await upsertSave(tx, userId, "character.v2", {
        ...character,
        cashItems,
        emblems,
      });
      return {
        status: 200,
        body: { ok: true as const, itemId, cashItems, emblem },
      };
    });
    return Response.json(result.body, { status: result.status });
  }
  if (item.effect.kind === "santa_gift_sack") {
    const result = await db.transaction((tx) =>
      openSantaGiftSack(tx, userId, itemId, Date.now(), randomInt),
    );
    if (result.status === 200) {
      const { potions, bonus } = result.body.santaGift;
      recordEconomyEventSoon({
        userId,
        eventType: "reward.santa_gift_sack",
        itemKind: "stamina_potion",
        itemId: "stamina_potion",
        quantity: potions,
        detail: { bonus },
      });
    }
    return Response.json(result.body, { status: result.status });
  }
  if (item.effect.kind === "cosmetic_extension") {
    const extensionDays = item.effect.days;
    if (!isMuseunCosmeticAccessId(body.targetId)) {
      return bad("invalid_cosmetic_target");
    }
    const targetId = body.targetId;
    const result = await db.transaction(async (tx) => {
      const now = Date.now();
      const character = await lockSaveForUpdate<CharacterSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const extension = extendMuseunCosmeticAccess(
        character.museunCosmetics,
        targetId,
        extensionDays,
        now,
      );
      if (!extension) {
        return {
          status: 403,
          body: { ok: false as const, error: "cosmetic_not_unlocked" },
        };
      }
      const cashItems = removeMuseunCashItem(character.cashItems, itemId, 1);
      if (!cashItems) {
        return {
          status: 403,
          body: { ok: false as const, error: "not_owned" },
        };
      }
      await upsertSave(tx, userId, "character.v2", {
        ...character,
        cashItems,
        museunCosmetics: extension.state,
      });
      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          targetId,
          cashItems,
          cosmetics: extension.state,
          daysAdded: extension.days,
          activeUntil: extension.activeUntil,
        },
      };
    });
    return Response.json(result.body, { status: result.status });
  }
  if (item.effect.kind === "chroma_name_box") {
    const result = await db.transaction(async (tx) => {
      const character = await lockSaveForUpdate<CharacterSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const available = unownedChromaNames(character.museunCosmetics);
      if (available.length === 0) {
        return {
          status: 409,
          body: { ok: false as const, error: "collection_complete" },
        };
      }
      const cashItems = removeMuseunCashItem(character.cashItems, itemId, 1);
      if (!cashItems) {
        return {
          status: 403,
          body: { ok: false as const, error: "not_owned" },
        };
      }
      const chromaId = drawChromaNameByRoll(
        character.museunCosmetics,
        randomInt(chromaNameDrawWeight(character.museunCosmetics)),
      )!;
      const cosmetics = grantChromaName(
        character.museunCosmetics,
        chromaId,
        Date.now(),
      );
      await upsertSave(tx, userId, "character.v2", {
        ...character,
        cashItems,
        museunCosmetics: cosmetics,
      });
      const chroma = CHROMA_NAME_VARIANTS.find(
        (variant) => variant.id === chromaId,
      )!;
      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          cashItems,
          cosmetics,
          chroma,
          remaining: available.length - 1,
        },
      };
    });
    return Response.json(result.body, { status: result.status });
  }
  if (item.effect.kind === "profile_border_box") {
    const result = await db.transaction(async (tx) => {
      const character = await lockSaveForUpdate<CharacterSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const available = unownedProfileBorders(character.museunCosmetics);
      if (available.length === 0) {
        return {
          status: 409,
          body: { ok: false as const, error: "collection_complete" },
        };
      }
      const cashItems = removeMuseunCashItem(character.cashItems, itemId, 1);
      if (!cashItems) {
        return {
          status: 403,
          body: { ok: false as const, error: "not_owned" },
        };
      }
      const cosmeticItemId = drawProfileBorderByRoll(
        character.museunCosmetics,
        randomInt(profileBorderDrawWeight(character.museunCosmetics)),
      )!;
      const cosmetics = unlockMuseunCosmetic(
        character.museunCosmetics,
        cosmeticItemId,
        Date.now(),
      ).state;
      const variant = PROFILE_BORDER_VARIANTS.find(
        (candidate) => candidate.itemId === cosmeticItemId,
      )!;
      await upsertSave(tx, userId, "character.v2", {
        ...character,
        cashItems,
        museunCosmetics: cosmetics,
      });
      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          cashItems,
          cosmetics,
          cosmetic: { ...variant, slot: "profile_border" as const },
          remaining: available.length - 1,
        },
      };
    });
    return Response.json(result.body, { status: result.status });
  }
  if (item.effect.kind === "chat_badge_box") {
    const result = await db.transaction(async (tx) => {
      const character = await lockSaveForUpdate<CharacterSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const available = unownedChatBadges(character.museunCosmetics);
      if (available.length === 0) {
        return {
          status: 409,
          body: { ok: false as const, error: "collection_complete" },
        };
      }
      const cashItems = removeMuseunCashItem(character.cashItems, itemId, 1);
      if (!cashItems) {
        return {
          status: 403,
          body: { ok: false as const, error: "not_owned" },
        };
      }
      const cosmeticItemId = drawChatBadgeByRoll(
        character.museunCosmetics,
        randomInt(chatBadgeDrawWeight(character.museunCosmetics)),
      )!;
      const cosmetics = unlockMuseunCosmetic(
        character.museunCosmetics,
        cosmeticItemId,
        Date.now(),
      ).state;
      const variant = CHAT_BADGE_VARIANTS.find(
        (candidate) => candidate.itemId === cosmeticItemId,
      )!;
      await upsertSave(tx, userId, "character.v2", {
        ...character,
        cashItems,
        museunCosmetics: cosmetics,
      });
      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          cashItems,
          cosmetics,
          cosmetic: { ...variant, slot: "chat_badge" as const },
          remaining: available.length - 1,
        },
      };
    });
    return Response.json(result.body, { status: result.status });
  }
  if (item.effect.kind === "level_target") {
    const targetLevel = item.effect.level;
    const result = await db.transaction(async (tx) => {
      const character = await lockSaveForUpdate<CharacterSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const cashItems = removeMuseunCashItem(character.cashItems, itemId, 1);
      if (!cashItems) {
        return {
          status: 403,
          body: { ok: false as const, error: "not_owned" as const },
        };
      }
      const currentLevel = Math.max(
        1,
        Math.floor(Number(character.level) || 1),
      );
      if (currentLevel >= targetLevel) {
        return {
          status: 409,
          body: {
            ok: false as const,
            error: "already_max_level" as const,
          },
        };
      }

      const equipmentSave = V2_EQUIPMENT_LIBERATION
        ? await lockSaveForUpdate(tx, userId, "equipment.v2", {})
        : undefined;
      const proficiency = await lockSaveForUpdate(
        tx,
        userId,
        "proficiency.v2",
        {},
      );
      const hpGrowth = await resolveHpGrowthStages(tx, userId, character, Date.now());
      const grant = applyLevelTargetGrant(
        character,
        proficiency,
        targetLevel,
        Math.random,
        hpGrowth.count,
      );
      const liberationGrowth =
        V2_EQUIPMENT_LIBERATION && grant.levelsGained > 0
          ? applyLiberationLevelGrowth({
              proficiency: grant.proficiency,
              levelsGained: grant.levelsGained,
              effects: deriveEquippedLiberationEffects(equipmentSave),
              rng: Math.random,
            })
          : null;
      await upsertSave(tx, userId, "character.v2", {
        ...character,
        cashItems,
        level: grant.level,
        exp: grant.exp,
      });
      await upsertSave(
        tx,
        userId,
        "proficiency.v2",
        liberationGrowth?.proficiency ?? grant.proficiency,
      );

      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          cashItems,
          level: grant.level,
          levelsGained: grant.levelsGained,
          hpGain: grant.hpGain + (liberationGrowth?.hpGained ?? 0),
          mpGain: grant.mpGain + (liberationGrowth?.mpGained ?? 0),
          liberationHpGained: liberationGrowth?.hpGained ?? 0,
          liberationMpGained: liberationGrowth?.mpGained ?? 0,
        },
      };
    });
    return Response.json(result.body, { status: result.status });
  }
  if (item.effect.kind === "cultivation_reset") {
    const result = await db.transaction(async (tx) => {
      const character = await lockSaveForUpdate<CharacterSave>(
        tx,
        userId,
        "character.v2",
        {},
      );
      const cashItems = removeMuseunCashItem(character.cashItems, itemId, 1);
      if (!cashItems) {
        return {
          status: 403,
          body: { ok: false as const, error: "not_owned" as const },
        };
      }

      const proficiency = parseProficiencyForChar(
        await lockSaveForUpdate<V2ProficiencyState>(
          tx,
          userId,
          "proficiency.v2",
          emptyProficiency(),
        ),
        character,
      );
      const reset = resetCultivation(proficiency);
      if (!reset) {
        return {
          status: 400,
          body: { ok: false as const, error: "nothing_to_reset" as const },
        };
      }

      await upsertSave(tx, userId, "character.v2", {
        ...character,
        level: 1,
        exp: 0,
        cashItems,
      });
      await upsertSave(tx, userId, "proficiency.v2", reset.next);

      const resetCount = reset.next.cultivationResetCount ?? 0;
      return {
        status: 200,
        body: {
          ok: true as const,
          itemId,
          cashItems,
          spentGold: 0,
          refundedPoints: reset.refundedPoints,
          points: usablePoints(reset.next),
          capGains: totalCapGains(reset.next),
          caps: {},
          growthRespecPoints: reset.next.growthRespecPoints ?? 0,
          level: 1,
          exp: 0,
          resetCount,
          nextResetGoldCost: cultivationResetGoldCost(resetCount),
        },
      };
    });
    return Response.json(result.body, { status: result.status });
  }
  if (
    item.effect.kind !== "adventure_support" &&
    item.effect.kind !== "adventure_support_premium"
  ) {
    return bad("use_elsewhere");
  }
  const premium = item.effect.kind === "adventure_support_premium";
  const supportDays = item.effect.days;

  const result = await db.transaction(async (tx) => {
    const now = Date.now();
    const character = await lockSaveForUpdate<CharacterSave>(
      tx,
      userId,
      "character.v2",
      {},
    );
    const remainingCashItems = removeMuseunCashItem(
      character.cashItems,
      itemId,
      1,
    );
    if (!remainingCashItems) {
      return {
        status: 403,
        body: { ok: false as const, error: "not_owned" },
      };
    }
    const grant = premium
      ? grantPremiumAdventureSupport(
          character.adventureSupport,
          supportDays,
          now,
        )
      : grantAdventureSupport(character.adventureSupport, supportDays, now);
    if (!grant) {
      return {
        status: 400,
        body: { ok: false as const, error: "invalid_item" },
      };
    }

    const cashItems = premium
      ? addMuseunCashItem(
          remainingCashItems,
          "cosmetic_extension_30d",
          PREMIUM_ADVENTURE_SUPPORT_PASS.cosmeticExtensionGrant,
        )
      : remainingCashItems;
    let nextCharacter: CharacterSave = {
      ...character,
      cashItems,
      adventureSupport: grant.state,
    };
    let settledStamina: { current: number; lastUpdatedAt: number } | null =
      null;
    if (premium || grant.firstActivation) {
      // 즉시 지급 없이 지원권 적용 전의 자연 회복분만 정산한다.
      const previousConfig = staminaConfigForCharacter(character, now);
      const current = applyRegen(
        parseStaminaFromSave(character.stamina, now),
        now,
        previousConfig.max,
        previousConfig.regenBonusPct,
      );
      settledStamina = {
        current: current.current,
        lastUpdatedAt: current.lastUpdatedAt,
      };
      nextCharacter = {
        ...nextCharacter,
        stamina: settledStamina,
      };
    }

    await upsertSave(tx, userId, "character.v2", nextCharacter);
    return {
      status: 200,
      body: {
        ok: true as const,
        itemId,
        cashItems,
        tier: adventureSupportTier(grant.state, now),
        activeUntil: grant.state.activeUntil,
        premiumUntil: grant.state.premiumUntil ?? null,
        daysAdded: grant.days,
        firstActivation: grant.firstActivation,
        ...(settledStamina ? { stamina: settledStamina } : {}),
      },
    };
  });

  return Response.json(result.body, { status: result.status });
}
