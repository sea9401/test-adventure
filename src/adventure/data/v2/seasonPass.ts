import {
  mergeAdventureRewards,
  type AdventureReward,
} from "./adventureRewards";
import {
  EMBLEM_BOX_ITEM_ID,
  ENCHANT_SCROLL_ITEM_ID,
  QUALITY_REROLL_TICKET_ITEM_ID,
} from "./museunCashItems";
import {
  REPEAT_QUESTS,
  deriveRepeatViews,
  periodStartMs,
  type RepeatSave,
  type RepeatScope,
  type RepeatSignals,
} from "./v2RepeatQuests";

// 시즌 패스 — 일일·주간 퀘스트를 채우면 경험치가 쌓이고, 단계마다 모험 주화와 아이템을 받는다.
// 시즌 설정(기간, 단계표, 보상표, 퀘스트별 경험치)은 이 파일 하나에 둔다.

export const SEASON_PASS_SAVE_KEY = "season-pass.v1";
/** 첫 시즌이 시작하는 한국 날짜(월요일 0시). 시즌은 여기서부터 쉬는 주 없이 이어진다. */
export const SEASON_PASS_FIRST_START_KST = "2026-12-14";
export const SEASON_PASS_WEEKS = 8;
/** 첫 시즌만 시작 주를 여유 주로 더해 9주다. 배포일에 열고 다음 주부터 8주를 센다(운영자 결정 2026-12-14). */
export const SEASON_PASS_FIRST_SEASON_WEEKS = SEASON_PASS_WEEKS + 1;
/** 아이템 보상이 있는 본 구간. */
export const SEASON_PASS_MAIN_LEVELS = 50;
/** 주화만 주는 꼬리 구간까지 합친 마지막 단계. */
export const SEASON_PASS_MAX_LEVEL = 75;
export const SEASON_PASS_XP_PER_LEVEL = 100;
/** 퀘스트 하나를 채웠을 때의 경험치. 따로 상한은 없다(퀘스트 수가 상한). */
export const SEASON_PASS_QUEST_XP: Record<RepeatScope, number> = {
  daily: 20,
  weekly: 100,
};
/** 시즌이 끝난 뒤 받지 않은 보상을 받을 수 있는 기간. */
export const SEASON_PASS_CLAIM_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const SEASON_MS = SEASON_PASS_WEEKS * WEEK_MS;
const FIRST_SEASON_MS = SEASON_PASS_FIRST_SEASON_WEEKS * WEEK_MS;
const FIRST_START_MS = periodStartMs(SEASON_PASS_FIRST_START_KST);

/** 시즌 번호 → 그 시즌의 한정 칭호. 정해지지 않은 시즌에는 주화 상점에 칭호 칸이 없다. */
const SEASON_PASS_TITLE_IDS: Record<number, string> = {
  1: "season_pass_1",
};

export type SeasonPassSeason = {
  id: string;
  number: number;
  startsAt: number;
  endsAt: number;
  /** 이 시각 전까지 받지 않은 보상을 받을 수 있다. */
  claimUntil: number;
};

function seasonByNumber(number: number): SeasonPassSeason | null {
  if (!Number.isSafeInteger(number) || number < 1) return null;
  const startsAt =
    number === 1 ? FIRST_START_MS : FIRST_START_MS + FIRST_SEASON_MS + (number - 2) * SEASON_MS;
  const endsAt = startsAt + (number === 1 ? FIRST_SEASON_MS : SEASON_MS);
  return {
    id: `s${number}`,
    number,
    startsAt,
    endsAt,
    claimUntil: endsAt + SEASON_PASS_CLAIM_GRACE_MS,
  };
}

/** 그 시각에 진행 중인 시즌. 첫 시즌 전이면 null. */
export function seasonPassSeasonAt(now: number): SeasonPassSeason | null {
  if (!Number.isFinite(now) || now < FIRST_START_MS) return null;
  const sinceSecond = now - FIRST_START_MS - FIRST_SEASON_MS;
  return seasonByNumber(sinceSecond < 0 ? 1 : Math.floor(sinceSecond / SEASON_MS) + 2);
}

/** 그 시즌의 길이(주). 첫 시즌만 여유 주가 있어 9주다. */
export function seasonPassSeasonWeeks(season: Pick<SeasonPassSeason, "startsAt" | "endsAt">): number {
  return Math.round((season.endsAt - season.startsAt) / WEEK_MS);
}

