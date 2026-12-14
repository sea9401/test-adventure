import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import { recordGrowthLeapStaminaSpendInTx } from "@/lib/server/growthLeapProgress";
import { derivePowerScore } from "@/adventure/data/v2/power";
import { powerInputFromPlayer } from "@/lib/server/playerPowerInput";
import {
  lockSaveForUpdate,
  readSave,
  upsertSave,
} from "@/lib/server/savesKv";
import { reachedMasteryTowerFloor100 } from "@/adventure/data/v2/profileHistory";
import { recordCharacterMilestone } from "@/lib/server/characterMilestones";
import { recordMasteryTowerWeeklyBest } from "@/lib/server/adventureCoinWeekly";
import { recordEconomyEventSoon } from "@/lib/server/economyLog";
import { settleMasteryTowerRollover } from "@/lib/server/masteryTowerRollover";
import { prepareV2BattleActor } from "@/lib/server/v2BattlePrep";
import { resolveBattle } from "@/adventure/v2/combat/engine";
import { pickAutoAction } from "@/adventure/v2/combat/pickAutoAction";
import { toReplayPayload } from "@/adventure/data/v2/replayPayload";
import {
  MASTERY_CERTIFICATE_KEY,
  MASTERY_TOWER_MAX_FLOOR,
  MASTERY_TOWER_MAX_TURNS,
  MASTERY_TOWER_SAVE_KEY,
  clearMasteryTowerFloor,
  creditMasteryTowerCheckpointStart,
  failMasteryTowerRun,
  kstDateKey,
  markMasteryTowerEntryStaminaPaid,
  masteryTowerAttemptLog,
  masteryTowerClaimPreview,
  masteryTowerEntryStaminaCost,
  masteryTowerGuardianForFloor,
  masteryTowerGuardianPreview,
  masteryTowerRequiredPower,
  resolveMasteryTowerAttemptFloor,
} from "@/adventure/data/v2/masteryTower";
import {
  applyRegen,
  parseStaminaFromSave,
  staminaConfigForCharacter,
  tryConsume,
} from "@/adventure/v2/stamina";
import { adventureSupportBenefits } from "@/adventure/data/v2/adventureSupport";
import { parseMasteryTowerAttemptRequest } from "./request";

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:mastery-tower:attempt",
    userLimit: 90,
    ipLimit: 500,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const attemptRequest = parseMasteryTowerAttemptRequest(
    await req.json().catch(() => ({})),
  );
  if (!attemptRequest.ok) {
    return Response.json(
      { ok: false, error: attemptRequest.error },
      { status: 400 },
    );
  }

  const result = await db.transaction(async (tx) => {
    const charSave = await lockSaveForUpdate<Record<string, unknown>>(
      tx,
      userId,
      "character.v2",
      {},
    );
    const prepared = await prepareV2BattleActor({
      tx,
      userId,
      charSave,
      deriveSkills: "sanitized",
    });
    if (!prepared) {
      return {
        status: 400,
        body: { ok: false as const, error: "no_character" as const },
      };
    }
    const { player, skills: v2Skills } = prepared;
    const power = derivePowerScore(
      powerInputFromPlayer(
        player.player,
        player.maxHp,
        player.player.maxMp ?? 0,
      ),
    );
    const rollover = await settleMasteryTowerRollover(
      tx,
      userId,
      kstDateKey(),
    );
    const now = Date.now();
    let tower = rollover.tower;
    const completedTower = tower.runFloor >= MASTERY_TOWER_MAX_FLOOR;
    if (tower.cooldownUntil && tower.cooldownUntil > now) {
      const retryAfterSeconds = Math.ceil((tower.cooldownUntil - now) / 1000);
      return {
        status: 200,
        body: {
          ok: true as const,
          success: false,
          practice: completedTower,
          error: "cooldown" as const,
          tower,
          power,
          floor: completedTower
            ? MASTERY_TOWER_MAX_FLOOR
            : tower.runFloor + 1,
          requiredPower: null,
          guardian: null,
          retryAfterSeconds,
          autoClaimedReward: rollover.autoClaimedReward,
          claimPreview: masteryTowerClaimPreview(tower),
          log: [
            {
              kind: "fail" as const,
              text: completedTower
                ? `재입장 대기 중입니다. ${retryAfterSeconds}초 후 ${MASTERY_TOWER_MAX_FLOOR}층 연습에 다시 도전할 수 있습니다.`
                : `재입장 대기 중입니다. ${retryAfterSeconds}초 후 시작 위치를 다시 선택할 수 있습니다.`,
            },
          ],
        },
      };
    }

    const resolvedFloor = resolveMasteryTowerAttemptFloor(
      tower,
      attemptRequest.startFloor,
    );
    if (!resolvedFloor.ok) {
      return {
        status: 400,
        body: { ok: false as const, error: resolvedFloor.error },
      };
    }
    const floor = resolvedFloor.floor;
    const practice = completedTower && floor === MASTERY_TOWER_MAX_FLOOR;
    if (floor > MASTERY_TOWER_MAX_FLOOR) {
      const claimPreview = masteryTowerClaimPreview(tower);
      return {
        status: 200,
        body: {
          ok: true as const,
          success: false,
          practice,
          error: "max_floor" as const,
          tower,
          power,
          floor: null,
          requiredPower: null,
          guardian: null,
          retryAfterSeconds: 0,
          autoClaimedReward: rollover.autoClaimedReward,
          claimPreview,
          log: masteryTowerAttemptLog({
            floor: null,
            success: false,
            tower,
            claimPreview,
          }),
        },
      };
    }

    // 하루 첫 실제 전투에만 200을 받고, 이후 층 진행·실패 후 재입장은 무료다.
    // 프리미엄 지원권은 첫 입장 비용도 받지 않는다.
    const staminaConfig = staminaConfigForCharacter(charSave, now);
    const entryStaminaCost = masteryTowerEntryStaminaCost(tower, {
      waived: adventureSupportBenefits(staminaConfig.adventureSupportTier)
        .masteryTowerEntryFree,
    });
    const stamina = parseStaminaFromSave(charSave.stamina, now);
    const afterStamina =
      entryStaminaCost > 0
        ? tryConsume(
            stamina,
            entryStaminaCost,
            now,
            staminaConfig.max,
            staminaConfig.regenBonusPct,
          )
        : applyRegen(
            stamina,
            now,
            staminaConfig.max,
            staminaConfig.regenBonusPct,
          );
    if (!afterStamina) {
      return {
        status: 409,
        body: {
          ok: false as const,
          error: "out_of_stamina" as const,
          requiredStamina: entryStaminaCost,
          autoClaimedReward: rollover.autoClaimedReward,
          stamina: applyRegen(
            stamina,
            now,
            staminaConfig.max,
            staminaConfig.regenBonusPct,
          ),
        },
      };
    }
    // 면제로 들어간 날도 입장 처리를 남긴다. 같은 날 지원권이 끝나도 다시 받지 않는다.
    if (tower.entryStaminaPaid !== true) {
      tower = markMasteryTowerEntryStaminaPaid(tower);
    }
    tower = creditMasteryTowerCheckpointStart(tower, floor);

    const requiredPower = masteryTowerRequiredPower(floor);
    const guardian = masteryTowerGuardianForFloor(floor);
    const profile = await readSave<{ name?: string; gender?: string } | null>(
      tx,
      userId,
      "character-profile.v2",
      null,
    );
    const playerName = profile?.name?.trim() || "모험가";
    const playerForBattle = {
      ...player.player,
      hp: player.maxHp,
      mp: player.player.maxMp ?? player.player.mp,
    };
    const battle = resolveBattle(playerForBattle, guardian, playerName, {
      pickAction: (state) => pickAutoAction(state, { rules: [], potions: {} }),
      potions: {},
      v2Skills,
      maxTurns: MASTERY_TOWER_MAX_TURNS,
      openingNote: `숙련의 탑 ${floor}층 도전`,
    });
    const success = battle.outcome === "win";
    if (success) {
      const prevLifetimeBest = tower.lifetimeBestFloor;
      tower = clearMasteryTowerFloor(tower, floor);
      await upsertSave(tx, userId, MASTERY_TOWER_SAVE_KEY, tower);
      // 주간 주화의 탑 순위는 그 주 최고층으로 매긴다(탑 저장은 주가 바뀌면 지워진다).
      // 같은 층이면 그 층을 짧은 전투 시간에 깬 쪽이 앞서므로, 최고층을 깬 전투만 시간을 넘긴다.
      if (tower.weekStartedAt && tower.weekBestFloor) {
        await recordMasteryTowerWeeklyBest(tx, {
          userId,
          weekId: tower.weekStartedAt,
          floor: tower.weekBestFloor,
          ...(floor === tower.weekBestFloor && battle.elapsedTicks !== undefined
            ? { ticks: battle.elapsedTicks }
            : {}),
          now: new Date(now),
        });
      }
      // 프로필 모험 이력 — 탑 꼭대기를 처음 깬 순간.
      if (reachedMasteryTowerFloor100(prevLifetimeBest, tower.lifetimeBestFloor)) {
        await recordCharacterMilestone(tx, userId, "mastery_tower_100");
      }
    } else {
      tower = failMasteryTowerRun(tower, now);
      await upsertSave(tx, userId, MASTERY_TOWER_SAVE_KEY, tower);
    }
    if (entryStaminaCost > 0) {
      await upsertSave(tx, userId, "character.v2", {
        ...charSave,
        stamina: afterStamina,
      });
      await recordGrowthLeapStaminaSpendInTx(
        tx,
        userId,
        entryStaminaCost,
        now,
      );
    }
    const claimPreview = masteryTowerClaimPreview(tower);
    const retryAfterSeconds = success
      ? 0
      : Math.ceil(((tower.cooldownUntil ?? now) - now) / 1000);

    return {
      status: 200,
      body: {
        ok: true as const,
        success,
        practice,
        stamina: afterStamina,
        staminaCost: entryStaminaCost,
        nextEntryStaminaCost: masteryTowerEntryStaminaCost(tower),
        tower,
        power,
        floor,
        requiredPower,
        guardian: masteryTowerGuardianPreview(floor),
        retryAfterSeconds,
        autoClaimedReward: rollover.autoClaimedReward,
        turns: battle.turns,
        startPlayerHp: player.maxHp,
        playerName,
        gender: typeof profile?.gender === "string" ? profile.gender : "male1",
        replay: toReplayPayload(battle.finalState),
        claimPreview,
        log: masteryTowerAttemptLog({
          floor,
          success,
          practice,
          tower,
          claimPreview,
          turns: battle.turns,
          playerHp: battle.finalState.playerHp,
          playerMaxHp: battle.finalState.playerMaxHp,
          enemyHp: battle.finalState.enemyHp,
          enemyMaxHp: battle.finalState.enemy.hp,
        }),
      },
    };
  });

  const autoClaimedReward =
    "autoClaimedReward" in result.body
      ? result.body.autoClaimedReward
      : null;
  if (autoClaimedReward) {
    recordEconomyEventSoon({
      userId,
      eventType: "reward.mastery_tower.certificate",
      itemKind: "mastery_certificate",
      itemId: MASTERY_CERTIFICATE_KEY,
      quantity: autoClaimedReward.total,
      detail: {
        automatic: true,
        previousDate: autoClaimedReward.previousDate,
        previousBestFloor: autoClaimedReward.previousBestFloor,
        base: autoClaimedReward.base,
        firstClearBonus: autoClaimedReward.firstClearBonus,
      },
    });
  }

  return Response.json(result.body, { status: result.status });
}
