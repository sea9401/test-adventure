// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import {
  loadRareMapEntryMode,
  normalizeRareMapEntryMode,
  RARE_MAP_ENTRY_MODE_STORAGE_KEY,
  saveRareMapEntryMode,
} from "./rareMapEntryMode";

afterEach(() => {
  localStorage.clear();
});

describe("희귀 탐사 단추 동작 설정", () => {
  it("고른 적이 없거나 저장값이 망가졌으면 바로 입장이다", () => {
    // Break caught: 설정을 건드린 적 없는 모험가가 다시 목록을 거치게 된다.
    expect(loadRareMapEntryMode()).toBe("direct");
    expect(normalizeRareMapEntryMode(null)).toBe("direct");
    expect(normalizeRareMapEntryMode("목록")).toBe("direct");
    localStorage.setItem(RARE_MAP_ENTRY_MODE_STORAGE_KEY, "{}");
    expect(loadRareMapEntryMode()).toBe("direct");
  });

  it("목록에서 고르기를 저장하면 다음에도 그대로 불러온다", () => {
    // Break caught: 화면을 다시 열 때마다 설정이 기본값으로 돌아간다.
    saveRareMapEntryMode("list");
    expect(loadRareMapEntryMode()).toBe("list");
    saveRareMapEntryMode("direct");
    expect(loadRareMapEntryMode()).toBe("direct");
  });
});
