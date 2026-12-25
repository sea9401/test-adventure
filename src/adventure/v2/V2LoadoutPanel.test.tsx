// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isSkillDisplayed,
  formatJobSpGraceRemaining,
  loadoutExclusiveConflictMessage,
  parseHiddenSkillIds,
  toggleHiddenSkill,
  V2_SKILL_SORT_STORAGE_KEY,
  V2LoadoutPanel,
  waitForLoadoutRefresh,
} from "./V2LoadoutPanel";
import { classifySkillForLibrary } from "./skillLibraryFilters";
import {
  V2_SKILLS,
  spCostOf,
  type V2SkillId,
} from "@/adventure/data/v2/v2Skills";

const realLoadoutLibrary = (skillIds: readonly V2SkillId[]) =>
  skillIds.map((skillId) => ({
    skillId,
    name: V2_SKILLS[skillId].name,
    spCost: spCostOf(V2_SKILLS[skillId]),
    equipped: true,
    category: V2_SKILLS[skillId].category,
  }));

const visibleText = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

afterEach(cleanup);

describe("직업 SP 산식 전환 안내", () => {
  it("유예 남은 시간을 올림한 시·분으로 표시한다", () => {
    expect(formatJobSpGraceRemaining(90 * 60 * 1_000, 0)).toBe(
      "1시간 30분",
    );
    expect(formatJobSpGraceRemaining(60_001, 0)).toBe("2분");
    expect(formatJobSpGraceRemaining(0, 1)).toBe("0분");
  });

  it("유예 중 현재 사용 SP, 새 한도, 초과량과 남은 시간을 보여준다", () => {
    const serverNow = Date.UTC(2026, 7, 17, 0, 0, 0);
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 126,
          spUsed: 140,
          equipped: ["v2c_warrior_strike"],
          library: [
            {
              skillId: "v2c_warrior_strike",
              name: "강타",
              spCost: 140,
              equipped: true,
            },
          ],
          spMigration: {
            graceActive: true,
            graceEndsAt: serverNow + 90 * 60 * 1_000,
            serverNow,
            overBudgetBy: 14,
            removedSkillIds: [],
          },
        }}
      />,
    );

    expect(html).toContain("직업 SP 조정 유예 중");
    expect(html).toContain("현재 140 / 새 한도 126");
    expect(html).toContain("14 SP 초과");
    expect(html).toContain("남은 시간 1시간 30분");
  });

  it("유예 종료 후 이번 조회에서 장착 해제된 스킬 이름을 보여준다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 126,
          spUsed: 122,
          equipped: ["v2c_warrior_strike"],
          library: [
            {
              skillId: "v2c_warrior_strike",
              name: "강타",
              spCost: 4,
              equipped: true,
            },
            {
              skillId: "v2c_mage_fireball",
              name: "화염구",
              spCost: 4,
              equipped: false,
            },
          ],
          spMigration: {
            graceActive: false,
            graceEndsAt: 1,
            serverNow: 2,
            overBudgetBy: 0,
            removedSkillIds: ["v2c_mage_fireball"],
          },
        }}
      />,
    );

    expect(html).toContain("직업 SP 조정 완료");
    expect(html).toContain("화염구");
    expect(html).toContain("장착 해제");
  });
});

describe("광기 계열 배타 장착 안내", () => {
  it("후보 로드아웃에 광기 계열이 둘이면 즉시 설명한다", () => {
    expect(
      loadoutExclusiveConflictMessage([
        "v2c_berserker_madness3",
        "v2c_hegemon_dominion",
      ]),
    ).toBe("광기 계열은 하나만 장착할 수 있습니다.");
    expect(
      loadoutExclusiveConflictMessage(["v2c_berserker_madness3"]),
    ).toBeNull();
  });

  it("광기 패시브 카드에 같은 계열 장착 제한을 표시한다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 99,
          spUsed: 0,
          equipped: [],
          library: [
            {
              skillId: "v2c_berserker_madness3",
              name: "광기",
              spCost: 4,
              equipped: false,
              category: "passive",
            },
          ],
        }}
      />,
    );

    expect(html).toContain("같은 계열 1개만 장착");
  });
});