export function seasonPassSeasonById(id: string): SeasonPassSeason | null {
  const match = /^s([1-9]\d{0,5})$/.exec(id);
  return match ? seasonByNumber(Number(match[1])) : null;
}

export function seasonPassFirstStartsAt(): number {
  return FIRST_START_MS;
}

export function seasonPassLaunched(now: number): boolean {
  return now >= FIRST_START_MS;
}

export function seasonPassTitleId(seasonId: string): string | null {
  const season = seasonPassSeasonById(seasonId);
  return season ? (SEASON_PASS_TITLE_IDS[season.number] ?? null) : null;
}

export function seasonPassLevel(xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) return 0;
  return Math.min(
    SEASON_PASS_MAX_LEVEL,
    Math.floor(xp / SEASON_PASS_XP_PER_LEVEL),
  );
}

export type SeasonPassTrack = "basic" | "premium" | "newbie";
export const SEASON_PASS_TRACKS: readonly SeasonPassTrack[] = [
  "basic",
  "premium",
  "newbie",
];

/** 줄마다 보상이 있는 마지막 단계. 신규 줄은 본 구간까지만이다. */
export function seasonPassTrackMaxLevel(track: SeasonPassTrack): number {
  return track === "newbie" ? SEASON_PASS_MAIN_LEVELS : SEASON_PASS_MAX_LEVEL;
}

/** 본 구간의 5단계 주기 보상. 기본 줄과 프리미엄 줄이 같은 것을 한 벌씩 준다. */
function cycleItem(level: number, track: "basic" | "premium"): AdventureReward {
  switch ((level - 1) % 5) {
    case 0:
      return { kind: "cash_item", itemId: ENCHANT_SCROLL_ITEM_ID, count: 1 };
    case 1:
      return { kind: "bound_stamina_potion", count: 3 };
    case 2:
      return { kind: "mastery_certificate", count: 50 };
    case 3:
      return { kind: "rune_fragment", count: 10 };
    default:
      // 고비. 프리미엄 줄의 25·50단계는 품질 재굴림권이다.
      return track === "premium" && level % 25 === 0
        ? { kind: "cash_item", itemId: QUALITY_REROLL_TICKET_ITEM_ID, count: 1 }
        : { kind: "cash_item", itemId: EMBLEM_BOX_ITEM_ID, count: 1 };
  }
}

export type SeasonPassLevelReward = { coins: number; items: AdventureReward[] };

/** 그 줄의 그 단계 보상. 범위 밖이면 빈 보상. */
export function seasonPassRewards(
  track: SeasonPassTrack,
  level: number,
): SeasonPassLevelReward {
  if (
    !Number.isSafeInteger(level) ||
    level < 1 ||
    level > seasonPassTrackMaxLevel(track)
  ) {
    return { coins: 0, items: [] };
  }
  const main = level <= SEASON_PASS_MAIN_LEVELS;
  // 주화는 어느 단계에서나 프리미엄 줄이 기본 줄보다 많다(오너 결정 2026-12-14).
  if (track === "basic") {
    return {
      coins: main ? 20 : 40,
      items: main ? [cycleItem(level, "basic")] : [],
    };
  }
  if (track === "premium") {
    return {
      coins: main ? 50 : 100,
      items: main
        ? [
            cycleItem(level, "premium"),
            // 1·26단계에 지원 7일. 기존 지원 기간 뒤에 이어 붙는다.
            ...(level === 1 || level === 26
              ? [{ kind: "adventure_support_days" as const, days: 7 }]
              : []),
          ]
        : [],
    };
  }
  return {
    coins: 0,
    items: [
      { kind: "bound_stamina_potion", count: 2 },
      // 고비마다 따라잡기 보상. 성장 도약 패키지의 의뢰 보상(숙련 증서 5,000)을 옮긴 것이다.
      ...(level % 5 === 0
        ? [{ kind: "mastery_certificate" as const, count: 500 }]
        : []),
    ],
  };
}

type CreditedPeriod = { key: string; ids: string[] } | null;

export type SeasonPassProgress = {
  seasonId: string;
  xp: number;
  premium: boolean;
  /** 신규 줄 대상인가. 시즌을 시작할 때 정해지고 그 시즌 동안 바뀌지 않는다. */
  newbie: boolean;
  /** 줄마다 받은 마지막 단계. 수령은 늘 1단계부터 이어서 한다. */
  claimed: Record<SeasonPassTrack, number>;
  /** 경험치를 넣은 퀘스트. 주기 키가 바뀌면 새로 센다. */
  credited: Record<RepeatScope, CreditedPeriod>;
};

