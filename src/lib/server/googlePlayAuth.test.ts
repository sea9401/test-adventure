import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createGooglePlayAccessTokenProvider } from "./googlePlayAuth";
import { GooglePlayApiError } from "./googlePlayPublisher";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

function decode(segment: string) {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;
}

function tokenResponse(token: string, expiresIn = 3600) {
  return Response.json({ access_token: token, expires_in: expiresIn, token_type: "Bearer" });
}

describe("Google Play access token provider", () => {
  it("exchanges a signed service account assertion for an access token", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      tokenResponse("ya29.first"),
    );
    const getToken = createGooglePlayAccessTokenProvider({
      clientEmail: "billing@msmsge.iam.gserviceaccount.com",
      privateKey,
      fetchImpl,
      now: () => 1_800_000_000_000,
    });

    expect(await getToken()).toBe("ya29.first");

    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe("https://oauth2.googleapis.com/token");
    expect(init?.method).toBe("POST");
    const form = new URLSearchParams(String(init?.body));
    expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const [header, claims, signature] = String(form.get("assertion")).split(".");
    expect(decode(header)).toEqual({ alg: "RS256", typ: "JWT" });
    expect(decode(claims)).toEqual({
      iss: "billing@msmsge.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    expect(
      createVerify("RSA-SHA256")
        .update(`${header}.${claims}`)
        .verify(publicKey, Buffer.from(signature, "base64url")),
    ).toBe(true);
  });

  it("reuses the token until one minute before it expires", async () => {
    let now = 1_800_000_000_000;
    const fetchImpl = vi
      .fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(tokenResponse("ya29.first", 3600))
      .mockResolvedValueOnce(tokenResponse("ya29.second", 3600));
    const getToken = createGooglePlayAccessTokenProvider({
      clientEmail: "billing@msmsge.iam.gserviceaccount.com",
      privateKey,
      fetchImpl,
      now: () => now,
    });

    expect(await getToken()).toBe("ya29.first");
    now += 3_539_000;
    expect(await getToken()).toBe("ya29.first");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    now += 2_000;
    expect(await getToken()).toBe("ya29.second");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("reports a rejected key as a clear error and an outage as ambiguous", async () => {
    const rejected = createGooglePlayAccessTokenProvider({
      clientEmail: "billing@msmsge.iam.gserviceaccount.com",
      privateKey,
      fetchImpl: async () =>
        Response.json({ error: "invalid_grant" }, { status: 400 }),
    });
    await expect(rejected()).rejects.toMatchObject({
      name: "GooglePlayApiError",
      code: "invalid_grant",
      ambiguous: false,
    });

    const down = createGooglePlayAccessTokenProvider({
      clientEmail: "billing@msmsge.iam.gserviceaccount.com",
      privateKey,
      fetchImpl: async () => {
        throw new Error("socket hang up");
      },
    });
    const error = await down().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GooglePlayApiError);
    expect((error as GooglePlayApiError).ambiguous).toBe(true);
  });

  it("does not cache a failed exchange", async () => {
    const fetchImpl = vi
      .fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response("upstream", { status: 503 }))
      .mockResolvedValueOnce(tokenResponse("ya29.recovered"));
    const getToken = createGooglePlayAccessTokenProvider({
      clientEmail: "billing@msmsge.iam.gserviceaccount.com",
      privateKey,
      fetchImpl,
    });
    await expect(getToken()).rejects.toMatchObject({ ambiguous: true });
    expect(await getToken()).toBe("ya29.recovered");
  });
});