describe("결투가 태세와 선언 연계 안내", () => {
  it("현재 직업의 태세와 최고 선언에 합쳐지는 하위 효과를 보여준다", () => {
    const equipped = [
      "v2c_duelist_declaration",
      "v2c_contender_insight",
      "v2c_undefeated_momentum",
      "v2c_grandchampion_hour",
    ];
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        currentJobId="grandchampion"
        loadout={{
          spBudget: 99,
          spUsed: 16,
          equipped,
          library: equipped.map((skillId) => ({
            skillId,
            name: skillId,
            spCost: 4,
            equipped: true,
            category: "buff" as const,
          })),
        }}
      />,
    );

    expect(html).toContain("결투 태세 활성 · 평타 피해 +50%");
    expect(html).toContain("챔피언의 시간에 하위 선언 3개 연계");
    expect(html).toContain("다음 평타 5회");
    expect(html).toContain("평타 방어 관통 +15%p");
    expect(html).toContain("평타 치명 상한 95%");
  });

  it("공격 스킬이 태세를 막으면 스킬 이름으로 이유를 보여준다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        currentJobId="duelist"
        loadout={{
          spBudget: 99,
          spUsed: 4,
          equipped: ["v2c_paladin_cleave"],
          library: [{
            skillId: "v2c_paladin_cleave",
            name: "심판",
            spCost: 4,
            equipped: true,
            category: "attack",
          }],
        }}
      />,
    );

    expect(html).toContain("결투 태세 비활성 · 심판 장착 중");
  });
});

describe("장착 저장 후 상태 갱신", () => {
  it("부모의 비동기 갱신이 끝날 때까지 완료 처리하지 않는다", async () => {
    let release: (() => void) | undefined;
    const refreshGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let completed = false;

    const pending = waitForLoadoutRefresh(() => refreshGate).then(() => {
      completed = true;
    });
    await Promise.resolve();

    expect(completed).toBe(false);
    release?.();
    await pending;
    expect(completed).toBe(true);
  });
});

describe("보유 스킬 표시 설정", () => {
  it("숨김 스킬을 입력 Set 변경 없이 토글한다", () => {
    const original = new Set(["v2_skill_strike"]);
    const added = toggleHiddenSkill(original, "v2c_rogue_poison");
    const restored = toggleHiddenSkill(added, "v2_skill_strike");

    expect([...original]).toEqual(["v2_skill_strike"]);
    expect([...added]).toEqual(["v2_skill_strike", "v2c_rogue_poison"]);
    expect([...restored]).toEqual(["v2c_rogue_poison"]);
  });

  it("저장값에서 유효한 문자열 스킬 ID만 복원한다", () => {
    expect([
      ...parseHiddenSkillIds(
        '["v2_skill_strike"," v2c_rogue_poison ",null,3,"", "v2_skill_strike"]',
      ),
    ]).toEqual(["v2_skill_strike", "v2c_rogue_poison"]);
    expect([...parseHiddenSkillIds("not json")]).toEqual([]);
  });

  it("숨긴 스킬도 장착 중이면 목록에서 보호해 표시한다", () => {
    const hidden = new Set(["v2_skill_strike", "v2c_rogue_poison"]);

    expect(
      isSkillDisplayed(
        "v2_skill_strike",
        hidden,
        new Set(["v2_skill_strike"]),
      ),
    ).toBe(true);
    expect(
      isSkillDisplayed("v2c_rogue_poison", hidden, new Set()),
    ).toBe(false);
  });

  it("표시 설정과 장착 스킬 보호 안내를 렌더한다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 4,
          spUsed: 4,
          equipped: ["v2_skill_strike"],
          library: [
            {
              skillId: "v2_skill_strike",
              name: "강타",
              spCost: 4,
              equipped: true,
            },
          ],
        }}
      />,
    );

    expect(html).toContain("표시 스킬 1/1");
    expect(html).toContain("표시 설정");
  });
});

