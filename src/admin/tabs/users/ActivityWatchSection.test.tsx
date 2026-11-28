import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ActivityWatchSectionView } from "./ActivityWatchSection";

const handlers = {
  onDaysChange: vi.fn(),
  onSet: vi.fn(),
  onClear: vi.fn(),
};

describe("ActivityWatchSectionView", () => {
  it("적용 전에는 주기와 기간을 안내하고 적용 버튼을 보여준다", () => {
    const html = renderToStaticMarkup(
      <ActivityWatchSectionView
        days="30"
        status={{ watch: null, checkpointRange: [40, 80] }}
        readOnly={false}
        busy={false}
        error={null}
        {...handlers}
      />,
    );
    expect(html).toContain("사람 확인 집중 적용");
    expect(html).toContain("40~80회마다");
    expect(html).toContain("적용 중이 아닙니다.");
    expect(html).toContain("30일");
    expect(html).toContain(">적용</button>");
    expect(html).not.toContain("해제");
  });

  it("적용 중이면 끝나는 시각과 해제 버튼을 보여준다", () => {
    const until = Date.parse("2026-12-29T03:00:00.000Z");
    const html = renderToStaticMarkup(
      <ActivityWatchSectionView
        days="30"
        status={{
          watch: { setAt: until - 30 * 86_400_000, until },
          checkpointRange: [40, 80],
        }}
        readOnly={false}
        busy={false}
        error={null}
        {...handlers}
      />,
    );
    expect(html).toContain("적용 중");
    expect(html).toContain(new Date(until).toLocaleString("ko-KR"));
    expect(html).toContain("해제");
    expect(html).toContain("기간 다시 정하기");
  });

  it("읽기 전용이면 적용과 해제를 모두 막는다", () => {
    const html = renderToStaticMarkup(
      <ActivityWatchSectionView
        days="7"
        status={{
          watch: { setAt: 1, until: Date.now() + 86_400_000 },
          checkpointRange: [40, 80],
        }}
        readOnly
        busy={false}
        error="요청 실패 (HTTP 500)"
        {...handlers}
      />,
    );
    expect(html.match(/<button[^>]*disabled=""/g)?.length).toBe(2);
    expect(html).toContain("요청 실패 (HTTP 500)");
  });
});
