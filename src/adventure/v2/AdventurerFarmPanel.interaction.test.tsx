// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FarmBatchActionPanel, FarmPlotCard } from "./FarmPlotPanels";
import { FARM_CROPS } from "./farm";

const mocks = vi.hoisted(() => ({ confirmGameAction: vi.fn(async () => true) }));
vi.mock("@/components/ui/gameDialog", () => ({
  confirmGameAction: mocks.confirmGameAction,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("농작물 파내기 확인", () => {
  it("손실 안내에 동의한 경우에만 파내기 요청을 보낸다", () => {
    const onUproot = vi.fn();
    const confirm = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    render(
      <FarmPlotCard
        plot={{
          id: "plot-1",
          cropId: "wheat",
          plantedAt: 1_000,
          readyAt: 10_000,
        }}
        now={2_000}
        crop={FARM_CROPS.wheat}
        selectedCrop={FARM_CROPS.wheat}
        selectedCropLocked={false}
        selectedSeedCount={1}
        busy={false}
        fertilizerBalance={1}
        onPlant={vi.fn()}
        onHarvest={vi.fn()}
        onFertilize={vi.fn()}
        onUproot={onUproot}
      />,
    );

    const button = screen.getByRole("button", { name: "작물 파내기" });
    fireEvent.click(button);
    expect(onUproot).not.toHaveBeenCalled();

    fireEvent.click(button);
    expect(onUproot).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("씨앗·수확물·비료는 반환되지 않습니다"),
    );
  });
});

describe("모두 파내기 확인(건의 #924)", () => {
  function renderPanel(onUprootAll: () => void) {
    render(
      <FarmBatchActionPanel
        cropName="밀"
        harvestCount={0}
        plantCount={0}
        fertilizerCount={0}
        uprootCropNames={["밀", "허브", "밀"]}
        busyAction={null}
        onHarvestAll={vi.fn()}
        onPlantAll={vi.fn()}
        onFertilizeAll={vi.fn()}
        onUprootAll={onUprootAll}
      />,
    );
    return screen.getByRole("button", { name: "모두 파내기 · 3칸" });
  }

  it("작물별 칸 수를 보여 주고 동의하지 않으면 파내지 않는다", async () => {
    mocks.confirmGameAction.mockResolvedValueOnce(false);
    const onUprootAll = vi.fn();

    fireEvent.click(renderPanel(onUprootAll));

    await waitFor(() => expect(mocks.confirmGameAction).toHaveBeenCalledTimes(1));
    expect(mocks.confirmGameAction).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("밀 2칸, 허브 1칸"),
        tone: "danger",
      }),
    );
    expect(onUprootAll).not.toHaveBeenCalled();
  });

  it("동의하면 파내기를 요청한다", async () => {
    mocks.confirmGameAction.mockResolvedValueOnce(true);
    const onUprootAll = vi.fn();

    fireEvent.click(renderPanel(onUprootAll));

    await waitFor(() => expect(onUprootAll).toHaveBeenCalledTimes(1));
  });
});
