import { LIFE_MAJOR_SAVE_KEY, lifeRenownFromSave } from "@/adventure/v2/lifeMajor";
import { db } from "@/db";
import { ensureUser } from "@/lib/server/ensureUser";
import { readSave } from "@/lib/server/savesKv";
import {
  MINING_AUTO_KEY,
  WOODCUTTING_AUTO_KEY,
  parseAutoGatheringState,
} from "@/adventure/v2/autoGathering";
import { activeAutoGatheringActivity } from "@/lib/server/lifeActivityLock";
import { autoGatheringReservationStatus } from "@/lib/server/autoGatheringReservation";
import {
  MINING_LOG_KEY,
  miningMaterialBalances,
  parseMiningLog,
} from "@/adventure/v2/miningSession";
import {
  equippedMiningBonuses,
  parseV2SkillsState,
} from "@/adventure/data/v2/v2Skills";
import {
  LIFE_TOOL_DURATION_REDUCTION_PCT,
  LIFE_WORKSHOP_SAVE_KEY,
  parseLifeWorkshopState,
} from "@/adventure/v2/lifeWorkshop";
import { lifeAidClientState } from "@/adventure/v2/lifeCrafting";

export async function GET() {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const [charSave, logRaw, skillsRaw, autoRaw, woodcuttingAutoRaw, workshopRaw, lifeMajorRaw] =
    await Promise.all([
    readSave<{ materials?: Record<string, unknown> }>(
      db,
      userId,
      "character.v2",
      {},
    ),
    readSave(db, userId, MINING_LOG_KEY, {}),
    readSave(db, userId, "skills.v2", {}),
    readSave(db, userId, MINING_AUTO_KEY, {}),
    readSave(db, userId, WOODCUTTING_AUTO_KEY, {}),
    readSave(db, userId, LIFE_WORKSHOP_SAVE_KEY, {}),
    readSave(db, userId, LIFE_MAJOR_SAVE_KEY, {}),
  ]);
  const bonuses = equippedMiningBonuses(parseV2SkillsState(skillsRaw).equipped);
  const workshop = parseLifeWorkshopState(workshopRaw);
  const toolTier = workshop.tools.mining;
  const autoState = parseAutoGatheringState(autoRaw);
  const activeAutoActivity = activeAutoGatheringActivity({
    woodcutting: parseAutoGatheringState(woodcuttingAutoRaw),
    mining: autoState,
  });
  const reservation = await autoGatheringReservationStatus(
    db,
    userId,
    charSave,
    activeAutoActivity !== null,
  );
  return Response.json({
    ok: true,
    serverNow: Date.now(),
    materials: miningMaterialBalances(charSave.materials),
    log: parseMiningLog(logRaw),
    failureReductionPct: bonuses.failureReductionPct,
    durationReductionPct:
      bonuses.durationReductionPct + LIFE_TOOL_DURATION_REDUCTION_PCT[toolTier],
    autoSession: autoState.session,
    siteUpkeep: workshop.siteUpkeep ?? {},
    // 화면이 이번 등급에 보조품이 적용되는지 보여 주는 데 쓴다.
    lifeAids: lifeAidClientState(workshop.crafting),
    lifeRenown: lifeRenownFromSave(lifeMajorRaw),
    activeAutoActivity,
    ...reservation,
  });
}
