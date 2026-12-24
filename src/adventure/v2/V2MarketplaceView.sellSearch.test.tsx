// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptySkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { RewardToastProvider } from "./RewardToastProvider";
import { V2MarketplaceView } from "./V2MarketplaceView";
import { invalidateMarketplacePrices } from "./marketplace/marketplacePriceCache";

// 거래소 판매 탭의 검색(건의 #1009): 어느 분류를 열어도 검색어가 목록에 걸린다.

// 룬 분류는 미개척지가 켜진 설정에서만 있다.
vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/adventure/data/v2/coreLoopConfig")>()),
  V2_UNEXPLORED: true,
}));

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

const owned = [
  { iid: "w1", id: "v2_iron_sword" },
  { iid: "w2", id: "v2_mithril_sword" },
];
const rune = { value: 24, obtainedAt: "", seen: true, bound: false, locked: false };
const save = {
  ...emptySkillSecretSave(),
  items: [
    { ...rune, iid: "r1", kindId: "sayeon", grade: "low" },
    { ...rune, iid: "r2", kindId: "dokryu", grade: "apex", value: 4 },
  ],
};

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes("/skill-secrets")) return Response.json({ ok: true, save });
  if (url.includes("/sell-overview")) {
    return Response.json({
      ok: true,
      owned,
      equipped: {},
      materials: { v2_timber: 10 },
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

function openSell() {
  render(
    <RewardToastProvider>
      <V2MarketplaceView onBack={() => {}} />
    </RewardToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /판매.*아이템 올리기/ }));
}

function search(value: string) {
  fireEvent.change(screen.getByRole("searchbox", { name: "판매 아이템 검색" }), {
    target: { value },
  });
}

const runeNames = () =>
  screen.queryAllByRole("listitem", { name: /룬\(/ }).map((row) => row.getAttribute("aria-label"));

beforeEach(() => {
  invalidateMarketplacePrices();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("거래소 판매 탭 검색", () => {
  it("장비를 이름으로 거른다", async () => {
    openSell();
    await screen.findByText("미스릴검");
    search("미스릴");
    expect(screen.getByText("미스릴검")).toBeTruthy();
    expect(screen.queryByText("철검")).toBeNull();
  });

  it("재료를 이름으로 거른다", async () => {
    openSell();
    fireEvent.click(await screen.findByRole("tab", { name: "재료" }));
    await screen.findByPlaceholderText("수량");
    search("없는 이름");
    expect(screen.queryByPlaceholderText("수량")).toBeNull();
    expect(screen.getByText(/검색 결과가 없습니다/)).toBeTruthy();
  });

  it("룬을 룬 이름과 대상 스킬 이름으로 거른다", async () => {
    openSell();
    fireEvent.click(await screen.findByRole("tab", { name: "룬" }));
    await screen.findByRole("listitem", { name: "사연 룬(하급)" });
    expect(runeNames()).toEqual(["독류 룬(극의)", "사연 룬(하급)"]);

    search("사연");
    expect(runeNames()).toEqual(["사연 룬(하급)"]);

    search("천룡의 호흡");
    expect(runeNames()).toEqual(["사연 룬(하급)"]);

    search("");
    expect(runeNames()).toHaveLength(2);
  });

  it("맞는 룬이 없으면 올릴 룬이 없다는 말 대신 검색 결과가 없다고 알린다", async () => {
    openSell();
    fireEvent.click(await screen.findByRole("tab", { name: "룬" }));
    await screen.findByRole("listitem", { name: "사연 룬(하급)" });
    search("없는 이름");
    expect(runeNames()).toEqual([]);
    expect(screen.getByText(/검색 결과가 없습니다/)).toBeTruthy();
    expect(screen.queryByText("거래소에 올릴 수 있는 룬이 없습니다")).toBeNull();
  });
});
