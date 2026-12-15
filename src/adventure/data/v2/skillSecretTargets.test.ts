import { describe, expect, it } from "vitest";
import { equipSkillSecret, activeSkillSecretEffects } from "./skillSecretLoadout";
import { emptySkillSecretSave, type SkillSecretItem, type SkillSecretSave } from "./skillSecretSave";
import {
  SKILL_SECRET_KINDS,
  activeSkillSecretTargetSkill,
  skillSecretKind,
  skillSecretKindSkillIds,
} from "./skillSecrets";
import {
  SKILL_SECRET_TARGETS,
  skillSecretTarget,
  skillSecretTargetOfSkill,
} from "./skillSecretTargets";
import { UNEXPLORED_MONSTER_POOLS } from "./unexploredMonsterPools";
import { V2_SKILLS } from "./v2Skills";

const LEGACY_IDS = [
  "gyeolsa", "cheolong", "ganpa", "bungnak", "jaerim", "heungeum", "geobyeom", "hwaheun", "janbul",
  "yeongnin", "sayeon", "heobo", "ohaeng", "ssangtan", "eungchuk", "gyeolbak", "cheonyang", "seongno",
  "yeonroe", "bangjeon", "gwajeon", "bunyeong", "wolyeong", "jamyeong", "samchim", "baldok", "dokryu",
  "yeolsang", "tamsik", "hyeolhyang", "binswae", "donggyeol", "yeongok", "ambyeok", "budong", "ilseom",
];

function item(iid: string, kindId: string): SkillSecretItem {
  return {
    iid,
    kindId: kindId as SkillSecretItem["kindId"],
    grade: "low",
    value: 5,
    bound: false,
    locked: false,
    obtainedAt: "2026-12-12T00:00:00.000Z",
    seen: true,
  };
}

function saveWith(...items: SkillSecretItem[]): SkillSecretSave {
  return { ...emptySkillSecretSave(), items };
}

describe("룬 대상", () => {
  it("130개이고 무리마다 8~12개다", () => {
    expect(SKILL_SECRET_TARGETS).toHaveLength(130);
    for (const pool of UNEXPLORED_MONSTER_POOLS) {
      const count = SKILL_SECRET_TARGETS.filter((target) => target.poolId === pool.id).length;
      expect(count, pool.id).toBeGreaterThanOrEqual(8);
      expect(count, pool.id).toBeLessThanOrEqual(12);
    }
  });

  it("스킬이 실제로 있고 한 스킬은 한 대상에만 든다", () => {
    const seen = new Set<string>();
    for (const target of SKILL_SECRET_TARGETS) {
      expect(target.skillIds.length, target.id).toBeGreaterThan(0);
      expect(target.id, target.name).toBe(target.skillIds[0]);
      for (const skillId of target.skillIds) {
        expect(V2_SKILLS[skillId], skillId).toBeDefined();
        expect(skillId.startsWith("mob_"), skillId).toBe(false);
        expect(seen.has(skillId), skillId).toBe(false);
        seen.add(skillId);
      }
    }
    expect(new Set(SKILL_SECRET_TARGETS.map((target) => target.id)).size).toBe(130);
    expect(new Set(SKILL_SECRET_TARGETS.map((target) => target.name)).size).toBe(130);
  });

  it("계열은 낮은 단계부터 높은 단계 순이다", () => {
    const armor = skillSecretTargetOfSkill("v2c_swordsaint_armorinsight3");
    expect(armor?.name).toBe("갑주 간파 계열");
    expect(armor?.skillIds).toEqual([
      "v2c_veteran_armorinsight",
      "v2c_swordmaster_armorinsight2",
      "v2c_swordsaint_armorinsight3",
    ]);
    expect(skillSecretTarget("v2c_warrior_might")?.skillIds).toEqual([
      "v2c_warrior_might",
      "v2c_squire_might",
      "v2c_sensei_ironbody",
    ]);
    expect(skillSecretTargetOfSkill("v2c_unknown")).toBeUndefined();
  });

  it("계열 대상에는 이름이 같은 단계가 빠짐없이 든다(건의 #965)", () => {
    const baseName = (name: string) => name.replace(/ (?:I|II|III|IV|V)$/, "");
    for (const target of SKILL_SECRET_TARGETS) {
      if (!target.name.endsWith(" 계열")) continue;
      const names = new Set(target.skillIds.map((skillId) => baseName(V2_SKILLS[skillId].name)));
      const missing = Object.values(V2_SKILLS)
        .filter((skill) => !skill.id.startsWith("mob_") && names.has(baseName(skill.name)))
        .filter((skill) => !target.skillIds.includes(skill.id))
        .map((skill) => skill.name);
      expect(missing, target.name).toEqual([]);
    }
  });
});

