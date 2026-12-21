// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventsPage from "@/app/(game)/settings/events/page";
import { V2EventsView } from "./V2EventsView";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("./useAttendanceReminder", () => ({ useAttendanceReminder: () => false }));
vi.mock("./V2AttendanceView", () => ({ V2AttendanceView: () => <div>출석 화면</div> }));
vi.mock("./V2ReferralView", () => ({ V2ReferralView: () => <div>홍보 화면</div> }));
vi.mock("./V2CouponView", () => ({ V2CouponView: () => <div>쿠폰 화면</div> }));
vi.mock("./V2WinterBoardView", () => ({ V2WinterBoardView: () => <div>겨울 화면</div> }));
vi.mock("./V2ChristmasBingoView", () => ({ V2ChristmasBingoView: () => <div>빙고 화면</div> }));
const bingoPending = vi.hoisted(() => ({ value: 0 }));
vi.mock("./useChristmasBingoReminder", () => ({
  useChristmasBingoReminder: () => bingoPending.value,
}));
vi.mock("./V2SantaRaidView", () => ({ V2SantaRaidView: () => <div>산타 화면</div> }));
const santaPending = vi.hoisted(() => ({ value: false }));
vi.mock("./useSantaRaidReminder", () => ({
  useSantaRaidReminder: () => santaPending.value,
}));
const winterPending = vi.hoisted(() => ({ value: 0 }));
vi.mock("./useWinterBoardReminder", () => ({
  useWinterBoardReminder: () => winterPending.value,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  winterPending.value = 0;
  bingoPending.value = 0;
  santaPending.value = false;
});

describe("이벤트 화면", () => {
  it("가짜 산타 토벌과 크리스마스 빙고 탭을 앞에, 겨울 이벤트 탭을 출석 체크 다음에 보여 준다", () => {
    vi.useFakeTimers({ now: new Date("2026-11-30T12:00:00+09:00") });
    render(<V2EventsView />);

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual([
      "가짜 산타 토벌",
      "크리스마스 빙고",
      "출석 체크",
      "겨울 이벤트",
      "게임 홍보",
      "쿠폰 등록",
    ]);
    // 탭을 고르지 않고 들어오면 출석 체크를 연다.
    expect(screen.getByText("출석 화면")).toBeTruthy();
    expect(screen.queryByText(/추석/)).toBeNull();
  });

  it("겨울 이벤트가 끝나면 탭을 숨기고 예전 링크는 출석 체크로 연다", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T00:00:01+09:00") });
    render(<V2EventsView initialTab="winter" />);

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["가짜 산타 토벌", "크리스마스 빙고", "출석 체크", "게임 홍보", "쿠폰 등록"]);
    expect(screen.getByText("출석 화면")).toBeTruthy();
  });

  it("크리스마스 빙고 링크는 빙고 탭으로 열고, 받을 보상이 있으면 알림을 붙인다", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-30T12:00:00+09:00") });
    bingoPending.value = 1;
    const element = await EventsPage({ searchParams: Promise.resolve({ tab: "bingo" }) });
    expect(element.props.initialTab).toBe("bingo");
    render(<V2EventsView initialTab="bingo" />);
    expect(screen.getByText("빙고 화면")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /크리스마스 빙고/ }).textContent).toContain("!");
  });

  it("크리스마스 빙고가 끝나면 탭을 숨기고 예전 링크는 출석 체크로 연다", () => {
    vi.useFakeTimers({ now: new Date("2027-01-19T00:00:01+09:00") });
    render(<V2EventsView initialTab="bingo" />);

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["출석 체크", "게임 홍보", "쿠폰 등록"]);
    expect(screen.getByText("출석 화면")).toBeTruthy();
  });

  it("가짜 산타 토벌 링크는 그 탭으로 열고, 공격 기회가 남았으면 알림을 붙인다", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-25T12:00:00+09:00") });
    santaPending.value = true;
    const element = await EventsPage({ searchParams: Promise.resolve({ tab: "santa" }) });
    expect(element.props.initialTab).toBe("santa");
    render(<V2EventsView initialTab="santa" />);
    expect(screen.getByText("산타 화면")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /가짜 산타 토벌/ }).textContent).toContain("!");
  });

  it("가짜 산타 토벌이 끝나면 탭을 숨기고 예전 링크는 출석 체크로 연다", () => {
    vi.useFakeTimers({ now: new Date("2027-01-04T00:00:01+09:00") });
    render(<V2EventsView initialTab="santa" />);

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["크리스마스 빙고", "출석 체크", "게임 홍보", "쿠폰 등록"]);
    expect(screen.getByText("출석 화면")).toBeTruthy();
  });

  it("겨울 이벤트 링크는 겨울 이벤트 탭으로 연다", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-20T12:00:00+09:00") });
    const element = await EventsPage({ searchParams: Promise.resolve({ tab: "winter" }) });
    expect(element.props.initialTab).toBe("winter");
    render(<V2EventsView initialTab="winter" />);
    expect(screen.getByText("겨울 화면")).toBeTruthy();
  });

  it("굴릴 주사위가 있으면 겨울 이벤트 탭에 알림을 붙인다", () => {
    vi.useFakeTimers({ now: new Date("2026-11-20T12:00:00+09:00") });
    winterPending.value = 2;
    render(<V2EventsView />);
    expect(screen.getByRole("tab", { name: /겨울 이벤트/ }).textContent).toContain("!");
  });

  it("예전 추석 이벤트 링크는 출석 체크 탭으로 연다", async () => {
    const element = await EventsPage({ searchParams: Promise.resolve({ tab: "chuseok" }) });
    expect(element.props.initialTab).toBe("attendance");
  });
});
