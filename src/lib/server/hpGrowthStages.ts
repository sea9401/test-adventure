// HP 성장 단계의 서버 재계산. 레벨이 오르기 직전과 캐릭터 화면을 열 때 부른다.
//   호출부는 character.v2를 먼저 잠근 트랜잭션 안에서 불러야 한다(같은 사용자의 요청이 줄을 서므로 이 키는 따로 잠그지 않는다).
import {
  HP_GROWTH_SAVE_KEY,
  mergeHpGrowthStages,
  parseHpGrowthSave,
  type HpGrowthProgress,
  type HpGrowthSave,
  type HpGrowthStageId,
} from "@/adventure/data/v2/hpGrowthStages";
import { MASTERY_TOWER_SAVE_KEY } from "@/adventure/data/v2/masteryTower";
import { SANCTUARY_SAVE_KEY } from "@/adventure/data/v2/sanctuaryDungeon";
import { STORM_EXPEDITION_SAVE_KEY } from "@/adventure/data/v2/stormExpedition";
import { UNEXPLORED_BOSS_IDS } from "@/adventure/data/v2/unexploredBosses";
import { readSaves, upsertSave, type DbExecutor } from "./savesKv";

function field(raw: unknown, key: string): unknown {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>)[key] : undefined;
}

function count(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

/** 저장 원본에서 다섯 목표의 진행도를 읽는다. 저장이 없거나 깨졌으면 그 항목은 0·미처치다. */
export function hpGrowthProgressFromSaves(saves: {
  tower?: unknown;
  sanctuary?: unknown;
  storm?: unknown;
  /** character.v2의 unexplored */
  unexplored?: unknown;
}): HpGrowthProgress {
  const achievements = field(saves.unexplored, "achievementIds");
  const defeated = new Set(Array.isArray(achievements) ? achievements : []);
  return {
    towerBestFloor: count(field(saves.tower, "lifetimeBestFloor")),
    sanctuaryClears: count(field(saves.sanctuary, "clears")),
    stormClears: count(field(saves.storm, "clears")),
    personalBossDefeated: UNEXPLORED_BOSS_IDS.some((bossId) => defeated.has(`defeat_${bossId}`)),
    finalBossDefeated: field(field(saves.unexplored, "finalBoss"), "defeated") === true,
  };
}

export type ResolvedHpGrowthStages = {
  /** 열린 단계 수(0~5). lifeResourceRangesForProficiency의 셋째 인자로 넘긴다. */
  count: number;
  save: HpGrowthSave;
  progress: HpGrowthProgress;
  newlyUnlocked: HpGrowthStageId[];
};

export async function resolveHpGrowthStages(
  executor: DbExecutor,
  userId: string,
  /** character.v2 저장. unexplored(개인 보스 업적, 최종 우두머리 처치)만 읽는다. */
  charSave: object,
  now: number,
): Promise<ResolvedHpGrowthStages> {
  const saves = await readSaves(executor, userId, {
    [MASTERY_TOWER_SAVE_KEY]: null,
    [SANCTUARY_SAVE_KEY]: null,
    [STORM_EXPEDITION_SAVE_KEY]: null,
    [HP_GROWTH_SAVE_KEY]: null,
  } as Record<string, unknown>);
  const progress = hpGrowthProgressFromSaves({
    tower: saves[MASTERY_TOWER_SAVE_KEY],
    sanctuary: saves[SANCTUARY_SAVE_KEY],
    storm: saves[STORM_EXPEDITION_SAVE_KEY],
    unexplored: field(charSave, "unexplored"),
  });
  const merged = mergeHpGrowthStages(parseHpGrowthSave(saves[HP_GROWTH_SAVE_KEY]), progress, now);
  if (merged.newlyUnlocked.length > 0) await upsertSave(executor, userId, HP_GROWTH_SAVE_KEY, merged.save);
  return { count: merged.save.unlocked.length, save: merged.save, progress, newlyUnlocked: merged.newlyUnlocked };
}
