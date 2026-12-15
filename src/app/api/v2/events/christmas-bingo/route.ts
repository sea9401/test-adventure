// GET  /api/v2/events/christmas-bingo — 빙고 상태(과제 집계 반영 포함)
// POST /api/v2/events/christmas-bingo —
//   { action: "claim_lines", board } | { action: "claim_board", board }
//   | { action: "claim_milestone", lines } | { action: "buy", itemId, quantity? }

import { parseShopQuantity } from "@/adventure/v2/shopQuantity";
import { ensureUser } from "@/lib/server/ensureUser";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";
import {
  buyChristmasBingoItem,
  claimChristmasBingoBoard,
  claimChristmasBingoLines,
  claimChristmasBingoMilestone,
  readChristmasBingo,
  type ChristmasBingoFailure,
} from "@/lib/server/christmasBingo";

const fail = (error: string, status: number) =>
  Response.json({ ok: false, error }, { status });

function respond(result: { ok: true } | ChristmasBingoFailure): Response {
  return result.ok ? Response.json(result) : fail(result.error, result.status);
}

export async function GET() {
  const userId = await ensureUser();
  if (!userId) return fail("unauthorized", 401);
  try {
    return respond(await readChristmasBingo(userId, new Date()));
  } catch (error) {
    console.error("[christmas-bingo] read failed", error);
    return fail("server_error", 500);
  }
}

export async function POST(req: Request) {
  const userId = await ensureUser();
  if (!userId) return fail("unauthorized", 401);
  const limited = enforceUserAndIpRateLimit(req, {
    userId,
    action: "v2:christmas-bingo",
    userLimit: 60,
    ipLimit: 300,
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
  const { action, board, lines, itemId, quantity: rawQuantity } = body as Record<string, unknown>;
  const now = new Date();

  try {
    if (action === "claim_lines" || action === "claim_board") {
      if (typeof board !== "string" || !board) return fail("bad_request", 400);
      return respond(
        action === "claim_lines"
          ? await claimChristmasBingoLines(userId, board, now)
          : await claimChristmasBingoBoard(userId, board, now),
      );
    }
    if (action === "claim_milestone") {
      if (typeof lines !== "number" || !Number.isInteger(lines)) {
        return fail("bad_request", 400);
      }
      return respond(await claimChristmasBingoMilestone(userId, lines, now));
    }
    if (action === "buy") {
      if (typeof itemId !== "string" || !itemId) return fail("bad_request", 400);
      const quantity = parseShopQuantity(rawQuantity);
      if (quantity === null) return fail("bad_request", 400);
      return respond(await buyChristmasBingoItem(userId, itemId, now, quantity));
    }
    return fail("bad_request", 400);
  } catch (error) {
    console.error("[christmas-bingo] action failed", error);
    return fail("server_error", 500);
  }
}
