import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  coopBossContributors,
  coopBossSessions,
  guildMembers,
} from "@/db/schema";
import { ensureUser } from "@/lib/server/ensureUser";
import {
  recordEconomyEventSoon,
  recordRewardFailureSoon,
} from "@/lib/server/economyLog";
import { lockSaveForUpdate, readSave, upsertSave } from "@/lib/server/savesKv";
import {
  COOP_BOSSES,
  coopTierForRatio,
  isStandardCoopBossKindId,
  parseCoopBossKindId,
  rollCoopSpFruits,
  rollCoopUnique,
  type CoopRewardTier,
} from "@/adventure/data/v2/coopBosses";
import {
  UNEXPLORED_BOSSES,
  parseUnexploredBossId,
} from "@/adventure/data/v2/unexploredBosses";
import { rollUnexploredBossReward } from "@/adventure/data/v2/unexploredBossRewards";
import {
  recordBossRiskClear,
  riskMinimumQualityPct,
  totalBossRisk,
  unexploredBossRiskTitleIds,
} from "@/adventure/data/v2/unexploredBossRisk";
import { coopBossRiskTier } from "@/adventure/data/v2/coopBosses";
import { mergeDrops } from "@/adventure/data/v2/dungeonDrops";
import { SP_FRUIT, fruitTierForBoss } from "@/adventure/data/v2/spFruit";
import {
  V2_EQUIPMENT,
  type V2EquipmentId,
} from "@/adventure/data/v2/v2Equipment";
import { mintRolledEquipInstance } from "@/adventure/data/v2/v2EquipMint";
import { appendEquipInstances } from "@/lib/server/equipGrant";
import {
  COOP_COIN_MATERIAL_ID,
  rollCoopExtraRewards,
} from "@/adventure/data/v2/coopRewards";
import { coopTierMeetsExplorationRequirement } from "@/adventure/data/v2/guildExploration";
import { incrementGuildExplorationCoopProgress } from "@/lib/server/guildExplorationWeekly";
import { EQUIPMENT_CODEX_KEY } from "@/adventure/data/v2/equipmentCodex";
import { applyUniqueEquipmentAcquisitions } from "@/lib/server/uniqueEquipmentAchievement";
import { recordCodexMasteryGameplayBatch } from "@/lib/server/codexMasteryGameplay";
import { grantTitleIfMissingInTx } from "@/lib/server/grantTitle";
import { V2_UNEXPLORED } from "@/adventure/data/v2/coreLoopConfig";
import { parseUnexploredSave } from "@/adventure/data/v2/unexploredState";
import { UNEXPLORED_FINAL_BOSS_ID } from "@/adventure/data/v2/unexploredFinalBoss";
import {
  claimUnexploredFinalBoss,
  type FinalBossRewardSnapshot,
} from "@/lib/server/unexploredFinalBossClaim";
import {
  grantUnexploredAchievements,
  unexploredAchievementCandidates,
} from "@/adventure/data/v2/unexploredProgression";

// POST /api/v2/coop/claim — 처치된 협동 보스의 기여 보상 수령.
//
// 본문: { sessionId }
// 보상 개편(2026-06-26·오너) = **SP 열매뿐**. 도달한 각 보상 티어(GOLD/EPIC/LEGEND)를 독립
//   굴림 → 통과 수만큼 그 보스 등급 열매 적립(LEGEND 최대 3개). 골드·유니크·칭호 보상 폐지.
//   가이드 퀘스트 bossKills 호환 위해 격파 보스 종류를 adventure-log.v2.coopBossKinds 에 기록.
//
// 멱등성(v1 claim 의 audit #9 승계): contributor row FOR UPDATE → 이미 claim 이면
// 저장된 claimedRewardSnapshot 그대로 반환(보상 재적용 없음·응답 손실 retry 안전).
// 락 순서: character.v2 먼저(전 라우트 공통) → adventure-log → contributor.

type CoopRewardSnapshot = {
  rewardMode: "coop";
  tier: CoopRewardTier;
  // 획득한 SP 열매 개수(0~3)·등급. 멱등 스냅샷 — retry 시 그대로 반환.
  spFruitCount: number;
  spFruitMaterialId: string | null;
  spFruitName: string | null;
  // 보스 전용 시그니처 유니크 드랍(EPIC+ 확률·없으면 null).
  uniqueId: V2EquipmentId | null;
  uniqueName: string | null;
  // 협동 보스 확장 보상 — 확정 주화/보스 재료 + 확률 장비 상자.
  coopCoin: number;
  bossMaterialId: string | null;
  bossMaterialName: string | null;
  bossMaterialCount: number;
  equipmentBoxId: string | null;
  equipmentBoxName: string | null;
};

