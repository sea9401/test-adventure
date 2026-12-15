// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2NotificationEntry } from "@/lib/v2-notification-config";
import { V2NotificationsView, type NotificationCenterTab } from "./V2NotificationsView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const HOUR = 3_600_000;

function guildNotice(id: number, guildName: string, readAgoMs: number | null): V2NotificationEntry {
  const now = Date.now();
  return {
    id,
    type: "guild_join_accepted",
    payload: { guildName },
    readAt: readAgoMs === null ? null : now - readAgoMs,
    createdAt: now - 30 * HOUR + id,
  } as V2NotificationEntry;
}

function renderView(
  notifications: V2NotificationEntry[],
  initialTab: NotificationCenterTab,
  mail: unknown[] = [],
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
    String(input) === "/api/v2/notifications"
      ? Response.json({ ok: true, notifications })
      : Response.json({ ok: true, items: mail, unreadCount: mail.length }),
  );
  vi.stubGlobal("fetch", fetchMock);
  render(
    <V2NotificationsView
      onBack={vi.fn()}
      onOpenOutpost={vi.fn()}
      onOpenFeedback={vi.fn()}
      onOpenFarm={vi.fn()}
      onOpenPeddler={vi.fn()}
      onOpenCoopSession={vi.fn()}
      initialTab={initialTab}
    />,
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("알림 센터의 읽은 알림", () => {
  it("읽은 지 하루가 안 된 알림은 읽음 표시와 함께 남긴다", async () => {
    renderView(
      [guildNotice(3, "새벽", null), guildNotice(2, "노을", HOUR), guildNotice(1, "자정", 25 * HOUR)],
      "notifications",
    );

    const fresh = (await screen.findByText(/새벽/)).closest("li")!;
    const read = screen.getByText(/노을/).closest("li")!;
    expect(within(fresh).queryByText(/읽음/)).toBeNull();
    expect(within(read).getByText(/읽음/)).toBeTruthy();
    expect(screen.queryByText(/자정/)).toBeNull();
  });

  it("화면을 열어 읽음 처리해도 이번에 새로 온 알림과 이미 읽은 알림을 구분해 둔다", async () => {
    const fetchMock = renderView([guildNotice(3, "새벽", null)], "all");

    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain("/api/v2/notifications/read"),
    );
    const fresh = (await screen.findByText(/새벽/)).closest("li")!;
    expect(within(fresh).queryByText(/읽음/)).toBeNull();
  });

  it("읽은 알림이 많아도 안 읽은 우편은 전체 탭에 남는다", async () => {
    const read = Array.from({ length: 30 }, (_, index) =>
      guildNotice(index + 1, `길드${index + 1}`, HOUR),
    );
    renderView(read, "all", [
      {
        id: 900,
        kind: "admin_gift",
        payload: {},
        message: "점검 보상입니다",
        fromName: null,
        readAt: null,
        claimedAt: null,
        createdAt: new Date(Date.now() - 48 * HOUR).toISOString(),
      },
    ]);

    expect(await screen.findByText("점검 보상입니다")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
  });
});
