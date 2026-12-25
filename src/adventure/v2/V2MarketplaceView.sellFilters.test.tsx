// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RewardToastProvider } from "./RewardToastProvider";
import { V2MarketplaceView } from "./V2MarketplaceView";
import { invalidateMarketplacePrices } from "./marketplace/marketplacePriceCache";

// 거래소 판매 탭의 장비 걸러 보기(건의 #938) — 인벤토리와 같은 정렬 선택 상자·유니크 칩을 쓴다.

vi.mock("./GameStateProvider", () => ({
  useEquipmentCodexContext: () => null,
  useGameState: () => ({
    coreLoopOn: true,
    bankedGold: 0,
    frontierDepth: 42,
    refreshGameState: vi.fn(async () => {}),
    applyResourcePatch: vi.fn(),
  }),
}));

// 저장 순서는 오래된 장비 → 최근 장비. 산군의 분쇄도끼만 유니크, 철검 하나는 제작품.
const owned = [
  { iid: "w1", id: "v2_iron_sword" },
  { iid: "w2", id: "v2_boss_mountain_axe" },
  { iid: "w3", id: "v2_mithril_sword" },
  { iid: "w4", id: "v2_iron_sword", locked: true },
  {
    iid: "w5",
    id: "v2_boss_canyon_fang",
    craftedBy: { name: "장인", level: 10 },
  },
];

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes("/sell-overview")) {
    return Response.json({
      ok: true,
      owned,
      equipped: {},
      materials: {},
      rareMaps: [],
      cashItems: {},
      cookingFoods: {},
      cookingFoodDefinitions: {},
      specimens: {},
    });
  }
  if (url.includes("/watchlist")) return Response.json({ ok: true, ids: [] });
  if (url.includes("/my-bids")) return Response.json({ ok: true, bids: [] });
  if (url.includes("/browse")) {
    return Response.json({
      ok: true,
      viewerGold: 0,
      auctionHours: 6,
      bidExtensionWindowMinutes: 10,
      bidExtensionMinutes: 10,
      listings: [],
    });
  }
  if (url.includes("/equipment")) return Response.json({ owned, equipped: {} });
  if (url.includes("/prices")) return Response.json({ ok: true, prices: {} });
  if (url.includes("/price-alerts")) return Response.json({ ok: true, alerts: [] });
  if (url.includes("/history")) return Response.json({ ok: true, trades: [] });
  return Response.json({ ok: true });
});

const NAMES = ["철검", "미스릴검", "산군의 분쇄도끼", "전갈왕의 독침"];

// 화면에 보이는 판매 장비 이름을 위에서부터.
function shownNames(): string[] {
  return screen
    .getAllByRole("button")
    .map((button) => button.querySelector("span")?.textContent ?? "")
    .filter((name) => NAMES.includes(name));
}

async function openSellWeapons() {
  render(
    <RewardToastProvider>
      <V2MarketplaceView onBack={() => {}} />
    </RewardToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /판매.*아이템 올리기/ }));
  await screen.findByText("산군의 분쇄도끼");
}

beforeEach(() => {
  invalidateMarketplacePrices();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("거래소 판매 탭 장비 걸러 보기", () => {
  it("유니크 칩을 누르면 유니크만 남고, 다시 누르면 전부 보인다", async () => {
    await openSellWeapons();
    expect(shownNames()).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: "유니크 2" }));

    expect(shownNames().sort()).toEqual(["산군의 분쇄도끼", "전갈왕의 독침"].sort());
    const pressed = screen.getByRole("button", { name: "유니크만 2" });
    expect(pressed.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(pressed);
    expect(shownNames()).toHaveLength(4);
  });

  it("유니크 칩과 제작품 구분을 함께 걸 수 있다", async () => {
    await openSellWeapons();

    fireEvent.click(screen.getByRole("button", { name: "유니크 2" }));
    fireEvent.change(screen.getByRole("combobox", { name: "제작품 구분" }), {
      target: { value: "crafted" },
    });

    expect(shownNames()).toEqual(["전갈왕의 독침"]);
  });

  it("정렬은 인벤토리와 같은 선택 상자로 고르고, 팔 수 없는 잠금 장비 기준은 빠진다", async () => {
    await openSellWeapons();

    const sort = screen.getByRole("combobox", { name: "장비 정렬 기준" });
    const labels = within(sort)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(labels).toEqual([
      "기본 · 종류별",
      "최근 획득 · 최신부터",
      "티어 · 높은순",
      "품질 · 높은순",
      "위력 · 높은순",
      "강화 · 높은순",
    ]);

    fireEvent.change(sort, { target: { value: "acquired" } });

    expect(shownNames()).toEqual(["전갈왕의 독침", "미스릴검", "산군의 분쇄도끼", "철검"]);
  });

  it("걸러 본 결과 수를 보여 준다", async () => {
    await openSellWeapons();
    expect(screen.getByText("4개")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "유니크 2" }));

    expect(screen.getByText("2개")).toBeTruthy();
  });
});
