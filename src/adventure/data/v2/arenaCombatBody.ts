// 아레나용 전투 상태 보관(건의 #1013).
//
// 전직하면 레벨과 성장 스탯이 1부터 다시 시작한다. 그래서 생활 직업(Lv.1)으로 머무는 동안에는
// 아레나 방어가 성립하지 않고, 상대는 세팅을 시험할 수 없었다. Lv.100 전투 직업에서 전직할 때 그
// 순간의 직업·레벨·성장을 `character.v2`의 arenaCombatBody에 자동으로 남기고, 지금 레벨이 100보다
// 낮으면 아레나 공격·방어·본선이 이 상태로 싸운다. 수행 한계와 숙련도는 늘 지금 값을 쓴다.
//
// 플레이어가 저장 시점을 고르게 하지 않는다. 고를 수 있으면 Lv.1일 때 저장해 같은 문제를 만들 수 있다.

import { V2_LEVEL_CAP } from "./coreLoopConfig";
import type { V2ProficiencyState } from "./proficiency";
import { V2_JOB_CATALOG, jobIdFromLegacy, rejobRequiredLevel } from "./v2JobCatalog";
import { parseV2Class } from "./classes";

/** 전직할 때 초기화되는 한 생애의 성장. 값 검증은 전투 입력을 만들 때 parseProficiency가 한다. */
const LIFE_GROWTH_FIELDS = [
  "lifeStartStats",
  "grown",
  "lifeResourceGrowth",
  "emblemCycleGrowth",
  "liberationCycleGrowth",
] as const satisfies readonly (keyof V2ProficiencyState)[];

export type ArenaCombatBody = {
  class: string;
  specChoice: string | null;
  level: number;
  growth: Pick<V2ProficiencyState, (typeof LIFE_GROWTH_FIELDS)[number]>;
};

type CharacterLike = {
  class?: unknown;
  specChoice?: unknown;
  level?: unknown;
  arenaCombatBody?: unknown;
};

function levelOf(character: CharacterLike): number {
  return typeof character.level === "number" && Number.isFinite(character.level)
    ? Math.max(1, Math.floor(character.level))
    : 1;
}

function jobIdOf(character: CharacterLike): string {
  return jobIdFromLegacy(
    parseV2Class(character.class),
    typeof character.specChoice === "string" ? character.specChoice : null,
  );
}

/** 전직 직전 상태가 보관 대상(Lv.100 전투 직업)이면 보관할 값을, 아니면 null을 돌려준다. */
export function captureArenaCombatBody(
  character: CharacterLike,
  prof: V2ProficiencyState,
): ArenaCombatBody | null {
  const level = levelOf(character);
  if (level < V2_LEVEL_CAP || rejobRequiredLevel(jobIdOf(character)) < V2_LEVEL_CAP) return null;
  return {
    class: parseV2Class(character.class),
    specChoice: typeof character.specChoice === "string" ? character.specChoice : null,
    level,
    growth: {
      lifeStartStats: prof.lifeStartStats,
      grown: prof.grown,
      lifeResourceGrowth: prof.lifeResourceGrowth,
      emblemCycleGrowth: prof.emblemCycleGrowth,
      liberationCycleGrowth: prof.liberationCycleGrowth,
    },
  };
}

function storedBody(character: CharacterLike): ArenaCombatBody | null {
  const raw = character.arenaCombatBody as Partial<ArenaCombatBody> | null | undefined;
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.class !== "string" || !raw.growth || typeof raw.growth !== "object") return null;
  if (levelOf(raw) < V2_LEVEL_CAP) return null;
  return {
    class: raw.class,
    specChoice: typeof raw.specChoice === "string" ? raw.specChoice : null,
    level: levelOf(raw),
    growth: raw.growth,
  };
}

/** 지금 아레나에서 쓰이는 보관 상태. 지금 레벨이 100이거나 보관한 것이 없으면 null. */
export function activeArenaCombatBody(character: unknown): ArenaCombatBody | null {
  if (!character || typeof character !== "object") return null;
  return levelOf(character) >= V2_LEVEL_CAP ? null : storedBody(character);
}

/** 아레나에서 싸우는 캐릭터. 보관 상태를 쓰면 직업과 레벨만 바뀌고 나머지 저장값은 그대로다. */
export function arenaCharacter<T>(character: T): T {
  const body = activeArenaCombatBody(character);
  return body
    ? { ...character, class: body.class, specChoice: body.specChoice, level: body.level }
    : character;
}

/** 아레나에서 싸우는 성장 상태. `character`에는 보관 상태를 입히기 전의 저장값을 넘긴다. */
export function arenaProficiency<T>(character: unknown, proficiencyRaw: T): T {
  const body = activeArenaCombatBody(character);
  if (!body) return proficiencyRaw;
  const next: Record<string, unknown> = { ...proficiencyRaw, growthScaleVersion: 1 };
  // 보관할 때 없던 값은 지금 생애의 값이 섞이지 않게 비운다.
  for (const field of LIFE_GROWTH_FIELDS) next[field] = body.growth[field];
  return next as T;
}

export type ArenaCombatBodySummary = {
  level: number;
  /** 보관한 상태로 싸우면 그 직업 이름. 지금 상태 그대로 싸우면 null. */
  storedJobName: string | null;
};

/** 아레나 세팅 화면의 안내용. Lv.100이면 지금 상태로 싸우므로 null. */
export function arenaCombatBodySummary(character: unknown): ArenaCombatBodySummary | null {
  if (!character || typeof character !== "object") return null;
  const level = levelOf(character);
  if (level >= V2_LEVEL_CAP) return null;
  const body = storedBody(character);
  return {
    level,
    storedJobName: body ? (V2_JOB_CATALOG[jobIdOf(body)]?.name ?? "전투 직업") : null,
  };
}
