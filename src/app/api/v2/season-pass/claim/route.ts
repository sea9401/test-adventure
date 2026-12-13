import { recordEconomyEventSoon } from "@/lib/server/economyLog";
import { ensureUser } from "@/lib/server/ensureUser";
import { claimSeasonPassRewards } from "@/lib/server/seasonPass";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";

// POST /api/v2/season-pass/claim — 받을 수 있는 단계 보상을 모두 받는다.
export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:season-pass-claim",
    userLimit: 30,
    ipLimit: 120,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const result = await claimSeasonPassRewards(userId, Date.now());
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, ...result.view },
      { status: 400 },
    );
  }
  recordEconomyEventSoon({
    userId,
    eventType: "reward.season_pass",
    itemKind: "adventure_coin",
    quantity: result.granted.coins,
    detail: { items: result.granted.items },
  });
  return Response.json({
    ok: true,
    coins: result.coins,
    granted: result.granted,
    ...result.view,
  });
}
