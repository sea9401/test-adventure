// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AdventurerFarmPanel,
  farmSectionFromHash,
} from "./AdventurerFarmPanel";
import {
  RareDeliveryBoard,
  WeeklyDeliveryBoard,
  prioritizeDeliverable,
} from "./FarmDeliveryBoards";
import { FarmBatchActionPanel, FarmPlotCard } from "./FarmPlotPanels";
import { FarmExchangeShopPanel } from "./FarmShopPanels";
import {
  FARM_CROPS,
  FARM_CROP_REQUIRED_SKILL_ID,
  emptyFarmState,
  getFarmShopItems,
  getFarmSpecialDeliveryRequests,
  getFarmWeeklyDeliveryRequests,
} from "./farm";

/** 개별 테스트가 useFarm 반환값 일부를 바꿔 끼울 때 쓴다. */
const farmMockOverrides = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

describe("주간 납품 선택 보드", () => {
  it.each([0, 2])("황금 밀 %i개 보유 시 적용 여부와 예상 보상을 표시한다", (rareCount) => {
    render(<WeeklyDeliveryBoard
      deliveries={getFarmWeeklyDeliveryRequests().slice(0, 1)}
      inventory={{ wheat: 376, golden_wheat: rareCount }}
      claimedIds={[]} busyDeliveryId={null} onDeliver={vi.fn()}
    />);
    expect(screen.getByText(`황금 밀 ${rareCount}개 보유`, { exact: false })).toBeTruthy();
    expect(screen.getByText(rareCount > 0 ? /1개 자동 사용 · 증표 기본 6개 \+ 보너스 5개 = 총 11개/ : /미보유로 보너스 미적용/)).toBeTruthy();
    expect(screen.getByText(`농장 증표 ${rareCount > 0 ? 11 : 6}개 · 밀 씨앗 6개`)).toBeTruthy();
  });

  it("왕실 카카오 보너스는 카카오 기본 보상에 포함된 총액으로 안내한다", () => {
    render(<WeeklyDeliveryBoard
      deliveries={getFarmWeeklyDeliveryRequests().filter(delivery => delivery.id === "weekly-cacao")}
      inventory={{ cacao: 4, royal_cacao: 2 }}
      claimedIds={[]} busyDeliveryId={null} onDeliver={vi.fn()}
    />);
    expect(screen.getByText("농장 증표 21개 · 카카오 묘목 1개")).toBeTruthy();
    expect(screen.getByText(/기본 7개 \+ 보너스 14개 = 총 21개/)).toBeTruthy();
  });

  it("완료된 주문은 현재 희귀 작물로 과거 보너스 지급 여부를 추정하지 않는다", () => {
    render(<WeeklyDeliveryBoard
      deliveries={getFarmWeeklyDeliveryRequests().slice(0, 1)}
      inventory={{ wheat: 376, golden_wheat: 2 }}
      claimedIds={["weekly-bakery-crate"]} busyDeliveryId={null} onDeliver={vi.fn()}
    />);
    expect(screen.queryByText(/자동 사용/)).toBeNull();
    expect(screen.queryByText(/미보유로 보너스 미적용/)).toBeNull();
    expect(screen.getByText("기본 보상")).toBeTruthy();
  });

  it("3건 완료 시 다른 주문은 재료가 있어도 납품할 수 없다", () => {
    const onDeliver = vi.fn();
    render(<WeeklyDeliveryBoard
      deliveries={getFarmWeeklyDeliveryRequests()} inventory={{ wheat: 100, herb: 100, corn: 100 }}
      claimedIds={["weekly-tomato", "weekly-strawberry", "weekly-cacao"]}
      busyDeliveryId={null} onDeliver={onDeliver}
    />);
    expect(screen.getByText("3 / 3 완료")).toBeTruthy();
    const buttons = screen.getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.every(button => button.disabled)).toBe(true);
    fireEvent.click(buttons[0]);
    expect(onDeliver).not.toHaveBeenCalled();
  });

  it("미리 고르지 않고 준비된 작물을 납품하며 같은 작물을 중복 선택하지 않는다", () => {
    const onDeliver = vi.fn();
    render(<WeeklyDeliveryBoard
      deliveries={getFarmWeeklyDeliveryRequests()} inventory={{ wheat: 100, herb: 100 }}
      claimedIds={["weekly-bakery-crate"]} busyDeliveryId={null} onDeliver={onDeliver}
    />);
    expect(screen.getByText("1 / 3 완료")).toBeTruthy();
    expect((screen.getByRole("button", { name: "이번 주 완료" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "주간 납품" }));
    expect(onDeliver).toHaveBeenCalledWith("weekly-clinic-bundle");
  });
});

