import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ArenaRuneSummary } from "@/adventure/data/v2/arenaLoadout";
import { ArenaCombatBodyNote, ArenaLoadoutRunes } from "./V2ArenaLoadoutTab";

const render = (over: Partial<ArenaRuneSummary>) =>
  renderToStaticMarkup(
    <ArenaLoadoutRunes
      runes={{
        saved: true,
        missing: 0,
        items: [{ iid: "r1", kindId: "samchim", grade: "low", value: 27, active: true }],
        ...over,
      }}
    />,
  );
const LEGACY_NOTE = "이 템플릿에는 룬이 저장되어 있지 않아";

describe("아레나 전투 세팅의 룬 (#970)", () => {
  it("저장한 룬의 이름·등급·수치를 보여 준다", () => {
    const html = render({});
    expect(html).toContain("삼침 룬");
    expect(html).toContain("하급 27");
    expect(html).not.toContain("적용되지 않습니다");
    expect(html).not.toContain(LEGACY_NOTE);
  });

  it("템플릿에 대상 스킬이 없는 룬은 적용되지 않는다고 적는다", () => {
    const html = render({
      items: [{ iid: "r1", kindId: "samchim", grade: "low", value: 27, active: false }],
    });
    expect(html).toContain("템플릿에 없는 스킬: 독침. 이 룬은 적용되지 않습니다.");
  });

  it("룬 없이 저장한 템플릿은 저장된 룬이 없다고 적는다", () => {
    const html = render({ items: [] });
    expect(html).toContain("저장된 룬이 없습니다.");
    expect(html).not.toContain(LEGACY_NOTE);
  });

  it("룬 저장 전에 만든 템플릿은 전투할 때 낀 룬이 적용된다고 알린다", () => {
    expect(render({ saved: false })).toContain(LEGACY_NOTE);
    expect(render({ saved: false, items: [] })).toContain("끼운 룬이 없습니다.");
  });
});

describe("아레나에서 싸우는 전투 상태 안내 (#1013)", () => {
  it("보관한 전투 직업이 있으면 그 직업 이름을, 없으면 보관 방법을 적는다", () => {
    const html = (storedJobName: string | null) =>
      renderToStaticMarkup(<ArenaCombatBodyNote body={{ level: 1, storedJobName }} />);
    expect(html("전사")).toContain("마지막으로 Lv.100이었던 전사의 레벨과 스탯으로 싸웁니다.");
    expect(html(null)).toContain("Lv.100 전투 직업에서 전직하면");
  });
});
