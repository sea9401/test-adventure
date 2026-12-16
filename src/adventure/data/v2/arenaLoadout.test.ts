import { describe, expect, it } from "vitest";
import {
  ARENA_LOADOUT_MAX,
  arenaLoadoutIssueSummary,
  arenaPatternActionSummary,
  arenaPatternConditionSummary,
  arenaRuneSummary,
  parseArenaLoadouts,
  parseActiveArenaLoadout,
  serializeActiveArenaLoadout,
  loadoutSkillsForApply,
  loadoutEquipmentForApply,
  loadoutSkillSecretsForApply,
  type ArenaLoadout,
} from "./arenaLoadout";
import { parseSkillSecretSave } from "./skillSecretSave";
import { skillSecretKind, skillSecretKindSkillIds } from "./skillSecrets";
import type { V2SkillId } from "./v2Skills";

const mk = (id: string, over: Partial<ArenaLoadout> = {}): ArenaLoadout => ({
  id,
  name: `세팅${id}`,
  savedAt: "2026-06-08T00:00:00.000Z",
  skills: ["a", "b"] as unknown as V2SkillId[],
  pattern: null,
  equipment: { weapon: "w1", armor: "a1" },
  ...over,
});

describe("parseArenaLoadouts (방어적 파싱)", () => {
  it("배열 아님 → []", () => {
    expect(parseArenaLoadouts(null)).toEqual([]);
    expect(parseArenaLoadouts({ loadouts: [] })).toEqual([]);
  });

  it("id/name 없는 엔트리는 버리고, skills/equipment 타입 거름", () => {
    const parsed = parseArenaLoadouts([
      mk("ok"),
      { name: "no id" },
      { id: "no name" },
      {
        id: "dirty",
        name: "더티",
        skills: ["x", 3, null, "y"], // 문자열만 유지
        equipment: { weapon: "w", bogus: "z", armor: 5 }, // 유효 슬롯+문자열만
      },
    ]);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]!.id).toBe("ok");
    expect(parsed[1]!.skills).toEqual(["x", "y"]);
    expect(parsed[1]!.equipment).toEqual({ weapon: "w" }); // armor=5 거름·bogus 슬롯 거름
  });

  it("MAX 로 자른다", () => {
    const big = Array.from({ length: ARENA_LOADOUT_MAX + 4 }, (_, i) => mk(`l${i}`));
    expect(parseArenaLoadouts(big)).toHaveLength(ARENA_LOADOUT_MAX);
  });
});

describe("active arena loadout", () => {
  it("목록 첫 항목을 활성 템플릿으로 읽는다", () => {
    expect(parseActiveArenaLoadout([mk("first"), mk("second")])?.id).toBe(
      "first",
    );
  });

  it("단일 활성 템플릿 저장 형태는 배열 1개다", () => {
    expect(serializeActiveArenaLoadout(mk("active"))).toHaveLength(1);
    expect(serializeActiveArenaLoadout(null)).toEqual([]);
  });
});

