// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as GameStateModule from "./GameStateProvider";
import { invalidateGameStateRequests } from "./fetchGameState";
import { useRefreshGameState } from "./GameStateRefreshContext";

vi.mock("next/navigation", () => ({
  usePathname: () => "/adventure",
  useRouter: () => ({
    back: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock("@/lib/usePresenceHeartbeat", () => ({
  usePresenceHeartbeat: vi.fn(),
}));

type NarrowGameStateModule = typeof GameStateModule & {
  useGameIdentityState: () => { viewerName: string };
  useGameResourceState: () => {
    gold: number;
    applyResourcePatch: (patch: { gold: number }) => void;
  };
};

const narrowGameState = GameStateModule as NarrowGameStateModule;

describe("GameStateProvider narrow contexts", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 503 })),
    );
  });

  afterEach(() => {
    cleanup();
    invalidateGameStateRequests();
    vi.unstubAllGlobals();
  });

  it("does not let a core response started before a resource patch overwrite gold", async () => {
    let resolveCore!: (response: Response) => void;
    const core = new Promise<Response>((resolve) => { resolveCore = resolve; });
    // 패치보다 먼저 출발한 응답(999)은 버리고, 패치 뒤에 다시 읽은 값(124)만 반영한다.
    const coreRead = vi.fn().mockReturnValueOnce(core)
      .mockImplementation(async () => Response.json({ character: { gold: 124 } }));
    vi.stubGlobal("fetch", vi.fn((url: string) => url === "/api/v2/me/state?view=core"
      ? coreRead() : Promise.resolve(new Response(null, { status: 503 }))));
    const shown: number[] = [];
    function Probe() {
      const { gold, applyResourcePatch } = narrowGameState.useGameResourceState();
      shown.push(gold);
      return <button onClick={() => applyResourcePatch({ gold: 123 })}>gold:{gold}</button>;
    }
    render(<GameStateModule.GameStateProvider><Probe /></GameStateModule.GameStateProvider>);
    await waitFor(() => expect(coreRead).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button"));
    await act(async () => {
      resolveCore(Response.json({ character: { gold: 999 } }));
      await core;
    });
    await waitFor(() => expect(screen.getByText("gold:124")).toBeTruthy());
    expect(shown).not.toContain(999);
    expect(coreRead).toHaveBeenCalledTimes(2);
  });

  // 건의 #946 — 자동 사냥 중 스태미나 회복약을 쓰면, 사용 직후의 새로고침이 끝나기 전에
  // 사냥 결과가 화면에 반영되면서 새로고침 응답이 버려졌다. 회복약 수와 스태미나가 그대로 보였다.
  it("reads again when a resource patch lands during a refresh, so the refresh is not lost", async () => {
    let resolveAfterPotion!: (response: Response) => void;
    const afterPotion = new Promise<Response>((resolve) => { resolveAfterPotion = resolve; });
    const state = (current: number, staminaPotions: number) => Response.json({
      character: { stamina: { current, lastUpdatedAt: 1, max: 2000 }, staminaPotions },
    });
    const coreRead = vi.fn()
      .mockImplementationOnce(async () => state(5, 4)) // 화면을 열 때
      .mockReturnValueOnce(afterPotion) // 회복약 사용 직후 새로고침
      .mockImplementation(async () => state(204, 3)); // 다시 읽기
    vi.stubGlobal("fetch", vi.fn((url: string) => url === "/api/v2/me/state?view=core"
      ? coreRead() : Promise.resolve(new Response(null, { status: 503 }))));
    function Probe() {
      const { stamina, staminaPotions, setStamina, applyResourcePatch } =
        GameStateModule.useGameState();
      const refresh = useRefreshGameState();
      return (
        <>
          <output>stamina:{stamina.current} potions:{staminaPotions}</output>
          <button onClick={() => void refresh()}>refresh</button>
          <button onClick={() => {
            // 회복약보다 먼저 처리된 사냥의 응답이 뒤늦게 도착한 경우.
            setStamina({ current: 4, lastUpdatedAt: 1 });
            applyResourcePatch({ gold: 10 });
          }}>hunt result</button>
        </>
      );
    }
    render(<GameStateModule.GameStateProvider><Probe /></GameStateModule.GameStateProvider>);
    await waitFor(() => expect(screen.getByText("stamina:5 potions:4")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await waitFor(() => expect(coreRead).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "hunt result" }));
    await act(async () => {
      resolveAfterPotion(state(205, 3));
      await afterPotion;
    });

    await waitFor(() => expect(screen.getByText("stamina:204 potions:3")).toBeTruthy());
    expect(coreRead).toHaveBeenCalledTimes(3);
  });

  it("coalesces refreshes after a mutation and applies a fresh authoritative response", async () => {
    let resolveOld!: (response: Response) => void;
    const old = new Promise<Response>((resolve) => { resolveOld = resolve; });
    const coreRead = vi.fn().mockReturnValueOnce(old)
      .mockResolvedValueOnce(Response.json({ character: { gold: 125 } }));
    vi.stubGlobal("fetch", vi.fn((url: string) => url === "/api/v2/me/state?view=core"
      ? coreRead() : Promise.resolve(new Response(null, { status: 503 }))));
    function Probe() {
      const { gold, applyResourcePatch } = narrowGameState.useGameResourceState();
      const refresh = useRefreshGameState();
      return <button onClick={() => {
        applyResourcePatch({ gold: 123 });
        for (let index = 0; index < 10; index += 1) void refresh();
      }}>gold:{gold}</button>;
    }
    render(<GameStateModule.GameStateProvider><Probe /></GameStateModule.GameStateProvider>);
    await waitFor(() => expect(coreRead).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("gold:123")).toBeTruthy();
    await act(async () => { resolveOld(Response.json({ character: { gold: 999 } })); });
    await waitFor(() => expect(screen.getByText("gold:125")).toBeTruthy());
    expect(coreRead).toHaveBeenCalledTimes(2);
  });

  it("stops rereading when every read keeps being superseded", async () => {
    let patch: ((value: { gold: number }) => void) | null = null;
    let superseding = false;
    const coreRead = vi.fn(async () => {
      // 읽을 때마다 그 사이 다른 수정이 끼어드는 상황(자동 사냥이 이어지는 동안).
      if (superseding) patch?.({ gold: coreRead.mock.calls.length });
      return Response.json({ character: { gold: 999 } });
    });
    vi.stubGlobal("fetch", vi.fn((url: string) => url === "/api/v2/me/state?view=core"
      ? coreRead() : Promise.resolve(new Response(null, { status: 503 }))));
    function Probe() {
      const { gold, applyResourcePatch } = narrowGameState.useGameResourceState();
      const refresh = useRefreshGameState();
      patch = applyResourcePatch;
      return <button onClick={() => void refresh()}>gold:{gold}</button>;
    }
    render(<GameStateModule.GameStateProvider><Probe /></GameStateModule.GameStateProvider>);
    await waitFor(() => expect(screen.getByText("gold:999")).toBeTruthy());
    coreRead.mockClear();
    superseding = true;

    fireEvent.click(screen.getByRole("button"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

    // 처음 한 번 + 다시 읽기 두 번에서 멈춘다.
    expect(coreRead).toHaveBeenCalledTimes(3);
    expect(screen.queryByText("gold:999")).toBeNull();
  });

  it("does not rerender an identity-only consumer when gold changes", async () => {
    let identityRenders = 0;

    function IdentityProbe() {
      const { viewerName } = narrowGameState.useGameIdentityState();
      identityRenders += 1;
      return <output data-testid="identity">{viewerName}</output>;
    }

    function ResourceProbe() {
      const { gold, applyResourcePatch } =
        narrowGameState.useGameResourceState();
      return (
        <button onClick={() => applyResourcePatch({ gold: 123 })}>
          gold:{gold}
        </button>
      );
    }

    render(
      <GameStateModule.GameStateProvider>
        <IdentityProbe />
        <ResourceProbe />
      </GameStateModule.GameStateProvider>,
    );

    await waitFor(() => expect(screen.getByText("gold:0")).toBeTruthy());
    await act(async () => Promise.resolve());
    const rendersBeforeGoldChange = identityRenders;

    fireEvent.click(screen.getByRole("button", { name: "gold:0" }));

    expect(screen.getByRole("button", { name: "gold:123" })).toBeTruthy();
    expect(identityRenders).toBe(rendersBeforeGoldChange);
  });
});
