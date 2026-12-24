// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { V2DungeonFloorView } from "./V2DungeonFloorView";

vi.mock("@/adventure/storyFlags/useStoryFlags", () => ({
  useStoryFlags: () => ({
    state: { flags: [] },
    set: vi.fn(),
  }),
}));

vi.mock("./autoHuntStopConditions", async (importActual) => {
  const actual =
    await importActual<typeof import("./autoHuntStopConditions")>();
  return {
    ...actual,
    useAutoHuntStopConfig: () => ({
      config: actual.DEFAULT_AUTO_HUNT_STOP_CONFIG,
      configRef: { current: actual.DEFAULT_AUTO_HUNT_STOP_CONFIG },
      updateConfig: vi.fn(),
    }),
  };
});

const fetchMock = vi.fn();

function response(body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("희귀 탐사 지도 전환", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("이전 지도가 만료된 뒤 새로 발견한 유적 탐사 상태를 표시한다", async () => {
    const now = Date.now();
    fetchMock
      .mockResolvedValueOnce(
        response({ ok: true, rareMaps: [], serverNow: now }),
      )
      .mockResolvedValueOnce(
        response({
          ok: true,
          rareMaps: [
            {
              iid: "new-relic-map",
              kind: "relic_map",
              depth: 10,
              runsLeft: 10,
              foundAt: now,
            },
          ],
          serverNow: now,
        }),
      );

    const props = {
      floorId: 10,
      outpostId: "outpost-1",
      playerName: "모험가",
      playerGender: "male" as const,
      stamina: { current: 100, lastUpdatedAt: 0 },
      setStamina: vi.fn(),
      onBack: vi.fn(),
      onReturnToNormalHunt: vi.fn(),
    };

    const { rerender } = render(
      <V2DungeonFloorView {...props} rareMapIid="expired-map" />,
    );

    await screen.findByText("희귀 탐사 시간이 만료되어 일반 사냥터로 이동합니다.");

    rerender(
      <V2DungeonFloorView {...props} rareMapIid="new-relic-map" />,
    );

    await waitFor(() => {
      expect(screen.getByText(/희귀 탐사 진행 중 · 1회 전투/)).toBeDefined();
    });
    expect(
      screen.queryByText("희귀 탐사 시간이 만료되어 일반 사냥터로 이동합니다."),
    ).toBeNull();
  });

  it("희귀 탐사 단추는 따로 고르지 않았으면 누르는 즉시 가장 먼저 끝나는 지도로 입장한다", async () => {
    // Break caught: 배포 전에는 한 번이던 입장이 목록을 거쳐 두 번이 된다.
    const now = Date.now();
    fetchMock.mockResolvedValueOnce(
      response({
        ok: true,
        rareMaps: [
          { iid: "later-map", kind: "sage_map", depth: 10, runsLeft: 30, foundAt: now },
          { iid: "first-map", kind: "worn_map", depth: 10, runsLeft: 30, foundAt: now - 60_000 },
        ],
        serverNow: now,
      }),
    );

    const onEnterRareMap = vi.fn();
    render(
      <V2DungeonFloorView
        floorId={10}
        outpostId="outpost-1"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        onEnterRareMap={onEnterRareMap}
      />,
    );

    const rareMapButton = await screen.findByRole("button", {
      name: /^희귀 탐사 입장: 낡은 탐사로, 지도 2개, 남은 시간 (29|28)분$/,
    });
    const settingsButton = screen.getByRole("button", { name: "전투 설정" });
    expect(rareMapButton.parentElement).toBe(settingsButton.parentElement);

    fireEvent.click(rareMapButton);
    expect(onEnterRareMap).toHaveBeenCalledTimes(1);
    expect(onEnterRareMap).toHaveBeenCalledWith(
      expect.objectContaining({ iid: "first-map" }),
    );
    expect(screen.queryByRole("button", { name: "낡은 탐사로 입장" })).toBeNull();
  });

  it("미개척지 사냥 화면에도 가진 희귀 탐사 지도 단추가 보이고, 누르면 그 지도로 입장한다", async () => {
    // Break caught: 미개척지에서 얻은 지도를 미개척지 화면에서는 볼 수도 들어갈 수도 없다(건의 #956).
    const now = Date.now();
    fetchMock.mockResolvedValueOnce(
      response({
        ok: true,
        rareMaps: [
          { iid: "found-in-unexplored", kind: "worn_map", depth: 10, runsLeft: 30, foundAt: now },
        ],
        serverNow: now,
      }),
    );

    const onEnterRareMap = vi.fn();
    render(
      <V2DungeonFloorView
        floorId={105}
        huntMode="unexplored"
        outpostId="unexplored"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        onEnterRareMap={onEnterRareMap}
      />,
    );

    const rareMapButton = await screen.findByRole("button", {
      name: /^희귀 탐사 입장: 낡은 탐사로, 지도 1개, 남은 시간 (30|29)분$/,
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/v2/me/rare-maps");
    fireEvent.click(rareMapButton);
    expect(onEnterRareMap).toHaveBeenCalledWith(
      expect.objectContaining({ iid: "found-in-unexplored" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "전투 설정" }));
    expect(screen.getByRole("button", { name: "목록에서 고르기" })).toBeDefined();
  });

  it("전투 설정에서 목록에서 고르기로 바꾸면 저장되고, 단추가 지도 목록을 펼친다", async () => {
    // Break caught: 설정을 바꿔도 단추 동작이 그대로이거나, 다음에 들어오면 설정이 사라진다.
    const now = Date.now();
    fetchMock.mockResolvedValueOnce(
      response({
        ok: true,
        rareMaps: [
          { iid: "quick-map", kind: "worn_map", depth: 10, runsLeft: 30, foundAt: now },
        ],
        serverNow: now,
      }),
    );

    const onEnterRareMap = vi.fn();
    render(
      <V2DungeonFloorView
        floorId={10}
        outpostId="outpost-1"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        onEnterRareMap={onEnterRareMap}
      />,
    );

    await screen.findByRole("button", { name: /^희귀 탐사 입장: 낡은 탐사로/ });
    fireEvent.click(screen.getByRole("button", { name: "전투 설정" }));
    expect(
      screen.getByRole("button", { name: "바로 입장" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "목록에서 고르기" }));
    expect(localStorage.getItem("v2-rare-map-entry-mode.v1")).toBe("list");

    const rareMapButton = screen.getByRole("button", {
      name: /^희귀 탐사 지도 1개, 남은 시간 (30|29)분$/,
    });
    fireEvent.click(rareMapButton);
    expect(onEnterRareMap).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "낡은 탐사로 입장" }));
    expect(onEnterRareMap).toHaveBeenCalledWith(
      expect.objectContaining({ iid: "quick-map" }),
    );
  });

  it("목록에서 고르기를 저장해 둔 모험가에게는 단추가 사냥 버튼과 같은 줄에 있고, 누르면 지도 목록이 펼쳐져 그 지도로 입장한다", async () => {
    localStorage.setItem("v2-rare-map-entry-mode.v1", "list");
    const now = Date.now();
    fetchMock.mockResolvedValueOnce(
      response({
        ok: true,
        rareMaps: [
          {
            iid: "quick-map",
            kind: "worn_map",
            depth: 10,
            runsLeft: 30,
            foundAt: now,
          },
        ],
        serverNow: now,
      }),
    );

    const onEnterRareMap = vi.fn();
    render(
      <V2DungeonFloorView
        floorId={10}
        outpostId="outpost-1"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        onEnterRareMap={onEnterRareMap}
      />,
    );

    const huntButton = screen.getByRole("button", { name: /사냥/ });
    const rareMapButton = await screen.findByRole("button", {
      name: /^희귀 탐사 지도 1개, 남은 시간 (30|29)분$/,
    });
    const actionGrid = huntButton.closest("[data-hunt-primary-actions]");
    expect(actionGrid).not.toBeNull();
    expect(rareMapButton.closest("[data-hunt-primary-actions]")).toBe(actionGrid);
    // 설정 버튼과 같은 칸에 나란히 있어 버튼 줄이 한 줄로 유지된다.
    const settingsButton = screen.getByRole("button", { name: "전투 설정" });
    expect(rareMapButton.parentElement).toBe(settingsButton.parentElement);
    expect(screen.queryByRole("button", { name: "낡은 탐사로 입장" })).toBeNull();

    fireEvent.click(rareMapButton);
    expect(rareMapButton.getAttribute("aria-expanded")).toBe("true");
    const entry = screen.getByRole("button", { name: "낡은 탐사로 입장" });
    // 목록은 버튼 줄 위에 펼쳐진다.
    expect(
      entry.compareDocumentPosition(huntButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // 설정을 열면 지도 목록은 닫힌다.
    fireEvent.click(settingsButton);
    expect(screen.queryByRole("button", { name: "낡은 탐사로 입장" })).toBeNull();
    fireEvent.click(rareMapButton);
    expect(settingsButton.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "낡은 탐사로 입장" }));
    expect(onEnterRareMap).toHaveBeenCalledWith(
      expect.objectContaining({ iid: "quick-map" }),
    );
    expect(screen.queryByRole("button", { name: "낡은 탐사로 입장" })).toBeNull();
  });

  it.each([
    { label: "일반 사냥터", floorId: 10, huntMode: "normal" as const, depth: 10 },
    // 미개척지 난이도는 지도 단계가 아니다. 대장간과 같은 추천 단계를 쓴다.
    { label: "미개척지", floorId: 105, huntMode: "unexplored" as const, depth: 12 },
  ])("$label: 지도가 없으면 같은 자리에서 조각으로 지도를 조합하고 바로 들어갈 수 있다", async ({ floorId, huntMode, depth }) => {
    // Break caught: 지도를 다 쓸 때마다 대장간까지 다녀와야 한다(건의 #972).
    const now = Date.now();
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/v2/me/scavenged-crafting"
        ? response({
            ok: true,
            rareMaps: [
              { iid: "crafted-map", kind: "worn_map", depth, runsLeft: 30, foundAt: now },
            ],
            materialLeft: 3,
            goldCost: 300_000,
          })
        : response({
            ok: true,
            rareMaps: [],
            serverNow: now,
            combine: { fragments: 13, spendableGold: 5_000_000 },
          }),
    );

    const onEnterRareMap = vi.fn();
    const onRefresh = vi.fn();
    render(
      <V2DungeonFloorView
        floorId={floorId}
        huntMode={huntMode}
        outpostId="outpost-1"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        frontierDepth={12}
        onEnterRareMap={onEnterRareMap}
        onRefresh={onRefresh}
      />,
    );

    const combineButton = await screen.findByRole("button", {
      name: "지도 조합, 찢어진 지도 조각 13개",
    });
    const settingsButton = screen.getByRole("button", { name: "전투 설정" });
    expect(combineButton.parentElement).toBe(settingsButton.parentElement);

    fireEvent.click(combineButton);
    fireEvent.click(settingsButton);
    expect(screen.queryByLabelText("지도 단계")).toBeNull();
    fireEvent.click(combineButton);
    expect(settingsButton.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: /^1장 조합/ }));
    const entry = await screen.findByRole("button", { name: /^희귀 탐사 입장: 낡은 탐사로/ });
    const craftCall = fetchMock.mock.calls.find(([url]) => url === "/api/v2/me/scavenged-crafting");
    expect(JSON.parse(craftCall![1].body)).toEqual({ recipe: "rare_map", quantity: 1, depth });
    // 조합비가 빠진 골드를 화면 위쪽 보유 골드에도 맞춘다.
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("지도 단계")).toBeNull();
    // 남은 조각이 열 개 미만이라 조합 단추는 없어진다.
    expect(screen.queryByRole("button", { name: /^지도 조합/ })).toBeNull();

    fireEvent.click(entry);
    expect(onEnterRareMap).toHaveBeenCalledWith(
      expect.objectContaining({ iid: "crafted-map" }),
    );
  });

  it.each([
    { label: "지도 1개", count: 1 },
    { label: "보유 한도 5개", count: 5 },
  ])("$label: 희귀 탐사 단추는 조합 단추를 밀어내지 않고 그 왼쪽에 나온다", async ({ count }) => {
    // Break caught: 조합 단추 자리에 희귀 탐사 단추가 바뀌어 나와, 사냥 버튼 오른쪽 끝을
    // 연달아 누르던 모험가가 지도가 나와도 일반 사냥을 계속한다.
    const now = Date.now();
    fetchMock.mockResolvedValueOnce(
      response({
        ok: true,
        rareMaps: Array.from({ length: count }, (_, i) => ({
          iid: `map-${i}`, kind: "worn_map", depth: 10, runsLeft: 30, foundAt: now + i,
        })),
        serverNow: now,
        combine: { fragments: 500, spendableGold: 5_000_000 },
      }),
    );
    render(
      <V2DungeonFloorView
        floorId={10}
        outpostId="outpost-1"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        onEnterRareMap={vi.fn()}
      />,
    );
    const entry = await screen.findByRole("button", { name: /^희귀 탐사 입장/ });
    const combine = screen.getByRole("button", { name: /^지도 조합/ });
    const settings = screen.getByRole("button", { name: "전투 설정" });
    expect([...settings.parentElement!.children]).toEqual([entry, combine, settings]);
  });

  it("지도 목록과 조합 칸은 한 번에 하나만 펼쳐진다", async () => {
    localStorage.setItem("v2-rare-map-entry-mode.v1", "list");
    const now = Date.now();
    fetchMock.mockImplementation(async () =>
      response({
        ok: true,
        rareMaps: [
          { iid: "a", kind: "worn_map", depth: 10, runsLeft: 30, foundAt: now },
        ],
        serverNow: now,
        combine: { fragments: 500, spendableGold: 5_000_000 },
      }),
    );
    render(
      <V2DungeonFloorView
        floorId={10}
        outpostId="outpost-1"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        frontierDepth={12}
        onEnterRareMap={vi.fn()}
      />,
    );
    const entry = await screen.findByRole("button", { name: /^희귀 탐사 지도 1개/ });
    const combine = screen.getByRole("button", { name: /^지도 조합/ });
    fireEvent.click(entry);
    fireEvent.click(combine);
    expect(screen.queryByRole("button", { name: "낡은 탐사로 입장" })).toBeNull();
    expect(screen.getByLabelText("지도 단계")).toBeDefined();
    fireEvent.click(entry);
    expect(screen.queryByLabelText("지도 단계")).toBeNull();
    expect(screen.getByRole("button", { name: "낡은 탐사로 입장" })).toBeDefined();
  });

  it("희귀 탐사를 진행하는 동안에도 지도 조합 단추가 자리를 지킨다", async () => {
    const now = Date.now();
    fetchMock.mockResolvedValueOnce(
      response({
        ok: true,
        rareMaps: [
          { iid: "active-map", kind: "worn_map", depth: 10, runsLeft: 30, foundAt: now },
        ],
        serverNow: now,
        combine: { fragments: 500, spendableGold: 5_000_000 },
      }),
    );
    render(
      <V2DungeonFloorView
        floorId={10}
        outpostId="outpost-1"
        playerName="모험가"
        playerGender="male"
        stamina={{ current: 100, lastUpdatedAt: 0 }}
        setStamina={vi.fn()}
        onBack={vi.fn()}
        rareMapIid="active-map"
        onEnterRareMap={vi.fn()}
      />,
    );
    await screen.findByText(/희귀 탐사 진행 중 · 1회 전투/);
    expect(screen.getByRole("button", { name: /^지도 조합/ })).toBeDefined();
  });

  it("부모가 탐사 콜백을 새로 만들어도 희귀 지도 목록을 다시 요청하지 않는다", async () => {
    const now = Date.now();
    fetchMock.mockResolvedValue(
      response({ ok: true, rareMaps: [], serverNow: now }),
    );

    const baseProps = {
      floorId: 10,
      outpostId: "outpost-1",
      playerName: "모험가",
      playerGender: "male" as const,
      stamina: { current: 100, lastUpdatedAt: 0 },
      setStamina: vi.fn(),
      onBack: vi.fn(),
    };
    const { rerender } = render(
      <V2DungeonFloorView
        {...baseProps}
        onEnterRareMap={vi.fn()}
        onReturnToNormalHunt={vi.fn()}
      />,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender(
      <V2DungeonFloorView
        {...baseProps}
        onEnterRareMap={vi.fn()}
        onReturnToNormalHunt={vi.fn()}
      />,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
