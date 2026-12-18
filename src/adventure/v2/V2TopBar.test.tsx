// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { V2TopBar } from "./V2TopBar";
import type { AutoGatheringStatus } from "./autoGathering";

vi.mock("./NotificationBell", () => ({
  NotificationBell: () => <span>알림</span>,
}));

vi.mock("./V2SettingsMenu", () => ({
  V2SettingsMenu: () => <span>메뉴</span>,
}));

describe("V2TopBar", () => {
  const renderTopBar = ({
    autoGathering = null,
    fishingActive = false,
  }: {
    autoGathering?: AutoGatheringStatus | null;
    fishingActive?: boolean;
  } = {}) =>
    renderToStaticMarkup(
      <V2TopBar
        stamina={{ current: 86, lastUpdatedAt: Date.now() }}
        staminaMax={120}
        staminaRegenBonusPct={0}
        staminaPotions={3}
        onUsePotion={vi.fn()}
        spendableGold={128_450}
        autoGathering={autoGathering}
        fishingActive={fishingActive}
      />,
    );

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("파비콘과 자동 생활 남은 시간을 핵심 자원과 한 줄에 표시한다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-25T00:00:00Z"));
    const html = renderTopBar({
      autoGathering: {
        activity: "woodcutting",
        sourceId: "oak",
        sourceName: "참나무 숲",
        readyAt: Date.now() + 65_000,
      },
    });
    vi.useRealTimers();

    expect(html).toContain('/icon-192.png');
    expect(html).not.toContain(">무슨무슨게임<");
    expect(html).toContain("벌목 자동 중 · 참나무 숲");
    expect(html).toContain("남은 1:05");
    expect(html).toContain("86 / 120");
    expect(html).toContain("128,450");
    expect(html).toContain("알림");
    expect(html).toContain("메뉴");
  });

  it("자동 생활이 없으면 아이콘 옆에 휴식 상태를 표시한다", () => {
    expect(renderTopBar()).toContain("휴식 중");
  });

  it("결합형 헤더 안의 상단 행으로 렌더하고 모바일에서는 골드를 숨긴다", () => {
    const html = renderTopBar();

    expect(html).toContain("data-game-top-bar");
    expect(html).not.toContain("max-w-[864px]");
    expect(html).toContain("min-w-0 flex-1");
    expect(html).toContain("max-w-[142px]");
    expect(html).toContain("data-topbar-gold");
    expect(html).toMatch(/data-topbar-gold[^>]+class="[^"]*hidden[^"]*sm:inline-flex/);
    expect(html).toMatch(/data-topbar-gold[^>]+class="[^"]*md:hidden/);
    expect(html).toMatch(/^<div[^>]+data-game-top-bar/);
    expect(html).not.toContain("sticky top-0");
  });

  it("빠른 메뉴에서 공지사항 바로가기를 알림 종 바로 앞에 표시한다", () => {
    const html = renderTopBar();
    const noticePosition = html.indexOf('href="/plaza/notices"');
    const notificationPosition = html.indexOf("알림");

    expect(noticePosition).toBeGreaterThan(-1);
    expect(notificationPosition).toBeGreaterThan(noticePosition);
  });

  it("스태미나를 생활 상태 바로 다음의 좌측 상태 그룹에 둔다", () => {
    const { container } = render(
      <V2TopBar
        stamina={{ current: 86, lastUpdatedAt: Date.now() }}
        staminaMax={120}
        staminaRegenBonusPct={0}
        staminaPotions={3}
        onUsePotion={vi.fn()}
        spendableGold={128_450}
        autoGathering={null}
        fishingActive={false}
      />,
    );

    const leftStatus = container.querySelector<HTMLElement>(
      "[data-topbar-left-status]",
    );
    expect(leftStatus).not.toBeNull();
    const staminaButton = within(leftStatus as HTMLElement).getByRole(
      "button",
      { name: "스태미나 86 / 120" },
    );
    expect(staminaButton).toBeTruthy();
    expect(staminaButton.className).toContain("shrink-0");
  });

  it("저장 기준값 이후의 자동 회복을 1초마다 헤더 숫자에 반영한다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-25T00:00:00Z"));
    const lastUpdatedAt = Date.now();

    render(
      <V2TopBar
        stamina={{ current: 86, lastUpdatedAt }}
        staminaMax={120}
        staminaRegenBonusPct={0}
        staminaPotions={3}
        onUsePotion={vi.fn()}
        spendableGold={128_450}
        autoGathering={null}
        fishingActive={false}
      />,
    );

    expect(screen.getByLabelText("스태미나 86 / 120")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(12_000);
    });

    expect(screen.getByLabelText("스태미나 87 / 120")).toBeTruthy();
  });

  it("헤더 스태미나를 누르면 기존 포션 사용 기능을 연다", () => {
    render(
      <V2TopBar
        stamina={{ current: 86, lastUpdatedAt: Date.now() }}
        staminaMax={120}
        staminaRegenBonusPct={0}
        staminaPotions={3}
        onUsePotion={vi.fn()}
        spendableGold={128_450}
        autoGathering={null}
        fishingActive={false}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "스태미나 86 / 120" }),
    );

    expect(
      screen.getByRole("heading", { name: "스태미나 포션 사용" }),
    ).toBeTruthy();
  });
});

