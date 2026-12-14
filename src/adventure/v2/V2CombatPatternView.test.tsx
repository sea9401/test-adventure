import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  ACTION_KIND_OPTIONS,
  COMBAT_PATTERN_CONDITION_OPTIONS,
  PatternChoiceButtons,
  PatternChoicePicker,
  ConditionParams,
  SkillPatternChoiceList,
  SkillPatternPicker,
  PatternRulesHelp,
  V2CombatPatternView,
  ENEMY_DEBUFF_OPTIONS,
  combatPatternSkillChoices,
  conditionForKindChange,
  enemyStatusConditionOptions,
  filterPatternChoiceOptions,
  resonanceMaterialSkillIds,
  withEnemyStatusConditionMode,
} from "./V2CombatPatternView";

const OPTIONS = [
  { value: "always", label: "항상", group: "기본" },
  { value: "self_hp", label: "내 HP", group: "내 상태" },
  { value: "enemy_hp", label: "적 HP", group: "적 상태" },
] as const;

describe("combat pattern choice controls", () => {
  it("상대 무기와 최대 MP 조건을 편집하고 아레나용 기준을 안내한다", () => {
    const page = renderToStaticMarkup(<V2CombatPatternView onBack={vi.fn()} />);
    const weapon = renderToStaticMarkup(<ConditionParams
      condition={{ kind: "enemy_weapon", weaponType: "staff" }} onChange={vi.fn()}
    />);
    const maxMp = renderToStaticMarkup(<ConditionParams
      condition={{ kind: "enemy_max_mp", op: "atLeast", value: 500 }} onChange={vi.fn()}
    />);
    expect(COMBAT_PATTERN_CONDITION_OPTIONS.map((item) => item.value)).toContain("enemy_weapon");
    expect(COMBAT_PATTERN_CONDITION_OPTIONS.map((item) => item.value)).toContain("enemy_max_mp");
    expect(weapon).toContain("지팡이");
    expect(maxMp).toContain("500");
    expect(maxMp).toContain("이상");
    expect(page).not.toContain("상대 최대 MP");
    expect(renderToStaticMarkup(<PatternRulesHelp />)).toContain("상대 최대 MP");
  });
  it("행동 방식에서 일반 공격을 직접 선택할 수 있다", () => {
    const html = renderToStaticMarkup(
      <PatternChoiceButtons
        value="basic_attack"
        options={ACTION_KIND_OPTIONS}
        label="행동 방식"
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain("일반 공격");
    expect(html).toContain('aria-checked="true"');
  });

  it("행동 방식에서 두 스킬 교대 사용을 선택할 수 있다", () => {
    const html = renderToStaticMarkup(
      <PatternChoiceButtons
        value="alternate"
        options={ACTION_KIND_OPTIONS}
        label="행동 방식"
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain("교대 사용");
    expect(html).toContain('aria-checked="true"');
  });

  it("규칙 문단은 단독 화면에서 도움말로, 스킬 화면 탭에서는 접기로 옮긴다", () => {
    const page = renderToStaticMarkup(<V2CombatPatternView onBack={vi.fn()} />);
    const embedded = renderToStaticMarkup(
      <V2CombatPatternView onBack={vi.fn()} embedded />,
    );

    expect(page).toContain('aria-label="도움말"');
    expect(page).not.toContain("서로 다른 스킬은 독립적으로 판정");
    expect(embedded).toMatch(/<details[^>]*>\s*<summary[^>]*>[^<]*패턴이 작동하는 방식/);
    expect(embedded).toContain("서로 다른 스킬은 독립적으로 판정");
  });

  it("서로 다른 스킬의 독립 판정과 중복 스킬의 공유 판정을 안내한다", () => {
    const html = renderToStaticMarkup(<PatternRulesHelp />);

    expect(html).toContain("발동률 판정에 실패하면 다음");
    expect(html).toContain("서로 다른 스킬은 독립적으로 판정");
    expect(html).toContain("중복 배치해도");
    expect(html).toContain("실제로 발동한 뒤에만 다음 순서");
    expect(html).toContain("현재 A/B 차례를 유지");
  });

  it("AND/OR 복합 조건의 의미와 혈전 조합 예시를 안내한다", () => {
    const page = renderToStaticMarkup(<PatternRulesHelp />);
    const andEditor = renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "all",
          conditions: [
            { kind: "self_hp", op: "above", pct: 50 },
            {
              kind: "self_buff_pct",
              target: "berserkerFinisher",
              active: false,
            },
          ],
        }}
        onChange={vi.fn()}
      />,
    );

    expect(page).toContain("AND (모두 만족)");
    expect(page).toContain("내 HP 50% 이상");
    expect(page).toContain("혈전 준비 없음");
    expect(andEditor).toContain("모든 하위 조건");
  });

  it("적 디버프 선택지에 상대 회복 감소를 표시한다", () => {
    expect(ENEMY_DEBUFF_OPTIONS).toContainEqual({
      value: "healReduction",
      label: "회복 효과 감소",
    });
  });

  it("적 디버프 선택지에 모든 능력치 감소를 표시한다", () => {
    expect(ENEMY_DEBUFF_OPTIONS).toEqual(
      expect.arrayContaining([
        { value: "str", label: "힘 감소" },
        { value: "dex", label: "민첩 감소" },
        { value: "vit", label: "활력 감소" },
        { value: "spd", label: "속도 감소" },
        { value: "luk", label: "행운 감소" },
        { value: "int", label: "지능 감소" },
      ]),
    );

    const html = renderToStaticMarkup(
      <ConditionParams
        condition={
          {
            kind: "enemy_debuff",
            target: "vit",
            active: true,
          } as React.ComponentProps<typeof ConditionParams>["condition"]
        }
        onChange={vi.fn()}
      />,
    );
    expect(html).toContain("활력 감소");
    expect(html).toContain("있을 때");
  });

  it("filters choice labels and groups with Korean search text", () => {
    expect(filterPatternChoiceOptions(OPTIONS, "HP").map((item) => item.value))
      .toEqual(["self_hp", "enemy_hp"]);
    expect(filterPatternChoiceOptions(OPTIONS, "내 상태")).toEqual([
      OPTIONS[1],
    ]);
  });

  it("실제 복합 조건 선택지를 AND와 OR로 검색할 수 있다", () => {
    expect(
      filterPatternChoiceOptions(COMBAT_PATTERN_CONDITION_OPTIONS, "AND").map(
        (item) => item.value,
      ),
    ).toEqual(["all"]);
    expect(
      filterPatternChoiceOptions(COMBAT_PATTERN_CONDITION_OPTIONS, "OR").map(
        (item) => item.value,
      ),
    ).toEqual(["any"]);
  });

  it("renders the selected condition as a dialog picker instead of a select", () => {
    const html = renderToStaticMarkup(
      <PatternChoicePicker
        value="self_hp"
        options={OPTIONS}
        label="행동 조건 선택"
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain("내 HP");
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("<select");
  });

  it("renders short choices as an accessible segmented radio group", () => {
    const html = renderToStaticMarkup(
      <PatternChoiceButtons
        value="below"
        options={[
          { value: "below", label: "이하" },
          { value: "above", label: "이상" },
        ]}
        label="수치 비교 방식"
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("이하");
    expect(html).toContain("이상");
  });

  it("보호막 수치 조건은 있음·없음과 이하·이상 선택 및 기준값을 표시한다", () => {
    const html = renderToStaticMarkup(
      <ConditionParams
        condition={{ kind: "self_shield", op: "atMost", value: 100 }}
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain("없을 때");
    expect(html).toContain("있을 때");
    expect(html).toContain("이하");
    expect(html).toContain("이상");
    expect(html).toContain('value="100"');
  });

  it.each([
    ["holyPower", "성력", 100], ["sanctuary", "성역 남은 행동", 4],
    ["pain", "고통", 20], ["darkSanctuary", "검은 성역", 4],
    ["painAbsolution", "사죄", 1], ["painCondemnation", "단죄", 1], ["darkSanctuaryUsed", "성역", 1],
  ] as const)("%s 조건은 해당 자원의 최대값까지 입력할 수 있다", (resource, label, max) => {
    const html = renderToStaticMarkup(<ConditionParams condition={{ kind: "self_resource", resource, op: "atLeast", value: max }} onChange={vi.fn()} />);
    expect(html).toContain(label);
    expect(html).toContain(`max="${max}"`);
    expect(html).toContain(`value="${max}"`);
  });

  it("누적형 전투 자원 조건은 비교 방식과 기준값을 표시한다", () => {
    const html = renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "self_resource",
          resource: "impact",
          op: "atLeast",
          value: 3,
        }}
        onChange={vi.fn()}
      />,
    ) + renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "self_resource",
          resource: "ironWallReflect",
          op: "none",
          value: 0,
        }}
        onChange={vi.fn()}
      />,
    ) + renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "self_resource",
          resource: "inscription",
          op: "atLeast",
          value: 4,
        }}
        onChange={vi.fn()}
      />,
    ) + renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "self_resource",
          resource: "weight",
          op: "atLeast",
          value: 3,
        }}
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain("충격");
    expect(html).toContain("철벽 반사");
    expect(html).toContain("각인 총합");
    expect(html).toContain("중량");
    expect(html).not.toContain("분열체");
    expect(html).toContain('max="8"');
    expect(html).toContain("없을 때");
    expect(html).toContain("이상");
    expect(html).toContain('value="3"');
  });

  it("혈맥 폭발 상태는 숫자 대신 발동 가능·재사용 대기 두 상태로 표시한다", () => {
    const readyHtml = renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "self_resource",
          resource: "bloodlineBurstReady",
          op: "atLeast",
          value: 1,
        }}
        onChange={vi.fn()}
      />,
    );
    const waitingHtml = renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "self_resource",
          resource: "bloodlineBurstReady",
          op: "none",
          value: 0,
        }}
        onChange={vi.fn()}
      />,
    );

    for (const html of [readyHtml, waitingHtml]) {
      expect(html).toContain("혈맥 폭발 상태");
      expect(html).toContain("발동 가능할 때");
      expect(html).toContain("재사용 대기 중일 때");
      expect(html).toContain(
        "첫 발동 전에는 가능하며, 발동 후 다음 3행동 동안 재사용을 기다립니다.",
      );
      expect(html).toContain('aria-label="혈맥 폭발 상태"');
      expect(html).not.toContain('aria-label="전투 자원 비교 방식"');
      expect(html).not.toContain('type="number"');
    }
  });

  it("한기 조건은 5스택 상한을 표시한다", () => {
    const html = renderToStaticMarkup(
      <ConditionParams
        condition={{
          kind: "enemy_status",
          tag: "frostChill",
          op: "atLeast",
          stacks: 4,
        }}
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain("한기");
    expect(html).toContain('max="5"');
    expect(html).toContain('value="4"');
  });

  it("중독·출혈에는 남은 횟수 조건을 제공하고 마법취약·한기는 스택만 제공한다", () => {
    expect(
      enemyStatusConditionOptions("poison").map((option) => option.label),
    ).toEqual([
      "스택 이상",
      "스택 이하",
      "스택 없을 때",
      "횟수 이상",
      "횟수 이하",
      "횟수 없을 때",
    ]);
    expect(
      enemyStatusConditionOptions("bleed").map((option) => option.label),
    ).toContain("횟수 이하");
    expect(
      enemyStatusConditionOptions("vuln").map((option) => option.label),
    ).toEqual(["스택 이상", "스택 이하", "스택 없을 때"]);
    expect(
      enemyStatusConditionOptions("frostChill").map((option) => option.label),
    ).not.toContain("횟수 이상");
  });

  it("남은 횟수 선택은 저장 조건에 기준을 넣고 스택 선택은 기존 형태를 유지한다", () => {
    const condition = {
      kind: "enemy_status" as const,
      tag: "poison" as const,
      op: "atLeast" as const,
      stacks: 2,
    };

    expect(withEnemyStatusConditionMode(condition, "turnsAtMost")).toEqual({
      kind: "enemy_status",
      tag: "poison",
      metric: "remainingTurns",
      op: "atMost",
      stacks: 2,
    });
    expect(
      withEnemyStatusConditionMode(
        { ...condition, metric: "remainingTurns" },
        "stacksAtLeast",
      ),
    ).toEqual(condition);
  });

  it("renders the selected action skill as a large dialog trigger", () => {
    const html = renderToStaticMarkup(
      <SkillPatternPicker
        value="v2_skill_strike"
        choices={[{ value: "v2_skill_strike" }]}
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain("내려치기");
    expect(html).toContain("변경");
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("<select");
  });

  it("shows skill descriptions and combat details in the action skill list", () => {
    const html = renderToStaticMarkup(
      <SkillPatternChoiceList
        value="v2_skill_strike"
        choices={[
          { value: "v2_skill_strike" },
          { value: "v2_skill_recover", unavailable: true },
        ]}
        onSelect={vi.fn()}
      />,
    );

    expect(html).toContain('role="listbox"');
    expect(html).toContain("내려치기");
    expect(html).toContain("힘을 실어 적에게 추가 피해를 준다.");
    expect(html).toContain("발동 100%");
    expect(html).toContain("MP ");
    expect(html).toContain("숨 고르기");
    expect(html).toContain("미장착");
    expect(html).toContain("현재 장착되지 않아 전투에서는 발동하지 않습니다.");
  });

  it("공명 재료는 새 선택지에서 제외하고 기존 블록에서만 비활성 상태로 보존한다", () => {
    expect(
      combatPatternSkillChoices({
        castableEquipped: [
          "v2c_elementallord_surge",
          "v2c_frostmage_glacier",
          "v2c_lightningmage_thunderbolt",
          "v2c_mage_boltcast",
        ],
        currentSkillId: "v2c_frostmage_glacier",
        resonanceMaterialIds: new Set([
          "v2c_frostmage_glacier",
          "v2c_lightningmage_thunderbolt",
        ]),
      }),
    ).toEqual([
      { value: "v2c_frostmage_glacier", resonanceMaterial: true },
      { value: "v2c_elementallord_surge" },
      { value: "v2c_mage_boltcast" },
    ]);
  });

  it("상태 응답의 공명 역할에서 개별 발동 불가 스킬만 식별한다", () => {
    expect([
      ...resonanceMaterialSkillIds([
        {
          skillId: "v2c_elementallord_surge",
          resonanceRole: "inactive",
        },
        {
          skillId: "v2c_frostmage_glacier",
          resonanceRole: "material",
        },
        {
          skillId: "v2c_lightningmage_thunderbolt",
          resonanceRole: "material",
        },
        // 귀원·오행 룬으로 따로 쓰는 원소 주문은 패턴에 넣을 수 있다(건의 #959).
        {
          skillId: "v2c_firemage_inferno",
          resonanceRole: "solo",
        },
        {
          skillId: "v2c_mage_boltcast",
        },
      ]),
    ]).toEqual([
      "v2c_frostmage_glacier",
      "v2c_lightningmage_thunderbolt",
    ]);
  });

  it("기존 공명 재료 블록에 개별 발동 불가 사유를 표시하고 선택을 막는다", () => {
    const choices = [
      {
        value: "v2c_frostmage_glacier",
        resonanceMaterial: true,
      },
    ] as unknown as React.ComponentProps<
      typeof SkillPatternChoiceList
    >["choices"];
    const html = renderToStaticMarkup(
      <SkillPatternChoiceList
        value="v2c_frostmage_glacier"
        choices={choices}
        onSelect={vi.fn()}
      />,
    );

    expect(html).toContain("공명 재료");
    expect(html).toContain("상위 원소 스킬에 흡수되어 개별 발동하지 않습니다.");
    expect(html).toContain("disabled=\"\"");
  });
});

