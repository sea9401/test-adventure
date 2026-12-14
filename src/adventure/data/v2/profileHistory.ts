// 프로필 "모험 이력" — 기존 기록에서 모으는 이력과, 따로 적는 사건 종류.
// 설계: docs/superpowers/specs/2026-12-10-profile-adventure-history-design.md
//
// 날짜가 이미 남는 것(가입일·칭호 획득 시각·트로피 달성 시각·아레나 대회 순위)은 원래 자리에서 읽고,
// 어디에도 시각이 남지 않는 세 가지(캐릭터 생성·7차 전직·탑 100층)만 character_milestones 에 적는다.

import {
  LIFE_GRAND_TITLE_ID,
  LIFE_GRAND_TOTAL_TITLE_ID,
  TITLES,
} from "@/adventure/data/titles";
import { kstDayKey } from "@/lib/kst";
import { arenaChampionshipBadgeForPlacement } from "./arenaChampionshipBadges";
import { codexMasteryTrophyDefinition } from "./codexMasteryTrophies";
import { DEEP_STAGE_TITLE_IDS } from "./dungeonDeepStage";
import { UNEXPLORED_BOSS_RISK_TITLE_IDS } from "./unexploredBossRisk";
import { EXPLORATION_GRADE_TITLE_IDS } from "./unexploredGrade";
import { V2_JOB_CATALOG } from "./v2JobCatalog";

/** character_milestones.kind — 다른 기록 어디에도 시각이 남지 않아 그 순간 적는 사건. */
export type CharacterMilestoneKind =
  | "character_created"
  | "tier7_job"
  | "mastery_tower_100";

export type ProfileHistoryKind = "job" | "record" | "arena" | "trophy" | "limited";
export type ArenaMedal = "gold" | "silver" | "bronze";

export type ProfileHistoryEntry = {
  at: string;
  kind: ProfileHistoryKind;
  medal?: ArenaMedal;
  label: string;
  sub: string | null;
};

export type ProfileHistory = {
  start: { at: string; beta: boolean };
  /** 최신순. */
  entries: ProfileHistoryEntry[];
  /** 기록을 시작하기 전에 달성해 날짜가 없는 이력. */
  undated: string[];
};

export type ProfileHistorySources = {
  userCreatedAt: Date;
  milestones: { kind: CharacterMilestoneKind; ref: string; occurredAt: Date }[];
  /** adventure-log.v2 의 titles 그대로(칭호 id → { obtainedAt: ms }). */
  titles: Record<string, unknown>;
  jobHistory: readonly string[];
  towerLifetimeBestFloor: number;
  trophies: { trophyId: string; legendaryAt: string | null }[];
  arena: { placement: string; completedAt: Date }[];
};

/** 이보다 먼저 가입한 계정은 베타(2026-06-27~07-30) 참여자. 정식 오픈은 08-01. */
export const BETA_START_CUTOFF = new Date("2026-08-01T00:00:00+09:00");

const UNEXPLORED_BOSS_LABELS: Record<string, string> = {
  v2_unexplored_tracking_weapon: "추적 병기 처치",
  v2_unexplored_toxic_blood_lord: "독혈 군주 처치",
  v2_unexplored_glacial_colossus: "빙하 거수 처치",
  v2_unexplored_invincible_fortress: "불괴의 성채 처치",
  v2_unexplored_immortal_berserker: "불멸의 광전왕 처치",
  v2_unexplored_skyward_crystal_eye: "천공의 수정안 처치",
  v2_unexplored_unreached_king: "미답의 왕 처치",
};

const LIFE_LABELS: Record<keyof typeof LIFE_GRAND_TITLE_ID, string> = {
  farming: "농사",
  woodcutting: "벌목",
  mining: "채광",
  fishing: "낚시",
  cooking: "요리",
};

const LIMITED_TITLE_IDS = [
  "winter_wanderer",
  "winter_trailblazer",
  "winter_finisher",
  "xmas_waiting",
  "xmas_tree_decorator",
  "xmas_gift_wrapper",
] as const;

