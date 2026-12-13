// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updatePreferences: vi.fn(async () => undefined),
  refreshGameState: vi.fn(async () => undefined),
  refreshDashboard: vi.fn(async () => undefined),
  widgetOrder: ["stamina"] as string[],
  lifeRenown: 0,
}));

vi.mock("./AdventureDashboardProvider", () => ({
  useAdventureDashboard: () => ({
    snapshot: {
      serverNow: 1,
      preferences: {
        version: 1,
        widgetOrder: mocks.widgetOrder,
        hiddenWidgetIds: [],
        characterExpanded: false,
        activityEnabled: {},
        seenUnlockedActivityIds: [],
      },
      activities: [],
      summary: { completed: 0, total: 0, actionableCount: 0 },
      notifications: { tabs: {}, paths: {} },
      lifeRenown: mocks.lifeRenown,
    },
    loading: false,
    error: null,
    refresh: mocks.refreshDashboard,
    updatePreferences: mocks.updatePreferences,
  }),
}));

vi.mock("./GameStateProvider", () => ({
  useGameState: () => ({
    stamina: { current: 123, lastUpdatedAt: 1 },
    staminaMax: 2_000,
    staminaRegenBonusPct: 0,
    staminaPotions: 3,
    refreshGameState: mocks.refreshGameState,
  }),
}));

vi.mock("./StaminaBar", () => ({
  StaminaBar: () => <div>홈 스태미나 바</div>,
}));

vi.mock("./fetchGameState", () => ({
  fetchGameState: vi.fn(async () =>
    new Response(JSON.stringify({ ok: true })),
  ),
}));

vi.mock("./lifeCollectAll", () => ({
  runLifeCollectAll: vi.fn(async () => [
    { area: "gathering", tone: "ok", text: "자동 채광: 철광석 +430. 철 광맥에서 다시 시작했습니다." },
  ]),
}));

vi.mock("./AdventureActivityChecklist", () => ({
  AdventureActivityChecklist: () => <div>활동</div>,
}));
vi.mock("./GuideQuestBanner", () => ({ GuideQuestBanner: () => <div>퀘스트</div> }));
vi.mock("./SeasonPassHomeWidget", () => ({ SeasonPassHomeWidget: () => <div>시즌 패스</div> }));
vi.mock("./V2AnnouncementsPanel", () => ({ V2AnnouncementsPanel: () => <div>공지</div> }));
vi.mock("./RecentBulletinPreview", () => ({ RecentBulletinPreview: () => <div>게시글</div> }));
vi.mock("./AdventureRankingPreview", () => ({ AdventureRankingPreview: () => <div>랭킹</div> }));

import { V2AdventureHome } from "./V2AdventureHome";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mocks.updatePreferences.mockClear();
  mocks.refreshGameState.mockClear();
  mocks.refreshDashboard.mockClear();
  mocks.widgetOrder = ["stamina"];
  mocks.lifeRenown = 0;
});

describe("V2AdventureHome 스태미나 위젯", () => {
  it("저장 설정으로 스태미나 바를 표시하되 홈 편집 진입점은 노출하지 않는다", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }))),
    );

    render(<V2AdventureHome />);

    expect(screen.getByText("홈 스태미나 바")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "홈 편집" })).toBeNull();
    expect(screen.queryByRole("button", { name: "스태미나 숨기기" })).toBeNull();
  });
});

describe("V2AdventureHome 생활 한 번에 정산", () => {
  it("정산이 끝나면 상단 자동 채집 표시가 보는 게임 상태도 다시 불러온다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }))),
    );
    mocks.widgetOrder = ["life_collect"];
    mocks.lifeRenown = 30;

    render(<V2AdventureHome />);
    fireEvent.click(screen.getByRole("button", { name: "한 번에 정산" }));

    await screen.findByRole("list", { name: "정산 결과" });
    await waitFor(() => expect(mocks.refreshDashboard).toHaveBeenCalledTimes(1));
    expect(mocks.refreshGameState).toHaveBeenCalledTimes(1);
  });
});