export type SeasonPassSave = { seasons: SeasonPassProgress[] };

function level(value: unknown, max: number): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(max, n) : 0;
}

function parseCredited(raw: unknown): CreditedPeriod {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { key?: unknown; ids?: unknown };
  if (typeof value.key !== "string" || !value.key) return null;
  return {
    key: value.key,
    ids: Array.isArray(value.ids)
      ? [...new Set(value.ids.filter((id): id is string => typeof id === "string"))]
      : [],
  };
}

function parseProgress(raw: unknown): SeasonPassProgress | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.seasonId !== "string" || !seasonPassSeasonById(value.seasonId)) {
    return null;
  }
  const xp = Math.floor(Number(value.xp));
  const claimed = (value.claimed ?? {}) as Record<string, unknown>;
  const credited = (value.credited ?? {}) as Record<string, unknown>;
  return {
    seasonId: value.seasonId,
    xp: Number.isFinite(xp) && xp > 0 ? xp : 0,
    premium: value.premium === true,
    newbie: value.newbie === true,
    claimed: {
      basic: level(claimed.basic, seasonPassTrackMaxLevel("basic")),
      premium: level(claimed.premium, seasonPassTrackMaxLevel("premium")),
      newbie: level(claimed.newbie, seasonPassTrackMaxLevel("newbie")),
    },
    credited: {
      daily: parseCredited(credited.daily),
      weekly: parseCredited(credited.weekly),
    },
  };
}

export function parseSeasonPassSave(raw: unknown): SeasonPassSave {
  const list =
    raw && typeof raw === "object"
      ? (raw as { seasons?: unknown }).seasons
      : null;
  if (!Array.isArray(list)) return { seasons: [] };
  const seen = new Set<string>();
  const seasons: SeasonPassProgress[] = [];
  for (const entry of list) {
    const progress = parseProgress(entry);
    if (!progress || seen.has(progress.seasonId)) continue;
    seen.add(progress.seasonId);
    seasons.push(progress);
  }
  return { seasons };
}

function claimable(progress: SeasonPassProgress, now: number): boolean {
  const season = seasonPassSeasonById(progress.seasonId);
  return season !== null && now < season.claimUntil;
}

/** 수령 유예가 끝난 시즌을 뺀다. 뺄 것이 없으면 같은 객체를 돌려준다. */
function prune(save: SeasonPassSave, now: number): SeasonPassSave {
  const seasons = save.seasons.filter((progress) => claimable(progress, now));
  return seasons.length === save.seasons.length ? save : { seasons };
}

/** 진행 중인 시즌이 있는데 이 저장이 아직 그 시즌을 시작하지 않았는가. */
export function seasonPassNeedsStart(save: SeasonPassSave, now: number): boolean {
  const season = seasonPassSeasonAt(now);
  return (
    season !== null &&
    !save.seasons.some((progress) => progress.seasonId === season.id)
  );
}

/**
 * 진행 중인 시즌을 시작한다(그 시즌에 처음 접속했을 때). 신규 줄 대상 여부는 이때 정한다.
 * 이미 시작했거나 시즌이 없으면 같은 저장을 돌려준다.
 */
export function startSeasonPass(
  save: SeasonPassSave,
  now: number,
  newbie: boolean,
): SeasonPassSave {
  const season = seasonPassSeasonAt(now);
  if (!season || !seasonPassNeedsStart(save, now)) return save;
  return {
    seasons: [
      ...save.seasons,
      {
        seasonId: season.id,
        xp: 0,
        premium: false,
        newbie,
        claimed: { basic: 0, premium: 0, newbie: 0 },
        credited: { daily: null, weekly: null },
      },
    ],
  };
}

/**
 * 채워진 일일·주간 퀘스트의 경험치를 넣는다.
 *
 * repeat 는 퀘스트 저장이다. 이번 주기에서 새로 채운 것과, 주기가 넘어가며 남긴 완료
 * 목록(finished)에서 아직 넣지 못한 것이 들어간다. 주기는 오래된 것부터 보고, 이미 더
 * 뒤의 주기를 넣었으면 앞의 주기는 건너뛴다(같은 목록을 다시 읽어도 두 번 넣지 않는다).
 * 경험치는 그 주기가 시작한 시각의 시즌에 넣는다(시즌 마지막 날의 퀘스트는 그 시즌 것).
 * 시작하지 않은 시즌과 수령 유예가 끝난 시즌에는 넣지 않는다.
 */