// 건의 #984: 토벌전 세팅인 채 성소에 들어가는 일이 없도록 모든 화면 위에 지금 프리셋을 띄운다.
describe("상단 바 지금 프리셋", () => {
  afterEach(() => cleanup());

  const renderWithPreset = (
    activePreset: { name: string | null; hasPresets: boolean } | null,
  ) =>
    render(
      <V2TopBar
        stamina={{ current: 86, lastUpdatedAt: Date.now() }}
        staminaMax={120}
        staminaRegenBonusPct={0}
        staminaPotions={3}
        onUsePotion={vi.fn()}
        spendableGold={128_450}
        autoGathering={null}
        fishingActive={false}
        activePreset={activePreset}
      />,
    );

  it("스태미나 바로 다음에 지금 프리셋 이름을 띄우고 누르면 전투 프리셋 화면으로 간다", () => {
    const { container } = renderWithPreset({ name: "독왕 양면", hasPresets: true });
    const leftStatus = container.querySelector<HTMLElement>("[data-topbar-left-status]");
    const preset = within(leftStatus as HTMLElement).getByRole("link", {
      name: "지금 프리셋 독왕 양면",
    });
    expect(preset.getAttribute("href")).toBe("/character/presets");
    expect(preset.textContent).toContain("독왕 양면");
    const stamina = within(leftStatus as HTMLElement).getByRole("button", {
      name: "스태미나 86 / 120",
    });
    expect(stamina.compareDocumentPosition(preset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("1280px보다 좁으면 아래 줄에, 넓은 화면에서는 스태미나 옆에 띄운다", () => {
    const { container } = renderWithPreset({ name: "노포션 사냥", hasPresets: true });
    const leftStatus = container.querySelector<HTMLElement>("[data-topbar-left-status]");
    const inline = within(leftStatus as HTMLElement).getByRole("link", {
      name: "지금 프리셋 노포션 사냥",
    });
    expect(inline.className).toMatch(/(^| )hidden( |$)/);
    expect(inline.className).toContain("xl:inline-flex");

    const row = container.querySelector<HTMLElement>("[data-topbar-preset-row]");
    expect(row).not.toBeNull();
    expect(row?.className).toContain("xl:hidden");
    const mobile = within(row as HTMLElement).getByRole("link", {
      name: "지금 프리셋 노포션 사냥",
    });
    expect(mobile.getAttribute("href")).toBe("/character/presets");
    expect(mobile.textContent).toContain("노포션 사냥");
  });

  it("저장한 프리셋과 지금 세팅이 다르면 프리셋 아님을 띄운다", () => {
    renderWithPreset({ name: null, hasPresets: true });
    const presets = screen.getAllByRole("link", { name: "지금 세팅은 저장한 프리셋과 다름" });
    expect(presets).toHaveLength(2);
    for (const preset of presets) {
      expect(preset.getAttribute("href")).toBe("/character/presets");
      expect(preset.textContent).toContain("프리셋 아님");
    }
  });

  it("프리셋을 저장한 적이 없거나 아직 모르면 칸을 띄우지 않는다", () => {
    const { container: none } = renderWithPreset({ name: null, hasPresets: false });
    expect(none.querySelector('a[href="/character/presets"]')).toBeNull();
    expect(none.querySelector("[data-topbar-preset-row]")).toBeNull();
    cleanup();
    const { container: unknown } = renderWithPreset(null);
    expect(unknown.querySelector('a[href="/character/presets"]')).toBeNull();
    expect(unknown.querySelector("[data-topbar-preset-row]")).toBeNull();
  });
});

