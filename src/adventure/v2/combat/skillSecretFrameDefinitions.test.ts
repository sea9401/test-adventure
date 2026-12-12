import { describe, expect, it } from "vitest";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SecretPassiveOp } from "@/adventure/data/v2/skillSecretFrames";
import { aggregateEquippedPassives, V2_SKILLS, type V2PassiveSkillEffect } from "@/adventure/data/v2/v2Skills";
import { applySecretPassiveOps, rewriteSecretPassive } from "./skillSecretFrameDefinitions";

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
