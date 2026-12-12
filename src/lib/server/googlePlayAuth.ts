import "server-only";

import { createSign } from "node:crypto";
import { GooglePlayApiError, isAmbiguousGoogleStatus } from "./googlePlayPublisher";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const ASSERTION_LIFETIME_SECONDS = 3600;
const REFRESH_MARGIN_MS = 60_000;

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

function base64url(value: string) {
  return Buffer.from(value).toString("base64url");
}

/**
 * 서비스 계정 키로 Android Publisher API 액세스 토큰을 받아 온다.
 * 만료 1분 전까지 같은 토큰을 돌려주고, 동시에 온 요청은 한 번의 교환을 함께 기다린다.
 */
export function createGooglePlayAccessTokenProvider(options: {
  clientEmail: string;
  privateKey: string;
  fetchImpl?: FetchLike;
  now?: () => number;
}): () => Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  let cached: { token: string; expiresAt: number } | null = null;
  let pending: Promise<string> | null = null;

  function assertion() {
    const issuedAt = Math.floor(now() / 1000);
    const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
      JSON.stringify({
        iss: options.clientEmail,
        scope: SCOPE,
        aud: TOKEN_URL,
        iat: issuedAt,
        exp: issuedAt + ASSERTION_LIFETIME_SECONDS,
      }),
    )}`;
    const signature = createSign("RSA-SHA256")
      .update(unsigned)
      .sign(options.privateKey)
      .toString("base64url");
    return `${unsigned}.${signature}`;
  }

  async function exchange(): Promise<string> {
    let response: Response;
    try {
      response = await fetchImpl(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion: assertion(),
        }).toString(),
        cache: "no-store",
      });
    } catch (error) {
      throw new GooglePlayApiError({
        code: "NETWORK_ERROR",
        message: error instanceof Error ? error.message : "Google 인증 연결 실패",
        ambiguous: true,
      });
    }
    const body = (await response.json().catch(() => null)) as
      | { access_token?: unknown; expires_in?: unknown; error?: unknown }
      | null;
    if (!response.ok) {
      throw new GooglePlayApiError({
        code: typeof body?.error === "string" ? body.error : `HTTP_${response.status}`,
        message: "Google 서비스 계정 인증에 실패했습니다.",
        status: response.status,
        ambiguous: isAmbiguousGoogleStatus(response.status),
      });
    }
    if (typeof body?.access_token !== "string" || !body.access_token) {
      throw new GooglePlayApiError({
        code: "INVALID_RESPONSE",
        message: "Google 인증 응답을 해석할 수 없습니다.",
        status: response.status,
        ambiguous: true,
      });
    }
    const lifetimeSeconds =
      typeof body.expires_in === "number" && body.expires_in > 0
        ? body.expires_in
        : ASSERTION_LIFETIME_SECONDS;
    cached = { token: body.access_token, expiresAt: now() + lifetimeSeconds * 1000 };
    return body.access_token;
  }

  return async () => {
    if (cached && now() < cached.expiresAt - REFRESH_MARGIN_MS) return cached.token;
    pending ??= exchange().finally(() => {
      pending = null;
    });
    return pending;
  };
}
