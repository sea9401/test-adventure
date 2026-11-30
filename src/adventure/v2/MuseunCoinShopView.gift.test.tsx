// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MuseunCoinShopView } from "./MuseunCoinShopView";

function stubShop(
  shop: Record<string, unknown>,
  gift?: () => Response,
) {
  const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url).endsWith("/gift") && init?.method === "POST" && gift) {
      return gift();
    }
    return Response.json({ ok: true, ...shop });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function openDetail(itemName: string) {
  fireEvent.click(await screen.findByRole("heading", { level: 3, name: itemName }));
  return screen.findByRole("dialog", { name: itemName });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("무슨 코인 상점 선물", () => {
  it("상품 상세 창에서 선물 창을 연다", async () => {
    stubShop({ coins: 1_000 });
    render(<MuseunCoinShopView />);
    await screen.findByText(/무슨 코인 1,000개/);
    fireEvent.click(screen.getByRole("tab", { name: "프로필·계정" }));

    const detail = await openDetail("개명 허가증");
    fireEvent.click(within(detail).getByRole("button", { name: "선물" }));

    expect(
      await screen.findByRole("dialog", { name: "개명 허가증 선물하기" }),
    ).toBeTruthy();
  });

  it("선물을 보내면 잔액을 고치고 창을 닫는다", async () => {
    stubShop({ coins: 1_000 }, () =>
      Response.json({
        ok: true,
        coins: 600,
        itemName: "개명 허가증",
        quantity: 1,
        recipientName: "또바기",
      }),
    );
    render(<MuseunCoinShopView />);
    await screen.findByText(/무슨 코인 1,000개/);
    fireEvent.click(screen.getByRole("tab", { name: "프로필·계정" }));
    const detail = await openDetail("개명 허가증");
    fireEvent.click(within(detail).getByRole("button", { name: "선물" }));
    await screen.findByRole("dialog", { name: "개명 허가증 선물하기" });

    fireEvent.change(screen.getByLabelText("받는 사람"), {
      target: { value: "또바기" },
    });
    fireEvent.click(screen.getByRole("button", { name: "선물 보내기" }));

    await screen.findByText(/무슨 코인 600개/);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("한 번짜리 상품이 선물로 와 있으면 구매를 막고 우편함을 안내한다", async () => {
    stubShop({ coins: 1_000, pendingGiftItemIds: ["growth_leap_package"] });
    render(<MuseunCoinShopView />);
    await screen.findByText(/무슨 코인 1,000개/);

    const detail = await openDetail("성장 도약 패키지");

    const blocked = within(detail).getByRole("button", {
      name: "우편함에 선물이 도착해 있습니다",
    }) as HTMLButtonElement;
    expect(blocked.disabled).toBe(true);
    expect(within(detail).getByRole("button", { name: "선물" })).toBeTruthy();
  });

  it("이미 가진 상품도 다른 사람에게는 선물할 수 있다", async () => {
    stubShop({ coins: 1_000, profileBadgeStandOwned: true });
    render(<MuseunCoinShopView />);
    await screen.findByText(/무슨 코인 1,000개/);
    fireEvent.click(screen.getByRole("tab", { name: "프로필·계정" }));

    const detail = await openDetail("대표 배지 전시대");

    const gift = within(detail).getByRole("button", {
      name: "선물",
    }) as HTMLButtonElement;
    expect(gift.disabled).toBe(false);
  });

  it("코인이 상품 가격보다 적으면 선물 단추가 막힌다", async () => {
    stubShop({ coins: 100 });
    render(<MuseunCoinShopView />);
    await screen.findByText(/무슨 코인 100개/);
    fireEvent.click(screen.getByRole("tab", { name: "프로필·계정" }));

    const detail = await openDetail("개명 허가증");

    const gift = within(detail).getByRole("button", {
      name: "선물",
    }) as HTMLButtonElement;
    expect(gift.disabled).toBe(true);
  });
});
