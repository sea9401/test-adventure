import "server-only";
import {
  addMuseunCashItem,
  removeMuseunCashItem,
  type MuseunCashItemCounts,
  type MuseunCashItemId,
} from "@/adventure/data/v2/museunCashItems";
import { grantAdventureSupport } from "@/adventure/data/v2/adventureSupport";
import { SUMMON_SCROLL_MATERIAL_ID } from "@/adventure/data/v2/coopBosses";
import { COOP_COIN_MATERIAL_ID } from "@/adventure/data/v2/coopRewards";
import { MASTERY_CERTIFICATE_KEY } from "@/adventure/data/v2/masteryTower";
import {
  SANTA_GIFT_SACK_POTIONS,
  SANTA_GIFT_TITLE_ID,
  drawSantaGiftBonus,
  santaGiftBonusWeight,
  santaGiftRewardLabel,
  type SantaGiftReward,
} from "@/adventure/data/v2/santaGiftSack";
import {
  applyRegen,
  parseStaminaFromSave,
  staminaConfigForCharacter,
} from "@/adventure/v2/stamina";
import { STAMINA_POTIONS_KEY, grantStaminaPotions } from "@/adventure/v2/staminaPotions";
import { grantTitleIfMissingInTx, ownedTitleIdsOf } from "./grantTitle";
import { lockSaveForUpdate, readSave, upsertSave, type DbExecutor } from "./savesKv";

type CharacterSave = {
  cashItems?: unknown;
  materials?: unknown;
  adventureSupport?: unknown;
  stamina?: unknown;
  [key: string]: unknown;
};

export type SantaGiftSackOpenResult =
  | { status: 403; body: { ok: false; error: "not_owned" } }
  | {
      status: 200;
      body: {
        ok: true;
        itemId: MuseunCashItemId;
        cashItems: MuseunCashItemCounts;
        santaGift: { potions: number; bonus: SantaGiftReward; labels: string[] };
      };
    };

function materialCounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([id, value]) => {
      const count = Math.max(0, Math.floor(Number(value) || 0));
      return count > 0 ? [[id, count]] : [];
    }),
  );
}

/**
 * 산타의 선물 주머니 하나를 연다. 확정 회복약과 추가 보상 하나를 같은 트랜잭션에서 지급한다.
 * 잠금 순서: 캐릭터 → 회복약 보관함 → 숙련 증서(인벤토리) 또는 칭호(모험 기록).
 */
export async function openSantaGiftSack(
  tx: DbExecutor,
  userId: string,
  itemId: MuseunCashItemId,
  nowMs: number,
  randomInt: (max: number) => number,
): Promise<SantaGiftSackOpenResult> {
  const character = await lockSaveForUpdate<CharacterSave>(tx, userId, "character.v2", {});
  const remaining = removeMuseunCashItem(character.cashItems, itemId, 1);
  if (!remaining) return { status: 403, body: { ok: false, error: "not_owned" } };

  // 캐릭터를 잠근 뒤에 읽으므로 같은 사람이 동시에 열어도 칭호가 두 번 뽑히지 않는다.
  const ownsTitle = ownedTitleIdsOf(
    await readSave<unknown>(tx, userId, "adventure-log.v2", {}),
  ).includes(SANTA_GIFT_TITLE_ID);
  const bonus = drawSantaGiftBonus(ownsTitle, randomInt(santaGiftBonusWeight(ownsTitle)));

  let cashItems = remaining;
  let nextCharacter: CharacterSave = { ...character };
  let potions = SANTA_GIFT_SACK_POTIONS;
  switch (bonus.kind) {
    case "stamina_potion":
      potions += bonus.count;
      break;
    case "cash_item":
      cashItems = addMuseunCashItem(cashItems, bonus.itemId, bonus.count);
      break;
    case "coop_coin":
    case "boss_summon_scroll": {
      const materials = materialCounts(character.materials);
      const materialId =
        bonus.kind === "coop_coin" ? COOP_COIN_MATERIAL_ID : SUMMON_SCROLL_MATERIAL_ID;
      materials[materialId] = (materials[materialId] ?? 0) + bonus.count;
      nextCharacter = { ...nextCharacter, materials };
      break;
    }
    case "adventure_support": {
      const grant = grantAdventureSupport(character.adventureSupport, bonus.days, nowMs);
      if (!grant) throw new Error("invalid_santa_gift_support_days");
      nextCharacter = { ...nextCharacter, adventureSupport: grant.state };
      if (grant.firstActivation) {
        // 지원권이 적용되기 전의 자연 회복분만 정산한다(지원권 아이템을 쓸 때와 같다).
        const previousConfig = staminaConfigForCharacter(character, nowMs);
        const current = applyRegen(
          parseStaminaFromSave(character.stamina, nowMs),
          nowMs,
          previousConfig.max,
          previousConfig.regenBonusPct,
        );
        nextCharacter = {
          ...nextCharacter,
          stamina: { current: current.current, lastUpdatedAt: current.lastUpdatedAt },
        };
      }
      break;
    }
    case "mastery_certificate":
    case "title":
      break;
  }
  await upsertSave(tx, userId, "character.v2", { ...nextCharacter, cashItems });

  const potionSave = await lockSaveForUpdate<unknown>(tx, userId, STAMINA_POTIONS_KEY, {});
  await upsertSave(
    tx,
    userId,
    STAMINA_POTIONS_KEY,
    grantStaminaPotions(potionSave, potions, { bound: true }),
  );

  if (bonus.kind === "mastery_certificate") {
    const inventory = await lockSaveForUpdate<Record<string, unknown>>(tx, userId, "inventory.v2", {});
    await upsertSave(tx, userId, "inventory.v2", {
      ...inventory,
      [MASTERY_CERTIFICATE_KEY]:
        Math.max(0, Math.floor(Number(inventory[MASTERY_CERTIFICATE_KEY]) || 0)) + bonus.count,
    });
  } else if (bonus.kind === "title") {
    await grantTitleIfMissingInTx(tx, userId, bonus.titleId, nowMs);
  }

  const labels =
    bonus.kind === "stamina_potion"
      ? [santaGiftRewardLabel({ kind: "stamina_potion", count: potions })]
      : [
          santaGiftRewardLabel({ kind: "stamina_potion", count: potions }),
          santaGiftRewardLabel(bonus),
        ];
  return {
    status: 200,
    body: { ok: true, itemId, cashItems, santaGift: { potions, bonus, labels } },
  };
}
