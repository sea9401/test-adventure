import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MANUAL_CONTENT } from "./content";
import { MANUAL_SECTIONS } from "./sections";
import { SKILL_SECRET_KINDS, SKILL_SECRET_WORDING_NOTE, skillSecretKindsForPool } from "@/adventure/data/v2/skillSecrets";
import { UNEXPLORED_MONSTER_POOLS } from "@/adventure/data/v2/unexploredMonsterPools";

describe("안내서 룬 절", () => {
  it("스킬 절 바로 다음에 룬 절이 있다", () => {
    const index = MANUAL_SECTIONS.findIndex((section) => section.slug === "skills");
    expect(MANUAL_SECTIONS[index + 1]).toMatchObject({ slug: "skill-secrets", title: "룬", group: "growth" });
  });

  const html = () => renderToStaticMarkup(<>{MANUAL_CONTENT["skill-secrets"]()}</>);

  it("얻는 법·칸 규칙·합성·분해·제작·거래 수치를 상수 그대로 보인다", () => {
    const text = html();
    for (const expected of [
      "룬 탐색", "1/1,500", "3개까지", "같은 스킬의 룬은 하나만", "가장 높은 단계 하나에만 적용",
      "하급 → 중급", "20%", "중급 → 상급", "5%", "상급 → 극의", "1%",
      "골드 1,000,000", "특화 재료 10개",
      "조각 1", "조각 40", "조각 80", "조각 220", "조각 400", "조각 24,000",
      "처음 끼면 계정에 묶여", "500개",
    ]) expect(text, expected).toContain(expected);
  });

  it("종류표에 모든 종류를 대상 스킬·바뀌는 규칙·등급별 범위와 함께 싣는다", () => {
    const text = html();
    expect(text).toContain("철옹");
    expect(text).toContain("철벽 태세를 걸 때 n% 확률로 직접 공격을 한 번 더(4번) 막습니다.");
    expect(text).toContain("12~17 / 22~27 / 32~37 / 42~49");
    expect(text).toContain("결사");
    expect(text).toContain("56~60 / 64~68 / 72~76 / 81~87");
    expect((text.match(/<tr/g) ?? []).length).toBeGreaterThanOrEqual(SKILL_SECRET_KINDS.length);
  });

  it("종류표는 무리마다 나뉘고 전환형·강화형을 적는다", () => {
    const text = html();
    for (const pool of UNEXPLORED_MONSTER_POOLS) {
      expect(text, pool.name).toContain(`<h3`);
      expect(text, pool.name).toContain(`${pool.name} · ${skillSecretKindsForPool(pool.id).length}종`);
    }
    expect(text).toContain("전환형");
    expect(text).toContain("강화형");
    expect(text).not.toContain("룬 3종");
  });

  it("룬 가지 네 칸과 탐색 숙련을 상수 그대로 설명한다", () => {
    const text = html();
    for (const expected of [
      "룬 가지", "탐색 포인트", "처음에 2포인트", "48포인트",
      "표적 지정", "60%", "정련", "1.5배", "회수", "30%",
      "탐색 숙련", "사냥에서 떨어진 룬만",
      "하급 1 · 중급 3 · 상급 10 · 극의 50",
    ]) expect(text, expected).toContain(expected);
    // 포인트별 누적 숙련(측정 확정: k번째 추가 포인트에 2 + 3k).
    for (const [points, mastery] of [["5", "24"], ["10", "124"], ["20", "549"], ["48", "3,335"]]) {
      expect(text, `${points}포인트`).toMatch(new RegExp(`<td[^>]*>${points}</td><td[^>]*>${mastery}</td>`));
    }
  });

  it("정련을 찍은 무리의 등급 확률을 함께 보인다", () => {
    const text = html();
    expect(text).toContain("정련을 찍은 무리");
    // 7,600 : 3,000 : 600 : 3
    expect(text).toMatch(/<td[^>]*>상급<\/td><td[^>]*>4%<\/td><td[^>]*>5%<\/td>/);
  });

  it("가지는 탐사망 프리셋마다 따로 찍는다고 안내한다", () => {
    const text = html().replace(/<[^>]*>/g, "");
    expect(text).toContain("가지는 탐사망 프리셋마다 따로 찍고, 프리셋마다 탐색 포인트를 모두 쓸 수 있습니다.");
    expect(text).toContain("룬은 지금 켜 둔 프리셋의 가지대로 떨어지고");
    expect(text).not.toContain("가지는 그대로입니다");
  });

  it("효과 문장의 두 표현 뜻을 종류표 앞에 적는다", () => {
    const text = html().replace(/<[^>]*>/g, "").replace(/&quot;/g, "\"");
    expect(text).toContain(SKILL_SECRET_WORDING_NOTE);
    expect(text).toContain("룬 각인의 힘·지능 증가가 둘 가운데 더 많이 기른 쪽에만 걸리고 n%가 됩니다.");
  });
});
