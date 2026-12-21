// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CookingPanel, CookingWorkspace, cookingErrorText, cookingLevelProgressView, cookingResultMessage } from "./CookingPanel";
import { GameStateRefreshProvider } from "./GameStateRefreshContext";
import { COOKING_PUBLIC_RECIPES } from "./cooking/catalog";
import { COOKING_SECRET_RECIPES } from "@/lib/server/cooking/recipes";
import { cookingRequests } from "./cooking/delivery";
import { cookingFoodDefinition, cookingFoodId } from "./cooking/food";
import { COOKING_PANTRY_ITEMS, COOKING_PROCESSING_RECIPES } from "./cooking/kitchen";
import { cookingLevelXpThreshold, emptyCookingState } from "./cooking/state";
import { FARM_ITEMS } from "./farm";
import { FISHING_CATCH_ITEMS } from "./fishingStock";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import type { CookingResponse } from "./cooking/clientTypes";
import type { CookingEffectTag } from "./cooking/types";

const NOW = Date.parse("2026-08-22T12:00:00+09:00");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function fixture(effectTag: CookingEffectTag = "offense"): CookingResponse {
  const cooking = {
    ...emptyCookingState(NOW),
    xp: cookingLevelXpThreshold(20),
  };
  const requests = cookingRequests("cook-user", cooking);
  requests.daily[0] = {
    id: "daily:test:hearth",
    kind: "daily",
    title: "화덕 분야 식단",
    targetScore: 100,
    condition: { field: "hearth", minimumQuality: "normal" },
    rewards: { gold: 35_000, reputation: 4, cookingXp: 80, specialtyXp: 40 },
  };
  requests.daily[2] = {
    id: `daily:test:effect:${effectTag}`,
    kind: "daily",
    title: "정성 효과식",
    targetScore: 100,
    condition: { effectTag, minimumQuality: "careful" },
    rewards: { gold: 60_000, reputation: 6, cookingXp: 120, specialtyXp: 60 },
  };
  requests.weekly = {
    id: "weekly:test:hearth",
    kind: "weekly",
    title: "화덕 주간 만찬",
    targetScore: 600,
    condition: { field: "hearth", minimumQuality: "careful" },
    rewards: { gold: 350_000, reputation: 30, cookingXp: 700, specialtyXp: 350 },
  };
  const foodId = cookingFoodId({ recipeId: "tomato_salad", quality: "masterpiece", originator: true, specialtyBonusPct: 5 });
  return {
    ok: true,
    now: NOW,
    cooking,
    level: 20,
    branch: { eligible: false, current: null, rank: 0, xp: 0, nextRankXp: null, xpByBranch: {}, nextChangeAt: null, masterpieceBonusPct: 0 },
    signature: { unlocked: false, role: null, stage: 0, requiredStage: 3, products: { crop: 0, catch: 0 } },
    currentLevelXp: cookingLevelXpThreshold(20),
    nextLevelXp: cookingLevelXpThreshold(21),
    recipeTotal: COOKING_PUBLIC_RECIPES.length,
    knownRecipes: COOKING_SECRET_RECIPES.filter((entry) => cooking.discoveredRecipeIds.includes(entry.id)),
    publicDiscoveries: [],
    failedResearches: [],
    failedResearchKeys: [],
    requests,
    cookingFoods: { [foodId]: 2 },
    cookingFoodDefinitions: { [foodId]: cookingFoodDefinition(foodId)! },
    failedCookingDishes: 1,
    cookingPrepSets: 0,
    farmItems: { wheat: 10, milk: 10, tomato: 10, pork: 10, onion: 10 },
    farmItemDefinitions: FARM_ITEMS,
    farmReputation: 12,
    fishingItems: { catch_common: 2 },
    fishingItemDefinitions: FISHING_CATCH_ITEMS,
    kitchenItems: { "pantry:salt": 3, "processed:flour": 2 },
    pantryItems: [...COOKING_PANTRY_ITEMS],
    processingRecipes: [...COOKING_PROCESSING_RECIPES],
    cookingJobId: null,
    cookingJobName: null,
    cookingJobTier: 0,
    cookingJobMastery: { today: 0, dailyLimit: 8_000 },
    cookingSkillBonuses: { xpBonusPct: 0, carefulChancePct: 0, materialReductionPct: 0, masterpieceChancePct: 0, rareIngredientSaveChancePct: 0 },
  };
}

