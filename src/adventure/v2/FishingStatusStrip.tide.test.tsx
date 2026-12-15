// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FISHING_SPOTS, type FishingSpotId } from "@/adventure/data/v2/fishingSpots";
import {
  MULTTAE_WINDOW_MS,
  multtaeForWindow,
  type MulttaeConditionId,
} from "@/adventure/data/v2/multtae";
import { FishingStatusStrip } from "./FishingViewParts";

const FIRST_WINDOW = Math.floor(Date.UTC(2026, 11, 15) / MULTTAE_WINDOW_MS);

function windowStart(id: MulttaeConditionId): number {
  for (let w = FIRST_WINDOW; w < FIRST_WINDOW + 5_000; w += 1) {
    if (multtaeForWindow(w).id === id) return w * MULTTAE_WINDOW_MS;
  }
  throw new Error(`물때 창을 찾지 못함: ${id}`);
}

function renderAt(spotId: FishingSpotId | null) {
  render(
    <FishingStatusStrip
      dailyCoinPct={0}
      dailyCoinRemaining={null}
      sessionCount={0}
      sessionBest={0}
      streak={0}
      fishingSpot={spotId ? FISHING_SPOTS[spotId] : undefined}
    />,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(windowStart("ebb")); // 썰물 — 유령장어는 갈대 습지와 검은 갯벌에서만 나온다
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("낚시 화면 물때 손님", () => {
  it("이 낚시터에 나오는 손님을 적는다", () => {
    renderAt("reed_wetlands");
    expect(screen.getByText("특별한 손님 · 유령장어")).toBeTruthy();
  });

  it("이 낚시터에 나오지 않는 손님은 적지 않고 물때 효과를 보여 준다", () => {
    renderAt("village_pier");
    expect(screen.queryByText(/유령장어/)).toBeNull();
    const effect = multtaeForWindow(windowStart("ebb") / MULTTAE_WINDOW_MS).effect.label;
    expect(screen.getByText(effect)).toBeTruthy();
  });
});