describe("V2LoadoutPanel 모바일 스킬 동작 영역", () => {
  it("검색 결과를 차수와 직업 계열로 좁힐 수 있다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 4,
          spUsed: 0,
          equipped: [],
          library: [
            {
              skillId: "v2c_warrior_strike",
              name: "강타",
              spCost: 4,
              equipped: false,
            },
          ],
        }}
      />,
    );

    expect(html).toContain("스킬 차수");
    expect(html).toContain("직업 계열");
    expect(html).toContain(">공용<");
    expect(html).toContain(">6차<");
    expect(html).toContain(">전사 계열<");
    expect(html).toContain(">생존 계열<");
    expect(html).toContain(">변이자 계열<");
  });

  it("스킬마다 출처 직업을 보여 주고 직업 이름으로 검색된다", () => {
    const library = realLoadoutLibrary([
      "v2c_dreadnought_armor",
      "v2c_fortressknight_citadel",
      "v2_skill_strike",
    ]).map((skill) => ({ ...skill, equipped: false }));
    render(
      <V2LoadoutPanel
        previewMode
        loadout={{ spBudget: 99, spUsed: 0, equipped: [], library }}
      />,
    );

    expect(screen.getAllByText("드레드노트").length).toBeGreaterThan(0);
    expect(screen.getAllByText("성채기사").length).toBeGreaterThan(0);
    expect(screen.getAllByText("공용").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText("스킬 검색"), {
      target: { value: "성채기사" },
    });
    expect(screen.getByText(/검색 결과 1 \/ 3/)).toBeTruthy();
  });

  it("직업을 고르고 이전 차수 계보까지 묶어 볼 수 있다", () => {
    const library = realLoadoutLibrary([
      "v2c_dreadnought_armor",
      "v2c_fortressknight_citadel",
      "v2c_vajraarhat_body",
      "v2c_mage_fireball",
      "v2_skill_strike",
    ]).map((skill) => ({ ...skill, equipped: false }));
    render(
      <V2LoadoutPanel
        previewMode
        currentJobId="dreadnought"
        loadout={{ spBudget: 99, spUsed: 0, equipped: [], library }}
      />,
    );
    const jobSelect = screen.getByLabelText("직업");

    fireEvent.change(jobSelect, { target: { value: "dreadnought" } });
    expect(screen.getByText(/검색 결과 1 \/ 5/)).toBeTruthy();

    fireEvent.click(screen.getByLabelText("이전 차수 계보 포함"));
    expect(screen.getByText(/검색 결과 3 \/ 5/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "검색 초기화" }));
    expect(screen.getByText(/검색 결과 5 \/ 5/)).toBeTruthy();
    expect((screen.getByLabelText("직업") as HTMLSelectElement).value).toBe("all");
  });

  it("7차 스킬도 7차 차수로 골라 볼 수 있다", () => {
    const library = realLoadoutLibrary([
      "v2c_dreadnought_armor",
      "v2c_fortressknight_citadel",
    ]).map((skill) => ({ ...skill, equipped: false }));
    render(
      <V2LoadoutPanel
        previewMode
        loadout={{ spBudget: 99, spUsed: 0, equipped: [], library }}
      />,
    );

    fireEvent.change(screen.getByLabelText("스킬 차수"), {
      target: { value: "7" },
    });
    expect(screen.getByText(/검색 결과 1 \/ 2/)).toBeTruthy();
  });

  it("피해 유형으로 독·마법 공격 스킬만 골라 볼 수 있다", () => {
    const library = realLoadoutLibrary([
      "v2c_rogue_poison",
      "v2c_mage_fireball",
      "v2_skill_strike",
    ]).map((skill) => ({ ...skill, equipped: false }));
    render(
      <V2LoadoutPanel
        previewMode
        loadout={{ spBudget: 99, spUsed: 0, equipped: [], library }}
      />,
    );
    const select = screen.getByLabelText("피해 유형");

    fireEvent.change(select, { target: { value: "poison" } });
    expect(screen.getByText(/검색 결과 1 \/ 3/)).toBeTruthy();

    fireEvent.change(select, { target: { value: "magic" } });
    expect(screen.getByText(/검색 결과 1 \/ 3/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "검색 초기화" }));
    expect(screen.getByText(/검색 결과 3 \/ 3/)).toBeTruthy();
  });

  describe("조건 여러 개 함께 고르기(건의 #975)", () => {
    const skill = (
      skillId: V2SkillId,
      spCost: number,
      overrides: { equipped?: boolean; favorite?: boolean } = {},
    ) => ({
      skillId,
      name: V2_SKILLS[skillId].name,
      spCost,
      equipped: false,
      category: V2_SKILLS[skillId].category,
      ...overrides,
    });
    // 남은 SP 3: 장착 중인 공격·패시브, 들어가는 패시브·공격, 들어가지 않는 패시브.
    const library = [
      skill("v2_skill_strike", 2, { equipped: true }),
      skill("v2c_dreadnought_armor", 5, { equipped: true, favorite: true }),
      skill("v2c_fortressknight_citadel", 3, { favorite: true }),
      skill("v2c_mage_fireball", 3),
      skill("v2c_vajraarhat_body", 9),
      skill("v2c_farmer_seedselection", 0),
    ];
    const renderPanel = () =>
      render(
        <V2LoadoutPanel
          previewMode
          loadout={{
            spBudget: 10,
            spUsed: 7,
            equipped: ["v2_skill_strike", "v2c_dreadnought_armor"],
            library,
          }}
        />,
      );
    const chip = (name: string) =>
      within(screen.getByRole("group", { name: "스킬 조건" })).getByRole(
        "button",
        { name },
      );
    const pressed = (name: string) => chip(name).getAttribute("aria-pressed");
    const resultCount = () =>
      screen.getByText(/^검색 결과/).textContent?.replace(/\s+/g, " ").trim();

    it("장착 가능과 패시브를 함께 고르면 둘 다 맞는 스킬만 남는다", () => {
      renderPanel();
      expect(resultCount()).toBe("검색 결과 5 / 5");

      fireEvent.click(chip("장착 가능"));
      expect(resultCount()).toBe("검색 결과 2 / 5");
      fireEvent.click(chip("패시브"));
      expect(resultCount()).toBe("검색 결과 1 / 5");
      expect(pressed("장착 가능")).toBe("true");
      expect(pressed("패시브")).toBe("true");
      expect(pressed("전체")).toBe("false");
    });

    it("장착 중과 패시브를 함께 고르면 장착한 패시브만 남고, 즐겨찾기도 더 겹칠 수 있다", () => {
      renderPanel();
      fireEvent.click(chip("패시브"));
      expect(resultCount()).toBe("검색 결과 3 / 5");
      fireEvent.click(chip("즐겨찾기"));
      expect(resultCount()).toBe("검색 결과 2 / 5");
      fireEvent.click(chip("장착 중"));
      expect(resultCount()).toBe("검색 결과 1 / 5");
    });

    it("한 스킬이 동시에 가질 수 없는 조건끼리는 하나만 맞아도 보여 준다", () => {
      renderPanel();
      fireEvent.click(chip("장착 가능"));
      fireEvent.click(chip("SP 부족"));
      expect(resultCount()).toBe("검색 결과 3 / 5");
      fireEvent.click(chip("패시브"));
      fireEvent.click(chip("공격"));
      expect(resultCount()).toBe("검색 결과 3 / 5");
    });

    it("다시 누르면 그 조건만 풀리고, 전체와 검색 초기화는 모두 푼다", () => {
      renderPanel();
      fireEvent.click(chip("장착 가능"));
      fireEvent.click(chip("패시브"));
      fireEvent.click(chip("패시브"));
      expect(resultCount()).toBe("검색 결과 2 / 5");
      expect(pressed("장착 가능")).toBe("true");

      fireEvent.click(chip("전체"));
      expect(resultCount()).toBe("검색 결과 5 / 5");
      expect(pressed("전체")).toBe("true");
      expect(pressed("장착 가능")).toBe("false");

      fireEvent.click(chip("장착 중"));
      fireEvent.click(chip("패시브"));
      fireEvent.click(screen.getByRole("button", { name: "검색 초기화" }));
      expect(resultCount()).toBe("검색 결과 5 / 5");
      expect(pressed("전체")).toBe("true");
    });

    it("생활 스킬로 옮기면 전투에서 고른 조건이 남지 않는다", () => {
      renderPanel();
      fireEvent.click(chip("장착 가능"));
      fireEvent.click(chip("공격"));
      fireEvent.click(screen.getByRole("button", { name: /^생활 스킬/ }));
      expect(resultCount()).toBe("검색 결과 1 / 1");
      expect(pressed("전체")).toBe("true");
    });
  });

  it("간략 카드의 이름 행과 모바일 동작 행을 분리한다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 4,
          spUsed: 4,
          equipped: ["v2_skill_strike"],
          library: [
            {
              skillId: "v2_skill_strike",
              name: "강타",
              spCost: 4,
              equipped: true,
            },
            {
              skillId: "v2c_rogue_poison",
              name: "독침",
              spCost: 4,
              equipped: false,
            },
          ],
        }}
      />,
    );

    expect(html.match(/w-\[6\.25rem\]/g)).toHaveLength(2);
    expect(html.match(/whitespace-nowrap/g)).toHaveLength(4);
    expect(html).toContain("min-w-0 flex-1 sm:min-w-52");
    expect(html).toContain(
      "grid-cols-[2.75rem_minmax(0,1fr)] py-2 sm:grid-cols-[2rem_minmax(0,1fr)_6.25rem]",
    );
    expect(html).toContain("col-start-2 row-start-2");
    // 켜 둔 조건이 화면 밖에 숨지 않게 가로로 밀지 않고 줄을 바꾼다(건의 #975).
    expect(html).toMatch(/aria-label="스킬 조건" class="[^"]*\bflex-wrap\b/);
    expect(html).toContain("h-11 w-11 shrink-0");
    expect(html).toContain("sm:h-9 sm:w-8");
    expect(html).toContain("h-11 w-8");
    expect(html).toContain("h-11 w-11 sm:h-6 sm:w-5");
    expect(html).toContain('aria-label="강타 효과 펼치기"');
    expect(html).toContain('aria-label="독침 효과 펼치기"');
    expect(html).toContain('aria-label="강타 해제"');
    expect(html).toContain('aria-label="독침 장착"');
    expect(html).toContain(">해제<");
    expect(html).toContain(">SP 부족<");
  });

  it("모바일에서는 스킬 이름이 첫 줄을 다 쓰고 직업·SP 표시에 밀려 잘리지 않는다(건의 #968)", () => {
    const skillId: V2SkillId = "v2c_rogue_poison";
    render(
      <V2LoadoutPanel
        previewMode
        loadout={{ spBudget: 99, spUsed: 0, equipped: [], library: realLoadoutLibrary([skillId]) }}
      />,
    );
    const row = screen.getByRole("button", { name: `${V2_SKILLS[skillId].name} 효과 펼치기` });
    const name = within(row).getByText(V2_SKILLS[skillId].name);
    // 모바일에서 줄이지 않고, sm 이상에서만 한 줄로 줄인다.
    expect(name.className.split(" ")).not.toContain("truncate");
    expect(name.className).toContain("sm:truncate");
    expect(name.parentElement!.className).toContain("max-sm:order-first max-sm:w-full");
    expect(name.parentElement!.parentElement!.className).toContain("flex-wrap");
    expect(name.parentElement!.textContent).toBe(V2_SKILLS[skillId].name);
  });

  it("생활 패시브가 있어도 상단에는 전투 장착 영역만 표시한다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 4,
          spUsed: 4,
          equipped: ["v2_skill_strike", "v2c_farmer_seedselection"],
          library: [
            {
              skillId: "v2_skill_strike",
              name: "강타",
              spCost: 4,
              equipped: true,
            },
            {
              skillId: "v2c_farmer_seedselection",
              name: "씨앗 선별",
              spCost: 0,
              equipped: true,
              category: "passive",
            },
          ],
        }}
      />,
    );

    expect(html).toContain("전투 스킬 장착");
    expect(html.match(/전부 해제/g)).toHaveLength(1);
    expect(html).not.toContain('id="lifestyle-equipped-heading"');
    expect(html).not.toContain('id="lifestyle-equipped-skills"');
    expect(html).not.toContain('aria-controls="lifestyle-equipped-skills"');
    expect(html).not.toContain('aria-label="씨앗 선별 해제"');
  });

  it("모바일에서 장착 전투 스킬을 개수 요약과 함께 기본으로 접는다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 8,
          spUsed: 8,
          equipped: ["v2_skill_strike", "v2c_rogue_poison"],
          library: [
            {
              skillId: "v2_skill_strike",
              name: "강타",
              spCost: 4,
              equipped: true,
            },
            {
              skillId: "v2c_rogue_poison",
              name: "독침",
              spCost: 4,
              equipped: true,
            },
          ],
        }}
      />,
    );

    expect(html).toContain('class="sr-only">전투 스킬 2개 장착</span>');
    expect(html).toContain('aria-hidden="true">전투 · 2개</span>');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="combat-equipped-skills"');
    expect(html).toContain('aria-label="전투 스킬 펼쳐보기"');
    expect(html).toContain(">펼쳐보기<");
    expect(html).toContain('class="flex shrink-0 items-center gap-1"');
    expect(html.match(/h-11 shrink-0 items-center whitespace-nowrap/g)).toHaveLength(
      2,
    );
    expect(html).toContain(
      'id="combat-equipped-skills" class="hidden sm:block"',
    );
    expect(html).toContain("flex-nowrap gap-1.5 overflow-x-auto");
    expect(html).toContain("sm:flex-wrap sm:overflow-visible");
  });

});