describe("결계 패턴 편집", () => {
  it.each([
    ["physicalWard", "금강결계"],
    ["magicWard", "봉마결계"],
    ["purificationWard", "정화결계"],
  ] as const)("%s의 없음 조건에 결계 이름을 표시한다", (resource, label) => {
    const html = renderToStaticMarkup(<ConditionParams
      condition={{ kind: "self_resource", resource, op: "none", value: 0 }}
      onChange={vi.fn()}
    />);
    expect(html).toContain(label);
    expect(html).toContain("없을 때");
  });

  it("세 결계 중 하나가 없을 때 만법불침을 쓰는 OR 예시를 안내한다", () => {
    const html = renderToStaticMarkup(<PatternRulesHelp />);
    expect(html).toContain("금강결계 없음 OR 봉마결계 없음 OR 정화결계 없음 → 만법불침");
  });
});

describe("수정 집속 패턴 편집", () => {
  it("수정 집속을 전투 자원으로 고르고 강화 시점을 안내한다", () => {
    const html = renderToStaticMarkup(<ConditionParams
      condition={{ kind: "self_resource", resource: "crystalFocus", op: "atLeast", value: 2 }}
      onChange={vi.fn()}
    />);
    expect(html).toContain("수정 집속");
    expect(html).toContain('max="2"');
    expect(html).toContain("2이면 다음 MP 소모 피해 스킬이 강화됩니다.");
  });
});

