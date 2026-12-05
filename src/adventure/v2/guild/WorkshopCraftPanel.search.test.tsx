// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GUILD_WORKSHOP_RECIPES,
  guildWorkshopRecipeView,
} from "@/adventure/data/v2/guildWorkshop";
import {
  WorkshopCraftPanel,
  matchesWorkshopRecipeSearch,
} from "./WorkshopCraftPanel";
import type { WorkshopState } from "./guildWorkshopPanelModel";

// 건의 #914: 세트를 맞추려면 티어 탭을 옮겨 다니며 같은 세트 장비를 찾아야 했다.
const oathblade = guildWorkshopRecipeView(
  GUILD_WORKSHOP_RECIPES.crafted_oathblade,
  {},
);
const stormlance = guildWorkshopRecipeView(
  GUILD_WORKSHOP_RECIPES.crafted_stormlance,
  {},
);

function workshopState(): WorkshopState {
  return {
    hasGuildSmithy: true,
    favoriteRecipeIds: [],
    spendableGold: Number.MAX_SAFE_INTEGER,
    resources: {},
    materials: {},
    artisan: {
      blacksmith: {
        name: "대장장이",
        xp: 0,
        crafts: 0,
        level: 1,
        xpIntoLevel: 0,
        xpForNext: 100,
      },
    },
    workshopStats: { totalCrafts: 0, qualityCrafts: 0, craftedByRecipe: {} },
    guildBonus: {
      totalCrafts: 0,
      qualityChanceBonusPct: 0,
      tier: 0,
      nextTotalCrafts: null,
    },
    recipes: [oathblade, stormlance],
  };
}

function renderPanel() {
  return render(
    <WorkshopCraftPanel
      state={workshopState()}
      weekly={null}
      recommendedRecipeId={null}
      registeredEquipmentIds={new Set()}
      equipmentCodexStatus="ready"
      loading={false}
      onMessage={vi.fn()}
      onServerSync={vi.fn()}
      onAfterCraft={vi.fn()}
      onFavoriteRecipeIdsChange={vi.fn()}
    />,
  );
}

afterEach(cleanup);

describe("matchesWorkshopRecipeSearch", () => {
  it("검색어가 비어 있으면 모든 제작식을 통과시킨다", () => {
    expect(matchesWorkshopRecipeSearch(oathblade, "")).toBe(true);
    expect(matchesWorkshopRecipeSearch(oathblade, "   ")).toBe(true);
  });

  it("장비 이름의 일부로 찾는다", () => {
    expect(matchesWorkshopRecipeSearch(oathblade, "장검")).toBe(true);
    expect(matchesWorkshopRecipeSearch(stormlance, " 폭풍 ")).toBe(true);
    expect(matchesWorkshopRecipeSearch(oathblade, "폭풍창")).toBe(false);
  });

  it("장비가 속한 세트 이름으로 찾는다", () => {
    expect(matchesWorkshopRecipeSearch(oathblade, "수호각인")).toBe(true);
    expect(matchesWorkshopRecipeSearch(stormlance, "질풍각인")).toBe(true);
    expect(matchesWorkshopRecipeSearch(oathblade, "질풍각인")).toBe(false);
  });
});

describe("제작소 제작 목록 검색", () => {
  it("처음에는 고른 티어의 제작식만 보인다", () => {
    renderPanel();
    expect(screen.getAllByText(oathblade.itemName).length).toBeGreaterThan(0);
    expect(screen.queryByText(stormlance.itemName)).toBeNull();
  });

  it("검색하면 티어와 상관없이 이름이 맞는 제작식을 찾는다", () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("제작 장비 검색"), {
      target: { value: "폭풍창" },
    });
    expect(screen.getAllByText(stormlance.itemName).length).toBeGreaterThan(0);
    expect(screen.queryByText(oathblade.itemName)).toBeNull();
  });

  it("세트 이름으로 검색하면 그 세트의 제작식이 보인다", () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("제작 장비 검색"), {
      target: { value: "질풍각인" },
    });
    expect(screen.getAllByText(stormlance.itemName).length).toBeGreaterThan(0);
    expect(screen.queryByText(oathblade.itemName)).toBeNull();
  });

  it("맞는 제작식이 없으면 안내 문구를 보여 준다", () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("제작 장비 검색"), {
      target: { value: "없는장비이름" },
    });
    expect(screen.getByText("조건에 맞는 제작 세트 의뢰가 없습니다.")).toBeTruthy();
  });
});
