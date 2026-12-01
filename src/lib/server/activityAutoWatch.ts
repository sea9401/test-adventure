import { and, eq, gte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { abuseEvents, users } from "@/db/schema";
import { matchesAutoWatchSignal } from "@/lib/activityAutoWatch";
import {
  ACTIVITY_GUARD_KEY,
  activeActivityWatch,
  parseActivityGuardState,
  setActivityWatch,
} from "@/lib/server/activityGuard";
import { logAdminAction } from "@/lib/server/adminAudit";
import { recordOpsSignal } from "@/lib/server/opsAlert";
import { readActivityAutoWatchRules } from "@/lib/server/opsSettings";
import { lockSaveForUpdate, upsertSave } from "@/lib/server/savesKv";

// 자동 집중 확인 — 운영 설정에 적힌 이상 행동 기록이 한 계정에 기준만큼 쌓이면, 관리자가
// 유저 화면에서 거는 것과 같은 사람 확인 집중 적용을 건다. 위험 점수·대기 시간·보상은
// 건드리지 않는다. 설정이 없으면 아무것도 하지 않는다.

const DAY_MS = 24 * 60 * 60_000;

/** 감사 기록의 관리자 칸에 남기는 이름. 사람이 건 것과 구분한다. */
export const AUTO_WATCH_ADMIN_LABEL = "system:auto-watch";

export async function applyAutoWatchIfDue(
  entry: { userId?: string | null; action: string; reason: string },
  now = Date.now(),
): Promise<void> {
  try {
    const userId = entry.userId;
    if (!userId) return;
    const rules = await readActivityAutoWatchRules();
    if (!matchesAutoWatchSignal(rules, entry.action, entry.reason)) return;

    const [counted] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(abuseEvents)
      .where(
        and(
          eq(abuseEvents.userId, userId),
          gte(abuseEvents.createdAt, new Date(now - rules.withinDays * DAY_MS)),
          or(
            ...rules.signals.map((signal) =>
              and(
                eq(abuseEvents.action, signal.action),
                eq(abuseEvents.reason, signal.reason),
              ),
            ),
          ),
        ),
      );
    const events = Number(counted?.count) || 0;
    if (events < rules.minEvents) return;

    const days = rules.watchDays;
    const until = now + days * DAY_MS;
    const applied = await db.transaction(async (tx) => {
      const state = parseActivityGuardState(
        await lockSaveForUpdate(tx, userId, ACTIVITY_GUARD_KEY, {}),
      );
      // 이미 걸려 있으면 그대로 둔다. 기간이 끝난 뒤 다시 걸리면 그때 새로 건다.
      if (activeActivityWatch(state, now)) return false;
      await upsertSave(
        tx,
        userId,
        ACTIVITY_GUARD_KEY,
        setActivityWatch(state, until, now),
      );
      return true;
    });
    if (!applied) return;

    const [target] = await db
      .select({ gameName: users.gameName })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const gameName = target?.gameName ?? null;
    const signal = `${entry.action}:${entry.reason}`;
    await logAdminAction({
      adminEmail: AUTO_WATCH_ADMIN_LABEL,
      action: "activity-watch.set",
      targetUserId: userId,
      detail: { gameName, days, until, auto: true, events, signal },
    });
    recordOpsSignal({
      key: `abuse:auto-watch:${userId}`,
      alertType: "abuse.auto_watch",
      label: "activity watch auto applied",
      threshold: 1,
      windowMs: DAY_MS,
      detail: { userId, gameName, events, days, signal },
    });
  } catch (e) {
    console.error("[activityAutoWatch] 자동 집중 확인 실패", entry.action, e);
  }
}
