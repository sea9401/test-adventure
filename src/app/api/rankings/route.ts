import {
  profileAsyncStage,
  recordProfileCounter,
} from "@/lib/server/runtimeProfiler/stages";
import {
  PROFILE_RANKING_METRICS,
} from "@/lib/server/runtimeProfiler/stageMetrics";
import { ensureUser } from "@/lib/server/ensureUser";
import { readMuseunCosmeticAppearanceMap } from "@/lib/server/museunCosmetics";
import { readBlockedUserIds } from "@/lib/server/ugcSafety";
import { SANCTUARY_SAVE_KEY } from "@/adventure/data/v2/sanctuaryDungeon";
import { STORM_EXPEDITION_SAVE_KEY } from "@/adventure/data/v2/stormExpedition";
import { type RankRow } from "@/lib/server/rankings/rows";
import { fetchLevelOrFameRows } from "@/lib/server/rankings/levelFame";
import { fetchLifeMasteryRows } from "@/lib/server/rankings/lifeMastery";
import {
  fetchCodexCompletionRows,
} from "@/lib/server/rankings/codexCompletion";
import { fetchAchievementRows } from "@/lib/server/rankings/achievement";
import { fetchMasteryTowerRows } from "@/lib/server/rankings/masteryTower";
import {
  fetchExplorationGradeRows,
  fetchBossRiskRows,
  fetchDeepStageRows,
} from "@/lib/server/rankings/unexplored";
import { fetchCombatPowerRows } from "@/lib/server/rankings/combatPower";
import {
  fetchTowerWeekRows,
  fetchTowerChallengeRows,
} from "@/lib/server/rankings/tower";

const VALID_METRICS = PROFILE_RANKING_METRICS;
type Metric = (typeof VALID_METRICS)[number];
const isMetric = (v: string): v is Metric =>
  (VALID_METRICS as readonly string[]).includes(v);

const LIST_LIMIT = 100;
// 메모리 캐시 TTL — 리더보드는 약간 stale 해도 무방. 전투력은 여러 세이브를 조합해
// 산출하므로 30초 캐시로 반복 계산을 막는다. 단일 EC2 라 in-process 캐시면 충분.
// 캐시 미스만 SQL — 같은 metric 의 동시 cold-miss 는 inFlight promise 로 dedup.
const CACHE_TTL_MS = 30_000;

type CacheEntry = {
  rows: RankRow[];
  computedAt: number;
  inFlight?: Promise<RankRow[]>;
};

const cache: Map<Metric, CacheEntry> = new Map();
async function fetchRows(metric: Metric): Promise<RankRow[]> {
  if (metric === "combatPower") return fetchCombatPowerRows();
  if (metric === "lifeMastery") return fetchLifeMasteryRows();
  if (metric === "codexCompletion") return fetchCodexCompletionRows();
  if (metric === "masteryTower") return fetchMasteryTowerRows();
  if (metric === "achievementScore") return fetchAchievementRows();
  if (metric === "towerWeek") return fetchTowerWeekRows();
  if (metric === "towerChallenge") return fetchTowerChallengeRows();
  if (metric === "explorationGrade") return fetchExplorationGradeRows();
  if (metric === "stormDeep") return fetchDeepStageRows(STORM_EXPEDITION_SAVE_KEY);
  if (metric === "sanctuaryDeep") return fetchDeepStageRows(SANCTUARY_SAVE_KEY);
  if (metric === "bossRisk") return fetchBossRiskRows();
  return fetchLevelOrFameRows(metric);
}

async function getRows(metric: Metric): Promise<RankRow[]> {
  const now = Date.now();
  const entry = cache.get(metric);
  if (entry && now - entry.computedAt < CACHE_TTL_MS) {
    recordProfileCounter(`ranking.${metric}.cacheHit`);
    return entry.rows;
  }
  if (entry?.inFlight) {
    recordProfileCounter(`ranking.${metric}.cacheShared`);
    return entry.inFlight;
  }
  recordProfileCounter(`ranking.${metric}.cacheMiss`);

  const promise = profileAsyncStage(`ranking.${metric}.refresh`, () => fetchRows(metric)).then(
    (rows) => {
      cache.set(metric, { rows, computedAt: Date.now() });
      return rows;
    },
    (err: unknown) => {
      // 실패 시 inFlight 만 클리어해 다음 요청이 재시도 — 기존 stale 캐시는 보존.
      const e = cache.get(metric);
      if (e && e.inFlight === promise) {
        cache.set(metric, { rows: e.rows, computedAt: e.computedAt });
      }
      throw err;
    },
  );
  cache.set(metric, {
    rows: entry?.rows ?? [],
    computedAt: entry?.computedAt ?? 0,
    inFlight: promise,
  });
  return promise;
}

