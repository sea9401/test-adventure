import { ensureUser } from "@/lib/server/ensureUser";
import { verifyGooglePlayPurchase } from "@/lib/server/googlePlayBilling";
import {
  readGooglePlayBillingConfig,
  type GooglePlayBillingConfig,
} from "@/lib/server/googlePlayConfig";
import { MuseunCoinPaymentError } from "@/lib/server/museunCoinPayments";
import { canUseGooglePlayBilling } from "@/lib/server/museunCoinShopAccess";
import { enforceUserAndIpRateLimit } from "@/lib/server/userRateLimit";

// Android 앱(TWA)의 Google Play 결제. 앱 화면이 Digital Goods API로 결제한 뒤
// 구매 토큰을 여기로 보내면 Google 서버에 확인하고 코인을 지급한다.
const NO_STORE = { "cache-control": "private, no-store" };

function hidden() {
  return new Response(null, { status: 404, headers: NO_STORE });
}

async function gate(): Promise<
  | { ok: false; response: Response }
  | { ok: true; config: GooglePlayBillingConfig; userId: string }
> {
  const config = readGooglePlayBillingConfig();
  if (!config) return { ok: false, response: hidden() };
  const userId = await ensureUser();
  if (!userId) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: "unauthorized" },
        { status: 401, headers: NO_STORE },
      ),
    };
  }
  if (!(await canUseGooglePlayBilling(userId, config.mode))) {
    return { ok: false, response: hidden() };
  }
  return { ok: true, config, userId };
}

/** 이 계정이 앱 결제를 쓸 수 있는지. 꺼져 있거나 대상이 아니면 404. */
export async function GET(): Promise<Response> {
  const access = await gate();
  if (!access.ok) return access.response;
  return Response.json({ ok: true, mode: access.config.mode }, { headers: NO_STORE });
}

export async function POST(req: Request): Promise<Response> {
  const access = await gate();
  if (!access.ok) return access.response;
  const limited = enforceUserAndIpRateLimit(req, {
    userId: access.userId,
    action: "v2:museun-coin-payments:google-play-verify",
    userLimit: 20,
    ipLimit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const body = (await req.json().catch(() => null)) as
    | { sku?: unknown; purchaseToken?: unknown }
    | null;
  if (
    typeof body?.sku !== "string" ||
    body.sku.length < 1 ||
    body.sku.length > 64 ||
    typeof body.purchaseToken !== "string" ||
    body.purchaseToken.length < 8 ||
    body.purchaseToken.length > 4096
  ) {
    return Response.json({ ok: false, error: "invalid_request" }, { status: 400 });
  }

  try {
    const result = await verifyGooglePlayPurchase(
      access.userId,
      { sku: body.sku, purchaseToken: body.purchaseToken },
      access.config,
    );
    return Response.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MuseunCoinPaymentError) {
      return Response.json({ ok: false, error: error.code }, { status: error.status });
    }
    throw error;
  }
}
