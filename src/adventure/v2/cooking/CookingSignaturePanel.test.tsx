// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { COOKING_PUBLIC_RECIPES } from "./catalog";
import { cookingFoodDefinition } from "./food";
import type { CookingResponse } from "./clientTypes";
import { CookingSignaturePanel } from "./CookingSignaturePanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const land = COOKING_PUBLIC_RECIPES.find((recipe) => recipe.field !== "seafood")!;
const sea = COOKING_PUBLIC_RECIPES.find((recipe) => recipe.field === "seafood")!;
const landId = `food2:${land.id}:masterpiece:o0:s0`;
const seaId = `food2:${sea.id}:masterpiece:o0:s0`;
const carefulId = `food2:${land.id}:careful:o0:s0`;

function fixture(products: { crop: number; catch: number }): CookingResponse {
  return {
    cookingFoods: { [landId]: 2, [seaId]: 1, [carefulId]: 4 },
    cookingFoodDefinitions: {
      [landId]: cookingFoodDefinition(landId),
      [seaId]: cookingFoodDefinition(seaId),
      [carefulId]: cookingFoodDefinition(carefulId),
    },
    signature: { unlocked: true, role: "major", stage: 3, requiredStage: 3, products },
  } as unknown as CookingResponse;
}

describe("명장 요리 패널", () => {
  it("보유 걸작만 보여 주고 레시피 분야에 맞는 명장 산물을 안내한다", () => {
    render(<CookingSignaturePanel data={fixture({ crop: 1, catch: 0 })} busy={false} mutate={vi.fn()} />);
    expect(screen.queryByText(`${land.name} (정성작)`)).toBeNull();
    const landRow = screen.getByTestId(`signature-${landId}`);
    expect(within(landRow).getByText("걸작 2개 보유 · 명장 작물 1개 사용 (1개 보유)")).toBeTruthy();
    expect((within(landRow).getByRole("button", { name: "명장 요리로" }) as HTMLButtonElement).disabled).toBe(false);
    const seaRow = screen.getByTestId(`signature-${seaId}`);
    expect(within(seaRow).getByText("걸작 1개 보유 · 명장 어획 1개 사용 (0개 보유)")).toBeTruthy();
    expect((within(seaRow).getByRole("button", { name: "명장 요리로" }) as HTMLButtonElement).disabled).toBe(true);
  });

  // 건의 #920 — 걸작이 없어도 명장 산물이 몇 개 남았는지 이 화면에서 본다.
  it("명장 산물 보유 수를 목록 위에 따로 보여 준다", () => {
    const data = {
      ...fixture({ crop: 12, catch: 3 }),
      cookingFoods: {},
      cookingFoodDefinitions: {},
    } as unknown as CookingResponse;
    render(<CookingSignaturePanel data={data} busy={false} mutate={vi.fn()} />);
    expect(screen.getByTestId("signature-products").textContent).toBe(
      "보유한 명장 산물: 명장 작물 12개 · 명장 어획 3개",
    );
    expect(screen.getByText("보유한 걸작 요리가 없습니다")).toBeTruthy();
  });

  // 건의 #899 — 명장 작물을 쓰기 전에 얼마나 오르는지 볼 수 없었다.
  it("걸작일 때와 명장으로 만든 뒤의 효과·지속 시간을 나란히 보여 준다", () => {
    // 말랑 우유 푸딩(사냥 골드 10%·LUK 6), 전문 +5%: 걸작 125% → 명장 140%.
    const puddingId = "food2:branch_baking_steamed_1:masterpiece:o0:s5";
    const data = {
      ...fixture({ crop: 1, catch: 0 }),
      cookingFoods: { [puddingId]: 5 },
      cookingFoodDefinitions: { [puddingId]: cookingFoodDefinition(puddingId) },
    } as unknown as CookingResponse;
    render(<CookingSignaturePanel data={data} busy={false} mutate={vi.fn()} />);
    const row = screen.getByTestId(`signature-${puddingId}`);
    expect(within(row).getByTestId("signature-before").textContent).toBe("지금 LUK +8 · 사냥 골드 +12.5% · 12시간");
    expect(within(row).getByTestId("signature-after").textContent).toBe("명장 LUK +8 · 사냥 골드 +14% · 24시간");
    expect(within(row).queryByText(/지속 시간만 늘어납니다/)).toBeNull();
  });

  it("수치가 상한에 걸려 오르지 않는 요리는 지속 시간만 늘어난다고 알린다", () => {
    // 대제빵사의 축복빵(사냥 골드 15%)은 일반 품질부터 상한 15%다.
    const loafId = "food2:grand_bakers_loaf:masterpiece:o0:s0";
    const data = {
      ...fixture({ crop: 1, catch: 0 }),
      cookingFoods: { [loafId]: 1 },
      cookingFoodDefinitions: { [loafId]: cookingFoodDefinition(loafId) },
    } as unknown as CookingResponse;
    render(<CookingSignaturePanel data={data} busy={false} mutate={vi.fn()} />);
    const row = screen.getByTestId(`signature-${loafId}`);
    expect(within(row).getByTestId("signature-before").textContent).toBe("지금 사냥 골드 +15% · 12시간");
    expect(within(row).getByTestId("signature-after").textContent).toBe("명장 사냥 골드 +15% · 24시간");
    expect(within(row).getByText("효과 수치는 같고 지속 시간만 늘어납니다.")).toBeTruthy();
  });

  it("버튼을 누르면 명장 요리 만들기를 요청한다", () => {
    const mutate = vi.fn();
    render(<CookingSignaturePanel data={fixture({ crop: 1, catch: 1 })} busy={false} mutate={mutate} />);
    fireEvent.click(within(screen.getByTestId(`signature-${landId}`)).getByRole("button", { name: "명장 요리로" }));
    expect(mutate).toHaveBeenCalledWith({ action: "signature", foodId: landId });
  });

  it("걸작이 없으면 빈 상태를 안내한다", () => {
    const data = { ...fixture({ crop: 1, catch: 1 }), cookingFoods: {} } as CookingResponse;
    render(<CookingSignaturePanel data={data} busy={false} mutate={vi.fn()} />);
    expect(screen.getByText("보유한 걸작 요리가 없습니다")).toBeTruthy();
  });

  it.each([
    ["부전공", { role: "minor", stage: 5 }, /지금 요리는 부전공\(명장 5단계\)입니다\. 캐릭터 > 내 정보 > 생활 기록에서 요리를 주전공으로 바꾸면 쌓은 명장 단계가 그대로 적용됩니다/],
    ["주전공 단계 부족", { role: "major", stage: 2 }, /지금 요리 주전공 명장 2단계입니다/],
    ["전공 아님", { role: null, stage: 0 }, /캐릭터 > 내 정보 > 생활 기록에서 Lv\.100을 달성한 생활 중 주전공을 고를 수 있습니다/],
  ] as const)("%s이면 잠긴 이유와 여는 방법을 안내하고 만들기 버튼을 숨긴다", (_label, state, message) => {
    const base = fixture({ crop: 1, catch: 1 });
    const data = { ...base, signature: { ...base.signature, unlocked: false, ...state } } as CookingResponse;
    render(<CookingSignaturePanel data={data} busy={false} mutate={vi.fn()} />);
    expect(screen.getByText("요리 주전공 명장 3단계부터 만들 수 있습니다")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "명장 요리로" })).toBeNull();
  });
});
