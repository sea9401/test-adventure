// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Tooltip } from "./Tooltip";

afterEach(() => {
  cleanup();
});

function renderTip() {
  render(
    <Tooltip content="설명 글">
      <span>칸</span>
    </Tooltip>,
  );
  const trigger = screen.getByRole("button", { name: "칸" });
  return { trigger, wrap: trigger.parentElement! };
}

describe("Tooltip", () => {
  it("마우스를 올리면 열리고 벗어나면 닫힌다", () => {
    const { wrap } = renderTip();
    fireEvent.pointerEnter(wrap, { pointerType: "mouse" });
    expect(screen.getByRole("tooltip").textContent).toBe("설명 글");
    fireEvent.pointerLeave(wrap, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("손가락으로 누르면 열린 채로 남고, 다시 누르면 닫힌다", () => {
    // Break caught: 터치는 누르는 순간 마우스 진입 이벤트가 먼저 와서 열렸다가, 이어지는 클릭이 바로 닫는다.
    const { trigger, wrap } = renderTip();
    fireEvent.pointerEnter(wrap, { pointerType: "touch" });
    fireEvent.mouseEnter(wrap);
    fireEvent.click(trigger);
    expect(screen.getByRole("tooltip").textContent).toBe("설명 글");

    fireEvent.click(trigger);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("손가락을 뗀 뒤 따라오는 마우스 이탈 이벤트로는 닫히지 않는다", () => {
    const { trigger, wrap } = renderTip();
    fireEvent.click(trigger);
    fireEvent.pointerLeave(wrap, { pointerType: "touch" });
    fireEvent.mouseLeave(wrap);
    expect(screen.getByRole("tooltip")).toBeDefined();
  });
});
