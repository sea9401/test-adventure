import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { characterMilestones, pvpTournaments, savesKv, users } from "@/db/schema";
import { parseMasteryTowerState } from "@/adventure/data/v2/masteryTower";
import { parseProficiency } from "@/adventure/data/v2/proficiency";
import type {
  CharacterMilestoneKind,
  ProfileHistorySources,
} from "@/adventure/data/v2/profileHistory";
import { readCodexMasteryTrophyHistory } from "@/lib/server/codexMasteryTrophyRepository";

const SAVE_KEYS = ["adventure-log.v2", "proficiency.v2", "mastery-tower.v1"];

/**
 * 프로필 모험 이력을 만들 원본을 원래 자리에서 읽는다. 사용자가 없으면 null.
 * 시각 컬럼은 drizzle select 로 읽어 시간대 없는 timestamp 를 UTC 로 해석한다.
 */
export async function loadProfileHistorySources(
  userId: string,
): Promise<ProfileHistorySources | null> {
  const [userRows, milestoneRows, saveRows, trophies, tournamentRows] =
    await Promise.all([
      db
        .select({ createdAt: users.createdAt })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
      db
        .select({
          kind: characterMilestones.kind,
          ref: characterMilestones.ref,
          occurredAt: characterMilestones.occurredAt,
        })
        .from(characterMilestones)
        .where(eq(characterMilestones.userId, userId)),
      db
        .select({ key: savesKv.key, value: savesKv.value })
        .from(savesKv)
        .where(and(eq(savesKv.userId, userId), inArray(savesKv.key, SAVE_KEYS))),
      readCodexMasteryTrophyHistory(db, userId),
      // 대진 전체가 아니라 순위 요약만 읽는다.
      db
        .select({
          rewards: sql<unknown>`${pvpTournaments.bracket}->'rewards'`,
          completedAt: pvpTournaments.completedAt,
        })
        .from(pvpTournaments)
        .where(isNotNull(pvpTournaments.completedAt)),
    ]);
  const user = userRows[0];
  if (!user) return null;

  const saves = new Map(saveRows.map((row) => [row.key, row.value]));
  const log = saves.get("adventure-log.v2") as { titles?: unknown } | undefined;
  const titles =
    log?.titles && typeof log.titles === "object" && !Array.isArray(log.titles)
      ? (log.titles as Record<string, unknown>)
      : {};

  const arena: ProfileHistorySources["arena"] = [];
  for (const { rewards, completedAt } of tournamentRows) {
    if (!completedAt || !Array.isArray(rewards)) continue;
    for (const reward of rewards) {
      const r = reward as { userId?: unknown; placement?: unknown };
      if (r.userId === userId && typeof r.placement === "string") {
        arena.push({ placement: r.placement, completedAt });
      }
    }
  }

  return {
    userCreatedAt: user.createdAt,
    milestones: milestoneRows.map((row) => ({
      kind: row.kind as CharacterMilestoneKind,
      ref: row.ref,
      occurredAt: row.occurredAt,
    })),
    titles,
    jobHistory: parseProficiency(saves.get("proficiency.v2")).jobHistory ?? [],
    towerLifetimeBestFloor: parseMasteryTowerState(saves.get("mastery-tower.v1"))
      .lifetimeBestFloor,
    trophies: trophies.map((trophy) => ({
      trophyId: trophy.trophyId,
      legendaryAt: trophy.tierAchievedAt.legendary ?? null,
    })),
    arena,
  };
}
