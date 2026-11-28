// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { V2EquipSlot } from "@/adventure/data/v2/v2Equipment";
import { SEEN_EQUIPMENT_STORAGE_KEY } from "./newEquipment";
import { useNewEquipment } from "./useNewEquipment";

type Owned = Record<V2EquipSlot, { iid: string }[]>;
const list = (...iids: string[]) => iids.map((iid) => ({ iid }));
const owned = (over: Partial<Owned> = {}): Owned => ({
  weapon: [], armor: [], gloves: [], boots: [], ring: [], necklace: [], ...over,
});

type Props = { owned: Owned; equipped?: Partial<Record<V2EquipSlot, string>>; slot: V2EquipSlot | null; loaded?: boolean };
const NO_EQUIPPED = {};
function mount(initialProps: Props, strict = false) {
  return renderHook(
    (props: Props) => useNewEquipment(props.owned, props.equipped ?? NO_EQUIPPED, props.slot, props.loaded ?? true),
    { initialProps, wrapper: strict ? StrictMode : undefined },
  );
}
const stored = () => JSON.parse(localStorage.getItem(SEEN_EQUIPMENT_STORAGE_KEY) ?? "null");
const flush = () => act(() => { vi.runAllTimers(); });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("새 장비 기준 기록", () => {
  it("처음 불러오면 지금 가진 장비를 본 것으로 적고 새 장비는 없다", () => {
    const first = owned({ weapon: list("w1", "w2") });
    const view = mount({ owned: first, slot: "weapon" });
    expect(view.result.current.weapon.size).toBe(0);
    expect(stored().weapon).toEqual(["w1", "w2"]);
    expect(stored().armor).toEqual([]);
  });

  it("불러오기 전에는 기준을 잡지 않는다", () => {
    // Break caught: a failed load (empty list) becomes the baseline and every item looks new afterwards.
    const view = mount({ owned: owned(), slot: "weapon", loaded: false });
    expect(stored()).toBeNull();
    view.unmount();
    flush();
    expect(stored()).toBeNull();
  });

  it("그 뒤에 얻은 장비는 다른 분류에서도 새 장비로 잡히고, 장착 중인 것은 뺀다", () => {
    localStorage.setItem(SEEN_EQUIPMENT_STORAGE_KEY, JSON.stringify({ weapon: ["w1"], armor: [], gloves: [], boots: [], ring: [], necklace: [] }));
    const view = mount({
      owned: owned({ weapon: list("w1", "w2", "w3"), armor: list("a1") }),
      equipped: { weapon: "w3" },
      slot: "weapon",
    });
    expect([...view.result.current.weapon]).toEqual(["w2"]);
    expect([...view.result.current.armor]).toEqual(["a1"]);
  });

  it("보고 있는 동안에는 표시를 두고, 분류를 떠나면 그 분류만 본 것으로 적는다", () => {
    localStorage.setItem(SEEN_EQUIPMENT_STORAGE_KEY, JSON.stringify({ weapon: ["w1"], armor: [], gloves: [], boots: [], ring: [], necklace: [] }));
    const now = owned({ weapon: list("w1", "w2"), armor: list("a1") });
    const view = mount({ owned: now, slot: "weapon" });
    flush();
    expect([...view.result.current.weapon]).toEqual(["w2"]);

    view.rerender({ owned: now, slot: "armor" });
    flush();
    expect(view.result.current.weapon.size).toBe(0);
    expect([...view.result.current.armor]).toEqual(["a1"]);
    expect(stored().weapon).toEqual(["w1", "w2"]);
    expect(stored().armor).toEqual([]);
  });

  it("인벤토리를 나가면 보고 있던 분류를 본 것으로 적는다", () => {
    localStorage.setItem(SEEN_EQUIPMENT_STORAGE_KEY, JSON.stringify({ weapon: ["w1"], armor: [], gloves: [], boots: [], ring: [], necklace: [] }));
    const view = mount({ owned: owned({ weapon: list("w1", "w2") }), slot: "weapon" });
    view.unmount();
    flush();
    expect(stored().weapon).toEqual(["w1", "w2"]);
  });

  it("개발 모드에서 효과가 한 번 꺼졌다 켜져도 떠난 것으로 적지 않는다", () => {
    localStorage.setItem(SEEN_EQUIPMENT_STORAGE_KEY, JSON.stringify({ weapon: ["w1"], armor: [], gloves: [], boots: [], ring: [], necklace: [] }));
    const view = mount({ owned: owned({ weapon: list("w1", "w2") }), slot: "weapon" }, true);
    flush();
    expect([...view.result.current.weapon]).toEqual(["w2"]);
    expect(stored().weapon).toEqual(["w1"]);
  });
});
