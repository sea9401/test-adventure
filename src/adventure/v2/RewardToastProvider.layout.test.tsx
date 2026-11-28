import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RewardToastProvider } from "./RewardToastProvider";

describe("RewardToastProvider layout", () => {
  it("휴대폰 폭에서는 하단 메뉴를 가리지 않게 머리 바로 아래에 띄우고 PC 폭은 왼쪽 아래를 유지한다", () => {
    const html = renderToStaticMarkup(
      <RewardToastProvider>
        <span>게임 화면</span>
      </RewardToastProvider>,
    );

    // 머리 높이는 전광판과 줄바꿈으로 바뀌므로 고정값이 아니라 잰 값을 쓴다(건의 #767, #884).
    expect(html).toContain("top-[calc(var(--game-header-height,4rem)+0.5rem)]");
    expect(html).not.toMatch(/(^|[\s"])bottom-\[/);
    expect(html).toContain("md:top-auto");
    expect(html).toContain("md:bottom-5");
    expect(html).toContain("md:left-5");
  });
});
