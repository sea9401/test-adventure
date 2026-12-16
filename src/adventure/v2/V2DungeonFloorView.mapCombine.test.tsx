// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TORN_MAP_FRAGMENT_MATERIAL_ID } from "@/adventure/data/v2/scavengedCrafting";

const mocks = vi.hoisted(() => ({ hunt: vi.fn(), notifySystem: vi.fn() }));

vi.mock("@/adventure/storyFlags/useStoryFlags", () => ({
  useStoryFlags: () => ({ state: { flags: [] }, set: vi.fn() }),
}));
vi.mock("@/adventure/v2/useDungeonHunt", () => ({
  useDungeonHunt: () => ({
    busy: false,
    lastResult: null,
    hunt: mocks.hunt,
    huntBatch: vi.fn(),
  }),
}));
vi.mock("@/adventure/v2/RewardToastProvider", async (importActual) => ({
  ...(await importActual<typeof import("./RewardToastProvider")>()),
  useSystemToast: () => ({ notifySystem: mocks.notifySystem }),
}));

import { V2DungeonFloorView } from "./V2DungeonFloorView";

// 사냥 화면은 자동 사냥 설정도 함께 불러오므로 주소별로 나눠 응답한다.
const rareMapsApi = vi.fn<() => Promise<Response>>();
const combineApi = vi.fn<() => Promise<Response>>();
const fetchMock = vi.fn(async (url: string) =>
  url === "/api/v2/me/rare-maps"
    ? rareMapsApi()
    : url === "/api/v2/me/scavenged-crafting"
      ? combineApi()
      : new Response(null, { status: 404 }),
);
const json = (body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const snapshot = (fragments: number) =>
  json({
    ok: true,
    rareMaps: [],
    serverNow: Date.now(),
    combine: { fragments, spendableGold: 5_000_000 },
  });

function renderHunt() {
  return render(
    <V2DungeonFloorView
      floorId={10}
      outpostId="outpost-1"
      playerName="모험가"
      playerGender="male"
      stamina={{ current: 100, lastUpdatedAt: Date.now() }}
      setStamina={vi.fn()}
      hp={{ hp: 100, maxHp: 100, anchorMs: Date.now() }}
      setHp={vi.fn()}
      onBack={vi.fn()}
      frontierDepth={12}
      onEnterRareMap={vi.fn()}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  rareMapsApi.mockReset();
  combineApi.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("사냥 화면 지도 조합 연결", () => {
  it("사냥에서 얻은 조각으로 열 개가 되면 화면을 다시 열지 않아도 조합 단추가 나온다", async () => {
    // Break caught: 화면에 들어올 때 9개였으면 조각을 더 얻어도 단추가 나오지 않는다.
    rareMapsApi.mockResolvedValueOnce(snapshot(9));
    mocks.hunt.mockResolvedValueOnce({
      floor: 10,
      enemyName: "슬라임",
      won: true,
      expGained: 5,
      goldGained: 3,
      levelsGained: 0,
      turns: 1,
      hpBefore: 100,
      hpAfter: 95,
      maxHp: 100,
      drops: { [TORN_MAP_FRAGMENT_MATERIAL_ID]: 1 },
    });
    renderHunt();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^지도 조합/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^사냥 \(/ }));
    expect(
      await screen.findByRole("button", { name: "지도 조합, 찢어진 지도 조각 10개" }),
    ).toBeDefined();
  });

  it("조합하기 전에 요청한 목록이 조합 뒤에 도착해도 새 지도가 사라지지 않는다", async () => {
    // Break caught: 조합 칸을 열자마자 조합하면 늦게 온 빈 목록이 방금 만든 지도를 지운다.
    let resolveStale: (response: Response) => void = () => {};
    rareMapsApi
      .mockResolvedValueOnce(snapshot(20))
      .mockImplementationOnce(
        () => new Promise<Response>((resolve) => { resolveStale = resolve; }),
      );
    combineApi.mockResolvedValueOnce(
      json({
        ok: true,
        rareMaps: [
          { iid: "m1", kind: "worn_map", depth: 10, runsLeft: 30, foundAt: Date.now() },
          { iid: "m2", kind: "secret_shop_map", depth: 10, runsLeft: 1, foundAt: Date.now() },
        ],
        materialLeft: 0,
        goldCost: 600_000,
      }),
    );
    renderHunt();
    fireEvent.click(await screen.findByRole("button", { name: /^지도 조합/ }));
    fireEvent.click(screen.getByRole("button", { name: /^2장 조합/ }));
    await screen.findByRole("button", { name: /^희귀 탐사 입장: 낡은 탐사로/ });
    await act(async () => resolveStale(snapshot(20)));
    expect(screen.getByRole("button", { name: /^희귀 탐사 입장: 낡은 탐사로/ })).toBeDefined();

    // 비밀 상점은 사냥 화면에서 들어갈 수 없으니 어디로 가야 하는지 함께 알린다.
    expect(mocks.notifySystem).toHaveBeenCalledWith(
      "지도 조합: 낡은 탐사로 1장, 비밀 상점 지도 1장 (−600,000 G). 비밀 상점은 사냥터 목록의 열린 레어맵에서 들어갑니다.",
      "success",
    );
  });
});
