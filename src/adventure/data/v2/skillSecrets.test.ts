import { describe, expect, it } from "vitest";
import { UNEXPLORED_MONSTER_POOLS } from "./unexploredMonsterPools";
import { V2_SKILLS } from "./v2Skills";
import {
  SKILL_SECRET_GRADES,
  SKILL_SECRET_KINDS,
  isSkillSecretKindId,
  skillSecretKind,
  skillSecretKindSkillIds,
  skillSecretKindsForPool,
} from "./skillSecrets";
import { LEGACY_SKILL_SECRET_KINDS } from "./skillSecretKinds/legacy";

describe("비결 종류표", () => {
  it("12-10 첫 묶음 36종은 무리마다 3종이고 종류표의 맨 앞에 있다", () => {
    expect(LEGACY_SKILL_SECRET_KINDS).toHaveLength(36);
    expect(SKILL_SECRET_KINDS.slice(0, 36).map((kind) => kind.id)).toEqual(
      LEGACY_SKILL_SECRET_KINDS.map((kind) => kind.id),
    );
    expect(UNEXPLORED_MONSTER_POOLS).toHaveLength(12);
    for (const pool of UNEXPLORED_MONSTER_POOLS) {
      expect(LEGACY_SKILL_SECRET_KINDS.filter((kind) => kind.poolId === pool.id)).toHaveLength(3);
      expect(skillSecretKindsForPool(pool.id).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("대상 스킬이 실제로 있고 대상이 겹치지 않는다", () => {
    for (const kind of SKILL_SECRET_KINDS) {
      const skillIds = skillSecretKindSkillIds(kind);
      expect(skillIds.length, kind.id).toBeGreaterThan(0);
      for (const skillId of skillIds) {
        expect(V2_SKILLS[skillId], skillId).toBeDefined();
        expect(skillId.startsWith("mob_")).toBe(false);
      }
    }
    // 대상마다 전환형 하나, 강화형 하나까지다.
    const slots = SKILL_SECRET_KINDS.map((kind) => `${kind.targetId}:${kind.type}`);
    expect(new Set(slots).size).toBe(SKILL_SECRET_KINDS.length);
  });

  it("등급 범위가 겹치지 않고 높은 등급이 늘 낫다", () => {
    for (const kind of SKILL_SECRET_KINDS) {
      for (const grade of SKILL_SECRET_GRADES) {
        const [min, max] = kind.ranges[grade];
        expect(min, `${kind.id} ${grade}`).toBeLessThanOrEqual(max);
      }
      for (let index = 1; index < SKILL_SECRET_GRADES.length; index += 1) {
        const lower = kind.ranges[SKILL_SECRET_GRADES[index - 1]];
        const higher = kind.ranges[SKILL_SECRET_GRADES[index]];
        expect(lower[1], kind.id).toBeLessThan(higher[0]);
      }
    }
  });

  it("이름이 겹치지 않는다", () => {
    const names = SKILL_SECRET_KINDS.map((kind) => kind.name);
    expect(new Set(names).size).toBe(SKILL_SECRET_KINDS.length);
    expect(new Set(SKILL_SECRET_KINDS.map((kind) => kind.id)).size).toBe(SKILL_SECRET_KINDS.length);
    const skillNames = new Set(Object.values(V2_SKILLS).map((skill) => skill.name));
    for (const name of names) expect(skillNames.has(name), name).toBe(false);
  });

  it("범위 끝값이 단위에 맞는다", () => {
    for (const kind of SKILL_SECRET_KINDS) {
      for (const grade of SKILL_SECRET_GRADES) {
        for (const edge of kind.ranges[grade]) {
          const units = edge / kind.step;
          expect(Math.abs(units - Math.round(units)), `${kind.id} ${edge}`).toBeLessThan(1e-9);
        }
      }
    }
    expect(
      SKILL_SECRET_KINDS.filter((kind) => kind.step === 0.1).map((kind) => kind.id),
    ).toEqual(["hyeolhyang", "pungsik", "hyeolchwi", "chobyeon"]);
  });

  it("효과 문구에 수치가 들어간다", () => {
    for (const kind of SKILL_SECRET_KINDS) {
      const top = kind.ranges.high[1];
      expect(kind.effectText(top), kind.id).toContain(String(top));
    }
    expect(skillSecretKind("samchim")?.effectText(25)).toBe(
      "독침이 맞으면 25% 확률로 중독을 1중첩 더 겁니다.",
    );
  });

  it("종류 ID를 알아본다", () => {
    expect(isSkillSecretKindId("samchim")).toBe(true);
    expect(isSkillSecretKindId("nope")).toBe(false);
    expect(skillSecretKind("gyeolsa")?.targetId).toBe("v2c_ruinblade_limitstrike");
  });
});
