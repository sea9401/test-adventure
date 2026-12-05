// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetScriptedInputReportsForTests } from "@/lib/inputTrust";
import { MiningView } from "./MiningView";
import { WoodcuttingView } from "./WoodcuttingView";

const pending = () => new Promise<never>(() => {});
const unusedAsyncHandler = vi.fn(async () => undefined);

// jsdom 의 fireEvent 는 스크립트가 만든 입력(isTrusted=false)과 같다.
describe("벌목·채광 시작의 손입력 확인", () => {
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

  function renderMining() {
    const start = vi.fn(pending);
    render(
      <MiningView
        start={start}
        finish={pending}
        materials={{}}
        log={{ successes: 0, xp: 0, oreEarned: 0, byproductsEarned: 0 }}
        autoSession={null}
        autoResult={null}
        autoLoading={false}
        activeAutoActivity={null}
        startAuto={unusedAsyncHandler}
        claimAuto={unusedAsyncHandler}
        cancelAuto={unusedAsyncHandler}
        onBack={vi.fn()}
        spotId="iron_quarry"
      />,
    );
    return start;
  }

  function renderWoodcutting() {
    const start = vi.fn(pending);
    render(
      <WoodcuttingView
        start={start}
        finish={pending}
        materials={{}}
        log={{ cuts: 0, xp: 0, timberEarned: 0 }}
        durationReductionPct={0}
        autoSession={null}
        autoResult={null}
        autoLoading={false}
        activeAutoActivity={null}
        startAuto={unusedAsyncHandler}
        claimAuto={unusedAsyncHandler}
        cancelAuto={unusedAsyncHandler}
        onBack={vi.fn()}
        spotId="pine_grove"
      />,
    );
    return start;
  }

  function inputSignals() {
    return fetchMock.mock.calls
      .filter(([url]) => url === "/api/v2/activity-verification/input-signal")
      .map(([, init]) => JSON.parse(String(init?.body)));
  }

  it("운영 환경에서 스크립트가 만든 누름은 채광 시작으로 이어지지 않는다", () => {
    vi.stubEnv("NODE_ENV", "production");
    const start = renderMining();

    fireEvent.click(
      screen.getByRole("button", { name: "철 채석장에서 채광 시작" }),
    );

    expect(start).not.toHaveBeenCalled();
    expect(inputSignals()).toEqual([{ activity: "mining" }]);
  });

  it("운영 환경에서 스크립트가 만든 누름은 벌목 시작으로 이어지지 않는다", () => {
    vi.stubEnv("NODE_ENV", "production");
    const start = renderWoodcutting();

    fireEvent.click(
      screen.getByRole("button", { name: "소나무숲에서 벌목 시작" }),
    );

    expect(start).not.toHaveBeenCalled();
    expect(inputSignals()).toEqual([{ activity: "woodcutting" }]);
  });

  it("테스트 환경의 누름은 그대로 시작으로 이어진다", () => {
    const start = renderMining();
    fireEvent.click(
      screen.getByRole("button", { name: "철 채석장에서 채광 시작" }),
    );
    expect(start).toHaveBeenCalledTimes(1);
    expect(inputSignals()).toEqual([]);
  });
});
