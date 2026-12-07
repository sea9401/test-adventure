import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LifeAidNotice, lifeAidNoticeText } from "./LifeAidNotice";
import { emptyLifeCraftingState, type LifeCraftingState } from "./lifeCrafting";

function aids(overrides: Partial<LifeCraftingState> = {}): LifeCraftingState {
  return {
    ...emptyLifeCraftingState(),
    balances: { logging_wedge_basic: 2 },
    activeAids: {
      woodcutting: { itemId: "logging_wedge_basic", remainingUses: 1_234, enabled: true },
    },
    ...overrides,
  };
}

// 건의 #920 — 벌목·채광 화면에 보조품이 적용되는지 보이지 않았다.
describe("벌목·채광 화면의 보조품 한 줄", () => {
  it("등급에 맞으면 남은 횟수와 여분을 보여 준다", () => {
    expect(lifeAidNoticeText(aids(), "woodcutting", 2)).toEqual({
      text: "보조품: 초급 벌목 쐐기 적용 · 남은 성공 1,234회 · 여분 2개",
      applied: true,
    });
  });

  it("등급이 달라도 맞는 보조품을 갖고 있으면 시작할 때 바뀐다고 알린다", () => {
    expect(
      lifeAidNoticeText(
        aids({ balances: { logging_wedge_advanced: 1 } }),
        "woodcutting",
        3,
      ),
    ).toEqual({
      text: "보조품: 시작하면 등급에 맞는 중급 벌목 쐐기 사용 · 남은 성공 800회",
      applied: true,
    });
  });

  it("맞는 보조품이 없으면 미적용을 알린다", () => {
    expect(lifeAidNoticeText(aids(), "woodcutting", 5)).toEqual({
      text: "보조품 미적용: 켜 둔 초급 벌목 쐐기 (1~2등급용), 이 등급에 맞는 보조품 없음",
      applied: false,
    });
  });

  it("꺼 둔 보조품은 꺼짐으로, 켜 둔 것이 없으면 아무것도 그리지 않는다", () => {
    const paused = aids();
    paused.activeAids.woodcutting!.enabled = false;
    expect(lifeAidNoticeText(paused, "woodcutting", 1)?.text).toBe(
      "보조품: 초급 벌목 쐐기 사용 꺼짐",
    );
    expect(renderToStaticMarkup(<LifeAidNotice aids={aids()} activity="mining" grade={1} />)).toBe("");
    expect(renderToStaticMarkup(<LifeAidNotice aids={null} activity="woodcutting" grade={1} />)).toBe("");
    expect(
      renderToStaticMarkup(<LifeAidNotice aids={aids()} activity="woodcutting" grade={1} />),
    ).toContain("초급 벌목 쐐기 적용");
  });
});
