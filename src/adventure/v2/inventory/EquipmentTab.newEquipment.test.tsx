// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EquipmentTab } from "./EquipmentTab";

// 새 장비 표시와 "새 장비만" 칩.

afterEach(cleanup);

const selection = {
  active: false,
  selectedIids: new Set<string>(),
  selectedCount: 0,
  selectedGold: 0,
  onStart: vi.fn(),
  onCancel: vi.fn(),
  onToggle: vi.fn(),
  onConfirm: vi.fn(),
};

const props: ComponentProps<typeof EquipmentTab> = {
  slot: "armor",
  instances: [
    { iid: "old-1", id: "v2_leather_armor" },
    { iid: "old-2", id: "v2_leather_armor" },
    { iid: "new-1", id: "v2_leather_armor" },
    { iid: "new-2", id: "v2_boss_lake_maul" },
  ],
  equippedIid: "old-1",
  busy: null,
  sortMode: "default",
  setSortMode: vi.fn(),
  lockFilter: "all",
  setLockFilter: vi.fn(),
  setUniqueOnly: vi.fn(),
  sellQualityPct: 40,
  setSellQualityPct: vi.fn(),
  pageSize: 20,
  frontierDepth: 99,
  onBulkSell: vi.fn(),
  onOpenCard: vi.fn(),
  onRegisterCodex: vi.fn(),
  selection,
};

function Harness({ newIids }: { newIids?: ReadonlySet<string> }) {
  const [newOnly, setNewOnly] = useState(false);
  return <EquipmentTab {...props} newIids={newIids} newOnly={newOnly} setNewOnly={setNewOnly} />;
}

describe("인벤토리 새 장비", () => {
  it("새로 얻은 장비 카드에만 표시를 붙인다", () => {
    render(<Harness newIids={new Set(["new-1", "new-2"])} />);
    expect(screen.getAllByLabelText("새로 얻은 장비")).toHaveLength(2);
    expect(screen.getByText("4개")).toBeDefined();
  });

  it("칩을 누르면 새 장비만 남고, 다시 누르면 전부 보인다", () => {
    render(<Harness newIids={new Set(["new-1", "new-2"])} />);
    const chip = screen.getByRole("button", { name: "새 장비 2" });
    expect(chip.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(chip);
    const pressed = screen.getByRole("button", { name: "새 장비만 2" });
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("2개")).toBeDefined();
    expect(screen.getAllByRole("button", { name: /정보$/ })).toHaveLength(2);
    expect(
      screen.getByText("마지막으로 갑옷 분류를 본 뒤에 얻은 장비입니다. 이 분류를 떠나면 표시가 지워집니다."),
    ).toBeDefined();

    fireEvent.click(pressed);
    expect(screen.getByText("4개")).toBeDefined();
  });

  it("새 장비가 없으면 칩도 표시도 없고, 걸러 보던 중이었어도 전부 보인다", () => {
    // Break caught: leaving and re-entering a slot with the filter still on shows an empty list with no chip to turn it off.
    const view = render(<Harness newIids={new Set(["new-1"])} />);
    fireEvent.click(screen.getByRole("button", { name: "새 장비 1" }));
    expect(screen.getByText("1개")).toBeDefined();

    view.rerender(<Harness newIids={new Set()} />);
    expect(screen.queryByRole("button", { name: /새 장비/ })).toBeNull();
    expect(screen.queryByLabelText("새로 얻은 장비")).toBeNull();
    expect(screen.getByText("4개")).toBeDefined();
  });

  it("새 장비 정보를 넘기지 않는 화면에서는 아무것도 달라지지 않는다", () => {
    render(<EquipmentTab {...props} />);
    expect(screen.queryByRole("button", { name: /새 장비/ })).toBeNull();
    expect(screen.queryByLabelText("새로 얻은 장비")).toBeNull();
  });
});
