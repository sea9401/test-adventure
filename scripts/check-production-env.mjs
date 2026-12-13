import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createDatabaseSslOptions,
  normalizeDatabaseUrl,
} from "../src/db/databaseTls.mjs";

// 이 스크립트는 라이브 배포에서만 실행된다. IS_STAGING=true가 섞이면
// /dev 도구와 스테이징 전용 권한이 운영에서 활성화될 수 있으므로 다른 검사보다 먼저 막는다.
if (process.env.IS_STAGING?.trim() === "true") {
  console.error("✗ production IS_STAGING must not be true");
  process.exit(1);
}

// 상점 공개 플래그는 빌드 시 .env.production 에서 굳어지고 운영 런타임 env(SSM)에는 보통 없다.
// 둘 중 어느 쪽이든 열려 있으면 열린 것으로 보고 결제 모드와 맞는지 확인한다.
// 열린 상점에 test 결제가 붙으면 실제 대금 없이 코인이 지급된다. disabled 는 긴급 결제 중단용으로 허용한다.
function readTrackedEnvValue(key) {
  const path =
    process.env.TRACKED_PRODUCTION_ENV_PATH?.trim() ||
    fileURLToPath(new URL("../.env.production", import.meta.url));
  if (!existsSync(path)) return undefined;
  const line = readFileSync(path, "utf8")
    .split(/\r?\n/)
    .find((entry) => entry.startsWith(`${key}=`));
  return line?.slice(key.length + 1).trim();
}

const coinShopOpen = [
  process.env.NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN,
  readTrackedEnvValue("NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN"),
].some((value) => value?.trim() === "true");
const coinPaymentsMode = process.env.MUSEUN_COIN_PAYMENTS_MODE?.trim();

if (coinShopOpen && coinPaymentsMode === "test") {
  console.error("✗ open coin shop must not use test payments");
  process.exit(1);
}

if (
  coinPaymentsMode === "live" &&
  (!process.env.TOSS_PAYMENTS_CLIENT_KEY?.trim().startsWith("live_gck_") ||
    !process.env.TOSS_PAYMENTS_SECRET_KEY?.trim().startsWith("live_gsk_"))
) {
  console.error("✗ live payments require matching Toss Payments live keys");
  process.exit(1);
}

const googlePlayBillingMode = process.env.GOOGLE_PLAY_BILLING_MODE?.trim();
if (
  googlePlayBillingMode &&
  !["disabled", "test", "live"].includes(googlePlayBillingMode)
) {
  console.error("✗ GOOGLE_PLAY_BILLING_MODE must be disabled, test or live");
  process.exit(1);
}
if (
  (googlePlayBillingMode === "test" || googlePlayBillingMode === "live") &&
  (!process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim() ||
    !process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON?.trim())
) {
  console.error(
    "✗ Google Play billing requires GOOGLE_PLAY_PACKAGE_NAME and GOOGLE_PLAY_SERVICE_ACCOUNT_JSON",
  );
  process.exit(1);
}

if (process.env.PG_HOMEPAGE_REVIEW_MODE?.trim() === "true") {
  const merchantKeys = [
    "PUBLIC_MERCHANT_REPRESENTATIVE",
    "PUBLIC_MERCHANT_ADDRESS",
    "PUBLIC_MERCHANT_CONTACT",
  ];
  const missingMerchantKeys = merchantKeys.filter(
    (key) => !process.env[key]?.trim(),
  );
  if (missingMerchantKeys.length > 0) {
    console.error(
      `✗ homepage review merchant env missing: ${missingMerchantKeys.join(", ")}`,
    );
    process.exit(1);
  }

  if (process.env.MUSEUN_COIN_PAYMENTS_MODE?.trim() !== "test") {
    console.error(
      "✗ homepage review requires MUSEUN_COIN_PAYMENTS_MODE=test",
    );
    process.exit(1);
  }
  if (
    !process.env.TOSS_PAYMENTS_CLIENT_KEY?.trim().startsWith("test_gck_") ||
    !process.env.TOSS_PAYMENTS_SECRET_KEY?.trim().startsWith("test_gsk_")
  ) {
    console.error("✗ homepage review requires matching Toss Payments test keys");
    process.exit(1);
  }

  const requiredReviewKeys = [
    "REVIEW_LOGIN_ID",
    "REVIEW_LOGIN_PASSWORD",
    "REVIEW_LOGIN_USER_EMAIL",
    "MUSEUN_COIN_SHOP_REVIEW_USER_IDS",
  ];
  const missingReviewKeys = requiredReviewKeys.filter(
    (key) => !process.env[key]?.trim(),
  );
  if (missingReviewKeys.length > 0) {
    console.error(
      `✗ homepage review login env missing: ${missingReviewKeys.join(", ")}`,
    );
    process.exit(1);
  }
}

if (
  process.env.ADMIN_IMPERSONATION_ENABLED?.trim() === "true" ||
  process.env.ALLOW_PRODUCTION_ADMIN_IMPERSONATION?.trim() === "true"
) {
  console.error("✗ production admin impersonation must remain disabled at launch");
  process.exit(1);
}

const required = [
  "AUTH_SECRET",
  "AUTH_URL",
  "AUTH_KAKAO_ID",
  "AUTH_KAKAO_SECRET",
  "REFERRAL_IDENTITY_SECRET",
  "DATABASE_URL",
  "DATABASE_CA_CERT_PATH",
  "ADMIN_EMAILS",
  "CRON_SECRET",
  "WEB_PUSH_VAPID_PUBLIC_KEY",
  "WEB_PUSH_VAPID_PRIVATE_KEY",
  "WEB_PUSH_SUBJECT",
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "TURNSTILE_EXPECTED_HOSTNAMES",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];

