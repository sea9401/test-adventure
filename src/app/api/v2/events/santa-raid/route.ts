// GET  /api/v2/events/santa-raid — 가짜 산타 토벌 상태
// POST /api/v2/events/santa-raid — { action: "attack", requestId }

import { ensureUser } from "@/lib/server/ensureUser";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import { santaRaidService, validSantaRaidRequestId } from "@/lib/server/santaRaid";

const fail = (error: string, status: number) =>
  Response.json({ ok: false, error }, { status });

const ERROR_STATUS: Record<string, number> = {
  daily_limit: 429,
  event_ended: 410,
  bad_request_id: 400,
};

export async function GET() {
  const userId = await ensureUser();
  if (!userId) return fail("unauthorized", 401);
  try {
    return Response.json(await santaRaidService.read(userId));
  } catch (error) {
    console.error("[santa-raid] read failed", error);
    return fail("server_error", 500);
  }
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return fail("unauthorized", 401);
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:santa-raid",
    userLimit: 20,
    ipLimit: 100,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("invalid_json", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fail("bad_request", 400);
  }
  const { action, requestId } = body as Record<string, unknown>;
  if (action !== "attack") return fail("bad_request", 400);
  if (!validSantaRaidRequestId(requestId)) return fail("bad_request_id", 400);

  try {
    const result = await santaRaidService.attack(userId, requestId);
    return result.ok
      ? Response.json(result)
      : fail(result.error, ERROR_STATUS[result.error] ?? 409);
  } catch (error) {
    console.error("[santa-raid] attack failed", error);
    return fail("server_error", 500);
  }
}
