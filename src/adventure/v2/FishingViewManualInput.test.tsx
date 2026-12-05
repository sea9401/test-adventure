// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetScriptedInputReportsForTests } from "@/lib/inputTrust";
import { FishingView } from "./FishingView";

vi.mock("./FishingCanvas", () => ({
  FishingSceneCanvas: () => null,
  FishingResultScene: () => null,
}));
// 화면 머리의 전공 표시는 이 테스트와 무관한 조회를 한다.
vi.mock("./LifeMajorBadge", () => ({
  LifeMajorBadge: () => null,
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

  const reel = vi.fn(
    async (castId: string, reactionMs: number, press?: unknown) => {
      void castId;
      void reactionMs;
      void press;
      return { caught: false as const, reason: "too_early" };
    },
  );

  function renderView() {
    const cast = vi.fn(() =>
      Promise.resolve({ castId: "cast-1", biteDelayMs: 60_000 }),
    );
    reel.mockClear();
    render(
      <FishingView
        cast={cast}
        reel={reel}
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

  it("챔질 입력의 종류·누른 자리·누르고 있던 시간을 함께 넘긴다", async () => {
    renderView();
    fireEvent.click(screen.getAllByRole("button", { name: "찌 던지기" })[0]);
    const zone = await screen.findByRole("button", { name: "챔질" });
    await waitFor(() => expect(zone).toHaveProperty("disabled", false));

    fireEvent.pointerDown(zone, { pointerType: "touch", clientX: 180, clientY: 402 });
    fireEvent.click(zone, { clientX: 180, clientY: 402, detail: 1 });

    await waitFor(() => expect(reel).toHaveBeenCalledTimes(1));
    expect(reel.mock.calls[0][0]).toBe("cast-1");
    expect(reel.mock.calls[0][2]).toMatchObject({ kind: "touch", x: 180, y: 402 });
    expect(
      (reel.mock.calls[0][2] as { holdMs?: number }).holdMs,
    ).toBeGreaterThanOrEqual(0);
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
