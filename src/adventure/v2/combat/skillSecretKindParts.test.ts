// 종류표의 부품(패시브 연산·효과 연산·수정자)이 대상 스킬 정의와 맞는지 전 종류에 대해 본다.
//   무리별 시험은 전용 종류만 다룬다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { SecretCondition } from "@/adventure/data/v2/skillSecretFrames";
import { LEGACY_SKILL_SECRET_KINDS } from "@/adventure/data/v2/skillSecretKinds/legacy";
import { SKILL_SECRET_KINDS, skillSecretKindSkillIds } from "@/adventure/data/v2/skillSecrets";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { applySecretEffectOps, applySecretPassiveOps } from "./skillSecretFrameDefinitions";

const legacyIds = new Set<string>(LEGACY_SKILL_SECRET_KINDS.map((kind) => kind.id));
const added = SKILL_SECRET_KINDS.filter((kind) => !legacyIds.has(kind.id));

const read = (root: unknown, key: string): unknown =>
  key.split(".").reduce<unknown>((cursor, part) => (cursor as Record<string, unknown> | undefined)?.[part], root);

/** 넣지 않는 효과(설계 4.2): 행동 속도, 회복량, 흡혈을 키우는 수치. */
const BANNED_PASSIVE_KEYS = /spd|haste|healPowerPct|lifestealPct|statPct\.dex$|stat\.dex$/i;
const SKILL_ATTACKS = new Set(["skill", "physicalSkill", "magicSkill"]);

const usesFlag = (when: SecretCondition | undefined): boolean =>
  !!when && (when.kind === "flag" || (when.kind === "all" && when.of.some(usesFlag)));

/** 카탈로그 패시브 어딘가에 실제로 쓰이는 수치 자리(묶음은 "statPct.str"처럼 점으로 잇는다). */
const KNOWN_PASSIVE_KEYS = new Set<string>(["physicalDefPct"]);
for (const def of Object.values(V2_SKILLS)) {
  for (const [key, value] of Object.entries(def.passive ?? {})) {
    if (typeof value === "object" && value !== null) {
      for (const inner of Object.keys(value)) KNOWN_PASSIVE_KEYS.add(`${key}.${inner}`);
    } else KNOWN_PASSIVE_KEYS.add(key);
  }
}

describe("틀 종류의 부품", () => {
  it("패시브 연산이 쓰는 자리는 전투가 실제로 읽는 수치다(오타 방지)", () => {
    for (const kind of added) {
      for (const op of kind.frame.passive ?? []) {
        if (op.op === "focusStat") continue;
        expect(KNOWN_PASSIVE_KEYS.has(op.key), `${kind.id} ${op.key}`).toBe(true);
        if (op.op === "move") expect(KNOWN_PASSIVE_KEYS.has(op.to), `${kind.id} ${op.to}`).toBe(true);
      }
    }
  });

  it("패시브 연산이 대상 스킬의 패시브에 있는 수치를 고치고, 끼면 실제로 달라진다", () => {
    for (const kind of added) {
      const ops = kind.frame.passive;
      if (!ops) continue;
      for (const skillId of skillSecretKindSkillIds(kind)) {
        const passive = V2_SKILLS[skillId].passive;
        expect(passive, `${kind.id} ${skillId}`).toBeDefined();
        for (const op of ops) {
          if (op.op === "focusStat") {
            expect(read(passive, "statPct"), `${kind.id} ${skillId} statPct`).toBeDefined();
            continue;
          }
          if (op.op === "drop" || op.op === "scale" || op.op === "scaleToN" || op.op === "move") {
            expect(read(passive, op.key), `${kind.id} ${skillId} ${op.key}`).toBeDefined();
          }
          if (op.op === "set" || op.op === "add" || op.op === "const") {
            expect(BANNED_PASSIVE_KEYS.test(op.key), `${kind.id} ${op.key}`).toBe(false);
          }
        }
        expect(applySecretPassiveOps(passive!, ops, kind.ranges.apex[1], { grown: { str: 1 } }), `${kind.id} ${skillId}`).not.toEqual(passive);
      }
    }
  });

  it("효과 연산이 대상 스킬에 있는 효과를 고치고, 끼면 실제로 달라진다", () => {
    for (const kind of added) {
      const ops = kind.frame.effects;
      if (!ops) continue;
      for (const skillId of skillSecretKindSkillIds(kind)) {
        const effects = V2_SKILLS[skillId].effects;
        for (const op of ops) {
          if (op.op === "remove" || op.op === "set" || op.op === "scale") {
            expect(effects.some((effect) => effect.kind === op.kind), `${kind.id} ${skillId} ${op.kind}`).toBe(true);
          }
          if (op.op === "damagePct") {
            expect(effects.some((effect) => effect.kind === "damage"), `${kind.id} ${skillId}`).toBe(true);
          }
          if (op.op === "add") {
            expect(["selfHaste", "heal", "healFromDamage", "selfRegen"], `${kind.id} add`).not.toContain(op.effect.kind);
          }
        }
        expect(applySecretEffectOps(effects, ops, kind.ranges.apex[1]), `${kind.id} ${skillId}`).not.toEqual(effects);
      }
    }
  });

  it("표시 조건을 단 수정자는 스킬에만 걸린다", () => {
    for (const kind of added) {
      for (const mod of kind.frame.modifiers ?? []) {
        if (usesFlag(mod.when)) expect(SKILL_ATTACKS.has(mod.attack ?? ""), kind.id).toBe(true);
      }
    }
  });

  it("부품이 없는 종류는 전투 코드에 전용 처리가 있다", () => {
    const dir = join(process.cwd(), "src/adventure/v2/combat");
    const sources = readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => readFileSync(join(dir, name), "utf8"))
      .join("\n");
    for (const kind of added) {
      const { passive, effects, modifiers } = kind.frame;
      if (passive?.length || effects?.length || modifiers?.length) continue;
      expect(sources.includes(`"${kind.id}"`), `${kind.id}: 전용 처리 없음`).toBe(true);
    }
  });

  it("문장에 수치 자리가 있고 등급 범위가 등급 순서대로다", () => {
    for (const kind of added) {
      expect(kind.ruleText, kind.id).toMatch(/(?<![A-Za-z])n(?![A-Za-z])/);
      expect(kind.effectText(kind.ranges.high[1]), kind.id).toContain(String(kind.ranges.high[1]));
      expect(kind.ranges.low[1], kind.id).toBeLessThan(kind.ranges.mid[0]);
      expect(kind.ranges.mid[1], kind.id).toBeLessThan(kind.ranges.high[0]);
      expect(kind.ranges.high[1], kind.id).toBeLessThan(kind.ranges.apex[0]);
    }
  });
});
