import { ensureUser } from "@/lib/server/ensureUser";
import { checkUserRateLimit } from "@/lib/server/userRateLimit";
import { clientIpFromRequest, recordAbuseEventSoon } from "@/lib/server/abuseLog";

const ACTIVITIES = [
  "fishing",
  "dangerous_fishing",
  "mining",
  "woodcutting",
] as const;
type InputSignalActivity = (typeof ACTIVITIES)[number];

function activityOf(value: unknown): InputSignalActivity | null {
  return typeof value === "string" &&
    ACTIVITIES.includes(value as InputSignalActivity)
    ? (value as InputSignalActivity)
    : null;
}

// POST /api/v2/activity-verification/input-signal — 화면이 걸러낸 입력을 운영 기록으로 남긴다.
// 기록만 하고 계정 상태는 바꾸지 않는다. 같은 계정·활동은 한 시간에 한 번만 남긴다.
export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as {
    activity?: unknown;
  } | null;
  const activity = activityOf(body?.activity);
  if (!activity) {
    return Response.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  const limit = checkUserRateLimit({
    userId,
    action: `v2:input-signal:${activity}`,
    limit: 1,
    windowMs: 60 * 60_000,
  });
  if (limit.ok) {
    recordAbuseEventSoon({
      userId,
      ip: clientIpFromRequest(req),
      action: `v2:${activity}:input-integrity`,
      reason: "scripted_input",
    });
  }
  return Response.json({ ok: true });
}
