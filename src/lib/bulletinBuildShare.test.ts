import { describe, expect, it } from "vitest";
import {
  V2_SKILLS,
  isLifestyleSkill,
  type V2SkillId,
} from "@/adventure/data/v2/v2Skills";
import { V2_EQUIPMENT } from "@/adventure/data/v2/v2Equipment";
import { COMBAT_LOADOUT_PRESET_STORED_SLOTS } from "@/adventure/data/v2/combatLoadoutPresets";
import {
  bulletinBuildSourceRows,
  bulletinBuildView,
  captureBulletinBuildShare,
  parseBulletinBuildRequest,
  parseBulletinBuildShare,
} from "./bulletinBuildShare";

const allSkills = Object.values(V2_SKILLS);
const [attackA, attackB] = allSkills.filter((skill) => !skill.passive);
const passive = allSkills.find(
  (skill) => skill.passive && !isLifestyleSkill(skill),
)!;
const lifestyle = allSkills.find((skill) => isLifestyleSkill(skill))!;
const allEquipment = Object.values(V2_EQUIPMENT);
const weapon = allEquipment.find((item) => item.slot === "weapon")!;
const armor = allEquipment.find((item) => item.slot === "armor")!;

const learned: V2SkillId[] = [attackA.id, attackB.id, passive.id, lifestyle.id];
const skillsRaw = {
  learned,
  equipped: [attackB.id, passive.id, attackA.id],
};
const equipmentRaw = {
  owned: [
    { iid: "iid-weapon-secret", id: weapon.id, enhance: { level: 3, bonusPct: 0 } },
    { iid: "iid-armor-secret", id: armor.id },
  ],
  equipped: { weapon: "iid-weapon-secret", armor: "iid-armor-secret" },
};

function captureCurrent(overrides: Record<string, unknown> = {}) {
  return captureBulletinBuildShare({
    source: { source: "current" },
    skillsRaw,
    equipmentRaw,
    presetsRaw: [],
    jobName: "방패병",
    level: 77,
    ...overrides,
  });
}

describe("parseBulletinBuildRequest", () => {
  it("build 키가 없으면 그대로 둔다", () => {
    expect(parseBulletinBuildRequest(undefined)).toEqual({ kind: "keep" });
  });

  it("null이면 뗀다", () => {
    expect(parseBulletinBuildRequest(null)).toEqual({ kind: "remove" });
  });

  it("현재 세팅과 프리셋 번호를 받는다", () => {
    expect(parseBulletinBuildRequest({ source: "current" })).toEqual({
      kind: "capture",
      source: { source: "current" },
    });
    expect(parseBulletinBuildRequest({ source: "preset", slot: 2 })).toEqual({
      kind: "capture",
      source: { source: "preset", slot: 2 },
    });
  });

  it("형식이 틀리면 null이다", () => {
    for (const raw of [
      { source: "preset", slot: -1 },
      { source: "preset", slot: 1.5 },
      { source: "preset", slot: COMBAT_LOADOUT_PRESET_STORED_SLOTS },
      { source: "preset" },
      { source: "x" },
      "current",
      [],
    ]) {
      expect(parseBulletinBuildRequest(raw)).toBeNull();
    }
  });
});

