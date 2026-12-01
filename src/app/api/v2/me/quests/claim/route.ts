import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import {
  recordEconomyEventSoon,
  recordRewardFailureSoon,
} from "@/lib/server/economyLog";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";
import {
  buildQuestCtx,
  assembleQuestExtras,
  guideQuestSavePayload,
  parseClaimed,
  parseTrackedQuestId,
  GUIDE_QUESTS_KEY,
} from "@/lib/server/v2QuestContext";
import { readQuestJudgeSaves } from "@/lib/server/v2QuestSaves";
import {
  claimedUniqueEquipmentAcquisitionFloor,
  isQuestClaimable,
  questById,
  questRewardFor,
} from "@/adventure/data/v2/v2Quests";
import {
  grantQuestItemRewardsInTx,
  questItemRewards,
  recordQuestItemRewardEvents,
} from "@/lib/server/questItemRewards";
import {
  parseEquipmentSave,
  type EquipmentSave,
} from "@/adventure/data/v2/v2Equipment";
import { mintEquipInstance } from "@/adventure/data/v2/v2EquipMint";
import { grantTitleIfMissingInTx } from "@/lib/server/grantTitle";
import { backfillClaimedQuestTitleRewardsInTx } from "@/lib/server/questTitleBackfill";
import { readLifeFieldFeatureSettings } from "@/lib/server/opsSettings";

