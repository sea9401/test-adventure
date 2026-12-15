// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FISHING_SPOTS } from "@/adventure/data/v2/fishingSpots";
import {
  MULTTAE_WINDOW_MS,
  multtaeForWindow,
  type MulttaeConditionId,
} from "@/adventure/data/v2/multtae";
import { WorldRumorMapView } from "./WorldRumorMapView";

const FIRST_WINDOW = Math.floor(Date.UTC(2026, 11, 15) / MULTTAE_WINDOW_MS);

/** 지정한 물때가 도는 창의 시작 시각. after를 주면 바로 다음 창이 그 물때인 창을 찾는다. */
function windowStart(id: MulttaeConditionId, after?: MulttaeConditionId): number {
  for (let w = FIRST_WINDOW; w < FIRST_WINDOW + 5_000; w += 1) {
    if (
      multtaeForWindow(w).id === id &&
      (!after || multtaeForWindow(w + 1).id === after)
    ) {
      return w * MULTTAE_WINDOW_MS;
    }
  }
  throw new Error(`물때 창을 찾지 못함: ${id}`);
}

/** 지역 목록에서 그 낚시터 줄의 글자. */
function rowText(name: string): string {
  const row = screen
    .getAllByRole("button")
    .find((button) => within(button).queryByText(name));
  if (!row) throw new Error(`낚시터 줄을 찾지 못함: ${name}`);
  return row.textContent ?? "";
}

function spotsShowing(fishName: string): string[] {
  return Object.values(FISHING_SPOTS)
    .filter((spot) => rowText(spot.name).includes(fishName))
    .map((spot) => spot.name);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("생활 지도 물때 안내", () => {
  it("낚시터에 들어가기 전에 지금 물때와 손님, 다음 물때를 보여 준다", () => {
    vi.setSystemTime(windowStart("ebb", "rapid") + 80 * 60_000);
    render(<WorldRumorMapView />);

    const tide = within(screen.getByRole("group", { name: "지금 물때" }));
    expect(tide.getByText("썰물 물때")).toBeTruthy();
    expect(tide.getByText("물때 손님 · 유령장어")).toBeTruthy();
    expect(tide.getByText("40분 뒤 여울 물때")).toBeTruthy();
  });

  it("지금 손님이 나오는 낚시터 줄에만 손님 이름을 적는다", () => {
    vi.setSystemTime(windowStart("ebb"));
    render(<WorldRumorMapView />);

    expect(spotsShowing("유령장어")).toEqual(["갈대 습지", "검은 갯벌"]);
  });

  it("손님이 없는 물때에는 어느 줄에도 손님을 적지 않는다", () => {
    vi.setSystemTime(windowStart("still"));
    render(<WorldRumorMapView />);

    const tide = within(screen.getByRole("group", { name: "지금 물때" }));
    expect(tide.getByText("물때 손님 없음")).toBeTruthy();
    for (const spot of Object.values(FISHING_SPOTS)) {
      expect(rowText(spot.name), spot.name).not.toContain("물때 손님");
    }
  });

  it("화면을 켜 둔 채 물때가 바뀌면 손님 표시도 따라 바뀐다", () => {
    vi.setSystemTime(windowStart("ebb", "rapid") + MULTTAE_WINDOW_MS - 1_500);
    render(<WorldRumorMapView />);
    expect(spotsShowing("유령장어")).toEqual(["갈대 습지", "검은 갯벌"]);

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(spotsShowing("유령장어")).toEqual([]);
    expect(spotsShowing("폭포연어")).toEqual(["갈대 습지", "급류 계곡"]);
  });

  it("상세에서 손님마다 어느 물때에 오는지 적고 지금 오는 손님을 구분한다", () => {
    vi.setSystemTime(windowStart("ebb"));
    render(<WorldRumorMapView />);
    fireEvent.click(screen.getByText("검은 갯벌"));

    const guests = within(screen.getByRole("list", { name: "물때 손님" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(guests).toEqual([
      "달그림자 장어 · 별빛 물때",
      "유령장어 · 썰물 물때 · 지금",
      "폭풍 날치 · 폭풍 물때",
    ]);
  });

  it("벌목지와 채광지를 볼 때는 물때를 보여 주지 않는다", () => {
    vi.setSystemTime(windowStart("ebb"));
    render(<WorldRumorMapView />);

    for (const label of ["벌목지", "채광지"]) {
      fireEvent.click(screen.getByText(label));
      expect(screen.queryByRole("group", { name: "지금 물때" }), label).toBeNull();
    }
  });
});
