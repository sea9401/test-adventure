import "server-only";

import { EQUIPMENT_CODEX_KEY } from "@/adventure/data/v2/equipmentCodex";
import { MASTERY_TOWER_SAVE_KEY } from "@/adventure/data/v2/masteryTower";
import { COOKING_SAVE_KEY } from "@/adventure/v2/cooking/state";
import { FARM_SAVE_KEY } from "@/adventure/v2/farm";
import { FISHING_PROGRESS_KEY } from "@/adventure/v2/fishingProgression";
import { LIFE_FIELD_RECORDS_KEY } from "@/adventure/v2/lifeFieldRecords";
import { LIFE_REQUESTS_SAVE_KEY } from "@/adventure/v2/lifeRequests";
import { LIFE_WORKSHOP_SAVE_KEY } from "@/adventure/v2/lifeWorkshop";
import { MINING_LOG_KEY } from "@/adventure/v2/miningSession";
import { WOODCUTTING_LOG_KEY } from "@/adventure/v2/woodcuttingSession";
import { readSavesByName, type DbExecutor } from "@/lib/server/savesKv";

// 퀘스트 판정이 "잠그지 않고 읽기만 하는" 세이브 목록. 조회·수령 라우트와 이벤트 집계가
// 같은 목록을 각자 한 건씩 읽던 것을 여기로 모았다. 이름은 buildQuestCtx 와
// buildRepeatSignals 의 인자 이름과 같아서 결과를 그대로 펼쳐 넘길 수 있다.
// 판정 재료가 늘면 이 목록에만 더한다.

/** 반복(일일·주간) 퀘스트 신호 재료 — buildRepeatSignals 입력. */
const REPEAT_SIGNAL_SAVE_KEYS = {
  advLogRaw: "adventure-log.v2",
  farmRaw: FARM_SAVE_KEY,
  woodcuttingRaw: WOODCUTTING_LOG_KEY,
  miningRaw: MINING_LOG_KEY,
  craftingRaw: "crafting.v2",
} as const;

/** 가이드 퀘스트 판정 재료 — buildQuestCtx 입력 중 잠그지 않는 것 전부. */
const QUEST_JUDGE_SAVE_KEYS = {
  ...REPEAT_SIGNAL_SAVE_KEYS,
  proficiencyRaw: "proficiency.v2",
  skillsRaw: "skills.v2",
  fishingProgressRaw: FISHING_PROGRESS_KEY,
  equipmentCodexRaw: EQUIPMENT_CODEX_KEY,
  masteryTowerRaw: MASTERY_TOWER_SAVE_KEY,
  cookingRaw: COOKING_SAVE_KEY,
  lifeWorkshopRaw: LIFE_WORKSHOP_SAVE_KEY,
  lifeRequestsRaw: LIFE_REQUESTS_SAVE_KEY,
  lifeFieldRecordsRaw: LIFE_FIELD_RECORDS_KEY,
} as const;

export type RepeatSignalSaves = Record<
  keyof typeof REPEAT_SIGNAL_SAVE_KEYS,
  Record<string, unknown>
>;
export type QuestJudgeSaves = Record<
  keyof typeof QUEST_JUDGE_SAVE_KEYS,
  Record<string, unknown>
>;

export function readRepeatSignalSaves(
  executor: DbExecutor,
  userId: string,
): Promise<RepeatSignalSaves> {
  return readSavesByName(executor, userId, REPEAT_SIGNAL_SAVE_KEYS);
}

export function readQuestJudgeSaves(
  executor: DbExecutor,
  userId: string,
): Promise<QuestJudgeSaves> {
  return readSavesByName(executor, userId, QUEST_JUDGE_SAVE_KEYS);
}