export function creditSeasonPassXp(input: {
  save: SeasonPassSave;
  repeat: RepeatSave;
  signals: RepeatSignals;
  now: number;
}): { save: SeasonPassSave; gained: number; changed: boolean } {
  const pruned = prune(input.save, input.now);
  let seasons = pruned.seasons;
  let gained = 0;
  const views = deriveRepeatViews(input.repeat, input.signals);
  for (const scope of ["daily", "weekly"] as const) {
    const known = new Set(
      REPEAT_QUESTS.filter((quest) => quest.scope === scope).map(
        (quest) => quest.id,
      ),
    );
    const periods = (input.repeat.finished ?? [])
      .filter((entry) => entry.scope === scope)
      .map((entry) => ({ key: entry.key, ids: entry.ids }))
      .sort((a, b) => a.key.localeCompare(b.key));
    const current = input.repeat[scope];
    if (current) {
      periods.push({
        key: current.key,
        ids: views
          .filter((view) => view.scope === scope && view.complete)
          .map((view) => view.id),
      });
    }
    for (const period of periods) {
      const season = seasonPassSeasonAt(periodStartMs(period.key));
      if (!season) continue;
      const index = seasons.findIndex((entry) => entry.seasonId === season.id);
      if (index < 0) continue;
      const progress = seasons[index];
      const credited = progress.credited[scope];
      if (credited && credited.key > period.key) continue;
      const already = credited?.key === period.key ? credited.ids : [];
      const fresh = [...new Set(period.ids)].filter(
        (id) => known.has(id) && !already.includes(id),
      );
      if (fresh.length === 0) continue;
      const xp = fresh.length * SEASON_PASS_QUEST_XP[scope];
      gained += xp;
      seasons = seasons.map((entry, i) =>
        i === index
          ? {
              ...entry,
              xp: entry.xp + xp,
              credited: {
                ...entry.credited,
                [scope]: { key: period.key, ids: [...already, ...fresh] },
              },
            }
          : entry,
      );
    }
  }
  const changed = gained > 0 || pruned !== input.save;
  return { save: changed ? { seasons } : input.save, gained, changed };
}

export type SeasonPassGrant = {
  seasonId: string;
  track: SeasonPassTrack;
  /** 이번에 받는 단계의 처음과 끝. */
  from: number;
  to: number;
  coins: number;
  items: AdventureReward[];
};

function tracksOf(progress: SeasonPassProgress): SeasonPassTrack[] {
  return SEASON_PASS_TRACKS.filter(
    (track) =>
      track === "basic" ||
      (track === "premium" && progress.premium) ||
      (track === "newbie" && progress.newbie),
  );
}

function pendingRange(
  progress: SeasonPassProgress,
  track: SeasonPassTrack,
): { from: number; to: number } | null {
  const to = Math.min(seasonPassLevel(progress.xp), seasonPassTrackMaxLevel(track));
  const from = progress.claimed[track] + 1;
  return to >= from ? { from, to } : null;
}

/**
 * 받을 수 있는 단계 보상을 모두 받는다. 진행 중인 시즌과 수령 유예 중인 지난 시즌이 대상이다.
 * 프리미엄을 중간에 켰으면 지난 단계의 프리미엄 보상이 여기서 소급으로 나온다.
 */
export function claimSeasonPass(
  save: SeasonPassSave,
  now: number,
): { save: SeasonPassSave; grants: SeasonPassGrant[] } {
  const pruned = prune(save, now);
  const grants: SeasonPassGrant[] = [];
  const seasons = pruned.seasons.map((progress) => {
    let claimed = progress.claimed;
    for (const track of tracksOf(progress)) {
      const range = pendingRange(progress, track);
      if (!range) continue;
      let coins = 0;
      const items: AdventureReward[] = [];
      for (let lv = range.from; lv <= range.to; lv += 1) {
        const reward = seasonPassRewards(track, lv);
        coins += reward.coins;
        items.push(...reward.items);
      }
      grants.push({
        seasonId: progress.seasonId,
        track,
        from: range.from,
        to: range.to,
        coins,
        items: mergeAdventureRewards(items),
      });
      claimed = { ...claimed, [track]: range.to };
    }
    return claimed === progress.claimed ? progress : { ...progress, claimed };
  });
  if (grants.length === 0) return { save: pruned, grants };
  return { save: { seasons }, grants };
}

