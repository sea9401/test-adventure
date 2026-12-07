// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemSearchInput } from "./ItemSearchInput";

afterEach(cleanup);

describe("ItemSearchInput", () => {
  // 테두리는 바깥 상자에 있고 입력칸은 가운데 한 줄 높이뿐이어서, 테두리 바로 안쪽이나 돋보기를
  // 누르면 입력이 시작되지 않았다. 상자 전체가 입력칸으로 이어져야 한다.
  it("상자 어디를 눌러도 입력칸으로 이어진다", () => {
    const { container } = render(<ItemSearchInput value="" onChange={() => {}} label="인벤토리 검색" />);
    const input = screen.getByRole("searchbox", { name: "인벤토리 검색" });
    const box = container.firstElementChild as HTMLLabelElement;

    expect(box.tagName).toBe("LABEL");
    expect(box.control).toBe(input);
    // 바깥 상자에 여백이 있으면 그만큼이 눌러도 반응 없는 자리가 된다.
    expect(box.className).not.toMatch(/(^|\s)p[xytblr]?-/);
    expect(input.className).toMatch(/(^|\s)border(\s|$)/);
    expect(input.className).toMatch(/(^|\s)w-full(\s|$)/);
  });

  it("돋보기 그림은 누름을 가로채지 않는다", () => {
    const { container } = render(<ItemSearchInput value="" onChange={() => {}} label="인벤토리 검색" />);
    const icon = container.querySelector("svg");

    expect(icon?.getAttribute("class")).toContain("pointer-events-none");
  });

  it("지우기 버튼은 검색어를 비운다", () => {
    const onChange = vi.fn();
    render(<ItemSearchInput value="철검" onChange={onChange} label="인벤토리 검색" />);

    fireEvent.click(screen.getByRole("button", { name: "인벤토리 검색 초기화" }));

    expect(onChange).toHaveBeenCalledWith("");
  });
});
