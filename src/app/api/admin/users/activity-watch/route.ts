import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  ACTIVITY_GUARD_KEY,
  ACTIVITY_WATCH_CHECKPOINT_RANGE,
  ACTIVITY_WATCH_MAX_DAYS,
  activeActivityWatch,
  clearActivityWatch,
  parseActivityGuardState,
  setActivityWatch,
} from "@/lib/server/activityGuard";
import { logAdminAction } from "@/lib/server/adminAudit";
import { currentAdminEmail, requireAdminRole } from "@/lib/server/isAdmin";
import {
  lockSaveForUpdate,
  readSave,
  upsertSave,
} from "@/lib/server/savesKv";

const DAY_MS = 24 * 60 * 60_000;

async function targetUser(userId: string) {
  const [target] = await db
    .select({ id: users.id, gameName: users.gameName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return target ?? null;
}

function userIdFrom(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function daysFrom(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= ACTIVITY_WATCH_MAX_DAYS
    ? value
    : null;
}

// 집중 확인 — 지정한 계정의 생활 활동 사람 확인 주기를 기간 동안 짧게 한다.
// 위험 점수·대기 시간·보상은 건드리지 않는다.
export async function GET(req: Request) {
  const gate = await requireAdminRole("super");
  if (gate) return gate;

  const userId = userIdFrom(new URL(req.url).searchParams.get("userId"));
  if (!userId) {
    return Response.json({ ok: false, error: "missing_userId" }, { status: 400 });
  }
  if (!(await targetUser(userId))) {
    return Response.json({ ok: false, error: "user_not_found" }, { status: 404 });
  }
  const state = parseActivityGuardState(
    await readSave(db, userId, ACTIVITY_GUARD_KEY, {}),
  );
  return Response.json({
    ok: true,
    watch: activeActivityWatch(state, Date.now()),
    checkpointRange: ACTIVITY_WATCH_CHECKPOINT_RANGE,
    maxDays: ACTIVITY_WATCH_MAX_DAYS,
  });
}

export async function POST(req: Request) {
  const gate = await requireAdminRole("super");
  if (gate) return gate;

  const body = (await req.json().catch(() => null)) as {
    userId?: unknown;
    days?: unknown;
  } | null;
  const userId = userIdFrom(body?.userId);
  const days = daysFrom(body?.days);
  if (!userId || days === null) {
    return Response.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  const target = await targetUser(userId);
  if (!target) {
    return Response.json({ ok: false, error: "user_not_found" }, { status: 404 });
  }

  const now = Date.now();
  const until = now + days * DAY_MS;
  const watch = await db.transaction(async (tx) => {
    const state = parseActivityGuardState(
      await lockSaveForUpdate(tx, userId, ACTIVITY_GUARD_KEY, {}),
    );
    const nextState = setActivityWatch(state, until, now);
    await upsertSave(tx, userId, ACTIVITY_GUARD_KEY, nextState);
    return activeActivityWatch(nextState, now);
  });

  await logAdminAction({
    adminEmail: await currentAdminEmail(),
    action: "activity-watch.set",
    targetUserId: userId,
    detail: { gameName: target.gameName, days, until },
  });
  return Response.json({ ok: true, watch });
}

export async function DELETE(req: Request) {
  const gate = await requireAdminRole("super");
  if (gate) return gate;

  const body = (await req.json().catch(() => null)) as {
    userId?: unknown;
  } | null;
  const userId = userIdFrom(body?.userId);
  if (!userId) {
    return Response.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  const target = await targetUser(userId);
  if (!target) {
    return Response.json({ ok: false, error: "user_not_found" }, { status: 404 });
  }

  const changed = await db.transaction(async (tx) => {
    const state = parseActivityGuardState(
      await lockSaveForUpdate(tx, userId, ACTIVITY_GUARD_KEY, {}),
    );
    const had = Boolean(state.watch);
    if (had) {
      await upsertSave(tx, userId, ACTIVITY_GUARD_KEY, clearActivityWatch(state));
    }
    return had;
  });

  await logAdminAction({
    adminEmail: await currentAdminEmail(),
    action: "activity-watch.clear",
    targetUserId: userId,
    detail: { gameName: target.gameName, changed },
  });
  return Response.json({ ok: true, changed });
}
