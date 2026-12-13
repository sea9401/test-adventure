// HP 성장 단계: 콘텐츠 다섯 곳의 목표를 이룰 때마다 한 단계씩 열리고, 열린 단계 수만큼 레벨업 HP 범위가 넓어진다.
//   식은 statGrowth.ts의 lifeResourceRangesForProficiency, 서버 재계산은 src/lib/server/hpGrowthStages.ts.
//   설계: docs/superpowers/specs/2026-12-12-hp-stages-final-boss-design.md 3절.

export const HP_GROWTH_STAGE_IDS = ["tower", "sanctuary", "storm", "personal_boss", "final_boss"] as const;
export type HpGrowthStageId = (typeof HP_GROWTH_STAGE_IDS)[number];

export const HP_GROWTH_SAVE_KEY = "hp-growth-stages.v1";

/**
 * 단계 하나가 레벨업 HP 범위를 올리는 양 = 여섯 스탯 숙련도 평균 ÷ 이 값.
 * 처음에는 스탯 성장 선형 항과 같은 20만이었고, 숙련도 차이가 HP에 드러나도록 2026-12-13에 4배(5만)로 키웠다.
 */
export const HP_GROWTH_STAGE_MASTERY_SCALE = 50_000;

/** 숙련의 탑 최고 층, 태초의 성소·폭풍 원정 누적 완주. */
export const HP_GROWTH_GOALS = { towerFloor: 70, sanctuaryClears: 80, stormClears: 100 } as const;

export type HpGrowthProgress = {
  towerBestFloor: number;
  sanctuaryClears: number;
  stormClears: number;
  /** 미개척지 개인 보스 여섯 가운데 하나라도 처치했는가. */
  personalBossDefeated: boolean;
  finalBossDefeated: boolean;
};

export type HpGrowthSave = {
  unlocked: HpGrowthStageId[];
  unlockedAt: Partial<Record<HpGrowthStageId, number>>;
  /** 열렸다고 화면에 한 번 알린 단계. */
  notified: HpGrowthStageId[];
};

export type HpGrowthStageRow = {
  id: HpGrowthStageId;
  label: string;
  current: number;
  goal: number;
  done: boolean;
};

const LABELS: Record<HpGrowthStageId, string> = {
  tower: "숙련의 탑",
  sanctuary: "태초의 성소",
  storm: "폭풍 원정",
  personal_boss: "미개척지 개인 보스",
  final_boss: "미답의 왕",
};

function count(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function knownStages(raw: unknown): HpGrowthStageId[] {
  if (!Array.isArray(raw)) return [];
  return HP_GROWTH_STAGE_IDS.filter((id) => raw.includes(id));
}

export function parseHpGrowthSave(raw: unknown): HpGrowthSave {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { unlocked: [], unlockedAt: {}, notified: [] };
  const source = raw as { unlocked?: unknown; unlockedAt?: unknown; notified?: unknown };
  const unlocked = knownStages(source.unlocked);
  const times = source.unlockedAt && typeof source.unlockedAt === "object" ? (source.unlockedAt as Record<string, unknown>) : {};
  const unlockedAt: HpGrowthSave["unlockedAt"] = {};
  for (const id of unlocked) {
    const at = times[id];
    if (typeof at === "number" && Number.isFinite(at)) unlockedAt[id] = at;
  }
  return { unlocked, unlockedAt, notified: knownStages(source.notified).filter((id) => unlocked.includes(id)) };
}

/** 지금 기록만으로 이룬 단계. 한 번 열린 단계를 지키는 것은 mergeHpGrowthStages가 한다. */
export function hpGrowthStages(progress: HpGrowthProgress): HpGrowthStageId[] {
  const reached: Record<HpGrowthStageId, boolean> = {
    tower: count(progress.towerBestFloor) >= HP_GROWTH_GOALS.towerFloor,
    sanctuary: count(progress.sanctuaryClears) >= HP_GROWTH_GOALS.sanctuaryClears,
    storm: count(progress.stormClears) >= HP_GROWTH_GOALS.stormClears,
    personal_boss: progress.personalBossDefeated === true,
    final_boss: progress.finalBossDefeated === true,
  };
  return HP_GROWTH_STAGE_IDS.filter((id) => reached[id]);
}

export function mergeHpGrowthStages(
  save: HpGrowthSave,
  progress: HpGrowthProgress,
  now: number,
): { save: HpGrowthSave; newlyUnlocked: HpGrowthStageId[] } {
  const reached = hpGrowthStages(progress);
  const newlyUnlocked = reached.filter((id) => !save.unlocked.includes(id));
  if (newlyUnlocked.length === 0) return { save, newlyUnlocked };
  const unlockedAt = { ...save.unlockedAt };
  for (const id of newlyUnlocked) unlockedAt[id] = now;
  return {
    save: { ...save, unlocked: HP_GROWTH_STAGE_IDS.filter((id) => save.unlocked.includes(id) || newlyUnlocked.includes(id)), unlockedAt },
    newlyUnlocked,
  };
}

export function hpGrowthStageRows(save: HpGrowthSave, progress: HpGrowthProgress): HpGrowthStageRow[] {
  const values: Record<HpGrowthStageId, [number, number]> = {
    tower: [count(progress.towerBestFloor), HP_GROWTH_GOALS.towerFloor],
    sanctuary: [count(progress.sanctuaryClears), HP_GROWTH_GOALS.sanctuaryClears],
    storm: [count(progress.stormClears), HP_GROWTH_GOALS.stormClears],
    personal_boss: [progress.personalBossDefeated ? 1 : 0, 1],
    final_boss: [progress.finalBossDefeated ? 1 : 0, 1],
  };
  return HP_GROWTH_STAGE_IDS.map((id) => ({ id, label: LABELS[id], current: values[id][0], goal: values[id][1], done: save.unlocked.includes(id) }));
}
