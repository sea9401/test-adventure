// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ notifySystem: vi.fn() }));
vi.mock("./RewardToastProvider", () => ({ useSystemToast: () => ({ notifySystem: mocks.notifySystem }) }));

import { HpGrowthStagesCard, hpGrowthProgressText } from "./HpGrowthStagesCard";

const rows = [
  { id: "tower", label: "숙련의 탑", current: 64, goal: 70, done: false },
  { id: "sanctuary", label: "태초의 성소", current: 82, goal: 80, done: true },
  { id: "storm", label: "폭풍 원정", current: 12, goal: 100, done: false },
  { id: "personal_boss", label: "미개척지 개인 보스", current: 1, goal: 1, done: true },
  { id: "final_boss", label: "미답의 왕", current: 0, goal: 1, done: false },
];

function respond(body: unknown, ok = true) {
  return vi.fn(async () => ({ ok, json: async () => body }) as Response);
}

beforeEach(() => mocks.notifySystem.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("HP 성장 단계 진행도 글", () => {
  it("탑은 층, 성소·원정은 회, 보스는 처치 여부로 쓴다", () => {
    expect(rows.map((row) => hpGrowthProgressText(row as never))).toEqual(["64/70층", "82/80회", "12/100회", "처치", "미처치"]);
  });
});

describe("HP 성장 단계 카드", () => {
  it("열린 단계 수와 다섯 목표를 보여 준다", async () => {
    vi.stubGlobal("fetch", respond({ ok: true, count: 2, rows, newlyUnlocked: [] }));
    render(<HpGrowthStagesCard />);
    expect(await screen.findByText("HP 성장 단계 2/5")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("64/70층")).toBeTruthy();
    expect(screen.getByText("미처치")).toBeTruthy();
    expect(screen.getAllByText("✓")).toHaveLength(2);
    expect(mocks.notifySystem).not.toHaveBeenCalled();
  });

  it("새로 열린 단계가 있으면 한 번 알린다", async () => {
    vi.stubGlobal("fetch", respond({ ok: true, count: 2, rows, newlyUnlocked: ["sanctuary", "personal_boss"] }));
    render(<HpGrowthStagesCard />);
    await screen.findByText("HP 성장 단계 2/5");
    expect(mocks.notifySystem).toHaveBeenCalledTimes(1);
    expect(mocks.notifySystem).toHaveBeenCalledWith("HP 성장 단계가 열렸습니다. 다음 레벨업부터 HP가 더 오릅니다.", "success");
  });

  it("불러오지 못하면 다시 시도 배너를 보여 준다", async () => {
    vi.stubGlobal("fetch", respond({ ok: false, error: "unauthorized" }, false));
    render(<HpGrowthStagesCard />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.queryByText(/HP 성장 단계 \d/)).toBeNull();
  });
});
