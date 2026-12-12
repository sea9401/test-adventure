import { describe, expect, it } from "vitest";
import { readGooglePlayBillingConfig } from "./googlePlayConfig";

const serviceAccount = JSON.stringify({
  type: "service_account",
  client_email: "billing@msmsge.iam.gserviceaccount.com",
  private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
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
      privateKey: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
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