/** 진행 중인 시즌의 프리미엄을 켠다. 시즌을 먼저 시작해 둔 저장이어야 한다. */
export function activateSeasonPassPremium(
  save: SeasonPassSave,
  now: number,
):
  | { ok: true; save: SeasonPassSave }
  | { ok: false; error: "no_season" | "not_started" | "already_premium" } {
  const season = seasonPassSeasonAt(now);
  if (!season) return { ok: false, error: "no_season" };
  const progress = save.seasons.find((entry) => entry.seasonId === season.id);
  if (!progress) return { ok: false, error: "not_started" };
  if (progress.premium) return { ok: false, error: "already_premium" };
  return {
    ok: true,
    save: {
      seasons: save.seasons.map((entry) =>
        entry === progress ? { ...entry, premium: true } : entry,
      ),
    },
  };
}

function claimableCount(progress: SeasonPassProgress): number {
  return tracksOf(progress).reduce((total, track) => {
    const range = pendingRange(progress, track);
    return total + (range ? range.to - range.from + 1 : 0);
  }, 0);
}

export type SeasonPassView = {
  /** 진행 중인 시즌. 첫 시즌 전이면 null. */
  season: SeasonPassSeason | null;
  /** 첫 시즌 전일 때 시작 시각. */
  nextStartsAt: number | null;
  current: {
    seasonId: string;
    xp: number;
    level: number;
    /** 지금 단계에서 쌓은 경험치(마지막 단계면 0). */
    xpIntoLevel: number;
    xpPerLevel: number;
    premium: boolean;
    newbie: boolean;
    claimed: Record<SeasonPassTrack, number>;
    /** 받을 수 있는 단계 보상 수(줄마다 따로 센다). */
    claimable: number;
  } | null;
  /** 끝났지만 받을 것이 남은 지난 시즌. */
  past: { seasonId: string; number: number; claimUntil: number; claimable: number }[];
};

export function seasonPassView(save: SeasonPassSave, now: number): SeasonPassView {
  const season = seasonPassSeasonAt(now);
  const progress = season
    ? save.seasons.find((entry) => entry.seasonId === season.id)
    : undefined;
  const lv = progress ? seasonPassLevel(progress.xp) : 0;
  return {
    season,
    nextStartsAt: season ? null : FIRST_START_MS,
    current:
      season && progress
        ? {
            seasonId: progress.seasonId,
            xp: progress.xp,
            level: lv,
            xpIntoLevel:
              lv >= SEASON_PASS_MAX_LEVEL
                ? 0
                : progress.xp - lv * SEASON_PASS_XP_PER_LEVEL,
            xpPerLevel: SEASON_PASS_XP_PER_LEVEL,
            premium: progress.premium,
            newbie: progress.newbie,
            claimed: progress.claimed,
            claimable: claimableCount(progress),
          }
        : null,
    past: save.seasons.flatMap((entry) => {
      if (entry.seasonId === season?.id) return [];
      const past = seasonPassSeasonById(entry.seasonId);
      const count = claimableCount(entry);
      if (!past || now >= past.claimUntil || count === 0) return [];
      return [
        {
          seasonId: entry.seasonId,
          number: past.number,
          claimUntil: past.claimUntil,
          claimable: count,
        },
      ];
    }),
  };
}

/** 다른 화면(주화 상점의 주화 얻는 곳)에 싣는 패스 한 줄 요약. */
export type SeasonPassSummary = {
  level: number;
  /** 다음 단계까지 남은 경험치. 마지막 단계면 null. */
  xpToNext: number | null;
  claimable: number;
};

export function seasonPassSummary(view: SeasonPassView): SeasonPassSummary | null {
  const current = view.current;
  if (!current) return null;
  return {
    level: current.level,
    xpToNext:
      current.level >= SEASON_PASS_MAX_LEVEL
        ? null
        : current.xpPerLevel - current.xpIntoLevel,
    claimable: current.claimable,
  };
}

/** GET /api/v2/season-pass 의 응답. */
export type SeasonPassResponse = SeasonPassView & { ok: true; coins: number };

/** POST /api/v2/season-pass/claim 의 응답. */
export type SeasonPassClaimResponse =
  | (SeasonPassView & {
      ok: true;
      coins: number;
      granted: { coins: number; items: AdventureReward[] };
    })
  | (SeasonPassView & { ok: false; error: "nothing_to_claim" });