type HistoryTitle = { kind: "record" | "limited"; label: string };

function record(label: string): HistoryTitle {
  return { kind: "record", label };
}

/** 모험 이력에 넣는 칭호와 줄 제목. 한정 칭호의 줄 제목은 칭호 이름이다. */
export const PROFILE_HISTORY_TITLES: Readonly<Record<string, HistoryTitle>> =
  Object.freeze({
    ...Object.fromEntries(
      Object.entries(UNEXPLORED_BOSS_LABELS).map(([id, label]) => [id, record(label)]),
    ),
    ...Object.fromEntries(
      Object.entries(EXPLORATION_GRADE_TITLE_IDS).map(([n, id]) => [
        id,
        record(`미개척지 탐사 등급 ${n}`),
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(UNEXPLORED_BOSS_RISK_TITLE_IDS).map(([n, id]) => [
        id,
        record(`미개척지 보스 위험도 ${n}`),
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(DEEP_STAGE_TITLE_IDS.storm).map(([n, id]) => [
        id,
        record(`폭풍 원정 심층 ${n}단계`),
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(DEEP_STAGE_TITLE_IDS.sanctuary).map(([n, id]) => [
        id,
        record(`태초의 성소 심층 ${n}단계`),
      ]),
    ),
    ach_mastery_tower_peak: record("숙련의 탑 50층"),
    ach_frontier_end: record("탐사 깊이 72"),
    ...Object.fromEntries(
      (Object.keys(LIFE_LABELS) as (keyof typeof LIFE_LABELS)[]).map((life) => [
        LIFE_GRAND_TITLE_ID[life],
        record(`${LIFE_LABELS[life]} 거장 10등급`),
      ]),
    ),
    [LIFE_GRAND_TOTAL_TITLE_ID]: record("생활의 거장"),
    ...Object.fromEntries(
      LIMITED_TITLE_IDS.map((id) => [
        id,
        { kind: "limited", label: TITLES[id]?.name ?? id } satisfies HistoryTitle,
      ]),
    ),
  });

const ARENA_LABELS: Record<string, string> = {
  "1위": "아레나 챔피언십 우승",
  "2위": "아레나 챔피언십 준우승",
  "3위": "아레나 챔피언십 3위",
};

/** 기록하는 탑 층. 저장 종류가 mastery_tower_100이라 탑이 150층으로 늘어도 100층 그대로다. */
const TOWER_RECORD_FLOOR = 100;
const TOWER_TOP_LABEL = `숙련의 탑 ${TOWER_RECORD_FLOOR}층`;

// 같은 시각이면 이 순서로 놓아 결과가 흔들리지 않게 한다.
const KIND_ORDER: Record<ProfileHistoryKind, number> = {
  job: 0,
  arena: 1,
  record: 2,
  trophy: 3,
  limited: 4,
};

function isTier7Job(jobId: string): boolean {
  return V2_JOB_CATALOG[jobId]?.tier === 7;
}

function jobName(jobId: string): string {
  return V2_JOB_CATALOG[jobId]?.name ?? jobId;
}

function obtainedAtOf(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const value = (raw as { obtainedAt?: unknown }).obtainedAt;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function titleEntries(titles: Record<string, unknown>): ProfileHistoryEntry[] {
  const entries: ProfileHistoryEntry[] = [];
  for (const [id, raw] of Object.entries(titles)) {
    const def = PROFILE_HISTORY_TITLES[id];
    const title = TITLES[id];
    const obtainedAt = obtainedAtOf(raw);
    if (!def || !title || obtainedAt === null) continue;
    entries.push({
      at: new Date(obtainedAt).toISOString(),
      kind: def.kind,
      label: def.label,
      sub:
        def.kind === "limited"
          ? `한정 칭호 · ${title.condition}`
          : `칭호 ${title.name}`,
    });
  }
  return entries;
}

function arenaEntries(arena: ProfileHistorySources["arena"]): ProfileHistoryEntry[] {
  return arena.flatMap(({ placement, completedAt }) => {
    const medal = arenaChampionshipBadgeForPlacement(placement);
    const label = ARENA_LABELS[placement];
    if (!medal || !label) return [];
    return [{ at: completedAt.toISOString(), kind: "arena" as const, medal, label, sub: null }];
  });
}

function trophyEntries(
  trophies: ProfileHistorySources["trophies"],
): ProfileHistoryEntry[] {
  return trophies.flatMap(({ trophyId, legendaryAt }) => {
    const def = codexMasteryTrophyDefinition(trophyId);
    const at = legendaryAt ? Date.parse(legendaryAt) : Number.NaN;
    if (!def || !Number.isFinite(at)) return [];
    return [
      {
        at: new Date(at).toISOString(),
        kind: "trophy" as const,
        label: `트로피 ${def.title}`,
        sub: "전설 등급 달성",
      },
    ];
  });
}

export function buildProfileHistory(src: ProfileHistorySources): ProfileHistory {
  const created = src.milestones.find((m) => m.kind === "character_created");
  const beta = src.userCreatedAt.getTime() < BETA_START_CUTOFF.getTime();
  const startAt = beta ? src.userCreatedAt : (created?.occurredAt ?? src.userCreatedAt);

  const recordedTier7 = new Set(
    src.milestones.filter((m) => m.kind === "tier7_job").map((m) => m.ref),
  );
  const towerRecorded = src.milestones.some((m) => m.kind === "mastery_tower_100");

  const milestoneEntries = src.milestones.flatMap((m): ProfileHistoryEntry[] => {
    if (m.kind === "tier7_job") {
      return [
        {
          at: m.occurredAt.toISOString(),
          kind: "job" as const,
          label: `7차 ${jobName(m.ref)} 전직`,
          sub: null,
        },
      ];
    }
    if (m.kind === "mastery_tower_100") {
      return [
        { at: m.occurredAt.toISOString(), kind: "record" as const, label: TOWER_TOP_LABEL, sub: null },
      ];
    }
    return [];
  });

  const entries = [
    ...milestoneEntries,
    ...titleEntries(src.titles),
    ...arenaEntries(src.arena),
    ...trophyEntries(src.trophies),
  ].sort(
    (a, b) =>
      Date.parse(b.at) - Date.parse(a.at) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind],
  );

  const undated = src.jobHistory
    .filter((jobId) => isTier7Job(jobId) && !recordedTier7.has(jobId))
    .map((jobId) => `7차 ${jobName(jobId)}`);
  if (!towerRecorded && src.towerLifetimeBestFloor >= TOWER_RECORD_FLOOR) {
    undated.push(TOWER_TOP_LABEL);
  }

  return { start: { at: startAt.toISOString(), beta }, entries, undated };
}

/** 이번 전직을 7차 전직 기록으로 남길지 — 7차 직업이고 전에 해 본 적이 없을 때만 그 직업 id. */
export function tier7MilestoneJobId(
  targetJobId: string,
  priorJobHistory: readonly string[],
): string | null {
  return isTier7Job(targetJobId) && !priorJobHistory.includes(targetJobId)
    ? targetJobId
    : null;
}

/** 숙련의 탑 100층을 처음 깼는지. */
export function reachedMasteryTowerFloor100(prevBest: number, nextBest: number): boolean {
  return prevBest < TOWER_RECORD_FLOOR && nextBest >= TOWER_RECORD_FLOOR;
}

/** KST 날짜를 "2026.12.21"로. */
export function formatHistoryDate(iso: string): string {
  return kstDayKey(new Date(iso)).replaceAll("-", ".");
}

/** KST 날짜로 오늘 - 시작일 + 1. */
export function daysSinceStart(startIso: string, now: Date): number {
  const dayMs = (key: string) => Date.parse(`${key}T00:00:00Z`);
  const days =
    (dayMs(kstDayKey(now)) - dayMs(kstDayKey(new Date(startIso)))) / 86_400_000;
  return Math.max(1, Math.round(days) + 1);
}
