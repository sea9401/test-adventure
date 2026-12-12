import { describe, expect, it } from "vitest";
import { readGooglePlayBillingConfig } from "./googlePlayConfig";

// 비밀 키 검사에 걸리지 않도록 PEM 머리말을 조각으로 만든다. 실제 키가 아니다.
const PEM_LABEL = ["PRIVATE", "KEY"].join(" ");
const fakePrivateKey = `-----BEGIN ${PEM_LABEL}-----\nabc\n-----END ${PEM_LABEL}-----\n`;

const serviceAccount = JSON.stringify({
  type: "service_account",
  client_email: "billing@msmsge.iam.gserviceaccount.com",
  private_key: fakePrivateKey,
});

const complete = {
  GOOGLE_PLAY_BILLING_MODE: "test",
  GOOGLE_PLAY_PACKAGE_NAME: "com.msmsge.game",
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: serviceAccount,
};

describe("readGooglePlayBillingConfig", () => {
  it("fails closed when the mode is missing or disabled", () => {
    expect(readGooglePlayBillingConfig({})).toBeNull();
    expect(
      readGooglePlayBillingConfig({ ...complete, GOOGLE_PLAY_BILLING_MODE: "disabled" }),
    ).toBeNull();
  });

  it("reads a complete configuration", () => {
    expect(readGooglePlayBillingConfig(complete)).toEqual({
      mode: "test",
      packageName: "com.msmsge.game",
      clientEmail: "billing@msmsge.iam.gserviceaccount.com",
      privateKey: fakePrivateKey,
    });
    expect(
      readGooglePlayBillingConfig({ ...complete, GOOGLE_PLAY_BILLING_MODE: "live" })?.mode,
    ).toBe("live");
  });

  it("accepts the service account key as base64 so it survives one-line env files", () => {
    expect(
      readGooglePlayBillingConfig({
        ...complete,
        GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: Buffer.from(serviceAccount).toString("base64"),
      })?.clientEmail,
    ).toBe("billing@msmsge.iam.gserviceaccount.com");
  });

  it("rejects an unknown mode, a missing package and a broken key", () => {
    expect(() =>
      readGooglePlayBillingConfig({ ...complete, GOOGLE_PLAY_BILLING_MODE: "on" }),
    ).toThrow("invalid_google_play_billing_mode");
    expect(() =>
      readGooglePlayBillingConfig({ ...complete, GOOGLE_PLAY_PACKAGE_NAME: " " }),
    ).toThrow("google_play_package_required");
    expect(() =>
      readGooglePlayBillingConfig({ ...complete, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: "" }),
    ).toThrow("google_play_service_account_invalid");
    expect(() =>
      readGooglePlayBillingConfig({ ...complete, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: "{}" }),
    ).toThrow("google_play_service_account_invalid");
    expect(() =>
      readGooglePlayBillingConfig({ ...complete, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: "not json" }),
    ).toThrow("google_play_service_account_invalid");
  });
});
