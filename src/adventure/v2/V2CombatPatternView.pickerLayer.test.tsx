// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PatternChoicePicker } from "./V2CombatPatternView";

const OPTIONS = [
  { value: "always", label: "항상", group: "기본" },
  { value: "self_hp", label: "내 HP", group: "내 상태" },
  { value: "enemy_hp", label: "적 HP", group: "적 상태" },
] as const;

afterEach(() => cleanup());

function openPicker(onChange = vi.fn()) {
  // 스킬 화면의 탭 감싸개는 겹침 순서를 가둔다. 그 안에 그려도 시트는 밖에 놓여야 한다.
  const view = render(
    <div data-testid="tab-frame" className="ui-tab-content-reveal">
      <PatternChoicePicker value="always" options={OPTIONS} label="행동 조건 선택" onChange={onChange} />
    </div>,
  );
  fireEvent.click(screen.getByRole("button", { name: /항상/ }));
  const mobileSheet = screen
    .getAllByRole("dialog")
    .find((node) => node.getAttribute("aria-modal") === "true")!;
  return { view, mobileSheet, onChange };
}

describe("패턴 선택 시트의 겹침 순서 (#919)", () => {
  it("휴대폰용 시트를 탭 감싸개 밖(body 바로 아래)에 그려 하단 메뉴 바 위에 놓는다", () => {
    const { mobileSheet } = openPicker();
    expect(mobileSheet).toBeTruthy();
    expect(screen.getByTestId("tab-frame").contains(mobileSheet)).toBe(false);
    expect(mobileSheet.closest("[data-pattern-choice-sheet]")?.parentElement).toBe(document.body);
  });

  it("밖에 그린 시트의 선택지를 눌러도 닫히지 않고 선택된다", () => {
    const { mobileSheet, onChange } = openPicker();
    const option = within(mobileSheet).getByRole("option", { name: /적 HP/ });
    fireEvent.pointerDown(option);
    fireEvent.click(option);
    expect(onChange).toHaveBeenCalledWith("enemy_hp");
  });
});
