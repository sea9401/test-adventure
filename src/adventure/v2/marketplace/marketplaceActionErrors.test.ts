import { describe, expect, it } from "vitest";
import { marketplaceActionErrorLabel } from "./marketplaceActionErrors";

describe("거래소 오류 문구", () => {
  it("비결 보유 한도로 입찰이 막히면 한도와 줄이는 방법을 알린다", () => {
    expect(marketplaceActionErrorLabel({ error: "skill_secret_cap" }, 409)).toBe(
      "비결은 500개까지 가질 수 있어요. 분해하거나 합성해 수를 줄인 뒤 입찰하세요.",
    );
  });
});
