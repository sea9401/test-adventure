import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ArenaLoadoutRunes } from "./V2ArenaLoadoutTab";

describe("아레나 전투 세팅의 룬 (#970)", () => {
  it("끼운 룬의 이름·등급·수치·효과를 보여 준다", () => {
    const html = renderToStaticMarkup(
      <ArenaLoadoutRunes
        runes={[{ iid: "r1", kindId: "samchim", grade: "low", value: 27, active: true }]}
      />,
    );
    expect(html).toContain("삼침 룬");
    expect(html).toContain("하급 27");
    expect(html).not.toContain("적용되지 않습니다");
  });

  it("템플릿에 대상 스킬이 없는 룬은 적용되지 않는다고 적는다", () => {
    const html = renderToStaticMarkup(
      <ArenaLoadoutRunes
        runes={[{ iid: "r1", kindId: "samchim", grade: "low", value: 27, active: false }]}
      />,
    );
    expect(html).toContain("템플릿에 없는 스킬: 독침. 이 룬은 적용되지 않습니다.");
  });

  it("룬은 템플릿에 저장되지 않고 전투할 때 낀 룬을 쓴다고 알린다", () => {
    const html = renderToStaticMarkup(<ArenaLoadoutRunes runes={[]} />);
    expect(html).toContain("끼운 룬이 없습니다.");
    expect(html).toContain("룬은 템플릿에 저장되지 않습니다.");
  });
});
