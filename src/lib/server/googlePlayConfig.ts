import "server-only";

export type GooglePlayBillingMode = "disabled" | "test" | "live";

export type GooglePlayBillingConfig = {
  mode: Exclude<GooglePlayBillingMode, "disabled">;
  packageName: string;
  clientEmail: string;
  privateKey: string;
};

function parseServiceAccount(raw: string | undefined) {
  const text = raw?.trim() ?? "";
  if (!text) return null;
  // 한 줄짜리 환경 파일에서 따옴표와 줄바꿈이 깨지지 않도록 base64도 받는다.
  const json = text.startsWith("{") ? text : Buffer.from(text, "base64").toString("utf8");
  try {
    const parsed = JSON.parse(json) as { client_email?: unknown; private_key?: unknown };
    if (
      typeof parsed.client_email !== "string" ||
      typeof parsed.private_key !== "string" ||
      !parsed.client_email.trim() ||
      !parsed.private_key.includes("PRIVATE KEY")
    ) {
      return null;
    }
    return { clientEmail: parsed.client_email.trim(), privateKey: parsed.private_key };
  } catch {
    return null;
  }
}

/** Android 앱의 Google Play 결제 설정. 꺼져 있으면 null. */
export function readGooglePlayBillingConfig(
  env: Record<string, string | undefined> = process.env,
): GooglePlayBillingConfig | null {
  const mode = env.GOOGLE_PLAY_BILLING_MODE?.trim();
  if (!mode || mode === "disabled") return null;
  if (mode !== "test" && mode !== "live") {
    throw new Error("invalid_google_play_billing_mode");
  }
  const packageName = env.GOOGLE_PLAY_PACKAGE_NAME?.trim();
  if (!packageName) throw new Error("google_play_package_required");
  const serviceAccount = parseServiceAccount(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  if (!serviceAccount) throw new Error("google_play_service_account_invalid");
  return { mode, packageName, ...serviceAccount };
}