describe("미개척지 우두머리 장비 자원 패턴 편집(건의 #953)", () => {
  it("영겁 발동 여부를 전투 자원으로 고르고 발동 뒤 값을 안내한다", () => {
    const html = renderToStaticMarkup(<ConditionParams
      condition={{ kind: "self_resource", resource: "bossEternal", op: "atLeast", value: 1 }}
      onChange={vi.fn()}
    />);
    expect(html).toContain("영겁 발동 여부");
    expect(html).toContain('max="1"');
    expect(html).toContain("영겁으로 버틴 뒤에는 전투가 끝날 때까지 1입니다.");
  });

  it.each([
    ["bossOrbit", "궤도", 5],
    ["bossPursuit", "추적", 10],
    ["bossCoagulation", "응고", 3],
    ["bossToxicBlood", "독혈", 6],
    ["bossFocus", "조준", 20],
  ] as const)("%s 자원은 %s 이름과 최대 %i까지 입력한다", (resource, label, max) => {
    const html = renderToStaticMarkup(<ConditionParams
      condition={{ kind: "self_resource", resource, op: "atLeast", value: 1 }}
      onChange={vi.fn()}
    />);
    expect(html).toContain(label);
    expect(html).toContain(`max="${max}"`);
  });

  it("기존 자원의 입력 상한은 그대로다", () => {
    const max = (resource: "pain" | "holyPower" | "impact" | "inscription" | "darkSanctuaryUsed") =>
      renderToStaticMarkup(<ConditionParams
        condition={{ kind: "self_resource", resource, op: "atLeast", value: 1 }}
        onChange={vi.fn()}
      />).match(/max="(\d+)"/)?.[1];
    expect([max("pain"), max("holyPower"), max("impact"), max("inscription"), max("darkSanctuaryUsed")]).toEqual(["20", "100", "3", "8", "1"]);
  });
});