describe("희귀 수확 납품 보드", () => {
  const goldenWheat = getFarmSpecialDeliveryRequests().filter(
    (delivery) => delivery.id === "rare-golden-wheat",
  );

  it("여러 개를 보유하면 한 번에 모두 납품할 수 있다", () => {
    const onDeliver = vi.fn();
    render(<RareDeliveryBoard
      deliveries={goldenWheat} inventory={{ golden_wheat: 7 }}
      busyDeliveryId={null} onDeliver={onDeliver}
    />);
    fireEvent.click(screen.getByRole("button", { name: "모두 납품 (7개)" }));
    expect(onDeliver).toHaveBeenCalledWith("rare-golden-wheat", 7);
    fireEvent.click(screen.getByRole("button", { name: "희귀 납품" }));
    expect(onDeliver).toHaveBeenLastCalledWith("rare-golden-wheat", 1);
  });

  it("1개만 있으면 모두 납품 버튼을 따로 보이지 않는다", () => {
    render(<RareDeliveryBoard
      deliveries={goldenWheat} inventory={{ golden_wheat: 1 }}
      busyDeliveryId={null} onDeliver={vi.fn()}
    />);
    expect(screen.queryByRole("button", { name: /모두 납품/ })).toBeNull();
  });

  it("납품 중에는 같은 보드의 다른 주문도 누를 수 없다", () => {
    render(<RareDeliveryBoard
      deliveries={getFarmSpecialDeliveryRequests().slice(0, 2)}
      inventory={{ golden_wheat: 3, silverleaf: 3 }}
      busyDeliveryId="rare-golden-wheat" onDeliver={vi.fn()}
    />);
    const buttons = screen.getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.every((button) => button.disabled)).toBe(true);
  });
});

vi.mock("./useFarm", async () => {
  const farmModule = await import("./farm");
  const noop = () => {};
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
      notice: null,
      now: 0,
      farm: {
        ...farmModule.emptyFarmState(0),
        seeds: { wheat: 1_234 },
        inventory: { wheat: 5_678 },
      },
      learnedSkillIds: [],
      crops: farmModule.FARM_CROP_LIST,
      deliveries: [],
      specialDeliveries: [],
      weeklyDeliveries: [],
      shopItems: [],
      endgameShop: {
        unlocked: false,
        plots: 2,
        requiredPlots: 8,
        pens: 0,
        requiredPens: 4,
        items: [],
        ownedTitleIds: [],
      },
      lastEndgameShopResult: null,
      clearNotice: noop,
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
      ...farmMockOverrides.current,
    }),
  };
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  farmMockOverrides.current = {};
});

describe("모험가 농장 모바일 섹션", () => {
  it("목장 푸시 해시만 목장 섹션으로 해석한다", () => {
    expect(farmSectionFromHash("#ranch")).toBe("ranch");
    expect(farmSectionFromHash("")).toBeNull();
    expect(farmSectionFromHash("#unknown")).toBeNull();
  });

  it("농장 정보를 홈으로 분리하고 작업 탭 바로가기를 제공한다", () => {
    const html = renderToStaticMarkup(
      <AdventurerFarmPanel
        onBack={vi.fn()}
        onOpenKitchen={vi.fn()}
        onOpenLifeWorkshop={vi.fn()}
      />,
    );

    expect(html).toContain("농장 홈");
    expect(html).toContain(">재배<");
    expect(html).toContain(">목장<");
    expect(html).toContain(">납품<");
    expect(html).toContain(">상점<");
    expect(html).toContain('aria-label="농장 바로가기"');
    expect(html).toContain("sm:grid-cols-4");
    expect(html).toContain("농사 레벨");
    expect(html).toContain("농장 성장");
    expect(html).toContain("sticky top-16");
    expect(html).toContain("xl:grid-cols-4");
  });

  it("농장 화면과 통합 교환소에 기존 상점과 농장주의 교환소를 함께 표시한다", () => {
    const farmHtml = renderToStaticMarkup(
      <AdventurerFarmPanel
        onBack={vi.fn()}
        onOpenKitchen={vi.fn()}
        onOpenLifeWorkshop={vi.fn()}
      />,
    );
    const exchangeHtml = renderToStaticMarkup(<FarmExchangeShopPanel />);

    for (const html of [farmHtml, exchangeHtml]) {
      expect(html).toContain("농장 증표 상점");
      expect(html).toContain("농장주의 교환소");
    }
  });
});

