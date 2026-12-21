import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { V2_EQUIPMENT } from "@/adventure/data/v2/v2Equipment";
import type { BulletinBuildView } from "@/lib/bulletinBuildShare";
import { BuildShareCard } from "./BuildShareCard";

const weapon = Object.values(V2_EQUIPMENT).find(
  (item) => item.slot === "weapon",
)!;

const build: BulletinBuildView = {
  jobName: "방패병",
  level: 77,
  skills: [
    { id: "a", name: "강타", passive: false },
    { id: "b", name: "굳건한 의지", passive: true },
  ],
  patternActions: [
    { key: "0:skill:a", name: "강타", condition: "내 HP 50% 이하" },
  ],
  equipment: [
    {
      slot: "weapon",
      link: {
        kind: "equipment",
        itemId: weapon.id,
        enhance: { level: 3, bonusPct: 0 },
      },
    },
    { slot: "armor", link: null },
    { slot: "gloves", link: null },
    { slot: "boots", link: null },
    { slot: "ring", link: null },
    { slot: "necklace", link: null },
  ],
};

const onSave = async () => ({
  name: "세팅",
  skillPreset: { skillCount: 2, notLearned: 0 },
  patternPreset: { blockCount: 1, notLearned: 0 },
  skillPresetsFull: false,
  patternPresetsFull: false,
});

describe("BuildShareCard", () => {
  it("직업·레벨과 세 구역을 그린다", () => {
    const html = renderToStaticMarkup(<BuildShareCard build={build} />);

    expect(html).toContain("방패병");
    expect(html).toContain("Lv.77");
    expect(html).toContain("글을 올린 시점의 세팅");
    expect(html).toContain("스킬");
    expect(html).toContain("전투 패턴");
    expect(html).toContain("장비");
  });

  it("스킬을 장착 순서대로 적고 패시브에는 항상이라고 붙인다", () => {
    const html = renderToStaticMarkup(<BuildShareCard build={build} />);

    expect(html.indexOf("강타")).toBeLessThan(html.indexOf("굳건한 의지"));
    expect(html).toContain("항상");
  });

  it("전투 패턴을 순위와 조건 문장으로 적는다", () => {
    const html = renderToStaticMarkup(<BuildShareCard build={build} />);

    expect(html).toContain("1순위");
    expect(html).toContain("내 HP 50% 이하");
    expect(html).not.toContain("기본 패턴 사용");
  });

  it("전투 패턴이 없으면 기본 패턴 사용이라고 적는다", () => {
    const html = renderToStaticMarkup(
      <BuildShareCard build={{ ...build, patternActions: [] }} />,
    );

    expect(html).toContain("기본 패턴 사용");
  });

  it("장비 여섯 칸을 모두 그리고 빈 칸은 비어 있음으로 적는다", () => {
    const html = renderToStaticMarkup(<BuildShareCard build={build} />);

    for (const label of ["무기", "갑옷", "장갑", "신발", "반지", "목걸이"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain(weapon.name);
    expect(html).toContain("+3");
    expect(html.match(/비어 있음/g)).toHaveLength(5);
  });

  it("스킬이 없으면 장착한 스킬 없음이라고 적는다", () => {
    const html = renderToStaticMarkup(
      <BuildShareCard build={{ ...build, skills: [] }} />,
    );

    expect(html).toContain("장착한 스킬 없음");
  });

  it("저장 함수를 받지 않으면 저장 단추가 없다", () => {
    const html = renderToStaticMarkup(<BuildShareCard build={build} />);

    expect(html).not.toContain("내 프리셋으로 저장");
  });

  it("저장 함수를 받으면 저장 단추와 저장 범위를 보여 준다", () => {
    const html = renderToStaticMarkup(
      <BuildShareCard build={build} onSave={onSave} />,
    );

    expect(html).toContain("내 프리셋으로 저장");
    expect(html).toContain("스킬과 전투 패턴만 저장합니다.");
  });

  it("스킬도 전투 패턴도 없는 세팅에는 저장 단추가 없다", () => {
    const html = renderToStaticMarkup(
      <BuildShareCard
        build={{ ...build, skills: [], patternActions: [] }}
        onSave={onSave}
      />,
    );

    expect(html).not.toContain("내 프리셋으로 저장");
  });

  it("12px 미만 글씨를 쓰지 않는다", () => {
    const html = renderToStaticMarkup(
      <BuildShareCard build={build} onSave={onSave} />,
    );

    expect(html).not.toMatch(/text-\[(9|10|11)px\]/);
  });
});