describe("기존 36종의 대상", () => {
  it("종류 ID가 그대로이고 종류표의 맨 앞에 있다", () => {
    expect(SKILL_SECRET_KINDS.slice(0, 36).map((kind) => kind.id)).toEqual(LEGACY_IDS);
  });

  it("대상 36개에 하나씩 매달린다", () => {
    const targetIds = LEGACY_IDS.map((id) => skillSecretKind(id)!.targetId);
    expect(new Set(targetIds).size).toBe(36);
    for (const id of LEGACY_IDS) {
      const kind = skillSecretKind(id)!;
      const target = skillSecretTarget(kind.targetId);
      expect(target, id).toBeDefined();
      expect(kind.poolId, id).toBe(target!.poolId);
      expect(kind.frame, id).toEqual({ frame: "custom" });
    }
  });

  it("계열로 넓어진 종류는 계열의 모든 단계에 걸린다", () => {
    expect(skillSecretKindSkillIds(skillSecretKind("ganpa")!)).toEqual([
      "v2c_veteran_armorinsight",
      "v2c_swordmaster_armorinsight2",
      "v2c_swordsaint_armorinsight3",
    ]);
    expect(skillSecretKindSkillIds(skillSecretKind("heungeum")!)).toHaveLength(4);
    expect(skillSecretKindSkillIds(skillSecretKind("jamyeong")!)).toEqual([
      "v2c_phantom_stealth",
      "v2c_nightshade_cloak",
    ]);
    expect(skillSecretKind("ganpa")!.ruleText).toBe(
      "갑주 간파가 마법 공격에도 걸려 적 마법 방어가 n% 줄어듭니다.",
    );
  });

  it("전환형과 강화형 자리가 종류표와 같다", () => {
    expect(skillSecretKind("gyeolsa")!.type).toBe("boost");
    expect(skillSecretKind("bungnak")!.type).toBe("convert");
    expect(skillSecretKind("ambyeok")!.type).toBe("convert");
    expect(skillSecretKind("ilseom")!.type).toBe("boost");
  });
});

describe("계열을 두 단계 장착했을 때", () => {
  it("가장 높은 단계 하나에 걸린다", () => {
    const ganpa = skillSecretKind("ganpa")!;
    expect(
      activeSkillSecretTargetSkill(ganpa, ["v2c_swordsaint_armorinsight3", "v2c_veteran_armorinsight"]),
    ).toBe("v2c_swordsaint_armorinsight3");
    expect(activeSkillSecretTargetSkill(ganpa, ["v2c_veteran_armorinsight"])).toBe(
      "v2c_veteran_armorinsight",
    );
    expect(activeSkillSecretTargetSkill(ganpa, ["v2c_warrior_might"])).toBeUndefined();
  });

  it("마력 해체 II만 장착해도 걸리고, I과 함께 장착하면 II에만 걸린다(건의 #965)", () => {
    const equipped = equipSkillSecret(saveWith(item("a", "gwanma")), 0, "a");
    if (!equipped.ok) throw new Error("equip");
    const onSecond = [{ kindId: "gwanma", value: 5, skillId: "v2c_arcanist_magicdismantle2" }];
    expect(activeSkillSecretEffects(equipped.save, ["v2c_arcanist_magicdismantle2"])).toEqual(onSecond);
    expect(
      activeSkillSecretEffects(equipped.save, ["v2c_sage_magicdismantle", "v2c_arcanist_magicdismantle2"]),
    ).toEqual(onSecond);
  });

  it("전투 효과에 실제로 걸린 스킬이 실린다", () => {
    const equipped = equipSkillSecret(saveWith(item("a", "ganpa")), 0, "a");
    if (!equipped.ok) throw new Error("equip");
    expect(
      activeSkillSecretEffects(equipped.save, ["v2c_veteran_armorinsight", "v2c_swordsaint_armorinsight3"]),
    ).toEqual([{ kindId: "ganpa", value: 5, skillId: "v2c_swordsaint_armorinsight3" }]);
    expect(activeSkillSecretEffects(equipped.save, ["v2c_warrior_might"])).toEqual([]);
  });
});

describe("같은 대상의 룬", () => {
  it("한 칸에만 낄 수 있다", () => {
    const first = equipSkillSecret(saveWith(item("a", "samchim"), item("b", "samchim")), 0, "a");
    if (!first.ok) throw new Error("equip");
    expect(equipSkillSecret(first.save, 1, "b")).toEqual({ ok: false, error: "same_target" });
  });
});
