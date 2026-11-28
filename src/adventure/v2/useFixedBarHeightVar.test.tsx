// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIXED_BAR_HEIGHT_VAR, useFixedBarHeightVar } from "./useFixedBarHeightVar";

function Bar({ active, position }: { active: boolean; position: "fixed" | "static" }) {
  useFixedBarHeightVar("[data-bar]", active);
  return <div data-bar style={{ position }} />;
}

function stubHeight(height: number) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height } as DOMRect);
}

const value = () => document.documentElement.style.getPropertyValue(FIXED_BAR_HEIGHT_VAR);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("아래 고정 조작 줄의 높이 알림", () => {
  it("고정된 줄의 높이를 문서에 알려 준다", () => {
    stubHeight(151.2);
    render(<Bar active position="fixed" />);
    expect(value()).toBe("152px");
  });

  it("줄이 고정되지 않는 폭에서는 값을 두지 않는다", () => {
    stubHeight(76);
    render(<Bar active position="static" />);
    expect(value()).toBe("");
  });

  it("설정을 펼친 동안처럼 쓰지 않을 때와 화면을 떠날 때 값을 지운다", () => {
    stubHeight(76);
    const view = render(<Bar active position="fixed" />);
    expect(value()).toBe("76px");
    view.rerender(<Bar active={false} position="fixed" />);
    expect(value()).toBe("");
    view.rerender(<Bar active position="fixed" />);
    expect(value()).toBe("76px");
    view.unmount();
    expect(value()).toBe("");
  });
});