describe("arenaPatternActionSummary — 실제 패턴 행동만 표시", () => {
  it("상대 무기·최대 MP 조건을 아레나 템플릿에서 읽을 수 있게 표시한다", () => {
    expect(arenaPatternConditionSummary({ kind: "enemy_weapon", weaponType: "staff" })).toBe("상대 무기 지팡이");
    expect(arenaPatternConditionSummary({ kind: "enemy_max_mp", op: "atLeast", value: 500 })).toBe("상대 최대 MP 500 이상");
    expect(arenaPatternConditionSummary({ kind: "enemy_max_mp", op: "atMost", value: 499 })).toBe("상대 최대 MP 499 이하");
  });
  it("혈맥 폭발의 발동 가능·재사용 대기 상태를 숫자 없이 요약한다", () => {
    expect(
      arenaPatternConditionSummary({
        kind: "self_resource",
        resource: "bloodlineBurstReady",
        op: "atLeast",
        value: 1,
      }),
    ).toBe("내 혈맥 폭발 발동 가능");
    expect(
      arenaPatternConditionSummary({
        kind: "self_resource",
        resource: "bloodlineBurstReady",
        op: "none",
        value: 0,
      }),
    ).toBe("내 혈맥 폭발 재사용 대기 중");
  });

  it("일반 공격 패턴을 아레나 요약에서도 보존한다", () => {
    const [loadout] = parseArenaLoadouts([
      {
        ...mk("basic-attack-summary"),
        pattern: {
          blocks: [
            {
              condition: { kind: "always" },
              action: { kind: "basic_attack" },
            },
          ],
        },
      },
    ]);

    expect(arenaPatternActionSummary(loadout!)).toEqual([
      {
        key: "0:basic_attack:basic_attack",
        name: "일반 공격",
        condition: "항상",
      },
    ]);
  });

  it("장착 액티브 목록 대신 스킬·역할 패턴을 우선순위대로 요약한다", () => {
    const pattern = {
      blocks: [
        {
          condition: { kind: "self_hp" as const, op: "below" as const, pct: 50 },
          action: {
            kind: "skill" as const,
            skillId: "v2c_extremesurvivor_struggle",
          },
        },
        {
          condition: { kind: "always" as const },
          action: { kind: "role" as const, role: "main_attack" as const },
        },
      ],
    };

    const loadout = mk("pattern-summary", {
      skills: [
        "v2c_shadow_assassinate",
        "v2c_phantom_ambush",
        "v2c_ironman_brace",
        "v2c_extremesurvivor_struggle",
      ],
      pattern,
    });

    expect(arenaPatternActionSummary(loadout)).toEqual([
      {
        key: "0:skill:v2c_extremesurvivor_struggle",
        name: "사투",
        condition: "내 HP 50% 이하",
      },
      {
        key: "1:role:main_attack",
        name: "주 공격",
        condition: "항상",
      },
    ]);
  });

  it("교대 사용 행동은 두 스킬 이름과 순서를 함께 요약한다", () => {
    const loadout = mk("alternate-summary", {
      pattern: {
        blocks: [
          {
            condition: { kind: "always" },
            action: {
              kind: "alternate",
              firstSkillId: "v2_skill_strike",
              secondSkillId: "v2_skill_recover",
            },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout)).toEqual([
      {
        key: "0:alternate:v2_skill_strike:v2_skill_recover",
        name: "내려치기 → 숨 고르기 (교대)",
        condition: "항상",
      },
    ]);
  });

  it("복합 조건과 내 버프 조건을 사용자 문구로 함께 표시한다", () => {
    const loadout = mk("condition-summary", {
      pattern: {
        blocks: [
          {
            condition: {
              kind: "all",
              conditions: [
                { kind: "self_hp", op: "below", pct: 35 },
                { kind: "self_buff", stat: "str", active: false },
                {
                  kind: "self_buff_pct",
                  target: "damageReduction",
                  active: true,
                },
              ],
            },
            action: { kind: "role", role: "buff" },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout)[0]).toMatchObject({
      name: "버프",
      condition:
        "모두 만족 (내 HP 35% 이하 / 내 힘 버프 없음 / 내 받는 피해 감소 상태 효과 있음)",
    });
  });

  it("상대 능력치 감소 조건을 사용자 문구로 표시한다", () => {
    const loadout = mk("enemy-stat-debuff-summary", {
      pattern: {
        blocks: [
          {
            condition: {
              kind: "enemy_debuff",
              target: "vit",
              active: true,
            },
            action: { kind: "skill", skillId: "v2c_swordsaint_flash" },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout)[0]?.condition).toBe(
      "적 활력 감소 있음",
    );
  });

  it("지속 회복과 확정 회피를 내 상태 효과 조건으로 표시한다", () => {
    const loadout = mk("status-effect-summary", {
      pattern: {
        blocks: [
          {
            condition: {
              kind: "self_buff_pct",
              target: "regen",
              active: false,
            },
            action: { kind: "role", role: "buff" },
          },
          {
            condition: {
              kind: "self_buff_pct",
              target: "guaranteedEvade",
              active: true,
            },
            action: { kind: "role", role: "main_attack" },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout).map((row) => row.condition)).toEqual([
      "내 지속 회복 상태 효과 없음",
      "내 확정 회피 상태 효과 있음",
    ]);
  });

  it("적 상태의 N스택 이하 조건을 표시한다", () => {
    const loadout = mk("enemy-status-at-most", {
      pattern: {
        blocks: [
          {
            condition: {
              kind: "enemy_status",
              tag: "poison",
              op: "atMost",
              stacks: 4,
            },
            action: { kind: "role", role: "debuff" },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout)[0]?.condition).toBe(
      "적 중독 4스택 이하",
    );
  });

  it("한기 스택 조건을 사용자 문구로 표시한다", () => {
    const loadout = mk("frost-chill-status", {
      pattern: {
        blocks: [
          {
            condition: {
              kind: "enemy_status",
              tag: "frostChill",
              op: "atLeast",
              stacks: 4,
            },
            action: { kind: "role", role: "main_attack" },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout)[0]?.condition).toBe(
      "적 한기 4스택 이상",
    );
  });

  it("내 보호막 수치의 이하 조건을 표시한다", () => {
    const loadout = mk("self-shield-at-most", {
      pattern: {
        blocks: [
          {
            condition: {
              kind: "self_shield",
              op: "atMost",
              value: 100,
            },
            action: { kind: "role", role: "buff" },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout)[0]?.condition).toBe(
      "내 보호막 100 이하",
    );
  });

  it("상대 회복 감소 조건을 표시한다", () => {
    const loadout = mk("enemy-heal-reduction", {
      pattern: {
        blocks: [
          {
            condition: {
              kind: "enemy_debuff",
              target: "healReduction",
              active: false,
            },
            action: { kind: "role", role: "debuff" },
          },
        ],
      },
    });

    expect(arenaPatternActionSummary(loadout)[0]?.condition).toBe(
      "적 회복 효과 감소 없음",
    );
  });

  it("패턴 미설정은 빈 목록으로 표시한다", () => {
    expect(arenaPatternActionSummary(mk("no-pattern"))).toEqual([]);
  });
});

describe("arenaLoadoutIssueSummary — 전투 적용 누락 경고", () => {
  it("빈 슬롯·사라진 장비와 사용자 패턴에서 빠진 액티브 스킬을 찾는다", () => {
    const loadout = mk("issues", {
      skills: [
        "v2c_shadow_assassinate",
        "v2c_ironman_brace",
        "v2c_extremesurvivor_struggle",
      ],
      equipment: { weapon: "owned", armor: "gone" },
      pattern: {
        blocks: [
          {
            condition: { kind: "always" },
            action: { kind: "role", role: "main_attack" },
          },
          {
            condition: { kind: "self_hp", op: "below", pct: 50 },
            action: { kind: "skill", skillId: "v2c_extremesurvivor_struggle" },
          },
        ],
      },
    });

    expect(arenaLoadoutIssueSummary(loadout, new Set(["owned"]))).toEqual({
      emptyEquipmentSlots: ["gloves", "boots", "ring", "necklace"],
      unavailableEquipmentSlots: ["armor"],
      uncoveredActiveSkills: [{ id: "v2c_ironman_brace", name: "버티기" }],
    });
  });

  it("기본 패턴은 장착 액티브 누락 경고를 만들지 않는다", () => {
    const loadout = mk("default", {
      skills: ["v2c_ironman_brace"],
      pattern: null,
    });
    expect(
      arenaLoadoutIssueSummary(loadout, new Set(["w1", "a1"]))
        .uncoveredActiveSkills,
    ).toEqual([]);
  });

  it("교대 사용의 두 스킬은 모두 패턴에 포함된 것으로 판정한다", () => {
    const loadout = mk("alternate-covered", {
      skills: ["v2_skill_strike", "v2_skill_recover"],
      pattern: {
        blocks: [
          {
            condition: { kind: "always" },
            action: {
              kind: "alternate",
              firstSkillId: "v2_skill_strike",
              secondSkillId: "v2_skill_recover",
            },
          },
        ],
      },
    });

    expect(
      arenaLoadoutIssueSummary(loadout, new Set()).uncoveredActiveSkills,
    ).toEqual([]);
  });

  it.each([
    [
      "오원소 폭주",
      [
        "v2c_elementallord_surge",
        "v2c_elementallord_resonance",
        "v2c_firemage_inferno",
        "v2c_frostmage_glacier",
        "v2c_lightningmage_thunderbolt",
        "v2c_windmage_tempest",
        "v2c_earthmage_tectonic",
      ],
      "v2c_elementallord_surge",
    ],
    [
      "태초회귀",
      [
        "v2c_primordialmage_return",
        "v2c_primordialmage_resonance",
        "v2c_elementallord_surge",
        "v2c_firemage_inferno",
        "v2c_frostmage_glacier",
        "v2c_lightningmage_thunderbolt",
        "v2c_windmage_tempest",
        "v2c_earthmage_tectonic",
      ],
      "v2c_primordialmage_return",
    ],
  ] as const)(
    "%s에 흡수된 주문식 재료와 촉매는 패턴 누락 경고에서 제외한다",
    (_name, skills, signatureSkillId) => {
      const loadout = mk("resonance-materials", {
        skills: [...skills],
        pattern: {
          blocks: [
            {
              condition: { kind: "always" },
              action: { kind: "skill", skillId: signatureSkillId },
            },
          ],
        },
      });

      expect(
        arenaLoadoutIssueSummary(loadout, new Set()).uncoveredActiveSkills,
      ).toEqual([]);
    },
  );

  it("공명 주문식에 흡수되지 않은 원소 스킬은 패턴 누락 경고를 유지한다", () => {
    const loadout = mk("remaining-element", {
      skills: [
        "v2c_elementallord_surge",
        "v2c_elementallord_resonance",
        "v2c_firemage_inferno",
        "v2c_windmage_tempest",
        "v2c_frostmage_glacier",
      ],
      pattern: {
        blocks: [
          {
            condition: { kind: "always" },
            action: {
              kind: "skill",
              skillId: "v2c_elementallord_surge",
            },
          },
        ],
      },
    });

    expect(
      arenaLoadoutIssueSummary(loadout, new Set()).uncoveredActiveSkills,
    ).toEqual([{ id: "v2c_frostmage_glacier", name: "빙하진" }]);
  });
});

describe("loadoutSkillsForApply — learned 인 스킬만(순서 보존)", () => {
  it("미보유 스킬 제외 + 순서 유지", () => {
    const lo = mk("x", { skills: ["c", "a", "b", "z"] as unknown as V2SkillId[] });
    const learned = ["a", "b", "c"] as unknown as V2SkillId[];
    expect(loadoutSkillsForApply(lo, learned)).toEqual(["c", "a", "b"]); // z 제외, 저장 순서
  });
});

describe("loadoutEquipmentForApply — 보유(iid) 슬롯만", () => {
  it("판/분해로 사라진 iid 는 건너뜀", () => {
    const lo = mk("x", { equipment: { weapon: "w1", armor: "gone", ring: "r1" } });
    const owned = new Set(["w1", "r1"]);
    expect(loadoutEquipmentForApply(lo, owned)).toEqual({ weapon: "w1", ring: "r1" });
  });
});


describe("아레나 결계 조건 요약", () => {
  it.each([
    ["physicalWard", "금강결계"],
    ["magicWard", "봉마결계"],
    ["purificationWard", "정화결계"],
  ] as const)("%s의 없음·횟수 조건을 표시한다", (resource, label) => {
    expect(arenaPatternConditionSummary({
      kind: "self_resource", resource, op: "none", value: 0,
    })).toBe(`내 ${label} 없음`);
    expect(arenaPatternConditionSummary({
      kind: "self_resource", resource, op: "atMost", value: 1,
    })).toBe(`내 ${label} 1 이하`);
  });
});

describe("아레나 미개척지 우두머리 장비 자원 조건 요약(건의 #953)", () => {
  it("영겁 발동 여부와 수치 자원 조건을 표시한다", () => {
    expect(arenaPatternConditionSummary({
      kind: "self_resource", resource: "bossEternal", op: "atLeast", value: 1,
    })).toBe("내 영겁 발동 여부 1 이상");
    expect(arenaPatternConditionSummary({
      kind: "self_resource", resource: "bossEternal", op: "none", value: 0,
    })).toBe("내 영겁 발동 여부 없음");
    expect(arenaPatternConditionSummary({
      kind: "self_resource", resource: "bossPursuit", op: "atLeast", value: 10,
    })).toBe("내 추적 10 이상");
  });
});

describe("아레나 수정 집속 조건 요약", () => {
  it("수정 집속 누적 횟수 조건을 표시한다", () => {
    expect(arenaPatternConditionSummary({
      kind: "self_resource", resource: "crystalFocus", op: "atLeast", value: 2,
    })).toBe("내 수정 집속 2 이상");
  });
});

describe("아레나 템플릿의 룬 (#970)", () => {
  const samchimSkill = skillSecretKindSkillIds(skillSecretKind("samchim")!)[0]!;
  const raw = {
    items: [
      { iid: "r1", kindId: "samchim", grade: "low", value: 27 },
      { iid: "r2", kindId: "tamsik", grade: "low", value: 100 },
      { iid: "r3", kindId: "ganpa", grade: "low", value: 3 },
    ],
    slots: ["r3", null, null],
  };
  const slotsFor = (loadout: ArenaLoadout | null) =>
    parseSkillSecretSave(loadoutSkillSecretsForApply(loadout, raw)).slots;

  it("룬 칸을 세 자리로 읽고, 룬이 없던 예전 템플릿은 없는 채로 둔다", () => {
    const [saved, legacy] = parseArenaLoadouts([
      { ...mk("saved"), skillSecrets: ["r1", 3] },
      mk("legacy"),
    ]);
    expect(saved?.skillSecrets).toEqual(["r1", null, null]);
    expect(legacy).not.toHaveProperty("skillSecrets");
  });

  it("전투에는 지금 낀 룬 대신 템플릿에 저장한 룬을 쓴다", () => {
    expect(slotsFor(mk("saved", { skillSecrets: ["r1", "r2", null] }))).toEqual(["r1", "r2", null]);
  });

  it("룬을 모두 빼고 저장했으면 룬 없이 싸운다", () => {
    expect(slotsFor(mk("none", { skillSecrets: [null, null, null] }))).toEqual([null, null, null]);
  });

  it("저장 후 없어진 룬 칸은 비운다", () => {
    expect(slotsFor(mk("gone", { skillSecrets: ["gone", "r2", null] }))).toEqual([null, "r2", null]);
  });

  it("템플릿이 없거나 룬 저장 전에 만든 템플릿이면 지금 낀 룬을 그대로 쓴다", () => {
    expect(loadoutSkillSecretsForApply(null, raw)).toBe(raw);
    expect(loadoutSkillSecretsForApply(mk("legacy"), raw)).toBe(raw);
  });

  it("요약은 저장한 룬을 칸 순서대로 담고 대상 스킬이 있는지와 없어진 수를 센다", () => {
    const loadout = mk("summary", { skillSecrets: ["r2", "gone", "r1"] });
    expect(arenaRuneSummary(loadout, raw, [samchimSkill])).toEqual({
      saved: true,
      missing: 1,
      items: [
        { iid: "r2", kindId: "tamsik", grade: "low", value: 100, active: false },
        { iid: "r1", kindId: "samchim", grade: "low", value: 27, active: true },
      ],
    });
  });

  it("예전 템플릿의 요약은 지금 낀 룬을 담고 저장되지 않았다고 표시한다", () => {
    expect(arenaRuneSummary(mk("legacy"), raw, [])).toMatchObject({
      saved: false,
      missing: 0,
      items: [{ kindId: "ganpa" }],
    });
  });
});
