// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BidDialog } from "./MarketplaceBidDialog";
import type { Listing } from "./marketplaceShared";

const CLOCK_MS = Date.parse("2026-12-10T07:00:00.000Z");

function listingFixture(patch: Partial<Listing> = {}): Listing {
  return {
    id: 1,
    isMine: false,
    isHighestBidder: false,
    hasMyBid: false,
    kind: "material",
    itemId: "v2_red_enhance_stone",
    itemName: "붉은 강화석",
    quantity: 1,
    price: 1_000,
    instancePayload: null,
    createdAt: "2026-12-10T05:00:00.000Z",
    bidEndsAt: "2026-12-10T08:00:00.000Z",
    expiresAt: "2026-12-10T10:00:00.000Z",
    highestBid: 1_200,
    bidCount: 1,
    bidResolvedAt: null,
    nextBid: 1_260,
    ...patch,
  };
}

function renderDialog(listing: Listing, amount = "") {
  render(
    <BidDialog
      listing={listing}
      bids={[]}
      amount={amount}
      onAmountChange={() => {}}
      busy={false}
      clockMs={CLOCK_MS}
      onSubmit={() => {}}
      onClose={() => {}}
    />,
  );
}

afterEach(cleanup);

describe("거래소 입찰 창 안내", () => {
  it("최고 입찰자가 다시 입찰하면 입력한 금액에서 차액만 더 보관된다고 알려 준다", () => {
    renderDialog(listingFixture({ isHighestBidder: true, hasMyBid: true }), "1,500");

    expect(screen.getByText("지금 최고 입찰자라 다시 입찰하면 차액 300G만 더 보관됩니다.")).toBeTruthy();
  });

  it("금액을 넣기 전에는 최고 입찰자에게 차액만 보관된다는 규칙만 보여 준다", () => {
    renderDialog(listingFixture({ isHighestBidder: true, hasMyBid: true }));

    expect(screen.getByText("지금 최고 입찰자라 다시 입찰하면 차액만 더 보관됩니다.")).toBeTruthy();
  });

  it("다른 사람이 최고 입찰자이면 입찰금 보관과 반환 방법을 알려 준다", () => {
    renderDialog(listingFixture({ hasMyBid: true }), "1,500");

    expect(
      screen.getByText("입찰금은 바로 보관되고, 더 높은 입찰이 들어오면 우편함으로 돌려받습니다."),
    ).toBeTruthy();
  });

  it("내 매물에는 입찰할 수 없다고 알려 주고 입력칸을 보여 주지 않는다", () => {
    renderDialog(listingFixture({ isMine: true }));

    expect(screen.getByText("내 매물에는 입찰할 수 없습니다.")).toBeTruthy();
    expect(screen.queryByPlaceholderText("입찰 금액")).toBeNull();
  });

  it("입찰이 끝난 매물에는 입찰 안내를 붙이지 않는다", () => {
    renderDialog(
      listingFixture({ isHighestBidder: true, bidEndsAt: "2026-12-10T06:00:00.000Z" }),
      "1,500",
    );

    expect(screen.queryByText(/차액/)).toBeNull();
    expect(screen.queryByText(/우편함으로 돌려받습니다/)).toBeNull();
    expect(screen.getByText("입찰이 종료되어 최고 입찰자에게 전체 매물이 낙찰됩니다.")).toBeTruthy();
  });
});
