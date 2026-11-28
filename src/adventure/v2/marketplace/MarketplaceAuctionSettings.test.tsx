// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketplaceAuctionSettings } from "./MarketplaceAuctionSettings";

afterEach(cleanup);

const base = {
  durationHours: 6,
  busy: false,
  onDurationChange: vi.fn(),
  defaultHours: 6,
  extensionWindowMinutes: 10,
  extensionMinutes: 10,
  onAutoRelistChange: vi.fn(),
  onAutoRelistCutPctChange: vi.fn(),
};

describe("경매 설정의 설명 접기", () => {
  it("처음에는 등록 시간과 다시 올리기 체크만 보이고 설명 글은 접혀 있다", () => {
    render(<MarketplaceAuctionSettings {...base} />);
    expect(screen.getByRole("combobox", { name: "경매 등록 시간" })).toBeDefined();
    expect(screen.getByRole("checkbox", { name: "유찰되면 가격을 낮춰 한 번 더 올리기" })).toBeDefined();
    expect(screen.getByRole("button", { name: "설명" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/등록 즉시 경매가 시작됩니다/)).toBeNull();
    expect(screen.queryByText(/묶음 전체가 한 번에 낙찰됩니다/)).toBeNull();
    expect(screen.queryByText(/입찰 없이 끝나면/)).toBeNull();
  });

  it("설명을 누르면 세 문단이 펼쳐지고 다시 누르면 접힌다", () => {
    render(<MarketplaceAuctionSettings {...base} />);
    const toggle = screen.getByRole("button", { name: "설명" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/기본 6시간이며, 모든 품목은 등록 즉시 경매가 시작됩니다/)).toBeDefined();
    expect(screen.getByText(/묶음 전체가 한 번에 낙찰됩니다/)).toBeDefined();
    expect(screen.getByText(/입찰 없이 끝나면 물품을 돌려받지 않고/)).toBeDefined();
    fireEvent.click(toggle);
    expect(screen.queryByText(/묶음 전체가 한 번에 낙찰됩니다/)).toBeNull();
  });

  it("다시 올리기를 켜면 설명이 접혀 있어도 인하 폭과 예시가 보인다", () => {
    // Break caught: collapsing the help also hides the cut-rate input, so the seller cannot change it.
    render(<MarketplaceAuctionSettings {...base} autoRelist autoRelistCutPct={30} />);
    expect(screen.getByRole("spinbutton", { name: "유찰 시 인하 폭(%)" })).toBeDefined();
    expect(screen.getByText(/예: 10,000골드 → 7,000골드/)).toBeDefined();
    expect(screen.queryByText(/입찰 없이 끝나면/)).toBeNull();
  });

  it("다시 올리기를 바꿀 수 없는 화면에서는 체크가 없다", () => {
    render(<MarketplaceAuctionSettings {...base} onAutoRelistChange={undefined} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("button", { name: "설명" })).toBeDefined();
  });
});
