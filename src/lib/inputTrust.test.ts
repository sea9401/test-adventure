import { afterEach, describe, expect, it, vi } from "vitest";
import { isScriptedInput } from "./inputTrust";

describe("isScriptedInput", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("테스트 환경에서는 어떤 입력도 막지 않는다", () => {
    expect(isScriptedInput({ isTrusted: false })).toBe(false);
  });

  it("운영 환경에서는 스크립트가 만든 입력을 가려낸다", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(isScriptedInput({ isTrusted: false })).toBe(true);
    expect(isScriptedInput({ nativeEvent: { isTrusted: false } })).toBe(true);
  });

  it("운영 환경에서도 사람이 낸 입력과 값이 없는 입력은 통과시킨다", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(isScriptedInput({ isTrusted: true })).toBe(false);
    expect(
      isScriptedInput({ isTrusted: true, nativeEvent: { isTrusted: true } }),
    ).toBe(false);
    expect(isScriptedInput({})).toBe(false);
    expect(isScriptedInput(null)).toBe(false);
  });
});
