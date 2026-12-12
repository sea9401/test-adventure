import { describe, expect, it } from "vitest";
import { marketplaceActionErrorLabel } from "./marketplaceActionErrors";

describe("거래소 오류 문구", () => {
  it("비결 보유 한도로 입찰이 막히면 한도와 줄이는 방법을 알린다", () => {
    expect(marketplaceActionErrorLabel({ error: "skill_secret_cap" }, 409)).toBe(
      "비결은 500개까지 가질 수 있어요. 분해하거나 합성해 수를 줄인 뒤 입찰하세요.",
    );
  });

  it("비결을 올리다 막히면 장비가 아니라 비결이라고 적는다", () => {
    const label = (error: string) => marketplaceActionErrorLabel({ error }, 409, { skillSecretIid: "s1" });
    expect(label("not_owned")).toBe("갖고 있지 않은 비결이에요.");
    expect(label("bound")).toBe("한 번 낀 비결은 거래할 수 없어요.");
    expect(label("locked")).toBe("잠근 비결은 등록할 수 없어요.");
    expect(label("equipped")).toBe("칸에 낀 비결은 등록할 수 없어요.");
    // 비결과 상관없는 오류는 그대로다.
    expect(label("slot_full")).toBe("활성 매물이 가득 찼어요.");
  });

  it("장비를 올리다 막히면 장비라고 적는다", () => {
    expect(marketplaceActionErrorLabel({ error: "bound" }, 409)).toBe("귀속된 장비는 거래할 수 없어요.");
    expect(marketplaceActionErrorLabel({ error: "locked" }, 409, { iid: "e1" })).toBe("잠긴 장비는 등록할 수 없어요.");
  });
});