// GET /api/rankings?metric=level|combatPower|lifeMastery|codexCompletion|masteryTower|achievementScore|explorationGrade
// 응답: { list: 상위 LIST_LIMIT, me: 본인 row+rank | null }.
// 본인 row 도 캐시 스냅샷에서 찾으므로 갓 레벨업한 직후엔 다음 캐시 갱신까지
// 갱신값이 안 보일 수 있음 (의도된 trade-off — 부하 대비 30초 staleness).
export async function GET(req: Request) {
  const userId = await ensureUser();
  if (!userId) return new Response("unauthorized", { status: 401 });

  const url = new URL(req.url);
  const metric = url.searchParams.get("metric") ?? "level";
  if (!isMetric(metric)) {
    return new Response(`unknown metric: ${metric}`, { status: 400 });
  }

  const rows = await getRows(metric);
  const blockedUserIds = new Set(await readBlockedUserIds(userId));
  const visibleRows = rows
    .filter((row) => row.userId === userId || !blockedUserIds.has(row.userId))
    .slice(0, LIST_LIMIT);
  const myRow = rows.find((r) => r.userId === userId);
  const cosmeticByUser = await readMuseunCosmeticAppearanceMap([
    ...visibleRows.map((r) => r.userId),
    ...(myRow ? [myRow.userId] : []),
  ]);

  const list = visibleRows.map((r) => ({
    rank: r.rank,
    name: r.name,
    avatar: r.avatar,
    level: r.level,
    cumLevel: r.cumLevel,
    paragonLevel: r.paragonLevel,
    fame: r.fame,
    combatPower: r.combatPower,
    lifeMastery: r.lifeMastery,
    lifeGrandGrade: r.lifeGrandGrade ?? 0,
    codexCollected: r.codexCollected,
    codexTotal: r.codexTotal,
    masteryTowerFloor: r.masteryTowerFloor,
    explorationGrade: r.explorationGrade ?? 0,
    deepStage: r.deepStage ?? 0,
    achievementScore: r.achievementScore ?? 0,
    achievementCompleted: r.achievementCompleted ?? 0,
    weekHighest: r.weekHighest,
    challengeHighest: r.challengeHighest,
    mine: r.userId === userId,
    profileBorder: cosmeticByUser.get(r.userId)?.profileBorder ?? null,
    chatNameEffect: cosmeticByUser.get(r.userId)?.chatNameEffect ?? null,
  }));

  const me = myRow
    ? {
        rank: myRow.rank,
        name: myRow.name,
        avatar: myRow.avatar,
        level: myRow.level,
        cumLevel: myRow.cumLevel,
        paragonLevel: myRow.paragonLevel,
        fame: myRow.fame,
        combatPower: myRow.combatPower,
        lifeMastery: myRow.lifeMastery,
        lifeGrandGrade: myRow.lifeGrandGrade ?? 0,
        codexCollected: myRow.codexCollected,
        codexTotal: myRow.codexTotal,
        masteryTowerFloor: myRow.masteryTowerFloor,
        explorationGrade: myRow.explorationGrade ?? 0,
        deepStage: myRow.deepStage ?? 0,
        achievementScore: myRow.achievementScore ?? 0,
        achievementCompleted: myRow.achievementCompleted ?? 0,
        weekHighest: myRow.weekHighest,
        challengeHighest: myRow.challengeHighest,
        profileBorder:
          cosmeticByUser.get(myRow.userId)?.profileBorder ?? null,
        chatNameEffect:
          cosmeticByUser.get(myRow.userId)?.chatNameEffect ?? null,
      }
    : null;

  return Response.json({ list, me });
}
