import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StormExpeditionAutoplayResultDialog } from "./StormExpeditionAutoplayResultDialog";

describe("StormExpeditionAutoplayResultDialog", () => {
  it("완주 시 도달 지점과 확정 보상을 표시한다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoplayResultDialog
        open
        models={[{ kind: "complete", reachedNodeName: "폭풍의 심장", rewards: ["골드 120,000G", "장비 1개"] }]}
        onClose={vi.fn()}
      />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("일괄 진행 완료");
    expect(html).toContain("폭풍의 심장");
    expect(html).toContain("골드 120,000G");
    expect(html).toContain("장비 1개");
  });

  it("패배 시 도달 지점과 잃은 임시 전리품을 표시한다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoplayResultDialog
        open
        models={[{ kind: "defeated", reachedNodeName: "뇌운 정예", lostLoot: ["골드 35,000G", "뇌운 파편 2개"] }]}
        onClose={vi.fn()}
      />,
    );
    expect(html).toContain("일괄 진행 패배");
    expect(html).toContain("뇌운 정예");
    expect(html).toContain("잃은 임시 전리품");
    expect(html).toContain("뇌운 파편 2개");
  });

  it("닫힌 상태에서는 렌더하지 않는다", () => {
    expect(renderToStaticMarkup(
      <StormExpeditionAutoplayResultDialog
        open={false}
        models={[{ kind: "complete", reachedNodeName: "폭풍의 심장", rewards: [] }]}
        onClose={vi.fn()}
      />,
    )).toBe("");
  });

  it("여러 번 진행했으면 회차마다 결과를 나누어 표시한다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoplayResultDialog
        open
        models={[
          { kind: "complete", reachedNodeName: "폭풍의 심장", rewards: ["골드 120,000G"] },
          { kind: "defeated", reachedNodeName: "뇌운 정예", lostLoot: ["골드 35,000G"] },
        ]}
        onClose={vi.fn()}
      />,
    );
    expect(html).toContain("일괄 진행 패배");
    expect(html).toContain("1회차 · 완주");
    expect(html).toContain("2회차 · 패배");
    expect(html).toContain("골드 120,000G");
    expect(html).toContain("골드 35,000G");
  });
});
