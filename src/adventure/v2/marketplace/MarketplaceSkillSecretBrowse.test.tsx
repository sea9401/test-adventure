// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketplaceSkillSecretBrowse, readSkillSecretListing } from "./MarketplaceSkillSecretBrowse";
import { ListingList } from "./MarketplaceListingList";
import type { Listing } from "./marketplaceShared";

afterEach(cleanup);

const NOW = "2026-12-10T12:00:00.000Z";
const listing = (id: number, itemId: string, value: number, price: number): Listing => ({
  id, isMine: false, isHighestBidder: false, hasMyBid: false, kind: "consumable", itemId, itemName: itemId,
  quantity: 1, price, instancePayload: { kind: "skill_secret", value }, createdAt: NOW,
  bidEndsAt: "2026-12-10T16:20:00.000Z", expiresAt: "2026-12-12T12:00:00.000Z",
  highestBid: null, bidCount: 0, bidResolvedAt: null, nextBid: price,
});
const LISTINGS = [
  listing(1, "skill_secret:samchim:low", 33, 300_000),
  listing(2, "skill_secret:sayeon:mid", 31, 2_400_000),
  listing(3, "skill_secret:yeongnin:high", 21, 18_000_000),
];
const groups = () => screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"));

describe("거래소 룬 매물 수치", () => {
  it("등급 범위를 올리기 전에 올린 매물은 낙찰 때 받을 수치로 보인다", () => {
    // 용력 하급: 12~13 → 14.5~15.5
    expect(readSkillSecretListing(listing(7, "skill_secret:yongnyeok:low", 12.7, 100))?.value).toBe(15.2);
    expect(readSkillSecretListing(listing(8, "skill_secret:yongnyeok:low", 15.2, 100))?.value).toBe(15.2);
  });
});

describe("거래소 룬 분류", () => {
  it("대상 스킬 이름이나 룬 이름으로 찾는다", () => {
    render(<MarketplaceSkillSecretBrowse listings={LISTINGS} clockMs={Date.parse(NOW)} busy={false} onBid={vi.fn()} />);
    expect(groups()).toHaveLength(3);
    const search = screen.getByRole("searchbox", { name: "스킬이나 룬 이름으로 찾기" });
    fireEvent.change(search, { target: { value: "독침" } });
    expect(groups()).toEqual(["삼침 룬 하급 매물"]);
    fireEvent.change(search, { target: { value: " 역린 " } });
    expect(groups()).toEqual(["역린 룬 상급 매물"]);
    fireEvent.change(search, { target: { value: "없는 이름" } });
    expect(screen.getByText("찾는 룬이 없습니다")).toBeTruthy();
    expect(screen.queryByText("올라온 룬이 없습니다")).toBeNull();
  });

  it("룬 효과 설명을 자르지 않고 줄을 바꿔 모두 보인다", () => {
    render(<MarketplaceSkillSecretBrowse listings={LISTINGS} clockMs={Date.parse(NOW)} busy={false} onBid={vi.fn()} />);
    for (const entry of LISTINGS.map((row) => readSkillSecretListing(row)!)) {
      const effect = screen.getByText(entry.kind.effectText(entry.value!));
      expect(effect.className).not.toContain("truncate");
      expect(effect.className).toContain("break-words");
    }
  });

  it("매물이 하나도 없으면 올리는 조건을 알린다", () => {
    render(<MarketplaceSkillSecretBrowse listings={[]} clockMs={Date.parse(NOW)} busy={false} onBid={vi.fn()} />);
    expect(screen.getByText("올라온 룬이 없습니다")).toBeTruthy();
  });
});

describe("공용 매물 목록의 룬(최근 거래, 내 매물, 거래 내역)", () => {
  it("룬은 룬 아이콘과 등급, 대상 스킬과 효과를 보인다", () => {
    const { container } = render(
      <ListingList
        rows={[{ ...LISTINGS[2], itemName: "역린 룬(상급)" }, { ...listing(9, "iron_ore", 0, 100), kind: "material", itemName: "철광석", instancePayload: null }]}
        emptyText=""
        historical
        priceRef={{}}
        clockMs={Date.parse(NOW)}
        action={() => null}
      />,
    );
    const rows = container.querySelectorAll("[data-marketplace-listing-kind]");
    expect([...rows].map((row) => row.getAttribute("data-marketplace-listing-kind"))).toEqual(["skill_secret", "material"]);
    expect(rows[0].textContent).toContain("역린 룬");
    expect(rows[0].textContent).toContain("상급");
    expect(rows[0].textContent).toContain("천룡난무");
    expect(rows[0].textContent).toContain("21");
    expect(rows[1].textContent).not.toContain("룬");
  });
});
