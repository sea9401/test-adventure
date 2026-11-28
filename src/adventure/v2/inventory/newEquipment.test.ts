import { describe, expect, it } from "vitest";
import {
  SEEN_MARKER_SIZE,
  newEquipmentIids,
  parseSeenEquipmentMarkers,
  seenMarkerFor,
  withMissingSeenMarkers,
} from "./newEquipment";

const list = (...iids: string[]) => iids.map((iid) => ({ iid }));
const empty = { weapon: [], armor: [], gloves: [], boots: [], ring: [], necklace: [] };

describe("인벤토리 새 장비 판정", () => {
  it("처음에는 지금 가진 장비를 전부 본 것으로 친다", () => {
    expect([...newEquipmentIids(list("a", "b"), undefined)]).toEqual([]);
  });

  it("마지막으로 본 장비 뒤에 놓인 장비만 새 장비다", () => {
    const marker = seenMarkerFor(list("a", "b", "c"));
    expect([...newEquipmentIids(list("a", "b", "c", "d", "e"), marker)]).toEqual(["d", "e"]);
    expect([...newEquipmentIids(list("a", "b", "c"), marker)]).toEqual([]);
  });

  it("마지막으로 본 장비를 팔아도 그 앞 장비를 기준으로 삼는다", () => {
    // Break caught: selling the newest seen item makes every later drop look old (or everything look new).
    const marker = seenMarkerFor(list("a", "b", "c"));
    expect([...newEquipmentIids(list("a", "b", "d"), marker)]).toEqual(["d"]);
    expect([...newEquipmentIids(list("a", "d", "e"), marker)]).toEqual(["d", "e"]);
  });

  it("비어 있던 분류에 생긴 장비는 모두 새 장비다", () => {
    expect([...newEquipmentIids(list("a", "b"), seenMarkerFor([]))]).toEqual(["a", "b"]);
  });

  it("기준에 적힌 장비가 하나도 남지 않았으면 표시하지 않는다", () => {
    expect([...newEquipmentIids(list("x", "y"), ["a", "b"])]).toEqual([]);
  });

  it("기준은 목록 끝에서 정해진 수만큼만 적는다", () => {
    const many = list(...Array.from({ length: SEEN_MARKER_SIZE + 12 }, (_, i) => `i${i}`));
    const marker = seenMarkerFor(many);
    expect(marker).toHaveLength(SEEN_MARKER_SIZE);
    expect(marker[0]).toBe("i12");
    expect([...newEquipmentIids([...many, { iid: "new" }], marker)]).toEqual(["new"]);
  });

  it("저장값이 깨졌거나 모양이 다르면 버린다", () => {
    expect(parseSeenEquipmentMarkers(null)).toEqual({});
    expect(parseSeenEquipmentMarkers("{")).toEqual({});
    expect(parseSeenEquipmentMarkers('"x"')).toEqual({});
    expect(
      parseSeenEquipmentMarkers(JSON.stringify({ weapon: ["a", 3, ""], armor: "no", bag: ["z"], ring: [] })),
    ).toEqual({ weapon: ["a"], ring: [] });
  });

  it("기준이 없는 분류만 지금 목록으로 채운다", () => {
    const markers = { weapon: ["old"] };
    const filled = withMissingSeenMarkers(markers, { ...empty, weapon: list("w1"), armor: list("a1", "a2") });
    expect(filled.weapon).toEqual(["old"]);
    expect(filled.armor).toEqual(["a1", "a2"]);
    expect(filled.ring).toEqual([]);
    expect(withMissingSeenMarkers(filled, empty)).toBe(filled);
  });
});
