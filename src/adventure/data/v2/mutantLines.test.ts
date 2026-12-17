import { describe, expect, it } from "vitest";
import {
  describeMutantLine,
  mutantLinePowerValue,
  type MutantLineMechanic,
} from "./mutantLines";

const CORES: MutantLineMechanic[] = [
  { husk: true, huskReductionPctPerLayer: 4, moltSpeedPct: 2 },
  { symbiont: true },
];

describe("변이자 세 갈래 선언", () => {
  it("선언이 없으면 점수가 0이다", () => {
    expect(mutantLinePowerValue(undefined, 2)).toBe(0);
    expect(mutantLinePowerValue({}, 2)).toBe(0);
  });

  it.each(CORES)("핵심 패시브는 1 SP로 떨어지지 않는다 %#", (core) => {
    // SP = round(0.7 + 3 × 점수 × 0.75)
    expect(Math.round(0.7 + 3 * 0.75 * mutantLinePowerValue(core, 0))).toBeGreaterThanOrEqual(3);
  });

  it("모든 효과가 점수를 올리고 칩에 수치를 남긴다", () => {
    const each: MutantLineMechanic[] = [
      { plantSpores: 2 }, { damagePctPerSpore: 8 },
      { detonate: { bloomDamagePct: 20 } }, { detonate: { bloomDamagePct: 0, healMaxHpPctPerSpore: 1 } },
      { sporeCapBonus: 2 }, { bloomHealMaxHpPctPerSpore: 1 }, { bloomMagicDefPiercePct: 20 },
      { bloomDamagePct: 15 }, { bloomHaste: { minSpores: 5, pct: 12 } }, { sporesRetained: 2 },
      { shed: { damagePct: 20, hastePct: 10 } }, { damagePctPerHusk: 10 }, { damagePctPerMolt: 10 },
      { fullMolt: { piercePct: 10 } }, { fullMolt: { hastePct: 10 } }, { fullMolt: { actualDamageHealPct: 10 } },
      { huskReductionPctPerLayer: 2 }, { moltSpeedPct: 2 }, { moltPhysicalSkillPct: 3 },
      { huskRegenActions: 5 }, { fullMoltPhysicalSkillPct: 10 }, { fullMoltDamageReductionPct: 6 },
      { bondGain: 1 }, { strikePct: 60 }, { bondSpend: { damagePctPerBond: 12, fullPiercePct: 8 } },
      { symbiont: true }, { strikeHastePct: 5 }, { strikeActualDamageHealPct: 15 }, { symbiontSpeedPct: 20 },
      { symbiontDamagePct: 25 }, { followUpPhysicalSkillPct: 8 }, { piercePct: 8 }, { castHastePct: 10 },
    ];
    for (const mechanic of each) {
      expect(mutantLinePowerValue(mechanic, 2), JSON.stringify(mechanic)).toBeGreaterThan(0);
      const chips = describeMutantLine(mechanic);
      expect(chips.length, JSON.stringify(mechanic)).toBeGreaterThan(0);
      expect(chips.join(" ")).not.toMatch(/[—*]|undefined|NaN/);
    }
  });
});
