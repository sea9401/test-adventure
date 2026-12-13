// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GuideQuestBanner } from "./GuideQuestBanner";
import { SeasonPassHomeWidget } from "./SeasonPassHomeWidget";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const SEASON = { id: "s1", number: 1, startsAt: 0, endsAt: 1 };
const view = (current: Record<string, unknown>) => ({
  season: SEASON,
  nextStartsAt: null,
  current: {
    seasonId: "s1",
    xp: 340,
    level: 3,
    xpIntoLevel: 40,
    xpPerLevel: 100,
    premium: false,
    newbie: false,
    claimed: { free: 0, premium: 0, newbie: 0 },
    claimable: 0,
    ...current,
  },
  past: [],
});

function stubFetch(body: unknown) {
  const fetchMock = vi.fn(async () => ({ json: async () => body }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  push.mockClear();
  vi.unstubAllGlobals();
});

describe("홈의 시즌 패스 줄", () => {
  it("지금 단계와 받을 보상 수를 보여 주고 누르면 시즌 패스 화면으로 간다", async () => {
    const fetchMock = stubFetch({ ok: true, seasonPass: view({ claimable: 2 }) });
    render(<SeasonPassHomeWidget />);
    const row = await screen.findByRole("button", { name: /시즌 패스/ });
    expect(fetchMock).toHaveBeenCalledWith("/api/v2/me/quests");
    expect(row.textContent).toContain("3단계 · 받을 보상 2개");
    // 받을 보상이 있으면 수령 가능한 퀘스트 카드와 같은 강조 표면으로 그린다.
    expect(row.dataset.claimable).toBe("true");
    expect(row.className).toContain("ui-surface-accent");
    fireEvent.click(row);
    expect(push).toHaveBeenCalledWith("/quests/season-pass");
  });

  it("받을 보상이 없으면 다음 단계까지 남은 경험치를 보여 준다", async () => {
    stubFetch({ ok: true, seasonPass: view({}) });
    render(<SeasonPassHomeWidget />);
    const row = await screen.findByRole("button", { name: /시즌 패스/ });
    expect(row.textContent).toContain("3단계 · 다음까지 경험치 60");
    expect(row.dataset.claimable).toBeUndefined();
    expect(row.className).not.toContain("ui-surface-accent");
  });

  it("지난 시즌 보상만 남아 있어도 강조한다", async () => {
    stubFetch({
      ok: true,
      seasonPass: {
        ...view({}),
        past: [{ seasonId: "s0", number: 0, claimUntil: 9, claimable: 4 }],
      },
    });
    render(<SeasonPassHomeWidget />);
    const row = await screen.findByRole("button", { name: /시즌 패스/ });
    expect(row.textContent).toContain("3단계 · 받을 보상 4개");
    expect(row.dataset.claimable).toBe("true");
  });

  it("홈의 퀘스트 카드와 같이 떠도 퀘스트 조회는 한 번만 보낸다", async () => {
    const fetchMock = stubFetch({ ok: true, quests: [], seasonPass: view({}) });
    render(
      <>
        <GuideQuestBanner />
        <SeasonPassHomeWidget />
      </>,
    );
    await screen.findByRole("button", { name: /시즌 패스/ });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("불러오지 못하면 아무것도 그리지 않는다", async () => {
    const fetchMock = stubFetch({ ok: false });
    const { container } = render(<SeasonPassHomeWidget />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
  });
});
