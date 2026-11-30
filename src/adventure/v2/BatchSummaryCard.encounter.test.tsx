// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReplayPayload } from "@/adventure/data/v2/replayPayload";
import {
  BatchSummaryCard,
  type BatchReplayEntry,
  type BatchSummary,
} from "./BatchSummaryCard";

afterEach(cleanup);

const replay = { enemy: { name: "들거미", hp: 76 }, log: [] } as unknown as ReplayPayload;

function summaryOf(count: number, lostIndexes: number[] = []): BatchSummary {
  const replays: BatchReplayEntry[] = Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    enemyName: "들거미",
    won: !lostIndexes.includes(i + 1),
    turns: 3,
    replay,
  }));
  return {
    attempted: count,
    completed: count,
    wins: count - lostIndexes.length,
    losses: lostIndexes.length,
    totalExp: 225,
    expAfter: 266,
    totalProficiency: 20,
    proficiencyPointsAfter: 66,
    totalMastery: 0,
    totalGold: 114,
    finalGoldAfter: 442,
    levelsGained: 1,
    statGains: { spi: 1 },
    hpGained: 13,
    mpGained: 5,
    drops: {},
    droppedEquipments: [],
    droppedUniques: [],
    replays,
  };
}

describe("여러 번 사냥 요약: 사냥 화면의 칩 모양", () => {
  it("보상을 한 번 사냥과 같은 칩으로, 합계와 종류별 색으로 보여 준다", () => {
    const { container } = render(
      <BatchSummaryCard
        summary={summaryOf(10)}
        gainChips
        onSelectReplay={vi.fn()}
      />,
    );

    const chips = container.querySelector('[aria-label="이번 전투에서 얻은 것"]');
    expect(chips?.textContent).toContain("골드 +114");
    expect(chips?.textContent).toContain("숙달 포인트 +20");
    expect(chips?.textContent).toContain("경험치 +225");
    expect(chips?.textContent).toContain("레벨 업 +1");
    expect(chips?.textContent).not.toContain("직업 숙련도");
    expect(chips?.innerHTML).toContain("text-yellow-700");
    expect(chips?.innerHTML).toContain("text-violet-700");
    expect(chips?.innerHTML).toContain("text-emerald-700");
    // 합계 아래에 지금 보유량을 칸으로 나눠 보여 준다(건의 #884).
    const holdings = container.querySelector('[aria-label="전투 후 보유량"]');
    expect(holdings?.textContent).toContain("보유 골드442");
    expect(holdings?.textContent).toContain("보유 숙달 포인트66");
    expect(holdings?.textContent).not.toContain("경험치");
    // 예전의 큰 보유량 네 칸과 레벨 업 상자는 그리지 않는다.
    expect(
      container.querySelector('[aria-label="전투 후 보유량과 이번 변동"]'),
    ).toBeNull();
    expect(container.textContent).not.toContain("레벨 업!");
    expect(container.textContent).toContain("10회 사냥");
    expect(container.textContent).toContain("10승");
  });

  it("따로 켜지 않으면 예전처럼 보유량 네 칸을 보여 준다", () => {
    const { container } = render(<BatchSummaryCard summary={summaryOf(10)} />);

    expect(
      container.querySelector('[aria-label="전투 후 보유량과 이번 변동"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[aria-label="이번 전투에서 얻은 것"]'),
    ).toBeNull();
  });
});

describe("여러 번 사냥 요약: 전투 기록 버튼", () => {
  it("열 번까지는 접지 않고 모두 보여 준다", () => {
    render(<BatchSummaryCard summary={summaryOf(10)} onSelectReplay={vi.fn()} />);

    expect(screen.getAllByRole("button", { name: /^\d+회$/ })).toHaveLength(10);
    expect(screen.queryByRole("button", { name: /나머지/ })).toBeNull();
  });

  it("쉰 번이면 앞의 열 개만 보이고 나머지는 눌러서 펼친다", () => {
    const onSelectReplay = vi.fn();
    render(
      <BatchSummaryCard summary={summaryOf(50)} onSelectReplay={onSelectReplay} />,
    );

    expect(screen.getAllByRole("button", { name: /^\d+회$/ })).toHaveLength(10);
    const more = screen.getByRole("button", { name: "나머지 40개 보기" });
    expect(more.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(more);

    expect(screen.getAllByRole("button", { name: /^\d+회$/ })).toHaveLength(50);
    fireEvent.click(screen.getByRole("button", { name: "50회" }));
    expect(onSelectReplay).toHaveBeenCalledWith(
      expect.objectContaining({ index: 50 }),
    );
    expect(
      screen.getByRole("button", { name: "기록 접기" }).getAttribute("aria-expanded"),
    ).toBe("true");
  });

  // 건의 #892: 열 번째 뒤에서 진 전투는 펼치지 않아도 바로 열 수 있어야 한다.
  it("열 번째 뒤에서 진 전투는 접힌 상태에서도 앞의 열 개 뒤에 보인다", () => {
    const onSelectReplay = vi.fn();
    render(
      <BatchSummaryCard
        summary={summaryOf(50, [37, 50])}
        onSelectReplay={onSelectReplay}
      />,
    );

    expect(
      screen.getAllByRole("button", { name: /^\d+회/ }).map((b) => b.textContent),
    ).toEqual([
      "1회", "2회", "3회", "4회", "5회", "6회", "7회", "8회", "9회", "10회",
      "37회", "50회",
    ]);
    expect(screen.getByRole("button", { name: "나머지 38개 보기" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "50회 패배" }));
    expect(onSelectReplay).toHaveBeenCalledWith(
      expect.objectContaining({ index: 50, won: false }),
    );
  });

  it("앞의 열 개 안에서 진 전투는 두 번 보이지 않는다", () => {
    render(
      <BatchSummaryCard summary={summaryOf(50, [3])} onSelectReplay={vi.fn()} />,
    );

    expect(screen.getAllByRole("button", { name: /^\d+회/ })).toHaveLength(10);
    expect(screen.getAllByRole("button", { name: "3회 패배" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "나머지 40개 보기" })).toBeTruthy();
  });

  it("뒤에서 진 전투가 많으면 마지막 열 개만 덧붙인다", () => {
    const lost = Array.from({ length: 30 }, (_, i) => 21 + i); // 21~50회 패배
    render(
      <BatchSummaryCard summary={summaryOf(50, lost)} onSelectReplay={vi.fn()} />,
    );

    const labels = screen
      .getAllByRole("button", { name: /^\d+회/ })
      .map((b) => b.textContent);
    expect(labels).toHaveLength(20);
    expect(labels.slice(10)).toEqual([
      "41회", "42회", "43회", "44회", "45회", "46회", "47회", "48회", "49회", "50회",
    ]);
    expect(screen.getByRole("button", { name: "나머지 30개 보기" })).toBeTruthy();
  });

  it("펼치면 순서대로 한 번씩만 보인다", () => {
    render(
      <BatchSummaryCard summary={summaryOf(50, [37])} onSelectReplay={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "나머지 39개 보기" }));

    const labels = screen
      .getAllByRole("button", { name: /^\d+회/ })
      .map((b) => b.textContent);
    expect(labels).toHaveLength(50);
    expect(labels[36]).toBe("37회");
  });
});