const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length > 0) {
  console.error(`✗ production env missing: ${missing.join(", ")}`);
  process.exit(1);
}

for (const key of ["AUTH_SECRET", "CRON_SECRET", "REFERRAL_IDENTITY_SECRET"]) {
  if (process.env[key].trim().length < 32) {
    console.error(`✗ production ${key} must be at least 32 characters`);
    process.exit(1);
  }
}

if (
  process.env.WEB_PUSH_VAPID_PUBLIC_KEY.trim().length < 80 ||
  process.env.WEB_PUSH_VAPID_PRIVATE_KEY.trim().length < 40
) {
  console.error("✗ production Web Push VAPID keys are invalid");
  process.exit(1);
}
if (!/^(mailto:|https:\/\/)/.test(process.env.WEB_PUSH_SUBJECT.trim())) {
  console.error("✗ production WEB_PUSH_SUBJECT must use mailto: or https://");
  process.exit(1);
}

let authUrlObject;
try {
  authUrlObject = new URL(process.env.AUTH_URL.trim());
} catch {
  console.error("✗ AUTH_URL is not a valid URL");
  process.exit(1);
}
if (authUrlObject.protocol !== "https:") {
  console.error("✗ production AUTH_URL must use https");
  process.exit(1);
}

try {
  const rawDatabaseUrl = new URL(process.env.DATABASE_URL.trim());
  const urlTlsParameters = [
    "sslmode",
    "sslcert",
    "sslkey",
    "sslrootcert",
    "sslpassword",
  ].filter((parameter) => rawDatabaseUrl.searchParams.has(parameter));
  if (urlTlsParameters.length > 0) {
    throw new Error(
      `remove TLS parameters from DATABASE_URL: ${urlTlsParameters.join(", ")}`,
    );
  }
  normalizeDatabaseUrl(rawDatabaseUrl.toString());
  createDatabaseSslOptions(process.env);
} catch (error) {
  console.error(`✗ production database TLS config invalid: ${error.message}`);
  process.exit(1);
}

const adminEmails = process.env.ADMIN_EMAILS.split(",")
  .map((value) => value.trim())
  .filter(Boolean);
if (
  adminEmails.length === 0 ||
  adminEmails.some((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
) {
  console.error("✗ ADMIN_EMAILS must contain valid comma-separated emails");
  process.exit(1);
}

const opsWebhookKeys = [
  "OPS_ALERT_WEBHOOK_URL",
  "OPS_ALERT_REWARD_WEBHOOK_URL",
  "OPS_ALERT_ABUSE_WEBHOOK_URL",
  "OPS_ALERT_ECONOMY_WEBHOOK_URL",
  "OPS_ALERT_DEPLOY_WEBHOOK_URL",
];
for (const key of opsWebhookKeys) {
  if (!process.env[key]?.trim()) continue;
  try {
    const opsWebhookUrl = new URL(process.env[key].trim());
    if (opsWebhookUrl.protocol !== "https:") throw new Error();
  } catch {
    console.error(`✗ ${key} must be a valid https URL`);
    process.exit(1);
  }
}

const captchaKeys = ["HCAPTCHA_SITE_KEY", "HCAPTCHA_SECRET_KEY"];
const configuredCaptchaKeys = captchaKeys.filter((key) => process.env[key]?.trim());
if (
  configuredCaptchaKeys.length > 0 &&
  configuredCaptchaKeys.length !== captchaKeys.length
) {
  console.error("✗ production hCaptcha env must be configured together");
  process.exit(1);
}

const reviewLoginKeys = [
  "REVIEW_LOGIN_ID",
  "REVIEW_LOGIN_PASSWORD",
  "REVIEW_LOGIN_USER_EMAIL",
];
const configuredReviewLoginKeys = reviewLoginKeys.filter(
  (key) => process.env[key]?.trim(),
);
if (
  configuredReviewLoginKeys.length > 0 &&
  configuredReviewLoginKeys.length !== reviewLoginKeys.length
) {
  console.error("✗ production review login env must be configured together");
  process.exit(1);
}
if (configuredReviewLoginKeys.length === reviewLoginKeys.length) {
  if (process.env.REVIEW_LOGIN_ID.trim().length < 3) {
    console.error("✗ production REVIEW_LOGIN_ID must be at least 3 characters");
    process.exit(1);
  }
  if (process.env.REVIEW_LOGIN_PASSWORD.length < 12) {
    console.error(
      "✗ production REVIEW_LOGIN_PASSWORD must be at least 12 characters",
    );
    process.exit(1);
  }
  if (!process.env.REVIEW_LOGIN_USER_EMAIL.includes("@")) {
    console.error("✗ production REVIEW_LOGIN_USER_EMAIL is invalid");
    process.exit(1);
  }
}

const expectedHostnames = new Set(
  process.env.TURNSTILE_EXPECTED_HOSTNAMES.split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

const authHostname = authUrlObject.hostname.toLowerCase();
if (!expectedHostnames.has(authHostname)) {
  console.error("✗ TURNSTILE_EXPECTED_HOSTNAMES does not include AUTH_URL hostname");
  process.exit(1);
}

if (configuredCaptchaKeys.length === captchaKeys.length) {
  const hcaptchaHostnames = new Set(
    (
      process.env.HCAPTCHA_EXPECTED_HOSTNAMES ??
      process.env.TURNSTILE_EXPECTED_HOSTNAMES
    )
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!hcaptchaHostnames.has(authHostname)) {
    console.error("✗ hCaptcha expected hostnames do not include AUTH_URL hostname");
    process.exit(1);
  }
}

console.log("✓ production security environment configured");
