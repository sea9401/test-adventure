// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RewardToastProvider } from "./RewardToastProvider";
import { V2MarketplaceView } from "./V2MarketplaceView";
import { invalidateMarketplacePrices } from "./marketplace/marketplacePriceCache";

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

// 서버가 들고 있는 원목 수. 등록 요청을 받으면 그만큼 줄인다.
let timber = 0;

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith("/marketplace/list")) {
    timber -= JSON.parse(String(init?.body)).quantity as number;
    return Response.json({ ok: true });
  }
  if (url.includes("/sell-overview")) {
    return Response.json({
      ok: true,
      owned: [],
      equipped: {},
      materials: timber > 0 ? { v2_timber: timber } : {},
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
  if (url.includes("/equipment")) return Response.json({ owned: [], equipped: {} });
  if (url.includes("/prices")) return Response.json({ ok: true, prices: {} });
  if (url.includes("/price-alerts")) return Response.json({ ok: true, alerts: [] });
  if (url.includes("/history")) return Response.json({ ok: true, trades: [] });
  return Response.json({ ok: true });
});

// 알림창(aria-live 영역)이 아니라 화면 본문에 남아 있는 등록 완료 문구.
function inlineDoneMessages() {
  return screen
    .queryAllByText(/묶음 경매 등록/)
    .filter((element) => !element.closest("[aria-live]"));
}

async function openTimberRow() {
  render(
    <RewardToastProvider>
      <V2MarketplaceView onBack={() => {}} />
    </RewardToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /판매.*아이템 올리기/ }));
  fireEvent.click(await screen.findByRole("tab", { name: "재료" }));
  const qty = (await screen.findByPlaceholderText("수량")) as HTMLInputElement;
  const price = screen.getByPlaceholderText("묶음 전체 시작 입찰가") as HTMLInputElement;
  return { qty, price };
}

async function listTimber(qty: HTMLInputElement, price: HTMLInputElement, amount: string) {
  fireEvent.change(qty, { target: { value: amount } });
  fireEvent.change(price, { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "등록" }));
  await waitFor(() => expect(inlineDoneMessages()).toHaveLength(1));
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

describe("거래소 판매 뒤에 남는 것", () => {
  it("등록 완료 문구는 다른 메뉴로 옮기면 사라진다", async () => {
    // Break caught: 판매에서 등록한 뒤 경매나 내 거래로 옮겨도 "등록" 문구가 계속 떠 있다.
    timber = 10;
    const { qty, price } = await openTimberRow();
    await listTimber(qty, price, "4");

    fireEvent.click(screen.getByRole("button", { name: /최근 거래.*전체 체결/ }));

    expect(inlineDoneMessages()).toHaveLength(0);
  });

  it("남은 수량으로 같은 묶음을 또 올릴 수 있으면 수량과 가격을 그대로 둔다", async () => {
    timber = 10;
    const { qty, price } = await openTimberRow();
    await listTimber(qty, price, "4");

    await screen.findByText("보유 6");
    expect((screen.getByPlaceholderText("수량") as HTMLInputElement).value).toBe("4");
    expect(
      (screen.getByPlaceholderText("묶음 전체 시작 입찰가") as HTMLInputElement).value,
    ).not.toBe("");
  });

  it("남은 수량이 모자라면 수량과 가격 칸을 비운다", async () => {
    // Break caught: 6개 중 4개를 올린 뒤 2개가 남았는데 수량 칸에 4가 그대로 있다.
    timber = 6;
    const { qty, price } = await openTimberRow();
    await listTimber(qty, price, "4");

    await screen.findByText("보유 2");
    expect((screen.getByPlaceholderText("수량") as HTMLInputElement).value).toBe("");
    expect(
      (screen.getByPlaceholderText("묶음 전체 시작 입찰가") as HTMLInputElement).value,
    ).toBe("");
  });
});
