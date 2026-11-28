// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetScriptedInputReportsForTests } from "@/lib/inputTrust";
import { FishingView } from "./FishingView";

vi.mock("./FishingCanvas", () => ({
  FishingSceneCanvas: () => null,
}));

// jsdom 의 fireEvent 는 스크립트가 만든 입력(isTrusted=false)과 같다.
describe("낚시 화면의 손입력 확인", () => {
  const fetchMock = vi.fn(async (...args: Parameters<typeof fetch>) => {
    void args;
    return Response.json({ ok: true });
  });

  beforeEach(() => {
    resetScriptedInputReportsForTests();
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function renderView() {
    const cast = vi.fn(() =>
      Promise.resolve({ castId: "cast-1", biteDelayMs: 60_000 }),
    );
    render(
      <FishingView
        cast={cast}
        reel={() => Promise.resolve({ caught: false, reason: "missed_window" })}
        dailyCatchCoins={{ earned: 0, cap: 100 }}
        dailyCatchItems={[]}
      />,
    );
    return cast;
  }

  it("운영 환경에서 스크립트가 만든 누름과 키 입력은 던지기로 이어지지 않는다", () => {
    vi.stubEnv("NODE_ENV", "production");
    const cast = renderView();

    for (const button of screen.getAllByRole("button", { name: "찌 던지기" })) {
      fireEvent.click(button);
    }
    fireEvent.keyDown(window, { key: "Enter" });

    expect(cast).not.toHaveBeenCalled();
    const signals = fetchMock.mock.calls.filter(
      ([url]) => url === "/api/v2/activity-verification/input-signal",
    );
    expect(signals).toHaveLength(1);
    expect(JSON.parse(String(signals[0][1]?.body))).toEqual({
      activity: "fishing",
    });
  });

  it("테스트 환경의 누름은 그대로 던지기로 이어진다", () => {
    const cast = renderView();
    fireEvent.click(screen.getAllByRole("button", { name: "찌 던지기" })[0]);
    expect(cast).toHaveBeenCalledTimes(1);
    expect(
      fetchMock.mock.calls.some(
        ([url]) => url === "/api/v2/activity-verification/input-signal",
      ),
    ).toBe(false);
  });
});