describe("captureBulletinBuildShare", () => {
  it("현재 세팅을 복사한다", () => {
    const result = captureCurrent();
    if (!result.ok) throw new Error(result.error);

    expect(result.build.v).toBe(1);
    expect(result.build.jobName).toBe("방패병");
    expect(result.build.level).toBe(77);
    expect(result.build.skills).toEqual([attackB.id, passive.id, attackA.id]);
    expect(result.build.pattern).toBeNull();
    expect(result.build.equipment.weapon?.itemId).toBe(weapon.id);
    expect(result.build.equipment.weapon?.enhance?.level).toBe(3);
    expect(result.build.equipment.armor?.itemId).toBe(armor.id);
    expect(JSON.stringify(result.build)).not.toContain("secret");
  });

  it("생활 스킬은 뺀다", () => {
    const result = captureCurrent({
      skillsRaw: { learned, equipped: [attackA.id, lifestyle.id] },
    });
    if (!result.ok) throw new Error(result.error);

    expect(result.build.skills).toEqual([attackA.id]);
  });

  it("활성 전투 패턴을 함께 복사한다", () => {
    const pattern = {
      blocks: [
        {
          condition: { kind: "always" },
          action: { kind: "skill", skillId: attackA.id },
        },
      ],
    };
    const result = captureCurrent({ skillsRaw: { ...skillsRaw, pattern } });
    if (!result.ok) throw new Error(result.error);

    expect(result.build.pattern).toEqual(pattern);
  });

  it("프리셋을 복사하면 없는 장비와 안 배운 스킬이 빠진다", () => {
    const presetsRaw = [
      null,
      {
        name: "보스용",
        savedAt: "2026-12-01T00:00:00.000Z",
        skills: [attackA.id, passive.id],
        pattern: null,
        equipment: { weapon: "iid-sold", armor: "iid-armor-secret" },
      },
    ];
    const result = captureBulletinBuildShare({
      source: { source: "preset", slot: 1 },
      skillsRaw: { learned: [attackA.id], equipped: [attackA.id] },
      equipmentRaw,
      presetsRaw,
      jobName: "방패병",
      level: 77,
    });
    if (!result.ok) throw new Error(result.error);

    expect(result.build.skills).toEqual([attackA.id]);
    expect(result.build.equipment.weapon).toBeUndefined();
    expect(result.build.equipment.armor?.itemId).toBe(armor.id);
    expect(JSON.stringify(result.build)).not.toContain("보스용");
  });

  it("빈 프리셋 칸은 empty_preset이다", () => {
    expect(
      captureCurrent({ source: { source: "preset", slot: 0 }, presetsRaw: [null] }),
    ).toEqual({ ok: false, error: "empty_preset" });
  });

  it("스킬도 장비도 없으면 empty_build이다", () => {
    expect(captureCurrent({ skillsRaw: {}, equipmentRaw: {} })).toEqual({
      ok: false,
      error: "empty_build",
    });
  });

  it("레벨은 1 이상의 정수로, 직업 이름은 40자로 자른다", () => {
    const low = captureCurrent({ level: 0 });
    const fraction = captureCurrent({ level: 12.7, jobName: "가".repeat(60) });
    if (!low.ok || !fraction.ok) throw new Error("capture failed");

    expect(low.build.level).toBe(1);
    expect(fraction.build.level).toBe(12);
    expect(fraction.build.jobName).toHaveLength(40);
  });
});

describe("parseBulletinBuildShare", () => {
  it("세팅이 아니면 null이다", () => {
    expect(parseBulletinBuildShare(null)).toBeNull();
    expect(parseBulletinBuildShare({})).toBeNull();
    expect(
      parseBulletinBuildShare({ v: 2, jobName: "방패병", level: 1, skills: [] }),
    ).toBeNull();
  });

  it("목록에서 사라진 스킬과 장비만 빠지고 나머지는 남는다", () => {
    const parsed = parseBulletinBuildShare({
      v: 1,
      jobName: "방패병",
      level: 77,
      skills: [attackA.id, "removed_skill", attackA.id],
      pattern: null,
      equipment: {
        weapon: { kind: "equipment", itemId: "removed_item" },
        armor: { kind: "equipment", itemId: armor.id },
      },
    });

    expect(parsed?.skills).toEqual([attackA.id]);
    expect(parsed?.equipment.weapon).toBeUndefined();
    expect(parsed?.equipment.armor?.itemId).toBe(armor.id);
  });

  it("다른 칸에 들어간 장비는 버린다", () => {
    const parsed = parseBulletinBuildShare({
      v: 1,
      jobName: "방패병",
      level: 77,
      skills: [attackA.id],
      pattern: null,
      equipment: { armor: { kind: "equipment", itemId: weapon.id } },
    });

    expect(parsed?.equipment.armor).toBeUndefined();
  });
});

