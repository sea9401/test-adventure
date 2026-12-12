// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tooltip } from "./Tooltip";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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

type Box = { left: number; top: number; width: number; height: number };
const rect = ({ left, top, width, height }: Box) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

// jsdom은 배치를 계산하지 않으므로 트리거 감싸개와 설명창의 크기만 정해 준다.
function layout(trigger: Box, tip = { width: 176, height: 80 }) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.getAttribute("role") === "tooltip") return rect({ left: 0, top: 0, ...tip });
    if (this.dataset.tooltipAnchor !== undefined) return rect(trigger);
    return rect({ left: 0, top: 0, width: 0, height: 0 });
  });
}

function openTip(props: { align?: "start" | "center" | "end"; placement?: "top" | "bottom" } = {}) {
  render(
    <div data-testid="clip" style={{ overflow: "hidden" }}>
      <Tooltip content="설명 글" {...props}>
        <span>칸</span>
      </Tooltip>
    </div>,
  );
  const trigger = screen.getByRole("button", { name: "칸" });
  fireEvent.pointerEnter(trigger.parentElement!, { pointerType: "mouse" });
  return screen.getByRole("tooltip");
}

describe("Tooltip 위치 (트로피 전시대 설명 잘림)", () => {
  it("넘치는 부분을 숨기는 상자 안에서도 설명창을 body 바로 아래에 화면 기준으로 띄운다", () => {
    layout({ left: 200, top: 100, width: 40, height: 40 });
    const tip = openTip({ placement: "bottom", align: "end" });
    expect(screen.getByTestId("clip").contains(tip)).toBe(false);
    expect(tip.parentElement).toBe(document.body);
    expect(tip.style.position).toBe("fixed");
  });

  it("아래쪽 설명창은 트리거 바로 아래에, 끝 정렬이면 오른쪽 끝을 맞춘다", () => {
    layout({ left: 600, top: 100, width: 40, height: 40 });
    const tip = openTip({ placement: "bottom", align: "end" });
    expect(tip.style.top).toBe("146px");
    expect(tip.style.left).toBe(`${640 - 176}px`);
  });

  it("화면 아래 공간이 모자라면 트리거 위로 뒤집는다", () => {
    layout({ left: 600, top: window.innerHeight - 50, width: 40, height: 40 });
    const tip = openTip({ placement: "bottom" });
    expect(tip.style.top).toBe(`${window.innerHeight - 50 - 6 - 80}px`);
  });

  it("화면 왼쪽 끝을 넘으면 안쪽으로 밀어 넣는다", () => {
    layout({ left: 20, top: 100, width: 40, height: 40 });
    const tip = openTip({ placement: "bottom", align: "end" });
    expect(tip.style.left).toBe("8px");
  });
});