describe("V2LoadoutPanel 원소 공명 유효 SP", () => {
  const materials = [
    "v2c_firemage_inferno",
    "v2c_frostmage_glacier",
    "v2c_lightningmage_thunderbolt",
    "v2c_windmage_tempest",
    "v2c_earthmage_tectonic",
  ] as const satisfies readonly V2SkillId[];

  it("원소군주 회로의 28 SP 총액과 공명 재료 기본·유효 비용을 보여준다", () => {
    const equipped = [
      ...materials,
      "v2c_elementallord_surge",
      "v2c_elementallord_resonance",
    ] as const;
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 99,
          spUsed: 52,
          equipped: [...equipped],
          library: realLoadoutLibrary(equipped),
        }}
      />,
    );

    expect(visibleText(html)).toContain("스킬포인트 28 / 99");
    expect(html.match(/공명 재료 · 2 SP/g)).toHaveLength(5);
    expect(visibleText(html)).toContain("기본 7 SP");
  });

  it("태초술사 회로의 재료와 오원소 폭주 촉매를 각각 1 SP로 표시한다", () => {
    const equipped = [
      ...materials,
      "v2c_primordialmage_return",
      "v2c_primordialmage_resonance",
      "v2c_elementallord_surge",
    ] as const;
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 99,
          spUsed: 75,
          equipped: [...equipped],
          library: realLoadoutLibrary(equipped),
        }}
      />,
    );

    expect(visibleText(html)).toContain("스킬포인트 31 / 99");
    expect(html.match(/공명 재료 · 1 SP/g)).toHaveLength(5);
    expect(html).toContain("근원 촉매 · 1 SP · 태초회귀 강화");
    expect(visibleText(html)).toContain("기본 16 SP");
  });

  it("귀원 룬을 끼면 장착 순서가 가장 앞선 원소 주문을 따로 발동으로 표시하고 SP는 그대로다(건의 #959)", () => {
    const equipped = [
      "v2c_primordialmage_return",
      "v2c_primordialmage_resonance",
      ...materials,
    ] as const;
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 99,
          spUsed: 30,
          equipped: [...equipped],
          library: realLoadoutLibrary(equipped),
          resonanceSecretKinds: ["gwiwon"],
        }}
      />,
    );

    expect(visibleText(html)).toContain("스킬포인트 30 / 99");
    expect(html.match(/따로 발동 · 1 SP/g)).toHaveLength(1);
    expect(html.match(/공명 재료 · 1 SP/g)).toHaveLength(4);
  });

  it("두 회로를 모두 장착하면 근원공명 우선 안내를 표시한다", () => {
    const equipped = [
      ...materials,
      "v2c_elementallord_surge",
      "v2c_elementallord_resonance",
      "v2c_primordialmage_return",
      "v2c_primordialmage_resonance",
    ] as const;
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 99,
          spUsed: 99,
          equipped: [...equipped],
          library: realLoadoutLibrary(equipped),
        }}
      />,
    );

    expect(html).toContain("근원공명 우선 · 원소군주 회로 비활성");
  });
});