function renderSection(section: Parameters<typeof CookingWorkspace>[0]["section"]) {
  return renderToStaticMarkup(<CookingWorkspace data={fixture()} section={section} onSectionChange={vi.fn()} busy={false} mutate={vi.fn(async () => undefined)} />);
}

describe("개편 요리 연구실", () => {
  it("상단 안내와 발견 진행도를 현재 레시피 총수로 표시한다", () => {
    const data = fixture();
    data.cooking.discoveredRecipeIds = COOKING_PUBLIC_RECIPES.slice(0, 104).map((recipe) => recipe.id);
    const html = renderToStaticMarkup(
      <CookingWorkspace
        data={data}
        section="research"
        onSectionChange={vi.fn()}
        busy={false}
        mutate={vi.fn(async () => undefined)}
      />,
    );

    expect(html).toContain("500종의 레시피 조합");
    expect(html).toContain("발견 104/500");
    expect(html).not.toContain("발견 104/100");
  });

  it("요리 직업이면 오늘 얻은 직업 숙련도와 하루 한도를 상단에 표시한다", () => {
    const data = fixture();
    data.cookingJobId = "masterchef";
    data.cookingJobName = "요리 명장";
    data.cookingJobMastery = { today: 3_200, dailyLimit: 8_000 };
    const html = renderToStaticMarkup(
      <CookingWorkspace data={data} section="research" onSectionChange={vi.fn()} busy={false} mutate={vi.fn(async () => undefined)} />,
    );

    expect(html).toContain("오늘 직업 숙련도 3,200 / 8,000");
  });

  it("요리 직업이 아니면 직업 숙련도 줄을 표시하지 않는다", () => {
    expect(renderSection("research")).not.toContain("오늘 직업 숙련도");
  });

  it("여섯 탭과 12시간 음식 안내를 제공한다", () => {
    const html = renderSection("research");
    for (const label of ["연구", "도감", "공개 발견", "전문 분야", "납품", "재료 가공"]) expect(html).toContain(label);
    expect(html).toContain("12시간 음식");
    expect(html).toContain("정답 조합과 힌트는 공개되지 않습니다");
    expect(html).toContain(SURFACE_CARD.split(" ")[0]);
  });

  it.each([
    ["research", "레시피 연구"],
    ["codex", "요리 도감"],
    ["public", "공개 발견 요리"],
    ["specialty", "1일 동안 다시 바꿀 수 없습니다"],
    ["delivery", "조건 납품"],
    ["processing", "주방 상점"],
  ] as const)("%s 화면을 렌더링한다", (section, text) => {
    expect(renderSection(section)).toContain(text);
  });

  it("명장 요리 탭은 잠겨 있어도 보이고 들어가면 여는 조건을 안내한다", () => {
    const tabs = renderToStaticMarkup(<CookingWorkspace data={fixture()} section="research" onSectionChange={vi.fn()} busy={false} mutate={vi.fn(async () => undefined)} />);
    expect(tabs).toContain("명장 요리");
    const locked = renderToStaticMarkup(<CookingWorkspace data={fixture()} section="signature" onSectionChange={vi.fn()} busy={false} mutate={vi.fn(async () => undefined)} />);
    expect(locked).toContain("요리 주전공 명장 3단계부터 만들 수 있습니다");
    const data = { ...fixture(), signature: { unlocked: true, role: "major" as const, stage: 3, requiredStage: 3, products: { crop: 1, catch: 0 } } };
    const unlocked = renderToStaticMarkup(<CookingWorkspace data={data} section="signature" onSectionChange={vi.fn()} busy={false} mutate={vi.fn(async () => undefined)} />);
    expect(unlocked).toContain("명장 요리");
    expect(unlocked).toContain("걸작 요리 1개와 명장 산물 1개");
  });

  it("공개 발견 화면은 요리 이름과 최초 발견자만 공개한다", () => {
    const data = fixture();
    const recipe = COOKING_PUBLIC_RECIPES[10];
    data.publicDiscoveries = [{
      recipeName: recipe.name,
      imageSrc: recipe.imageSrc,
      actorName: "류하린",
      discoveredAt: NOW,
      codexRegistered: false,
    }];
    const html = renderToStaticMarkup(
      <CookingWorkspace
        data={data}
        section="public"
        onSectionChange={vi.fn()}
        busy={false}
        mutate={vi.fn(async () => undefined)}
      />,
    );

    expect(html).toContain(recipe.name);
    expect(html).toContain("최초 발견자: 류하린");
    expect(html).not.toContain("비밀 재료");
    expect(html).not.toContain("T1");
    expect(html).not.toContain("Lv 1");
  });

  it("미발견 도감 카드에 서버 전용 조합을 넣지 않는다", () => {
    const html = renderSection("codex");
    expect(html).toContain("미발견 레시피");
    expect(html).not.toContain("불향 토마토 샐러드");
    expect(html).not.toContain("T2 · Lv 10");
  });

  it("납품 전에 품질·원조·전문 표식이 반영된 점수를 보여준다", () => {
    const html = renderSection("delivery");
    expect(html).toContain("개당 42점");
    expect(html).toContain("이번 42점");
  });

  it("납품 후보가 조건을 만족하는 근거를 분야·조리법·효과 분류·품질로 표시한다", () => {
    const data = fixture();
    const foodId = cookingFoodId({
      recipeId: "salt_fresh_fish_soup",
      quality: "masterpiece",
      originator: false,
      specialtyBonusPct: 0,
    });
    data.cookingFoods = { [foodId]: 1 };
    data.cookingFoodDefinitions = {
      [foodId]: cookingFoodDefinition(foodId)!,
    };
    const html = renderToStaticMarkup(
      <CookingWorkspace
        data={data}
        section="delivery"
        onSectionChange={vi.fn()}
        busy={false}
        mutate={vi.fn(async () => undefined)}
      />,
    );
    expect(html).toContain(
      "납품 분류: 해산물 분야 · 끓이기 조리 · 공격 효과 · 방어 효과 · 걸작 품질",
    );
    expect(html).toContain("적용 효과: DEX +4 · LUK +2 · 방어력 +12");
  });

  it("납품 수량은 음식마다 따로 입력하고 남은 목표 점수만큼으로 제한한다", () => {
    const data = fixture();
    const strong = cookingFoodId({ recipeId: "tomato_salad", quality: "masterpiece", originator: true, specialtyBonusPct: 5 });
    const plain = cookingFoodId({ recipeId: "tomato_salad", quality: "normal", originator: false, specialtyBonusPct: 0 });
    data.requests.daily = [data.requests.daily[0]];
    data.requests.weekly = { ...data.requests.weekly, condition: { field: "seafood", minimumQuality: "careful" } };
    data.cookingFoods = { [strong]: 9, [plain]: 9 };
    data.cookingFoodDefinitions = {
      [strong]: cookingFoodDefinition(strong)!,
      [plain]: cookingFoodDefinition(plain)!,
    };
    const mutate = vi.fn(async () => undefined);
    render(<CookingWorkspace data={data} section="delivery" onSectionChange={vi.fn()} busy={false} mutate={mutate} />);
    const inputs = screen.getAllByRole("spinbutton");
    expect(inputs).toHaveLength(2);
    fireEvent.change(inputs[0], { target: { value: "9" } });
    expect((inputs[0] as HTMLInputElement).value).toBe("3");
    expect((inputs[1] as HTMLInputElement).value).toBe("1");
    fireEvent.click(screen.getAllByRole("button", { name: "납품" })[0]);
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ action: "deliver", foodId: strong, quantity: 3 }));
  });

  it("일일과 주간 납품 카드에 서로 다른 최소 품질 조건을 표시한다", () => {
    const html = renderSection("delivery");
    expect(html).toContain("조건: 화덕 분야 · 일반 이상");
    expect(html).toContain("조건: 화덕 분야 · 정성작 이상");
  });

  it.each([
    ["offense", "공격 효과"],
    ["defense", "방어 효과"],
    ["recovery", "회복 효과"],
    ["hunt_exp", "사냥 경험치 효과"],
    ["hunt_gold", "사냥 골드 효과"],
    ["life", "생활 효과"],
  ] as const)("정성 효과식에 %s 조건을 표시한다", (effectTag, label) => {
    const data = fixture(effectTag);
    const html = renderToStaticMarkup(
      <CookingWorkspace
        data={data}
        section="delivery"
        onSectionChange={vi.fn()}
        busy={false}
        mutate={vi.fn(async () => undefined)}
      />,
    );

    expect(html).toContain(`조건: ${label} · 정성작 이상`);
  });

  it("효과 납품 후보가 없으면 도감 검색어와 필요한 품질을 안내한다", () => {
    const data = fixture("life");
    const html = renderToStaticMarkup(
      <CookingWorkspace
        data={data}
        section="delivery"
        onSectionChange={vi.fn()}
        busy={false}
        mutate={vi.fn(async () => undefined)}
      />,
    );

    expect(html).toContain(
      "요리 도감에서 ‘생활 효과’로 검색하면 대상 레시피를 찾을 수 있습니다. 정성작 이상만 납품할 수 있습니다.",
    );
  });

  it("상시 납품은 요리와 판매 대금을 확인한 뒤에만 실행한다", async () => {
    const mutate = vi.fn(async () => undefined);
    render(
      <CookingWorkspace
        data={fixture()}
        section="delivery"
        onSectionChange={vi.fn()}
        busy={false}
        mutate={mutate}
      />,
    );

    const sellButton = screen.getByRole("button", {
      name: /불향 토마토 샐러드.*1개 납품/,
    });
    fireEvent.click(sellButton);

    expect(screen.getByRole("dialog", { name: "요리 판매 확인" })).toBeTruthy();
    expect(screen.getByText("판매 후 1개")).toBeTruthy();
    expect(screen.getByText("1,600골드")).toBeTruthy();
    expect(mutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mutate).not.toHaveBeenCalled();

    fireEvent.click(sellButton);
    fireEvent.click(screen.getByRole("button", { name: "1개 판매 확정" }));

    await waitFor(() => expect(mutate).toHaveBeenCalledOnce());
    expect(mutate).toHaveBeenCalledWith({
      action: "standing_delivery",
      foodId: expect.stringContaining("food2:tomato_salad:masterpiece:o1:s5"),
      quantity: 1,
    });
  });

  it("중복 오답은 재료 비소모 안내로 번역한다", () => {
    expect(cookingErrorText("duplicate_combination")).toContain("추가 재료는 소비하지 않았습니다");
  });

  it("서버가 중복 오답을 판정하면 현재 조합의 연구 버튼을 막는다", async () => {
    const initial = fixture();
    let researchRequests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === "/api/v2/cooking" && init?.method === "POST") {
        researchRequests += 1;
        return Response.json(
          { ok: false, error: "duplicate_combination" },
          { status: 409 },
        );
      }
      if (url === "/api/v2/cooking") return Response.json(initial);
      return Response.json({ ok: true });
    });

    render(
      <GameStateRefreshProvider refreshGameState={vi.fn(async () => undefined)}>
        <CookingPanel />
      </GameStateRefreshProvider>,
    );

    await screen.findByText("레시피 연구");
    fireEvent.click(screen.getByRole("button", { name: "밀×10" }));
    fireEvent.click(screen.getByRole("button", { name: "우유×10" }));
    fireEvent.click(screen.getByRole("button", { name: "이 조합 연구" }));

    const action = await screen.findByRole("button", {
      name: "이미 실패한 조합",
    });
    expect((action as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(action);
    expect(researchRequests).toBe(1);
  });

  it("요리 요청 제한은 잠시 기다리라는 안내로 번역한다", () => {
    expect(cookingErrorText("rate_limited")).toContain("잠시 후");
  });

  it.each([
    {
      name: "일괄 조리 품질별 수량",
      quantity: 4,
      result: {
        action: "craft",
        quantity: 4,
        qualityCounts: { normal: 2, careful: 1, masterpiece: 1 },
        usedPrepSets: 0,
      },
      expected: "투박한 밀빵 4개 완성 · 일반 2개 · 정성작 1개 · 걸작 1개",
    },
    {
      name: "이전 단일 품질 응답",
      quantity: 1,
      result: {
        action: "craft",
        quantity: 1,
        quality: "masterpiece",
        usedPrepSets: 0,
      },
      expected: "투박한 밀빵 1개 완성 · 걸작",
    },
  ])("조리 완료 알림에 $name을 한국어로 표시한다", async ({ quantity, result, expected }) => {
    const initial = fixture();
    const recipe = initial.knownRecipes[0];
    const completed: CookingResponse = {
      ...initial,
      result: { ...result, recipeId: recipe.id },
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === "/api/v2/cooking" && init?.method === "POST") {
        return Response.json(completed);
      }
      if (url === "/api/v2/cooking") return Response.json(initial);
      return Response.json({ ok: true });
    });

    render(
      <GameStateRefreshProvider refreshGameState={vi.fn(async () => undefined)}>
        <CookingPanel />
      </GameStateRefreshProvider>,
    );

    await screen.findByText("레시피 연구");
    fireEvent.click(screen.getByRole("tab", { name: "도감" }));
    if (quantity > 1) {
      fireEvent.change(
        screen.getByRole("spinbutton", { name: `${recipe.name} 조리 수량` }),
        { target: { value: String(quantity) } },
      );
    }
    fireEvent.click(
      screen.getAllByRole("button", { name: `${quantity}개 조리` })[0],
    );

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toBe(expected);
    });
  });

  it("현재 레벨 구간 경험치를 계산한다", () => {
    expect(cookingLevelProgressView({ xp: 12_345, currentLevelXp: 10_000, nextLevelXp: 15_000 })).toEqual({ percent: 46.9, label: "2,345 / 5,000 XP" });
  });

  it("첫 연구 실패 결과에 실제 재료 차감과 획득 XP를 함께 표시한다", async () => {
    const initial = fixture();
    const failed: CookingResponse = {
      ...initial,
      cooking: { ...initial.cooking, xp: initial.cooking.xp + 4 },
      failedResearches: [{
        method: "grill",
        ingredientIds: ["farm:wheat", "farm:milk"],
        createdAt: NOW + 1_000,
      }],
      failedResearchKeys: ["grill:farm:milk|farm:wheat"],
      failedCookingDishes: initial.failedCookingDishes + 1,
      farmItems: { ...initial.farmItems, wheat: 9, milk: 9 },
      result: {
        action: "research",
        outcome: "failure",
        earnedXp: 4,
        failedDishCount: 1,
      },
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === "/api/v2/cooking" && init?.method === "POST") {
        return Response.json(failed);
      }
      if (url === "/api/v2/cooking") {
        return Response.json(initial);
      }
      return Response.json({ ok: true });
    });

    render(
      <GameStateRefreshProvider refreshGameState={vi.fn(async () => undefined)}>
        <CookingPanel />
      </GameStateRefreshProvider>,
    );

    await screen.findByText("레시피 연구");
    fireEvent.click(screen.getByRole("button", { name: "밀×10" }));
    fireEvent.click(screen.getByRole("button", { name: "우유×10" }));
    fireEvent.click(screen.getByRole("button", { name: "이 조합 연구" }));

    await waitFor(() => {
      expect(screen.getByText(/조합 연구 실패/).textContent).toBe(
        "조합 연구 실패 · 선택 재료 각 1개 소비 · 요리 XP +4 · 실패 음식 +1",
      );
    });
  });
});

