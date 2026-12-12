import { describe, expect, it } from "vitest";
import { ITEMS } from "../items";
import { MONSTERS } from "../monsters";
import { SKILL_SECRET_TARGETS } from "./skillSecretTargets";
import { UNEXPLORED_MONSTER_POOLS } from "./unexploredMonsterPools";
import { V2_EQUIPMENT } from "./v2EquipmentCatalog";
import { V2_MONSTERS } from "./v2Monsters";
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
    // 단위는 1 또는 0.1뿐이다. 측정에서 범위가 좁게 잡힌 종류는 0.1 단위를 쓴다(확정표: skillSecretBalanceComplete.test.ts).
    expect(new Set(SKILL_SECRET_KINDS.map((kind) => kind.step))).toEqual(new Set([1, 0.1]));
    expect(SKILL_SECRET_KINDS.filter((kind) => kind.step === 0.1).map((kind) => kind.id)).toEqual(
      expect.arrayContaining(["hyeolhyang", "pungsik", "hyeolchwi"]),
    );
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

describe("비결 종류표 전체(완성판)", () => {
  it("종류 260, 대상 130이고 대상마다 전환형 하나와 강화형 하나가 있다", () => {
    expect(SKILL_SECRET_KINDS).toHaveLength(260);
    expect(SKILL_SECRET_TARGETS).toHaveLength(130);
    for (const target of SKILL_SECRET_TARGETS) {
      const types = SKILL_SECRET_KINDS.filter((kind) => kind.targetId === target.id).map((kind) => kind.type).sort();
      expect(types, target.name).toEqual(["boost", "convert"]);
    }
  });

  it("무리마다 16~24종이다", () => {
    for (const pool of UNEXPLORED_MONSTER_POOLS) {
      const count = skillSecretKindsForPool(pool.id).length;
      expect(count, pool.id).toBeGreaterThanOrEqual(16);
      expect(count, pool.id).toBeLessThanOrEqual(24);
    }
  });

  it("이름이 스킬·장비·아이템·몬스터 이름과 겹치지 않는다", () => {
    const taken = new Set<string>();
    for (const catalog of [V2_SKILLS, V2_EQUIPMENT, ITEMS, V2_MONSTERS, MONSTERS]) {
      for (const entry of Object.values(catalog as Record<string, { name?: string } | undefined>)) {
        if (entry?.name) taken.add(entry.name);
      }
    }
    // 목록이 비어 검사가 헛돌지 않게 한다.
    expect(taken.size).toBeGreaterThan(1_000);
    expect(taken.has("독침")).toBe(true);
    for (const kind of SKILL_SECRET_KINDS) expect(taken.has(kind.name), kind.name).toBe(false);
  });

  it("규칙 문장에 수치 자리가 있다", () => {
    for (const kind of SKILL_SECRET_KINDS) {
      expect(kind.ruleText, kind.id).toMatch(/(?<![A-Za-z])n(?![A-Za-z])/);
    }
  });

  // 행동 속도·회복량·행동 지연은 비결로 키우지 않는다(설계 3.1·4.2). 버리거나 줄이는 것은 된다.
  it("틀의 부품이 행동 속도·회복량·행동 지연을 키우지 않는다", () => {
    const bannedKey = /spd|haste|healPowerPct|lifestealPct|statPct\.dex$|stat\.dex$/i;
    const bannedAdded = new Set(["selfHaste", "heal", "healFromDamage", "selfRegen", "enemyDelay"]);
    const bannedGrown = new Set(["selfHaste", "heal", "healFromDamage", "selfRegen", "enemyDelay"]);
    for (const kind of SKILL_SECRET_KINDS) {
      for (const op of kind.frame.passive ?? []) {
        if (op.op === "set" || op.op === "add" || op.op === "const" || op.op === "scaleToN") {
          expect(bannedKey.test(op.key), `${kind.id} ${op.key}`).toBe(false);
        }
        if (op.op === "move") expect(bannedKey.test(op.to), `${kind.id} ${op.to}`).toBe(false);
        if (op.op === "scale" && bannedKey.test(op.key)) expect(op.pct, `${kind.id} ${op.key}`).toBeLessThanOrEqual(100);
      }
      for (const op of kind.frame.effects ?? []) {
        if (op.op === "add") expect(bannedAdded.has(op.effect.kind), `${kind.id} ${op.effect.kind}`).toBe(false);
        if (op.op === "set" || op.op === "const") expect(bannedGrown.has(op.kind), `${kind.id} ${op.kind}`).toBe(false);
        if (op.op === "scale" && bannedGrown.has(op.kind)) {
          // 수치 n으로 키우는 것은 안 되고, 고정 비율로 줄이는 것만 된다.
          expect(op.pct, `${kind.id} ${op.kind}`).toBeDefined();
          expect((op.pct ?? 0) + (op.plus ?? 0), `${kind.id} ${op.kind}`).toBeLessThanOrEqual(100);
        }
      }
    }
  });
});
