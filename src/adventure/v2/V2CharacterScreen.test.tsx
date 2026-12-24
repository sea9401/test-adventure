// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { V2CharacterScreen } from "./V2CharacterScreen";

const HOUR_MS = 60 * 60 * 1000;

const CHARACTER = {
  name: "빛나는모험가",
  level: 42,
  exp: 120,
  expToNext: 500,
  hp: 90,
  maxHp: 100,
  maxMp: 60,
  gold: 1234,
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("./HpGrowthStagesCard", () => ({ HpGrowthStagesCard: () => null }));
vi.mock("./ProfileHistoryCard", () => ({ ProfileHistoryCard: () => null }));

let state: Record<string, unknown>;

beforeEach(() => {
  state = { ok: true, character: CHARACTER };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      Response.json(String(input).includes("/me/state") ? state : { ok: true }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("내 정보에 적용 중인 음식·준비물·길드 음식 효과를 표시한다", async () => {
  const now = Date.now();
  state = {
    ...state,
    activeFoodBuff: {
      recipeId: "fried_egg",
      recipeName: "계란 프라이",
      quality: "careful",
      effect: { combatFlat: { atk: 25 } },
      expiresAt: now + 11 * HOUR_MS,
    },
    activeBattlePreps: {
      weapon: { itemId: "v2_prep_whetstone_master", expiresAt: now + 23 * HOUR_MS },
    },
    activeGuildDiningEffect: {
      menuId: "guild_grand_feast",
      name: "길드 대연회",
      kind: "all_xp",
      bonusPct: 60,
      lifeBonusPct: 20,
      expiresAt: now + 2 * HOUR_MS,
    },
  };

  render(<V2CharacterScreen />);

  expect(await screen.findByText(/계란 프라이/)).toBeTruthy();
  expect(screen.getByText("명장의 숫돌")).toBeTruthy();
  expect(screen.getByText(/길드 대연회/)).toBeTruthy();
});

it("적용 중인 효과가 없으면 효과 줄을 그리지 않는다", async () => {
  state = {
    ...state,
    activeFoodBuff: null,
    activeBattlePreps: {},
    activeGuildDiningEffect: null,
  };

  render(<V2CharacterScreen />);

  expect((await screen.findAllByText(/빛나는모험가/)).length).toBeGreaterThan(0);
  expect(screen.queryByText("명장의 숫돌")).toBeNull();
});
