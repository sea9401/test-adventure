// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdventurerFarmPanel } from "./AdventurerFarmPanel";
import { RewardToastProvider } from "./RewardToastProvider";

const { farmNotice, clearNotice } = vi.hoisted(() => ({
  farmNotice: { current: null as unknown },
  clearNotice: vi.fn(),
}));

vi.mock("./useFarm", async () => {
  const farmModule = await import("./farm");
  const noopAsync = async () => {};
  return {
    useFarm: () => ({
      loading: false,
      busyPlotId: null,
      busyPlotAction: null,
      busyDeliveryId: null,
      busySpecialDeliveryId: null,
      busyWeeklyDeliveryId: null,
      busyShopItemId: null,
      busyEndgameShopItemId: null,
      busyPlotUpgrade: false,
      busyRanchFeedSlotId: null,
      busyRanchCollect: false,
      busyRanchUpgradeSlotId: null,
      busyRanchRebuildSlotId: null,
      fertilizerBalance: 2,
      notice: farmNotice.current,
      now: 0,
      farm: farmModule.emptyFarmState(0),
      learnedSkillIds: [],
      crops: farmModule.FARM_CROP_LIST,
      deliveries: [],
      specialDeliveries: [],
      weeklyDeliveries: [],
      shopItems: [],
      endgameShop: { unlocked: false, plots: 2, requiredPlots: 8, pens: 0, requiredPens: 4, items: [], ownedTitleIds: [] },
      lastEndgameShopResult: null,
      clearNotice,
      refresh: noopAsync,
      plant: noopAsync,
      harvest: noopAsync,
      fertilize: noopAsync,
      uproot: noopAsync,
      plantAll: noopAsync,
      harvestAll: noopAsync,
      fertilizeAll: noopAsync,
      deliver: noopAsync,
      deliverSpecial: noopAsync,
      deliverWeekly: noopAsync,
      buyShopItem: noopAsync,
      buyEndgameShopItem: noopAsync,
      buyPlotUpgrade: noopAsync,
      feedRanchSlot: noopAsync,
      collectRanch: noopAsync,
      buyRanchSlot: noopAsync,
      rebuildRanchSlot: noopAsync,
    }),
  };
});

afterEach(() => {
  cleanup();
  farmNotice.current = null;
  clearNotice.mockClear();
});

function renderFarm() {
  return render(
    <RewardToastProvider>
      <AdventurerFarmPanel onBack={vi.fn()} onOpenKitchen={vi.fn()} onOpenLifeWorkshop={vi.fn()} />
    </RewardToastProvider>,
  );
}

describe("농장 알림 위치 (#919)", () => {
  it("농장 알림을 다른 화면과 같은 공용 알림 자리에 띄우고 화면 아래 고정 알림은 만들지 않는다", () => {
    farmNotice.current = { kind: "error", id: 7, text: "씨앗이 부족합니다." };
    const view = renderFarm();

    const message = screen.getByText("씨앗이 부족합니다.");
    expect(message.closest(".ui-reward-toast")).toBeTruthy();
    expect(screen.getByText("실패")).toBeTruthy();
    expect(view.container.querySelector('[role="status"][class*="bottom-"]')).toBeNull();
    expect(clearNotice).toHaveBeenCalledTimes(1);
  });

  it("같은 알림은 다시 그려져도 한 번만 띄운다", () => {
    farmNotice.current = { kind: "error", id: 8, text: "씨앗이 부족합니다." };
    const view = renderFarm();
    view.rerender(
      <RewardToastProvider>
        <AdventurerFarmPanel onBack={vi.fn()} onOpenKitchen={vi.fn()} onOpenLifeWorkshop={vi.fn()} />
      </RewardToastProvider>,
    );
    expect(screen.getAllByText("씨앗이 부족합니다.")).toHaveLength(1);
  });
});