describe("조건 종류 변경(건의 #920)", () => {
  it("단일 조건에서 AND를 고르면 쓰던 조건이 첫 하위 조건으로 남는다", () => {
    const prev = { kind: "enemy_hp", op: "below", pct: 30 } as const;
    const next = conditionForKindChange(prev, "all");
    expect(next.kind).toBe("all");
    if (next.kind !== "all") return;
    expect(next.conditions[0]).toEqual(prev);
    expect(next.conditions).toHaveLength(2);
  });

  it("AND와 OR를 서로 바꾸면 하위 조건이 그대로 남는다", () => {
    const children = [
      { kind: "enemy_hp", op: "below", pct: 30 },
      { kind: "self_mp", op: "above", pct: 40 },
      { kind: "turn", op: "atLeast", value: 3 },
    ] as const;
    expect(
      conditionForKindChange({ kind: "all", conditions: [...children] }, "any"),
    ).toEqual({ kind: "any", conditions: [...children] });
  });

  it("항상에서 AND를 고르면 예시 조건으로 시작한다", () => {
    const next = conditionForKindChange({ kind: "always" }, "all");
    expect(next).toMatchObject({ kind: "all" });
    if (next.kind !== "all") return;
    expect(next.conditions.every((child) => child.kind !== "always")).toBe(true);
  });

  it("묶음에서 단일 조건으로 돌아가면 같은 종류의 하위 조건을 되살린다", () => {
    const child = { kind: "enemy_hp", op: "below", pct: 30 } as const;
    expect(
      conditionForKindChange(
        { kind: "all", conditions: [{ kind: "self_mp", op: "below", pct: 20 }, child] },
        "enemy_hp",
      ),
    ).toEqual(child);
  });
});