describe("스킬 카드 보기 모드", () => {
  const loadout = {
    spBudget: 40,
    spUsed: 14,
    equipped: ["v2c_warrior_strike"],
    library: realLoadoutLibrary([
      "v2c_warrior_strike",
      "v2c_warrior_might",
    ]),
  };

  it("기본 간략 모드에서 종류와 실제 효과, 장착 여부를 구분한다", () => {
    render(<V2LoadoutPanel previewMode loadout={loadout} />);

    expect(
      screen.getByRole("button", { name: "간략 보기 모드" }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
    expect(screen.getByText("액티브")).toBeTruthy();
    expect(
      screen.getAllByText("패시브").some((element) => element.tagName === "SPAN"),
    ).toBe(true);
    expect(screen.getByText("피해 공격력×1.08 + 힘×0.2")).toBeTruthy();
    expect(screen.getByText("미장착")).toBeTruthy();
    expect(screen.getByText("✓ 장착 중")).toBeTruthy();
    const card = screen.getByText("미장착").closest("li")!;
    expect(card.getAttribute("data-equipped")).toBe("false");
  });

  it("상세·간략·최소 모드를 명시적으로 전환한다", () => {
    render(<V2LoadoutPanel previewMode loadout={loadout} />);

    fireEvent.click(screen.getByRole("button", { name: "상세 보기 모드" }));
    expect(screen.getByText("피해 공격력×1.08 + 힘×0.2")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "최소 보기 모드" }));
    expect(
      screen.getByRole("button", { name: "최소 보기 모드" }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
    expect(screen.queryByText("피해 공격력×1.08 + 힘×0.2")).toBeNull();
  });

  it("간략 카드 하나를 펼치면 먼저 펼친 카드를 자동으로 접는다", () => {
    render(<V2LoadoutPanel previewMode loadout={loadout} />);

    fireEvent.click(
      screen.getByRole("button", { name: "강타 효과 펼치기" }),
    );
    expect(screen.getByText("묵직한 일격을 꽂는다.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "강타 효과 접기" }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "근력 효과 펼치기" }),
    );
    expect(screen.queryByText("묵직한 일격을 꽂는다.")).toBeNull();
    expect(screen.getByText("단련된 힘. 힘이 비례해 오른다.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "강타 효과 펼치기" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "근력 효과 접기" }),
    ).toBeTruthy();
  });
});

describe("장착 패시브 합계", () => {
  it("실제 합산 수치와 조건부 효과를 장착 카드 위에서 요약한다", () => {
    const equipped = [
      "v2c_warrior_might",
      "v2c_squire_might",
      "v2c_beastkin_bloodscent",
    ] as const satisfies readonly V2SkillId[];
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 99,
          spUsed: 16,
          equipped: [...equipped],
          library: realLoadoutLibrary(equipped),
        }}
      />,
    );

    expect(html).toContain("장착 패시브 합계");
    expect(html).toContain("3개 적용");
    expect(html).toContain("힘 +25%");
    expect(html).toContain("조건부");
    expect(html).toContain("대상 출혈 스택당 물리 스킬 피해 +2%");
    expect(html.match(/ui-skill-card--equipped/g)).toHaveLength(3);
  });

  it("장착 패시브가 없으면 요약 영역에 빈 상태를 표시한다", () => {
    const html = renderToStaticMarkup(
      <V2LoadoutPanel
        loadout={{
          spBudget: 10,
          spUsed: 4,
          equipped: ["v2c_warrior_strike"],
          library: realLoadoutLibrary(["v2c_warrior_strike"]),
        }}
      />,
    );

    expect(html).toContain("장착 패시브 합계");
    expect(html).toContain("장착된 전투 패시브가 없어요.");
  });
});

describe("스킬 목록 정렬", () => {
  const idAtTier = (tier: string) =>
    (Object.keys(V2_SKILLS) as V2SkillId[]).find(
      (id) =>
        classifySkillForLibrary(id)?.tier === tier &&
        V2_SKILLS[id].category !== undefined,
    )!;
  const ids = ["common", "1", "3", "7"].map(idAtTier);
  const loadout = {
    spBudget: 400,
    spUsed: 0,
    equipped: [],
    library: realLoadoutLibrary(ids),
  };
  const shownIds = (container: HTMLElement) =>
    [...container.querySelectorAll("[data-skill-drop-id]")].map((row) =>
      row.getAttribute("data-skill-drop-id"),
    );

  beforeEach(() => localStorage.clear());

  it("차수 높은순을 고르면 높은 차수부터, 공용은 맨 뒤에 보인다", () => {
    const { container } = render(<V2LoadoutPanel previewMode loadout={loadout} />);
    expect(shownIds(container)).toEqual(ids);

    fireEvent.change(screen.getByLabelText("정렬"), { target: { value: "tier" } });

    expect(shownIds(container)).toEqual([ids[3], ids[2], ids[1], ids[0]]);
    expect(localStorage.getItem(V2_SKILL_SORT_STORAGE_KEY)).toBe("tier");
    expect(
      screen
        .getByRole("button", { name: `${V2_SKILLS[ids[0]].name} 순서 이동` })
        .getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("내 순서로 돌아오면 직접 정한 순서가 그대로 남아 있다", () => {
    const { container } = render(<V2LoadoutPanel previewMode loadout={loadout} />);
    const select = screen.getByLabelText("정렬");
    fireEvent.change(select, { target: { value: "tier" } });
    fireEvent.change(select, { target: { value: "custom" } });
    expect(shownIds(container)).toEqual(ids);
  });

  it("이 기기에서 고른 정렬을 다시 들어와도 쓴다", async () => {
    localStorage.setItem(V2_SKILL_SORT_STORAGE_KEY, "tier");
    const { container } = render(<V2LoadoutPanel previewMode loadout={loadout} />);
    await waitFor(() => expect(shownIds(container)[0]).toBe(ids[3]));
  });

  it("즐겨찾기 우선을 누르면 내 순서로 바꿔 결과를 바로 보여 준다", () => {
    const { container } = render(
      <V2LoadoutPanel
        previewMode
        loadout={{
          ...loadout,
          library: loadout.library.map((skill) => ({
            ...skill,
            favorite: skill.skillId === ids[1],
          })),
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("정렬"), { target: { value: "tier" } });
    fireEvent.click(screen.getByRole("button", { name: "즐겨찾기 우선" }));
    expect(shownIds(container)).toEqual([ids[1], ids[0], ids[2], ids[3]]);
  });
});