// POST /api/v2/me/quests/claim  { questId } — 가이드 퀘스트 보상 수령.
//   서버가 세이브에서 완료를 재판정(클라 신뢰 안 함) + 미수령 확인 → 보상 지급 + claimed 기록.
//   락 순서 character.v2 → equipment.v2 → guide-quests.v2 → adventure-log.v2(칭호 보상 시만)
//   → stamina-potions.v1(leaf, 포션 보상 시만). stamina-potions 는 항상 마지막 잠금 = 데드락 회피.
export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: { questId?: unknown };
  try {
    body = (await req.json()) as { questId?: unknown };
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const questId = typeof body.questId === "string" ? body.questId : null;

  // 반복(일일/주간) 퀘는 개별 보상 폐지(2026-06-20) — 보상은 마일스톤 번들(claim-bundle 라우트).
  //   이 라우트는 가이드 퀘스트 전용. 반복 questId 가 와도 아래 unknown_quest 로 떨어진다.
  const def = questId ? questById(questId) : undefined;
  if (!def) {
    return Response.json(
      { ok: false, error: "unknown_quest" },
      { status: 400 },
    );
  }

  const result = await db.transaction(async (tx) => {
    // 보상 지급 대상(character.gold / equipment.owned) 은 락, 판정 입력(proficiency·log)은 무락 read.
    const charSave = await lockSaveForUpdate<{
      class?: unknown;
      level?: unknown;
      frontierDepth?: unknown;
      specChoice?: unknown;
      gold?: number;
      bankedGold?: number;
    }>(tx, userId, "character.v2", {});
    const equipSave = await lockSaveForUpdate<EquipmentSave>(
      tx,
      userId,
      "equipment.v2",
      {},
    );
    const guideSave = await lockSaveForUpdate<{
      claimed?: unknown;
      trackedQuestId?: unknown;
    }>(
      tx,
      userId,
      GUIDE_QUESTS_KEY,
      {},
    );
    const judgeSaves = await readQuestJudgeSaves(tx, userId);
    const { advLogRaw } = judgeSaves;
    const lifeFieldFeatures = await readLifeFieldFeatureSettings(tx);
    const extras = await assembleQuestExtras(tx, userId);
    const claimed = parseClaimed(guideSave);
    const uniqueAcquiredFloor = claimedUniqueEquipmentAcquisitionFloor(claimed);

    const ctx = buildQuestCtx({
      charRaw: charSave,
      equipmentRaw: equipSave,
      ...judgeSaves,
      lifeFieldMilestonesEnabled: lifeFieldFeatures.milestonesEnabled,
      uniqueAcquiredFloor,
      extras,
    });
    const trackedQuestId = parseTrackedQuestId(guideSave);

    if (claimed.has(def.id)) {
      const retroactiveTitleIds = def.reward.titleId
        ? await backfillClaimedQuestTitleRewardsInTx(
            tx,
            userId,
            new Set([def.id]),
            advLogRaw,
          )
        : [];
      if (retroactiveTitleIds.length > 0) {
        return {
          status: 200,
          body: {
            ok: true as const,
            questId: def.id,
            retroactive: true as const,
            reward: {
              gold: 0,
              equip: null,
              staminaPotions: 0,
              boundStaminaPotions: 0,
              masteryCertificates: 0,
              titleId: retroactiveTitleIds[0],
            },
            gold: Math.max(0, charSave.gold ?? 0),
            bankedGold: Math.max(0, charSave.bankedGold ?? 0),
          },
        };
      }
      return {
        status: 409,
        body: { ok: false as const, error: "already_claimed" as const },
      };
    }
    if (!isQuestClaimable(def, ctx, claimed)) {
      return {
        status: 400,
        body: { ok: false as const, error: "not_complete" as const },
      };
    }

    // 보상 지급 — 골드는 은행(character.v2.bankedGold)으로 입금, 장비는 equipment.v2 로 지급.
    // 성장 패스의 신규 모험가 추가 보상은 여기서 더해진다.
    const reward = questRewardFor(def, ctx);
    const goldGain = reward.gold ?? 0;
    const heldGold = Math.max(0, charSave.gold ?? 0);
    let bankedGold = Math.max(0, charSave.bankedGold ?? 0);
    if (goldGain > 0) {
      bankedGold += goldGain;
      await upsertSave(tx, userId, "character.v2", {
        ...charSave,
        bankedGold,
      });
    }
    let grantedEquip: string | null = null;
    if (reward.equip) {
      const { owned, equipped } = parseEquipmentSave(equipSave);
      // 퀘스트 보상은 굴림 없음(카탈로그값 그대로) — 기존 규약 유지.
      await upsertSave(tx, userId, "equipment.v2", {
        owned: [...owned, mintEquipInstance(reward.equip)],
        equipped,
      });
      grantedEquip = reward.equip;
    }
    let grantedTitle: string | null = null;
    if (reward.titleId) {
      await grantTitleIfMissingInTx(tx, userId, reward.titleId, Date.now());
      grantedTitle = reward.titleId;
    }
    // 회복약·귀속 회복약·숙련 증서 — inventory.v2 다음에 stamina-potions.v1(항상 마지막 잠금).
    const items = questItemRewards(reward);
    await grantQuestItemRewardsInTx(tx, userId, items);

    claimed.add(def.id);
    await upsertSave(
      tx,
      userId,
      GUIDE_QUESTS_KEY,
      guideQuestSavePayload(
        claimed,
        trackedQuestId === def.id ? null : trackedQuestId,
      ),
    );

    return {
      status: 200,
      body: {
        ok: true as const,
        questId: def.id,
        reward: {
          gold: goldGain,
          equip: grantedEquip,
          staminaPotions: items.staminaPotions,
          boundStaminaPotions: items.boundStaminaPotions,
          masteryCertificates: items.masteryCertificates,
          titleId: grantedTitle,
        },
        gold: heldGold,
        bankedGold,
      },
    };
  });

  if (result.status === 200 && result.body.ok && !("retroactive" in result.body)) {
    const reward = result.body.reward;
    if (reward.gold > 0) {
      recordEconomyEventSoon({
        userId,
        eventType: "reward.quest.gold",
        goldDelta: reward.gold,
        itemKind: "gold",
        quantity: reward.gold,
        detail: { questId: result.body.questId },
      });
    }
    if (reward.equip) {
      recordEconomyEventSoon({
        userId,
        eventType: "reward.quest.equip",
        itemKind: "equip",
        itemId: reward.equip,
        quantity: 1,
        detail: { questId: result.body.questId },
      });
    }
    recordQuestItemRewardEvents(userId, result.body.questId, {
      staminaPotions: reward.staminaPotions,
      boundStaminaPotions: reward.boundStaminaPotions,
      masteryCertificates: reward.masteryCertificates,
    });
  } else if (result.status !== 200 && !result.body.ok) {
    recordRewardFailureSoon({
      userId,
      source: "quest",
      error: result.body.error,
      detail: { questId: questId ?? null, status: result.status },
    });
  }

  return Response.json(result.body, { status: result.status });
}
