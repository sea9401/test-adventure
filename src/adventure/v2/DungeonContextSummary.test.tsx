import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DungeonContextSummary } from "./DungeonContextSummary";

describe("압축 던전 문맥", () => {
  it("장소와 성장 정보를 표시하고 스탯 기반 난이도는 표시하지 않는다", () => {
    const html = renderToStaticMarkup(
      <DungeonContextSummary
        displayName="심해 폐허 · 입구"
        challenge
        growthLabel="성장 구간"
        readiness={{ label: "조금 위험", tone: "warning" }}
        onBack={vi.fn()}
      />,
    );
    expect(html).toContain("심해 폐허 · 입구");
    expect(html).not.toContain("전투력");
    expect(html).not.toContain("스탯 합계");
    expect(html).not.toContain("1,234");
    expect(html).not.toContain("난이도 지표");
    expect(html).toContain("조금 위험");
    // 제목을 상자로 감싸지 않고, 안내 줄만 불투명한 면 위에 둔다.
    expect(html).not.toContain("ui-game-card");
    expect(html.match(/ui-surface-card/g)).toHaveLength(1);
    expect(html).toContain("dark:bg-zinc-900");
  });

  it("지금 쓰는 프리셋 이름을 안내 줄에 함께 적는다", () => {
    const html = renderToStaticMarkup(
      <DungeonContextSummary
        displayName="미개척지"
        challenge={false}
        growthLabel={null}
        readiness={{ label: "탐사 노드 적용", tone: "neutral" }}
        activePresetName="토벌전 빌드"
        onBack={vi.fn()}
      />,
    );
    expect(html).toContain("프리셋 토벌전 빌드");
    expect(html).toContain('aria-label="지금 쓰는 프리셋 토벌전 빌드"');
    // 안내 줄은 여전히 하나다.
    expect(html.match(/ui-surface-card/g)).toHaveLength(1);
  });

  it("맞는 프리셋이 없으면 프리셋 칸을 그리지 않는다", () => {
    const html = renderToStaticMarkup(
      <DungeonContextSummary
        displayName="미개척지"
        challenge={false}
        growthLabel={null}
        readiness={{ label: "탐사 노드 적용", tone: "neutral" }}
        activePresetName={null}
        onBack={vi.fn()}
      />,
    );
    expect(html).not.toContain("프리셋");
  });
});
