import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MANUAL_CONTENT } from "./content";
import { MANUAL_SECTIONS } from "./sections";

describe("안내서 비결 절", () => {
  it("스킬 절 바로 다음에 비결 절이 있다", () => {
    const index = MANUAL_SECTIONS.findIndex((section) => section.slug === "skills");
    expect(MANUAL_SECTIONS[index + 1]).toMatchObject({ slug: "skill-secrets", title: "비결", group: "growth" });
  });

  const html = () => renderToStaticMarkup(<>{MANUAL_CONTENT["skill-secrets"]()}</>);

  it("얻는 법·칸 규칙·합성·분해·제작·거래 수치를 상수 그대로 보인다", () => {
    const text = html();
    for (const expected of [
      "비결 탐색", "1/1,500", "칸 3개", "같은 스킬의 비결은 하나만",
      "하급 → 중급", "20%", "중급 → 상급", "5%", "상급 → 극의", "1%",
      "골드 1,000,000", "특화 재료 10개",
      "조각 1", "조각 40", "조각 80", "조각 220", "조각 400", "조각 8,000",
      "처음 끼면 계정에 묶여", "500개",
    ]) expect(text, expected).toContain(expected);
  });

  it("종류표에 모든 종류를 대상 스킬·바뀌는 규칙·등급별 범위와 함께 싣는다", () => {
    const text = html();
    expect(text).toContain("철옹");
    expect(text).toContain("철벽 태세를 걸 때 n% 확률로 직접 공격을 한 번 더(4번) 막습니다.");
    expect(text).toContain("8~10 / 13~15 / 20~22 / 42~48");
    expect(text).toContain("결사");
    expect(text).toContain("45 / 50 / 55~58 / 63~66");
    expect((text.match(/<tr/g) ?? []).length).toBeGreaterThanOrEqual(36);
  });
});
