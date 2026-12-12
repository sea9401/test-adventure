// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANDROID_APP_REFERRER,
  APP_CHANNEL_ATTRIBUTE,
  APP_CHANNEL_STORAGE_KEY,
  appChannelInitScript,
  isAndroidAppChannel,
  probeAndroidAppChannel,
} from "./appChannel";

function setReferrer(value: string) {
  Object.defineProperty(document, "referrer", { value, configurable: true });
}

function runInitScript() {
  new Function(appChannelInitScript())();
}

beforeEach(() => {
  document.documentElement.removeAttribute(APP_CHANNEL_ATTRIBUTE);
  sessionStorage.clear();
  setReferrer("");
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  document.documentElement.removeAttribute(APP_CHANNEL_ATTRIBUTE);
  vi.unstubAllGlobals();
});

describe("app channel init script", () => {
  it("does not mark a plain browser tab", () => {
    setReferrer("https://www.google.com/");
    runInitScript();
    expect(document.documentElement.hasAttribute(APP_CHANNEL_ATTRIBUTE)).toBe(false);
    expect(sessionStorage.getItem(APP_CHANNEL_STORAGE_KEY)).toBeNull();
    expect(isAndroidAppChannel()).toBe(false);
  });

  it("marks the tab the Android app opened, by referrer", () => {
    setReferrer(`${ANDROID_APP_REFERRER}/`);
    runInitScript();
    expect(document.documentElement.getAttribute(APP_CHANNEL_ATTRIBUTE)).toBe("android");
    expect(sessionStorage.getItem(APP_CHANNEL_STORAGE_KEY)).toBe("android");
    expect(isAndroidAppChannel()).toBe(true);
  });

  it("marks the tab by the launcher start address", () => {
    window.history.replaceState(null, "", "/?app=android");
    runInitScript();
    expect(isAndroidAppChannel()).toBe(true);
  });

  it("keeps the mark across reloads in the same tab", () => {
    sessionStorage.setItem(APP_CHANNEL_STORAGE_KEY, "android");
    runInitScript();
    expect(isAndroidAppChannel()).toBe(true);
  });

  it("ignores another app's referrer and other query values", () => {
    setReferrer("android-app://com.example.other/");
    window.history.replaceState(null, "", "/?app=ios");
    runInitScript();
    expect(isAndroidAppChannel()).toBe(false);
  });
});

describe("probeAndroidAppChannel", () => {
  it("is false in a browser without the Digital Goods API", async () => {
    expect(await probeAndroidAppChannel()).toBe(false);
    expect(isAndroidAppChannel()).toBe(false);
  });

  it("is false when Google Play billing refuses the tab", async () => {
    vi.stubGlobal(
      "getDigitalGoodsService",
      vi.fn(async () => {
        throw new Error("unsupported context");
      }),
    );
    expect(await probeAndroidAppChannel()).toBe(false);
    expect(sessionStorage.getItem(APP_CHANNEL_STORAGE_KEY)).toBeNull();
  });

  it("marks an unmarked tab when Google Play billing answers", async () => {
    const connect = vi.fn(async () => ({}));
    vi.stubGlobal("getDigitalGoodsService", connect);
    expect(await probeAndroidAppChannel()).toBe(true);
    expect(connect).toHaveBeenCalledWith("https://play.google.com/billing");
    expect(isAndroidAppChannel()).toBe(true);
    expect(sessionStorage.getItem(APP_CHANNEL_STORAGE_KEY)).toBe("android");
  });

  it("does not ask again for a tab that is already marked", async () => {
    const connect = vi.fn(async () => ({}));
    vi.stubGlobal("getDigitalGoodsService", connect);
    document.documentElement.setAttribute(APP_CHANNEL_ATTRIBUTE, "android");
    expect(await probeAndroidAppChannel()).toBe(true);
    expect(connect).not.toHaveBeenCalled();
  });
});