describe("농장 상점 탭 표시(건의 #931)", () => {
  it("증표로 살 수 있는 상품이 있어도 상점 탭과 바로가기에 개수를 띄우지 않는다", () => {
    const base = emptyFarmState(0);
    // 건의자 상태: 쓸 수 있는 증표 39개, 농장 기술은 씨앗 선별 하나.
    farmMockOverrides.current = {
      farm: { ...base, stats: { ...base.stats, reputation: 39 } },
      learnedSkillIds: [FARM_CROP_REQUIRED_SKILL_ID],
      shopItems: getFarmShopItems(),
    };
    render(
      <AdventurerFarmPanel
        onBack={vi.fn()}
        onOpenKitchen={vi.fn()}
        onOpenLifeWorkshop={vi.fn()}
      />,
    );

    expect(screen.getByRole("tab", { name: /상점/ }).textContent).toBe("상점");
    const shortcut = screen.getByRole("button", { name: /^상점/ });
    expect(shortcut.textContent).toBe("상점상품 확인");
  });
});

describe("재배 작물 보유량", () => {
  it("씨앗 선택 카드에 씨앗과 일반 수확 작물 수를 함께 표시한다", () => {
    const html = renderToStaticMarkup(
      <AdventurerFarmPanel
        onBack={vi.fn()}
        onOpenKitchen={vi.fn()}
        onOpenLifeWorkshop={vi.fn()}
      />,
    );

    expect(html).toContain("씨앗 1,234개");
    expect(html).toContain("작물 5,678개");
    expect(html).toContain("씨앗 0개");
    expect(html).toContain("작물 0개");
  });

  it("씨앗 선택 카드에 재배 시간·수확량·실제 농사 XP를 표시한다", () => {
    const html = renderToStaticMarkup(
      <AdventurerFarmPanel
        onBack={vi.fn()}
        onOpenKitchen={vi.fn()}
        onOpenLifeWorkshop={vi.fn()}
      />,
    );

    expect(html).toContain("2시간 · 3-5개 · 농사 XP 30");
    expect(html).toContain("16시간 · 3-5개 · 농사 XP 156");
  });
});

describe("재배 카드 작업 위치", () => {
  const commonProps = {
    now: 1_000,
    selectedCrop: FARM_CROPS.wheat,
    selectedCropLocked: false,
    selectedSeedCount: 3,
    busy: false,
    fertilizerBalance: 2,
    onPlant: vi.fn(),
    onHarvest: vi.fn(),
    onFertilize: vi.fn(),
    onUproot: vi.fn(),
  };

  it("빈 밭과 재배 중인 밭 모두 같은 높이의 두 줄 작업 영역을 유지한다", () => {
    const emptyHtml = renderToStaticMarkup(
      <FarmPlotCard
        {...commonProps}
        plot={{
          id: "plot-1",
          cropId: null,
          plantedAt: null,
          readyAt: null,
        }}
        crop={null}
      />,
    );
    const growingHtml = renderToStaticMarkup(
      <FarmPlotCard
        {...commonProps}
        plot={{
          id: "plot-1",
          cropId: "wheat",
          plantedAt: 0,
          readyAt: 2_000,
        }}
        crop={FARM_CROPS.wheat}
      />,
    );

    for (const html of [emptyHtml, growingHtml]) {
      expect(html).toContain('aria-label="밭 1 작업"');
      expect(html).toContain("min-h-[4.75rem]");
      expect(html).toContain("grid-rows-[2.25rem_2rem]");
    }
    expect(emptyHtml).toContain('aria-hidden="true"');
    expect(emptyHtml).toContain(">밀 심기<");
    expect(growingHtml).toContain(">재배 중<");
    expect(growingHtml).toContain("유기질 거름 사용");
    expect(growingHtml).toContain("작물 파내기");
    expect(growingHtml).toContain("씨앗·수확물·비료는 반환되지 않습니다");
  });
});

