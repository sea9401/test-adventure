import { describe, expect, it } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SecretEffectOp, SecretPassiveOp } from "@/adventure/data/v2/skillSecretFrames";
import { aggregateEquippedPassives, V2_SKILLS, type V2PassiveSkillEffect } from "@/adventure/data/v2/v2Skills";
import { skillSecretDefinition } from "./skillSecretDefinitions";
import {
  applySecretEffectOps,
  applySecretPassiveOps,
  rewriteSecretPassive,
  rewriteSecretSkillDefinition,
} from "./skillSecretFrameDefinitions";

const CHIVALRY = "v2c_paladin_might3"; // 기사도: 힘 10%, 방어력 10%
const BULWARK = "v2c_shieldman_vitality"; // 방벽: 방어력 10%
const MIGHT = "v2c_sensei_ironbody"; // 근력 III: 힘 20%

const passiveOf = (skillId: string) => V2_SKILLS[skillId as keyof typeof V2_SKILLS].passive!;

describe("패시브 고치기 연산", () => {
  it("버리고 얻기: 한 수치를 버리고 다른 수치를 n으로 둔다", () => {
    const ops: SecretPassiveOp[] = [{ op: "drop", key: "defPct" }, { op: "set", key: "statPct.str" }];
    expect(applySecretPassiveOps(passiveOf(CHIVALRY), ops, 14)).toEqual({ statPct: { str: 14 } });
  });

  it("나눠 바꾸기: 한 수치를 절반으로 하고 다른 수치에 n을 더한다", () => {
    const ops: SecretPassiveOp[] = [
      { op: "scale", key: "statPct.str", pct: 50 },
      { op: "add", key: "physicalSkillDamagePct" },
    ];
    expect(applySecretPassiveOps(passiveOf(MIGHT), ops, 4)).toEqual({
      statPct: { str: 10 },
      physicalSkillDamagePct: 4,
    });
  });

  it("넓히기: 수치를 원래의 n%로 하거나 n의 배수를 더한다", () => {
    const base: V2PassiveSkillEffect = { defPct: 20, maxHpPct: 10 };
    expect(applySecretPassiveOps(base, [{ op: "scaleToN", key: "defPct" }], 150)).toEqual({ defPct: 30, maxHpPct: 10 });
    expect(applySecretPassiveOps(base, [{ op: "add", key: "maxHpPct", factor: 0.5 }], 8)).toEqual({
      defPct: 20,
      maxHpPct: 14,
    });
    expect(applySecretPassiveOps(base, [{ op: "const", key: "maxHpPct", value: 3 }], 99)).toEqual({ defPct: 20, maxHpPct: 3 });
  });

  it("수치를 다른 자리로 옮긴다(물리·마법 방어 증가를 물리 방어에만 걸리는 몫으로)", () => {
    const ops: SecretPassiveOp[] = [
      { op: "move", key: "defPct", to: "physicalDefPct" },
      { op: "add", key: "physicalDefPct" },
    ];
    expect(applySecretPassiveOps({ defPct: 20 }, ops, 5)).toEqual({ physicalDefPct: 25 });
    expect(applySecretPassiveOps({ defPct: 20, physicalDefPct: 3 }, [ops[0]], 5)).toEqual({ physicalDefPct: 23 });
    const untouched = { maxHpPct: 3 };
    expect(applySecretPassiveOps(untouched, [ops[0]], 5)).toBe(untouched);
  });

  it("가장 많이 기른 능력치에 몰아 준다(focusStat)", () => {
    const harmony = { statPct: { str: 10, vit: 10, dex: 10 }, maxHpPct: 10 };
    expect(applySecretPassiveOps(harmony, [{ op: "focusStat", mode: "boost" }], 15, { grown: { str: 10, vit: 30, dex: 20 } })).toEqual({
      statPct: { str: 5, vit: 25, dex: 5 }, maxHpPct: 10,
    });
    // 민첩은 행동 속도에 닿아 고르지 않는다. 가장 많이 길렀어도 그다음 능력치에 몬다.
    expect(applySecretPassiveOps(harmony, [{ op: "focusStat", mode: "only" }], 30, { grown: { dex: 900, str: 5 } })).toEqual({
      statPct: { str: 30 }, maxHpPct: 10,
    });
    // 패시브가 올리는 능력치 가운데서만 고른다(가장 많이 기른 행운은 후보가 아니다).
    const rune = { statPct: { str: 14, int: 14 }, critPct: 5 };
    expect(applySecretPassiveOps(rune, [{ op: "focusStat", mode: "only" }], 22, { grown: { luk: 900, int: 200, str: 100 } })).toEqual({
      statPct: { int: 22 }, critPct: 5,
    });
    // 기른 능력치를 모르면(전투 밖 미리보기) 그대로 둔다.
    expect(applySecretPassiveOps(harmony, [{ op: "focusStat", mode: "only" }], 30)).toBe(harmony);
  });

  it("원래 정의를 건드리지 않는다", () => {
    const before = JSON.stringify(passiveOf(CHIVALRY));
    applySecretPassiveOps(passiveOf(CHIVALRY), [{ op: "drop", key: "statPct.str" }, { op: "set", key: "defPct" }], 30);
    expect(JSON.stringify(passiveOf(CHIVALRY))).toBe(before);
  });

  it("없는 수치를 버리거나 줄이면 그대로 둔다", () => {
    const base: V2PassiveSkillEffect = { defPct: 20 };
    expect(applySecretPassiveOps(base, [{ op: "drop", key: "statPct.vit" }, { op: "scale", key: "critPct", pct: 50 }], 5)).toEqual({ defPct: 20 });
  });
});

