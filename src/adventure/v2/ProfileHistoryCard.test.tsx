// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  ProfileHistory,
  ProfileHistoryEntry,
} from "@/adventure/data/v2/profileHistory";
import { ProfileHistoryView } from "./ProfileHistoryCard";

const NOW = new Date("2026-12-28T03:00:00Z"); // 2026-12-28 12:00 KST

function entry(day: number, over: Partial<ProfileHistoryEntry> = {}): ProfileHistoryEntry {
  return {
    at: new Date(Date.UTC(2026, 11, day, 3)).toISOString(),
    kind: "record",
    label: `기록 ${day}`,
    sub: `칭호 ${day}`,
    ...over,
  };
}

function history(over: Partial<ProfileHistory> = {}): ProfileHistory {
  return {
    start: { at: "2026-08-02T02:38:00.000Z", beta: false },
    entries: [],
    undated: [],
    ...over,
  };
}

const ELEVEN = Array.from({ length: 11 }, (_, i) => entry(21 - i));

afterEach(cleanup);

describe("ProfileHistoryView", () => {
  it("머리 줄에 시작일과 며칠째를 적는다", () => {
    render(<ProfileHistoryView history={history()} now={NOW} />);
    expect(screen.getByText("모험 이력")).toBeTruthy();
    expect(screen.getByTestId("profile-history-since").textContent).toBe(
      "2026.08.02 시작 · 149일째",
    );
  });

  it("베타 참여자는 시작 대신 베타 참여로 적는다", () => {
    render(
      <ProfileHistoryView
        history={history({ start: { at: "2026-06-27T04:44:00.000Z", beta: true } })}
        now={NOW}
      />,
    );
    expect(screen.getByTestId("profile-history-since").textContent).toBe(
      "2026.06.27 베타 참여 · 185일째",
    );
  });

  it("처음엔 최근 5개만 보이고 모두 보기로 펼치고 접는다", () => {
    render(
      <ProfileHistoryView
        history={history({ entries: ELEVEN, undated: ["7차 무영검신"] })}
        now={NOW}
      />,
    );
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(within(list).getAllByRole("listitem")[0].textContent).toContain("기록 21");
    expect(within(list).getAllByRole("listitem")[0].textContent).toContain("2026.12.21");
    expect(screen.queryByText(/날짜 기록 전/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "모두 보기 (11)" }));
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(11);
    expect(screen.getByTestId("profile-history-undated").textContent).toBe(
      "날짜 기록 전 · 7차 무영검신",
    );

    fireEvent.click(screen.getByRole("button", { name: "접기" }));
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(5);
  });

  it("이력이 없으면 머리 줄만 남는다", () => {
    render(<ProfileHistoryView history={history()} now={NOW} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByTestId("profile-history-undated")).toBeNull();
  });

  it("날짜 있는 이력이 없어도 날짜 기록 전 묶음은 바로 보인다", () => {
    render(
      <ProfileHistoryView history={history({ undated: ["7차 무영검신"] })} now={NOW} />,
    );
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByTestId("profile-history-undated").textContent).toBe(
      "날짜 기록 전 · 7차 무영검신",
    );
  });

  it("아레나 줄은 메달 색으로 금·은·동을 가른다", () => {
    render(
      <ProfileHistoryView
        history={history({
          entries: [
            entry(20, { kind: "arena", medal: "gold", label: "아레나 챔피언십 우승", sub: null }),
            entry(19, { kind: "arena", medal: "silver", label: "아레나 챔피언십 준우승", sub: null }),
            entry(18, { kind: "arena", medal: "bronze", label: "아레나 챔피언십 3위", sub: null }),
          ],
        })}
        now={NOW}
      />,
    );
    const medals = screen
      .getAllByRole("listitem")
      .map((li) => li.querySelector("[data-medal]")?.getAttribute("data-medal"));
    expect(medals).toEqual(["gold", "silver", "bronze"]);
  });
});