describe("농장 일괄 작업", () => {
  const commonProps = {
    cropName: "밀",
    harvestCount: 2,
    plantCount: 3,
    fertilizerCount: 1,
    uprootCropNames: ["밀", "허브"],
    busyAction: null,
    onHarvestAll: vi.fn(),
    onPlantAll: vi.fn(),
    onFertilizeAll: vi.fn(),
    onUprootAll: vi.fn(),
  } as const;

  it("세 일괄 작업과 현재 대상 칸 수를 표시한다", () => {
    const html = renderToStaticMarkup(
      <FarmBatchActionPanel {...commonProps} />,
    );

    expect(html).toContain('aria-label="농장 일괄 작업"');
    expect(html).toContain("모두 수확 · 2칸");
    expect(html).toContain("밀 모두 심기 · 3칸");
    expect(html).toContain("모두 비료 뿌리기 · 1칸");
    expect(html).toContain("sm:grid-cols-3");
  });

  it("대상이 없거나 다른 일괄 작업 중이면 버튼을 비활성화한다", () => {
    const noTargetHtml = renderToStaticMarkup(
      <FarmBatchActionPanel
        {...commonProps}
        harvestCount={0}
        plantCount={0}
        fertilizerCount={0}
        uprootCropNames={[]}
      />,
    );
    const busyHtml = renderToStaticMarkup(
      <FarmBatchActionPanel {...commonProps} busyAction="harvest" />,
    );

    expect(noTargetHtml.match(/disabled=""/g)).toHaveLength(4);
    expect(busyHtml.match(/disabled=""/g)).toHaveLength(4);
    expect(busyHtml).toContain("모두 수확 중...");
  });

  it("편의가 열리면 수확하고 다시 심기 버튼을 더한다", () => {
    const locked = renderToStaticMarkup(<FarmBatchActionPanel {...commonProps} />);
    expect(locked).not.toContain("수확하고 다시 심기");

    const unlocked = renderToStaticMarkup(
      <FarmBatchActionPanel {...commonProps} onHarvestAndReplant={vi.fn()} />,
    );
    expect(unlocked).toContain("수확하고 다시 심기 · 2칸");
    expect(unlocked).toContain("sm:grid-cols-2");

    const busy = renderToStaticMarkup(
      <FarmBatchActionPanel {...commonProps} busyAction="replant" onHarvestAndReplant={vi.fn()} />,
    );
    expect(busy).toContain("수확하고 다시 심는 중...");
    expect(busy.match(/disabled=""/g)).toHaveLength(5);
  });

  it("자라는 중인 칸 수로 모두 파내기 버튼을 따로 둔다(건의 #924)", () => {
    const html = renderToStaticMarkup(<FarmBatchActionPanel {...commonProps} />);
    expect(html).toContain("모두 파내기 · 2칸");

    const busy = renderToStaticMarkup(
      <FarmBatchActionPanel {...commonProps} busyAction="uproot" />,
    );
    expect(busy).toContain("모두 파내는 중...");
    expect(busy.match(/disabled=""/g)).toHaveLength(4);
  });
});

describe("농장 납품 정렬", () => {
  it("납품 가능한 품목을 위로 올리고 각 그룹의 기존 순서는 유지한다", () => {
    const items = [
      { id: "unavailable-a", deliverable: false },
      { id: "available-a", deliverable: true },
      { id: "unavailable-b", deliverable: false },
      { id: "available-b", deliverable: true },
    ];

    expect(
      prioritizeDeliverable(items, (item) => item.deliverable).map(
        (item) => item.id,
      ),
    ).toEqual([
      "available-a",
      "available-b",
      "unavailable-a",
      "unavailable-b",
    ]);
    expect(items.map((item) => item.id)).toEqual([
      "unavailable-a",
      "available-a",
      "unavailable-b",
      "available-b",
    ]);
  });
});

describe("목장 푸시 딥링크", () => {
  it("#ranch로 들어오면 목장 탭을 선택한다", async () => {
    window.history.replaceState(null, "", "/town/farm#ranch");
    render(
      <AdventurerFarmPanel
        onBack={vi.fn()}
        onOpenKitchen={vi.fn()}
        onOpenLifeWorkshop={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("tab", { name: "목장" }).getAttribute("aria-selected"),
      ).toBe("true");
    });
  });
});

describe("농장 상단 주방 바로가기", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("새로고침 왼쪽에 주방 버튼을 두고 누르면 주방으로 이동한다", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const onOpenKitchen = vi.fn();
    render(
      <AdventurerFarmPanel
        onBack={vi.fn()}
        onOpenKitchen={onOpenKitchen}
        onOpenLifeWorkshop={vi.fn()}
      />,
    );

    const kitchen = screen.getByRole("button", { name: "주방" });
    const refresh = screen.getByRole("button", { name: "새로고침" });
    expect(kitchen.parentElement).toBe(refresh.parentElement);
    expect(
      kitchen.compareDocumentPosition(refresh) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(kitchen);
    expect(onOpenKitchen).toHaveBeenCalledTimes(1);
  });
});
