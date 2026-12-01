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
import {
  GameResourceContext,
  type GameResourceState,
} from "./GameResourceContext";
import { MuseunCoinShopView } from "./MuseunCoinShopView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("무슨 코인 상점 회복약 세트 구매", () => {
  it("구매 응답의 회복약 보유 수를 화면 전체 상태에 반영한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
        init?.method === "POST"
          ? Response.json({
              ok: true,
              itemName: "월간 스태미나 회복약 세트",
              quantity: 1,
              coins: 0,
              cashItems: {},
              delivery: "bundle",
              staminaPotions: 20,
            })
          : Response.json({ ok: true, coins: 300 }),
      ),
    );
    const applyResourcePatch = vi.fn();
    render(
      <GameResourceContext.Provider
        value={{ applyResourcePatch } as unknown as GameResourceState}
      >
        <MuseunCoinShopView />
      </GameResourceContext.Provider>,
    );
    await screen.findByText(/무슨 코인 300개/);

    fireEvent.click(
      await screen.findByRole("heading", {
        level: 3,
        name: "월간 스태미나 회복약 세트",
      }),
    );
    const detail = await screen.findByRole("dialog", {
      name: "월간 스태미나 회복약 세트",
    });
    fireEvent.click(within(detail).getByRole("button", { name: "구매" }));
    const confirm = await screen.findByRole("dialog", { name: /구매/ });
    fireEvent.click(within(confirm).getByRole("button", { name: /구매/ }));

    await waitFor(() =>
      expect(applyResourcePatch).toHaveBeenCalledWith({ staminaPotions: 20 }),
    );
  });
});