type PersonalRewardSnapshot = {
  rewardMode: "unexplored_personal";
  /** 이 세션의 위험도. 위험도 기능 전에 받은 보상에는 없다. */
  riskTier?: number;
  bossCore: number;
  bossCoreMaterialId: string;
  poolMaterialId: string;
  poolMaterialCount: 1;
  /** 협동 주화. 주화를 주기 전(2026-12-22 이전)에 받은 보상에는 없다. */
  coopCoin?: number;
  uniqueIds: V2EquipmentId[];
  uniqueNames: string[];
  titleId: string;
};

type RewardSnapshot =
  | CoopRewardSnapshot
  | PersonalRewardSnapshot
  | FinalBossRewardSnapshot;

type CharSave = { materials?: unknown; [k: string]: unknown };

export async function POST(req: Request) {
  const maybeUserId = await ensureUser();
  if (!maybeUserId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const userId: string = maybeUserId;

  let body: { sessionId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const sessionId =
    typeof body.sessionId === "string" && body.sessionId.length > 0
      ? body.sessionId
      : null;
  if (!sessionId) {
    return Response.json({ ok: false, error: "bad_session" }, { status: 400 });
  }

  const result = await db.transaction(async (tx) => {
    const now = Date.now();
    // === 1. character.v2 잠금(공통 첫 락 — attack 과의 데드락 회피) ===
    const charSave = await lockSaveForUpdate<CharSave>(
      tx,
      userId,
      "character.v2",
      {},
    );

    // === 2. 세션 검증 — 처치(hp<=0)된 세션만 보상. 만료(hp>0)는 보상 없음 ===
    const [session] = await tx
      .select()
      .from(coopBossSessions)
      .where(eq(coopBossSessions.id, sessionId))
      .limit(1);
    if (!session) {
      return {
        status: 404,
        body: { ok: false as const, error: "no_session" as const },
      };
    }
    const kindId = parseCoopBossKindId(session.regionId);
    if (!kindId) {
      return {
        status: 400,
        body: { ok: false as const, error: "bad_session" as const },
      };
    }
    if (session.defeatedAt === null || session.hp > 0) {
      return {
        status: 409,
        body: { ok: false as const, error: "not_defeated" as const },
      };
    }
    const personalBossId = parseUnexploredBossId(kindId);
    const isFinalBoss = kindId === UNEXPLORED_FINAL_BOSS_ID;
    if ((personalBossId || isFinalBoss) && session.summonerId !== userId) {
      return {
        status: 403,
        body: { ok: false as const, error: "no_permission" as const },
      };
    }

    // === 3. contributor FOR UPDATE — 멱등 가드 ===
    const [contrib] = await tx
      .select()
      .from(coopBossContributors)
      .where(
        and(
          eq(coopBossContributors.sessionId, sessionId),
          eq(coopBossContributors.userId, userId),
        ),
      )
      .for("update");
    if (!contrib || contrib.damage <= 0) {
      return {
        status: 404,
        body: { ok: false as const, error: "no_contribution" as const },
      };
    }
    if (contrib.claimedAt !== null) {
      return {
        status: 200,
        body: {
          ok: true as const,
          alreadyClaimed: true,
          reward: (contrib.claimedRewardSnapshot ?? null) as RewardSnapshot | null,
        },
      };
    }
    if (isFinalBoss) {
      // 미답의 왕 — SP 열매 VII(확률과 천장), 칭호, HP 성장 단계. 핵·무리 재료·고유 장비는 없다.
      const reward = await claimUnexploredFinalBoss(tx, {
        userId,
        charSave,
        riskTier: coopBossRiskTier(session.mechanicState),
        now,
      });
      await tx
        .update(coopBossContributors)
        .set({
          claimedAt: new Date(now),
          claimedTier: null,
          claimedRewardSnapshot: reward,
        })
        .where(
          and(
            eq(coopBossContributors.sessionId, sessionId),
            eq(coopBossContributors.userId, userId),
          ),
        );
      return {
        status: 200,
        body: {
          ok: true as const,
          alreadyClaimed: false,
          reward,
          explorationProgressed: false,
        },
      };
    }
    if (personalBossId) {
      // 위험도 — 핵 수, 가장 드문 고유의 확률, 고유 장비의 최소 품질이 오른다.
      const riskTier = coopBossRiskTier(session.mechanicState);
      const rolled = rollUnexploredBossReward(
        personalBossId,
        Math.random,
        Math.random,
        riskTier,
      );
      const nextMaterials = mergeDrops(charSave.materials, {
        [rolled.bossCoreMaterialId]: rolled.bossCore,
        [rolled.poolMaterialId]: rolled.poolMaterialCount,
        [rolled.coopCoinMaterialId]: rolled.coopCoin,
      });
      const equipmentOwnedAfter = rolled.uniqueIds.length > 0
        ? await appendEquipInstances(
            tx,
            userId,
            rolled.uniqueIds.map((id) =>
              mintRolledEquipInstance(id, Math.random, {
                minimumQualityPct: riskMinimumQualityPct(riskTier),
              }),
            ),
          )
        : null;
      const logSave = await lockSaveForUpdate<{
        coopBossKinds?: unknown;
        [key: string]: unknown;
      }>(tx, userId, "adventure-log.v2", {});
      const priorKinds = Array.isArray(logSave.coopBossKinds)
        ? (logSave.coopBossKinds.filter(
            (kind) => typeof kind === "string",
          ) as string[])
        : [];
      const nextKinds = priorKinds.includes(personalBossId)
        ? priorKinds
        : [...priorKinds, personalBossId];
      const achieved = grantUnexploredAchievements(
        parseUnexploredSave(charSave.unexplored),
        unexploredAchievementCandidates({
          defeatedBossIds: nextKinds,
        }),
      ).save;
      // 이 보스를 처치한 가장 높은 위험도를 기록한다. 다음 위험도가 여기서 열린다.
      const nextUnexplored = {
        ...achieved,
        bossRisk: recordBossRiskClear(achieved.bossRisk, personalBossId, riskTier),
      };
      const riskTitlesBefore = new Set(
        unexploredBossRiskTitleIds(totalBossRisk(achieved.bossRisk)),
      );
      await upsertSave(tx, userId, "character.v2", {
        ...charSave,
        materials: nextMaterials,
        unexplored: nextUnexplored,
      });

      const nextLog = rolled.uniqueIds.length > 0 && equipmentOwnedAfter
        ? applyUniqueEquipmentAcquisitions({
            adventureLogRaw: logSave,
            equipmentOwnedAfter,
            equipmentCodexRaw: await readSave(
              tx,
              userId,
              EQUIPMENT_CODEX_KEY,
              {},
            ),
            acquiredIds: rolled.uniqueIds,
          })
        : logSave;
      await upsertSave(tx, userId, "adventure-log.v2", {
        ...nextLog,
        coopBossKinds: nextKinds,
      });
      if (rolled.uniqueIds.length > 0) {
        await recordCodexMasteryGameplayBatch(
          tx,
          userId,
          rolled.uniqueIds.map((id) => ({
            category: "equipment" as const,
            entryId: id,
            amount: 1,
            source: "equipment.drop" as const,
          })),
          new Date(now),
        );
      }
      const boss = UNEXPLORED_BOSSES[personalBossId];
      await grantTitleIfMissingInTx(tx, userId, boss.titleId, now);
      for (const titleId of unexploredBossRiskTitleIds(totalBossRisk(nextUnexplored.bossRisk))) {
        if (!riskTitlesBefore.has(titleId)) await grantTitleIfMissingInTx(tx, userId, titleId, now);
      }

      const reward: PersonalRewardSnapshot = {
        rewardMode: "unexplored_personal",
        riskTier,
        bossCore: rolled.bossCore,
        bossCoreMaterialId: rolled.bossCoreMaterialId,
        poolMaterialId: rolled.poolMaterialId,
        poolMaterialCount: rolled.poolMaterialCount,
        coopCoin: rolled.coopCoin,
        uniqueIds: rolled.uniqueIds,
        uniqueNames: rolled.uniqueIds.map(
          (id) => V2_EQUIPMENT[id]?.name ?? id,
        ),
        titleId: boss.titleId,
      };
      await tx
        .update(coopBossContributors)
        .set({
          claimedAt: new Date(now),
          claimedTier: null,
          claimedRewardSnapshot: reward,
        })
        .where(
          and(
            eq(coopBossContributors.sessionId, sessionId),
            eq(coopBossContributors.userId, userId),
          ),
        );
      return {
        status: 200,
        body: {
          ok: true as const,
          alreadyClaimed: false,
          reward,
          explorationProgressed: false,
        },
      };
    }
    if (!isStandardCoopBossKindId(kindId)) {
      return {
        status: 400,
        body: { ok: false as const, error: "bad_session" as const },
      };
    }
    const tier = coopTierForRatio(
      contrib.damage / Math.max(1, session.maxHp),
      kindId,
    );
    if (!tier) {
      await tx
        .update(coopBossContributors)
        .set({
          claimedAt: new Date(now),
          claimedTier: null,
          claimedRewardSnapshot: null,
        })
        .where(
          and(
            eq(coopBossContributors.sessionId, sessionId),
            eq(coopBossContributors.userId, userId),
          ),
        );
      return {
        status: 200,
        body: {
          ok: true as const,
          alreadyClaimed: false,
          belowThreshold: true,
          reward: null,
        },
      };
    }

    // === 4. 보상 결정 + 적용 (SP 열매 + 협동 주화/보스 재료/상자 — 전부 본인 세이브) ===
    // 도달한 보상 단계를 독립 굴림 → 통과 수 = 이 보스 등급 열매 개수(기본 1번, LEGEND≤3).
    const fruitTier = fruitTierForBoss(kindId);
    const fruitDef = fruitTier !== null ? SP_FRUIT[fruitTier] : null;
    const fruitCount = fruitDef ? rollCoopSpFruits(tier, Math.random) : 0;
    const extraReward = rollCoopExtraRewards(kindId, tier, Math.random);
    const materialDrops: Record<string, number> = {
      [COOP_COIN_MATERIAL_ID]: extraReward.coin,
      [extraReward.bossMaterialId]: extraReward.bossMaterialCount,
    };
    if (fruitDef && fruitCount > 0) {
      materialDrops[fruitDef.materialId] = fruitCount;
    }
    if (extraReward.equipmentBoxId) {
      materialDrops[extraReward.equipmentBoxId] = 1;
    }
    const nextMaterials = mergeDrops(charSave.materials, materialDrops);

    // 보스 전용 시그니처 유니크 — SP 열매와 별개의 희귀 트로피. EPIC+ 단일 굴림(GOLD 이하 0).
    //   보스가 여러 종 보유 시 보유 풀에서 랜덤 1개(보스당 2종 — 산군/스콜피온/호수 각 2).
    const kind = COOP_BOSSES[kindId];
    const uniqueId: V2EquipmentId | null =
      kind.uniqueIds.length > 0 && rollCoopUnique(tier, Math.random)
        ? kind.uniqueIds[Math.floor(Math.random() * kind.uniqueIds.length)]
        : null;
    const equipmentOwnedAfter = uniqueId
      ? await appendEquipInstances(tx, userId, [
        mintRolledEquipInstance(uniqueId),
      ])
      : null;

    // 가이드 퀘스트 bossKills 호환 — 격파(기여)한 보스 종류를 멱등 기록(칭호 지급 폐지 대체).
    //   v2QuestContext 가 coopBossKinds 종류 수 + 레거시 칭호 보유분으로 bossKills 산정.
    const logSave = await lockSaveForUpdate<{
      coopBossKinds?: unknown;
      [k: string]: unknown;
    }>(tx, userId, "adventure-log.v2", {});
    const priorKinds = Array.isArray(logSave.coopBossKinds)
      ? (logSave.coopBossKinds.filter((k) => typeof k === "string") as string[])
      : [];
    const nextKinds = priorKinds.includes(kindId)
      ? priorKinds
      : [...priorKinds, kindId];
    const nextUnexplored = V2_UNEXPLORED
      ? grantUnexploredAchievements(
          parseUnexploredSave(charSave.unexplored),
          unexploredAchievementCandidates({
            defeatedBossIds: nextKinds,
          }),
        ).save
      : null;
    await upsertSave(tx, userId, "character.v2", {
      ...charSave,
      materials: nextMaterials,
      ...(nextUnexplored ? { unexplored: nextUnexplored } : {}),
    });
    const nextLog = uniqueId && equipmentOwnedAfter
      ? applyUniqueEquipmentAcquisitions({
          adventureLogRaw: logSave,
          equipmentOwnedAfter,
          equipmentCodexRaw: await readSave(
            tx,
            userId,
            EQUIPMENT_CODEX_KEY,
            {},
          ),
          acquiredIds: [uniqueId],
        })
      : logSave;
    if (nextKinds !== priorKinds || nextLog !== logSave) {
      await upsertSave(tx, userId, "adventure-log.v2", {
        ...nextLog,
        coopBossKinds: nextKinds,
      });
    }
    if (uniqueId) {
      await recordCodexMasteryGameplayBatch(
        tx,
        userId,
        [{
          category: "equipment",
          entryId: uniqueId,
          amount: 1,
          source: "equipment.drop",
        }],
        new Date(now),
      );
    }

    // === 5. claim 마킹 + 스냅샷(retry 시 그대로 반환) ===
    const reward: CoopRewardSnapshot = {
      rewardMode: "coop",
      tier,
      spFruitCount: fruitCount,
      spFruitMaterialId: fruitCount > 0 && fruitDef ? fruitDef.materialId : null,
      spFruitName: fruitCount > 0 && fruitDef ? fruitDef.name : null,
      uniqueId,
      uniqueName: uniqueId ? (V2_EQUIPMENT[uniqueId]?.name ?? null) : null,
      coopCoin: extraReward.coin,
      bossMaterialId: extraReward.bossMaterialId,
      bossMaterialName: extraReward.bossMaterialName,
      bossMaterialCount: extraReward.bossMaterialCount,
      equipmentBoxId: extraReward.equipmentBoxId,
      equipmentBoxName: extraReward.equipmentBoxName,
    };
    await tx
      .update(coopBossContributors)
      .set({
        claimedAt: new Date(now),
        claimedTier: tier,
        claimedRewardSnapshot: reward,
      })
      .where(
        and(
          eq(coopBossContributors.sessionId, sessionId),
          eq(coopBossContributors.userId, userId),
        ),
      );

    let explorationProgressed = false;
    if (coopTierMeetsExplorationRequirement(tier)) {
      const member = (
        await tx
          .select({ guildId: guildMembers.guildId })
          .from(guildMembers)
          .where(eq(guildMembers.userId, userId))
          .limit(1)
      )[0];
      if (member) {
        const explorationState = await incrementGuildExplorationCoopProgress(
          tx,
          member.guildId,
          new Date(now),
        );
        explorationProgressed = explorationState != null;
      }
    }

    return {
      status: 200,
      body: {
        ok: true as const,
        alreadyClaimed: false,
        reward,
        explorationProgressed,
      },
    };
  });

  if (
    result.status === 200 &&
    result.body.ok &&
    result.body.alreadyClaimed === false &&
    result.body.reward
  ) {
    const reward = result.body.reward;
    if (reward.rewardMode === "unexplored_personal" && "final" in reward) {
      recordEconomyEventSoon({
        userId,
        eventType: "reward.unexplored.boss_claim",
        itemKind: "unexplored_boss_reward",
        quantity: 1,
        detail: {
          sessionId,
          final: true,
          riskTier: reward.riskTier,
          spFruitMaterialId: reward.spFruitMaterialId,
          spFruitCount: reward.spFruit,
          fruitPity: reward.fruitPity,
          ladderFragments: reward.ladderFragments ?? 0,
          ladderTiers: reward.ladderTiers ?? [],
        },
      });
    } else if (reward.rewardMode === "unexplored_personal") {
      recordEconomyEventSoon({
        userId,
        eventType: "reward.unexplored.boss_claim",
        itemKind: "unexplored_boss_reward",
        quantity: 1,
        detail: {
          sessionId,
          bossCoreMaterialId: reward.bossCoreMaterialId,
          poolMaterialId: reward.poolMaterialId,
          coopCoin: reward.coopCoin ?? 0,
          uniqueIds: reward.uniqueIds,
        },
      });
    } else {
      recordEconomyEventSoon({
        userId,
        eventType: "reward.coop.claim",
        itemKind: "coop_reward",
        quantity: 1,
        detail: {
          sessionId,
          tier: reward.tier,
          coopCoin: reward.coopCoin,
          bossMaterialId: reward.bossMaterialId,
          bossMaterialCount: reward.bossMaterialCount,
          spFruitMaterialId: reward.spFruitMaterialId,
          spFruitCount: reward.spFruitCount,
          uniqueId: reward.uniqueId,
          equipmentBoxId: reward.equipmentBoxId,
        },
      });
    }
  } else if (result.status !== 200 && !result.body.ok) {
    recordRewardFailureSoon({
      userId,
      source: "coop",
      error: result.body.error,
      detail: { sessionId, status: result.status },
    });
  }

  return Response.json(result.body, { status: result.status });
}