describe("식당 효과로 붙은 요리 경험치 표시(건의 #882)", () => {
  it("제작 결과에 요리 XP와 식당 효과분을 적는다", () => {
    const message = cookingResultMessage({
      ...fixture(),
      result: {
        action: "craft",
        recipeName: "밀빵",
        quantity: 1,
        earnedXp: 132,
        diningXpBonus: { menuName: "일꾼 도시락", xp: 12 },
      },
    });
    expect(message).toContain("요리 XP +132 (일꾼 도시락 +12)");
  });

  it("연구 실패 결과에도 식당 효과분을 적는다", () => {
    const message = cookingResultMessage({
      ...fixture(),
      result: {
        action: "research",
        outcome: "failure",
        earnedXp: 4,
        failedDishCount: 1,
        diningXpBonus: { menuName: "일꾼 도시락", xp: 0 },
      },
    });
    expect(message).toContain("요리 XP +4 (일꾼 도시락 +0, 1 미만은 다음 획득에 합산)");
  });

  it("연구 성공 결과에도 요리 XP와 식당 효과분을 적는다", () => {
    const message = cookingResultMessage({
      ...fixture(),
      result: {
        action: "research",
        outcome: "success",
        recipeName: "밀빵",
        earnedXp: 33,
        diningXpBonus: { menuName: "일꾼 도시락", xp: 3 },
      },
    });
    expect(message).toBe("밀빵 레시피 발견! 요리 XP +33 (일꾼 도시락 +3)");
  });

  it("식당 효과가 없으면 제작 결과에 요리 XP만 적는다", () => {
    const message = cookingResultMessage({
      ...fixture(),
      result: { action: "craft", recipeName: "밀빵", quantity: 1, earnedXp: 120 },
    });
    expect(message).toContain("요리 XP +120");
    expect(message).not.toContain("(");
  });
});