describe("bulletinBuildView", () => {
  it("세팅이 없는 글은 null이다", () => {
    expect(bulletinBuildView(null)).toBeNull();
    expect(bulletinBuildView(undefined)).toBeNull();
  });

  it("장비 여섯 칸을 고정 순서로 주고 빈 칸은 null로 둔다", () => {
    const result = captureCurrent();
    if (!result.ok) throw new Error(result.error);
    const view = bulletinBuildView(result.build);

    expect(view?.equipment.map((entry) => entry.slot)).toEqual([
      "weapon",
      "armor",
      "gloves",
      "boots",
      "ring",
      "necklace",
    ]);
    expect(view?.equipment[0].link?.itemId).toBe(weapon.id);
    expect(view?.equipment[2].link).toBeNull();
  });

  it("스킬 이름과 패시브 여부를 붙인다", () => {
    const result = captureCurrent();
    if (!result.ok) throw new Error(result.error);
    const view = bulletinBuildView(result.build);

    expect(view?.jobName).toBe("방패병");
    expect(view?.level).toBe(77);
    expect(view?.skills).toEqual([
      { id: attackB.id, name: attackB.name, passive: false },
      { id: passive.id, name: passive.name, passive: true },
      { id: attackA.id, name: attackA.name, passive: false },
    ]);
    expect(view?.patternActions).toEqual([]);
  });

  it("전투 패턴을 행동 이름과 조건 문장으로 바꾼다", () => {
    const result = captureCurrent({
      skillsRaw: {
        ...skillsRaw,
        pattern: {
          blocks: [
            {
              condition: { kind: "always" },
              action: { kind: "skill", skillId: attackA.id },
            },
          ],
        },
      },
    });
    if (!result.ok) throw new Error(result.error);
    const view = bulletinBuildView(result.build);

    expect(view?.patternActions).toHaveLength(1);
    expect(view?.patternActions[0].name).toBe(attackA.name);
    expect(view?.patternActions[0].condition.length).toBeGreaterThan(0);
  });
});

describe("bulletinBuildSourceRows", () => {
  const presetsRaw = [
    null,
    {
      name: "보스용",
      savedAt: "",
      skills: [attackA.id, passive.id],
      pattern: {
        blocks: [
          {
            condition: { kind: "always" },
            action: { kind: "skill", skillId: attackA.id },
          },
        ],
      },
      equipment: { weapon: "iid-sold", armor: "iid-armor-secret" },
    },
    {
      name: "다 팔았음",
      savedAt: "",
      skills: [],
      pattern: null,
      equipment: { weapon: "iid-sold" },
    },
  ];

  it("현재 세팅을 첫 줄로, 저장된 프리셋을 칸 순서대로 준다", () => {
    const rows = bulletinBuildSourceRows({ skillsRaw, equipmentRaw, presetsRaw });

    expect(rows.map((row) => [row.source, row.label])).toEqual([
      [{ source: "current" }, "현재 세팅"],
      [{ source: "preset", slot: 1 }, "보스용"],
      [{ source: "preset", slot: 2 }, "다 팔았음"],
    ]);
  });

  it("개수는 실제로 올라갈 내용으로 센다", () => {
    const rows = bulletinBuildSourceRows({
      skillsRaw: {
        learned,
        equipped: [attackA.id, passive.id, lifestyle.id],
      },
      equipmentRaw,
      presetsRaw,
    });

    // 생활 스킬은 세지 않는다.
    expect(rows[0]).toMatchObject({
      skillCount: 2,
      patternCount: 0,
      equipmentCount: 2,
      empty: false,
    });
    // 이미 판 무기는 세지 않는다.
    expect(rows[1]).toMatchObject({
      skillCount: 2,
      patternCount: 1,
      equipmentCount: 1,
      empty: false,
    });
  });

  it("붙일 내용이 없는 줄은 empty로 표시한다", () => {
    const rows = bulletinBuildSourceRows({ skillsRaw, equipmentRaw, presetsRaw });

    expect(rows[2]).toMatchObject({
      skillCount: 0,
      patternCount: 0,
      equipmentCount: 0,
      empty: true,
    });
  });
});
