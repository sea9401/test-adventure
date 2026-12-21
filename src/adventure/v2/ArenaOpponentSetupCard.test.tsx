import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ArenaOpponentSetupCard } from "./ArenaOpponentSetupCard";
import { SKILL_SECRET_KINDS, skillSecretKindSkillIds } from "@/adventure/data/v2/skillSecrets";
import { V2_EQUIPMENT } from "@/adventure/data/v2/v2Equipment";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";

const weapon = Object.values(V2_EQUIPMENT).find((item) => item.slot === "weapon")!;
const active = Object.values(V2_SKILLS).find((skill) => !skill.passive)!;
const passive = Object.values(V2_SKILLS).find((skill) => skill.passive)!;
const runeKind = SKILL_SECRET_KINDS[0];

const render = (setup: Parameters<typeof ArenaOpponentSetupCard>[0]["setup"]) =>
  renderToStaticMarkup(<ArenaOpponentSetupCard setup={setup} defaultOpen />).replaceAll(
    "<!-- -->",
    "",
  );

describe("ArenaOpponentSetupCard (건의 #994)", () => {
  it("그 전투의 장비·스킬·룬을 보여 준다", () => {
    const html = render({
      equipment: { weapon: { id: weapon.id, enhance: { level: 7, bonusPct: 0 } } },
      skills: [active.id, passive.id],
      runes: [{ kindId: runeKind.id, grade: "low", value: runeKind.ranges.low[0] }],
    });

    expect(html).toContain("상대 세팅");
    expect(html).toContain("지금 세팅과 다를 수 있습니다");
    expect(html).toContain(weapon.name);
    expect(html).toContain("+7");
    expect(html).toMatch(new RegExp(`액티브</dt><dd[^>]*>${active.name}`));
    expect(html).toMatch(new RegExp(`패시브</dt><dd[^>]*>${passive.name}`));
    expect(html).toContain(`${runeKind.name} 룬`);
    expect(skillSecretKindSkillIds(runeKind).length).toBeGreaterThan(0);
  });

  it("빈 칸과 없는 항목은 없다고 적는다", () => {
    const html = render({ equipment: {}, skills: [], runes: [] });

    expect(html.match(/없음/g)?.length).toBe(8);
    expect(html).toContain("효과가 난 룬이 없습니다.");
  });

  it("기본은 접혀 있다", () => {
    const html = renderToStaticMarkup(
      <ArenaOpponentSetupCard setup={{ equipment: {}, skills: [], runes: [] }} />,
    );
    expect(html).toMatch(/<details class="[^"]*"/);
    expect(html).not.toMatch(/<details[^>]* open/);
  });

  it("12px보다 작은 글씨를 쓰지 않는다", () => {
    const html = render({ equipment: {}, skills: [], runes: [] });
    expect(html).not.toMatch(/text-\[(9|10|11)px\]/);
  });
});