describe("패시브 집계에 끼워 넣기", () => {
  it("고치는 함수가 없으면 지금과 같다", () => {
    const equipped = [CHIVALRY, BULWARK, MIGHT] as never;
    expect(aggregateEquippedPassives(equipped, undefined, (_skillId, passive) => passive)).toEqual(
      aggregateEquippedPassives(equipped),
    );
  });

  it("한 스킬의 수치를 버려도 같은 수치를 주는 다른 스킬 몫은 남는다", () => {
    const equipped = [CHIVALRY, BULWARK] as never;
    expect(aggregateEquippedPassives(equipped).defPct).toBe(20);
    const rewritten = aggregateEquippedPassives(equipped, undefined, (skillId, passive) =>
      skillId === BULWARK ? applySecretPassiveOps(passive, [{ op: "drop", key: "defPct" }], 0) : passive,
    );
    expect(rewritten.defPct).toBe(10);
    expect(rewritten.statPct.str).toBe(10);
  });
});

describe("rewriteSecretPassive", () => {
  it("비결이 없거나 그 스킬에 걸린 틀 종류가 없으면 받은 객체를 그대로 돌려준다", () => {
    const passive = passiveOf(CHIVALRY);
    expect(rewriteSecretPassive(CHIVALRY as never, passive, undefined)).toBe(passive);
    expect(rewriteSecretPassive(CHIVALRY as never, passive, [])).toBe(passive);
    // 전용 종류(기존 36종)는 패시브를 틀로 고치지 않는다.
    expect(rewriteSecretPassive(CHIVALRY as never, passive, [skillSecretCombatEffect("ganpa", 8)])).toBe(passive);
  });
});

describe("액티브 효과 고치기 연산", () => {
  const TECTONIC = V2_SKILLS.v2c_earthmage_tectonic; // 지각진: 피해 + 행동 지연 + 보호막
  const RESCUE = V2_SKILLS.v2c_rescueexpert_rescue; // 긴급 구조: 회복 + 보호막

  it("효과를 빼고 다른 효과의 값을 n으로 둔다(전용으로 만든 암벽과 같은 결과)", () => {
    const ops: SecretEffectOp[] = [
      { op: "remove", kind: "enemyDelay" },
      { op: "set", kind: "shield", field: "pctMaxHp" },
    ];
    const legacy = skillSecretDefinition(TECTONIC, [skillSecretCombatEffect("ambyeok", 9)]);
    expect(applySecretEffectOps(TECTONIC.effects, ops, 9)).toEqual(legacy.effects);
  });

  it("직접 피해를 n%로 하고, 값을 비율로 줄이고, 효과를 더한다", () => {
    const scaled = applySecretEffectOps(TECTONIC.effects, [{ op: "damagePct" }], 120);
    expect(scaled.filter((effect) => effect.kind === "damage").every((effect) => effect.damagePct === 120)).toBe(true);
    expect(scaled).toHaveLength(TECTONIC.effects.length);

    const halved = applySecretEffectOps(RESCUE.effects, [{ op: "scale", kind: "heal", field: "pctLostHp", pct: 50 }], 0);
    const heal = RESCUE.effects.find((effect) => effect.kind === "heal")!;
    expect(halved.find((effect) => effect.kind === "heal")).toEqual({ ...heal, pctLostHp: (heal.pctLostHp ?? 0) / 2 });

    const added = applySecretEffectOps(
      RESCUE.effects,
      [
        { op: "remove", kind: "shield" },
        { op: "add", effect: { kind: "selfBuffPct", target: "damageReduction", pct: 0, turns: 3 }, field: "pct" },
      ],
      12,
    );
    expect(added.some((effect) => effect.kind === "shield")).toBe(false);
    expect(added.at(-1)).toEqual({ kind: "selfBuffPct", target: "damageReduction", pct: 12, turns: 3 });
  });

  it("원래 정의를 건드리지 않는다", () => {
    const before = JSON.stringify(TECTONIC.effects);
    applySecretEffectOps(TECTONIC.effects, [{ op: "remove", kind: "damage" }, { op: "set", kind: "shield", field: "turns" }], 7);
    expect(JSON.stringify(TECTONIC.effects)).toBe(before);
  });

  it("걸린 틀 종류가 없으면 받은 정의를 그대로 돌려준다", () => {
    expect(rewriteSecretSkillDefinition(TECTONIC, undefined)).toBe(TECTONIC);
    expect(rewriteSecretSkillDefinition(TECTONIC, [skillSecretCombatEffect("samchim", 30)])).toBe(TECTONIC);
    // 전용 종류는 틀 연산이 없으므로 전용 변환 결과가 그대로 나온다.
    const legacy = skillSecretDefinition(TECTONIC, [skillSecretCombatEffect("ambyeok", 9)]);
    expect(legacy.effects.some((effect) => effect.kind === "enemyDelay")).toBe(false);
  });

  it("효과 연산 scale의 plus는 n에 더한 비율을 쓴다(n% 늘어난다)", () => {
    const effects = [{ kind: "stackPayoffDamage", tag: "poison", statCoef: 0.3, perStackFlat: 60, scaling: "luk" }] as never;
    expect(applySecretEffectOps(effects, [{ op: "scale", kind: "stackPayoffDamage", field: "perStackFlat", plus: 100 }], 25)).toEqual([
      { kind: "stackPayoffDamage", tag: "poison", statCoef: 0.3, perStackFlat: 75, scaling: "luk" },
    ]);
  });
});
