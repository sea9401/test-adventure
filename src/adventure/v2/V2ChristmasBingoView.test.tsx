// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BINGO_BOARDS,
  BINGO_NEWYEAR_STARTS_AT,
  BINGO_TASKS_END_AT,
  BINGO_TOTAL_METRICS,
  buildBingoView,
  parseChristmasBingoState,
  syncBingoBoard,
  type BingoTaskId,
  type BingoTotalMetric,
  type ChristmasBingoState,
} from "@/adventure/data/v2/christmasBingo";
import { ChristmasBingoContent, bingoProgressLabel } from "./V2ChristmasBingoView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const START = Date.parse("2026-11-30T12:00:00+09:00");
const cellOf = (taskId: BingoTaskId) => BINGO_BOARDS.christmas.indexOf(taskId);

function started(patch: Partial<Record<BingoTotalMetric, number>> = {}): ChristmasBingoState {
  const zero = Object.fromEntries(BINGO_TOTAL_METRICS.map((m) => [m, 0])) as Record<BingoTotalMetric, number>;
  const first = syncBingoBoard(parseChristmasBingoState(undefined), "christmas", {
    nowMs: START,
    dayKey: "2026-11-30",
    totals: zero,
    startEventCursor: 0,
  }).state;
  return syncBingoBoard(first, "christmas", {
    nowMs: START + 1,
    dayKey: "2026-11-30",
    totals: { ...zero, ...patch },
  }).state;
}

function withDone(state: ChristmasBingoState, done: number[]): ChristmasBingoState {
  return {
    ...state,
    boards: { ...state.boards, christmas: { ...state.boards.christmas, done } },
  };
}

function renderContent(state: ChristmasBingoState, nowMs = START + 60_000) {
  const handlers = {
    onClaimLines: vi.fn(),
    onClaimBoard: vi.fn(),
    onClaimMilestone: vi.fn(),
    onBuy: vi.fn(),
  };
  render(<ChristmasBingoContent view={buildBingoView(state, nowMs)} busy={null} {...handlers} />);
  return handlers;
}

const cells = () =>
  within(screen.getByRole("list", { name: "크리스마스 판" })).getAllByRole("button");

afterEach(cleanup);

