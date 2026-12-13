// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnexploredFinalBossCard, type UnexploredFinalBossCardProps } from "./UnexploredFinalBossCard";

afterEach(cleanup);

function card(overrides: Partial<UnexploredFinalBossCardProps> = {}) {
  const props: UnexploredFinalBossCardProps = {
    defeatedCount: 6,
    finalBoss: { defeated: false, bestRisk: 0, fruitPity: 0 },
    stones: 1,
    bossCores: 30,
    spendableGold: 10_000_000,
    goldCost: 10_000_000,
    busy: false,
    disabled: false,
    onCraft: vi.fn(),
    onSummon: vi.fn(),
    ...overrides,
  };
  render(<UnexploredFinalBossCard {...props} />);
  return props;
}

describe("미답의 왕 카드", () => {
  it("여섯 우두머리를 다 잡기 전에는 잠김 문구를 보이고 소환할 수 없다", () => {
    const props = card({ defeatedCount: 4 });
    expect(screen.getByText("여섯 우두머리를 모두 처치하면 열립니다 (4/6)")).toBeTruthy();
    const summon = screen.getByRole("button", { name: "미답의 왕 소환" }) as HTMLButtonElement;
    expect(summon.disabled).toBe(true);
    fireEvent.click(summon);
    expect(props.onSummon).not.toHaveBeenCalled();
  });

  it("잠겨 있어도 재료가 있으면 소환석은 만들 수 있다", () => {
    const props = card({ defeatedCount: 0, stones: 0 });
    const craft = screen.getByRole("button", { name: "미답의 왕 소환석 제작" }) as HTMLButtonElement;
    expect(craft.disabled).toBe(false);
    fireEvent.click(craft);
    expect(props.onCraft).toHaveBeenCalledTimes(1);
  });

  it("조건을 채우고 소환석이 있으면 위험도 0으로 소환한다", () => {
    const props = card();
    expect(screen.queryByText(/모두 처치하면 열립니다/)).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "미답의 왕 소환" }));
    expect(props.onSummon).toHaveBeenCalledWith(0);
  });

  it("소환석이 없으면 소환할 수 없고, 핵이나 골드가 모자라면 제작할 수 없다", () => {
    card({ stones: 0, bossCores: 29 });
    expect((screen.getByRole("button", { name: "미답의 왕 소환" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "미답의 왕 소환석 제작" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    card({ spendableGold: 9_999_999 });
    expect((screen.getByRole("button", { name: "미답의 왕 소환석 제작" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("처치한 위험도 다음 단계까지 고를 수 있다", () => {
    const props = card({ finalBoss: { defeated: true, bestRisk: 2, fruitPity: 3 } });
    const select = screen.getByRole("combobox", { name: "미답의 왕 위험도" }) as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.value)).toEqual(["0", "1", "2", "3"]);
    fireEvent.change(select, { target: { value: "3" } });
    expect(screen.getByText(/SP 열매 VII 확률 5.2%/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "미답의 왕 소환" }));
    expect(props.onSummon).toHaveBeenCalledWith(3);
  });

  it("재료, 보상, 천장 진행을 보여 준다", () => {
    card({ bossCores: 12, goldCost: 9_000_000, finalBoss: { defeated: true, bestRisk: 0, fruitPity: 7 } });
    expect(screen.getByText("12 / 30")).toBeTruthy();
    expect(screen.getByText("9,000,000G")).toBeTruthy();
    expect(screen.getByText("SP 열매 VII 4% (위험도 10까지 1마다 +0.4%p, 그 위는 +0.2%p, 위험도 30에서 12%)")).toBeTruthy();
    expect(screen.getByText("위험도를 처음 넘을 때마다 룬 조각 30개 (5단계마다 220개)")).toBeTruthy();
    expect(screen.getByText("25번 연속으로 못 얻으면 다음 처치에서 확정")).toBeTruthy();
    expect(screen.getByText("첫 처치: HP 성장 단계")).toBeTruthy();
    expect(screen.getByText("연속으로 못 얻은 처치 7/25")).toBeTruthy();
  });

  it("다음에 넘을 위험도와 그 보상을 알려 준다", () => {
    card({ finalBoss: { defeated: true, bestRisk: 2, fruitPity: 0 } });
    expect(screen.getByText("다음 목표: 위험도 3 첫 처치 · 룬 조각 30개")).toBeTruthy();
    cleanup();
    card({ finalBoss: { defeated: true, bestRisk: 9, fruitPity: 0 } });
    expect(screen.getByText("다음 목표: 위험도 10 첫 처치 · 룬 조각 220개 · 칭호 왕좌를 흔든 자")).toBeTruthy();
    cleanup();
    card({ finalBoss: { defeated: true, bestRisk: 30, fruitPity: 0 } });
    expect(screen.getByText("가장 높은 위험도까지 처치했습니다.")).toBeTruthy();
    expect(screen.queryByText(/다음 목표/)).toBeNull();
    cleanup();
    // 처치 전에는 위험도를 고를 수 없으므로 목표 줄도 없다.
    card();
    expect(screen.queryByText(/다음 목표/)).toBeNull();
  });

  it("잠긴 카드도 배경은 불투명하고 컨테이너에 투명도를 걸지 않는다", () => {
    card({ defeatedCount: 0 });
    const article = screen.getByRole("article", { name: "미답의 왕" });
    expect(article.className).not.toMatch(/opacity-/);
  });
});