describe("크리스마스 빙고 화면", () => {
  it("스물다섯 칸을 그림과 이름, 진행도로 그린다", () => {
    renderContent(started({ battles: 61_000, cooking: 12 }));
    const all = cells();
    expect(all).toHaveLength(25);

    const hunt = all[cellOf("hunt")]!;
    expect(hunt.textContent).toContain("사냥");
    expect(hunt.textContent).toContain("완료");
    expect(decodeURIComponent(hunt.querySelector("img")?.getAttribute("src") ?? "")).toContain(
      "/images/event/bingo-tile-hunt.webp",
    );
    expect(all[cellOf("big_hunt")]!.textContent).toContain("6.1/10만");
    expect(all[cellOf("cooking")]!.textContent).toContain("12/30");
    expect(all[12]!.textContent).toContain("무료 칸");
  });

  it("끝낸 칸에만 동그라미를 그린다", () => {
    renderContent(started({ battles: 50_000 }));
    const ringed = cells().filter((cell) => cell.querySelector('img[src*="bingo-ring"]'));
    expect(ringed).toHaveLength(2);
  });

  it("칸을 고르면 과제와 그 콘텐츠로 가는 버튼을 보여 준다", () => {
    renderContent(started({ cooking: 12 }));
    fireEvent.click(cells()[cellOf("cooking")]!);
    const detail = screen.getByRole("region", { name: "고른 칸의 과제" });
    expect(detail.textContent).toContain("요리 30회");
    expect(detail.textContent).toContain("12/30회");
    expect(within(detail).getByRole("button", { name: "주방으로 가기" })).toBeTruthy();
  });

  it("빙고 줄은 선으로 긋고 줄 보상 받기를 연다", () => {
    const handlers = renderContent(withDone(started(), [0, 6, 12, 18, 24]));
    expect(document.querySelectorAll("svg image")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "줄 보상 받기" }));
    expect(handlers.onClaimLines).toHaveBeenCalledWith("christmas");
  });

  it("한 칸만 남은 줄의 칸을 알려 준다", () => {
    renderContent(withDone(started(), [0, 6, 12, 18]));
    expect(screen.getByText("노랗게 칠한 칸 하나만 채우면 빙고입니다.")).toBeTruthy();
    expect(cells()[24]!.getAttribute("aria-label")).toContain("빙고까지 한 칸");
  });

  it("판을 다 채우면 선 대신 올 빙고를 보여 주고 판 완성 보상을 연다", () => {
    const all = Array.from({ length: 25 }, (_, index) => index);
    const state = withDone(started(), all);
    const claimed = {
      ...state,
      boards: {
        ...state.boards,
        christmas: { ...state.boards.christmas, linesClaimed: Array.from({ length: 12 }, (_, i) => i) },
      },
    };
    const handlers = renderContent(claimed);
    expect(screen.getByText("올 빙고!")).toBeTruthy();
    expect(document.querySelectorAll("svg image")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "판 완성 보상 받기" }));
    expect(handlers.onClaimBoard).toHaveBeenCalledWith("christmas");
  });

  it("새해 판은 열리기 전에는 여는 날만 알려 준다", () => {
    renderContent(started());
    fireEvent.click(screen.getByRole("button", { name: /새해 판/ }));
    expect(screen.getByText("새해 판은 12월 25일에 열립니다.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "새해 판" })).toBeNull();
  });

  it("12월 25일부터는 새해 판을 먼저 보여 준다", () => {
    renderContent(started(), BINGO_NEWYEAR_STARTS_AT + 1);
    expect(screen.getByRole("list", { name: "새해 판" })).toBeTruthy();
  });

  it("누적 빙고 보상과 교환소 버튼이 맞는 요청을 보낸다", () => {
    const all = Array.from({ length: 25 }, (_, index) => index);
    const handlers = renderContent({ ...withDone(started(), all), coins: 70 });

    const milestones = screen.getByRole("list", { name: "누적 빙고 보상" });
    const rows = within(milestones).getAllByRole("listitem");
    fireEvent.click(within(rows[0]!).getByRole("button", { name: "받기" }));
    expect(handlers.onClaimMilestone).toHaveBeenCalledWith(3);
    expect(rows[3]!.textContent).toContain("3줄 남음");

    const shop = screen.getByRole("list", { name: "크리스마스 교환소" });
    const items = within(shop).getAllByRole("listitem");
    fireEvent.click(within(items[0]!).getByRole("button", { name: "교환" }));
    expect(handlers.onBuy).toHaveBeenCalledWith("stamina_potion", 1);
    // 값이 모자란 품목은 누를 수 없다.
    expect(within(items[4]!).getByRole("button", { name: "교환" })).toHaveProperty("disabled", true);
  });

  it("교환 수량을 정하면 값이 함께 바뀌고 그 수만큼 요청한다", () => {
    const handlers = renderContent({ ...started(), coins: 130 });
    const shop = screen.getByRole("list", { name: "크리스마스 교환소" });
    const potion = within(shop).getAllByRole("listitem")[0]!;

    fireEvent.change(within(potion).getByLabelText("스태미나 회복약 1개 수량"), {
      target: { value: "3" },
    });
    expect(potion.textContent).toContain("트리 장식 60개");
    fireEvent.click(within(potion).getByRole("button", { name: "교환" }));
    expect(handlers.onBuy).toHaveBeenLastCalledWith("stamina_potion", 3);

    // 가진 트리 장식 130개로 20개짜리를 최대 6회.
    fireEvent.click(within(potion).getByRole("button", { name: "최대 6회" }));
    expect(potion.textContent).toContain("트리 장식 120개");
    fireEvent.click(within(potion).getByRole("button", { name: "교환" }));
    expect(handlers.onBuy).toHaveBeenLastCalledWith("stamina_potion", 6);
  });

  it("한 번만 받을 수 있는 칭호에는 수량 칸을 두지 않는다", () => {
    renderContent({ ...started(), coins: 10_000 });
    const shop = screen.getByRole("list", { name: "크리스마스 교환소" });
    const title = within(shop).getAllByRole("listitem")[4]!;
    expect(title.textContent).toContain("칭호");
    expect(within(title).queryByRole("spinbutton")).toBeNull();
    expect(within(title).queryByRole("button", { name: /최대/ })).toBeNull();
  });

  it("과제가 끝난 뒤에는 남은 보상과 교환소만 안내한다", () => {
    renderContent(started(), BINGO_TASKS_END_AT + 1);
    expect(screen.getByText(/과제는 1월 14일에 끝났습니다/)).toBeTruthy();
  });
});

describe("칸 진행도 표기", () => {
  it("만 단위와 천 단위는 줄여 적는다", () => {
    expect(bingoProgressLabel(61_000, 100_000)).toBe("6.1/10만");
    expect(bingoProgressLabel(120, 2_000)).toBe("120/2천");
    expect(bingoProgressLabel(1_150, 3_000)).toBe("1,150/3천");
    expect(bingoProgressLabel(400, 1_200)).toBe("400/1.2천");
    // 줄인 값은 내림이라 목표에 닿기 전에는 목표와 같아 보이지 않는다.
    expect(bingoProgressLabel(1_199, 1_200)).toBe("1.1/1.2천");
    expect(bingoProgressLabel(99_999, 100_000)).toBe("9.9/10만");
    expect(bingoProgressLabel(4, 15)).toBe("4/15");
  });
});
