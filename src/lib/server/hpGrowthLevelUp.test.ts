import { describe, expect, it } from "vitest";
import { applyHuntProficiency } from "@/app/api/v2/dungeon/hunt/huntProficiency";
import { applyExpTomeGrant } from "./expTomeGrant";
import { applyLevelTargetGrant } from "./levelTargetGrant";

// 전사 숙련 120만: 여섯 스탯의 (숙련 ÷ 20만) 평균이 2라서 단계 하나가 레벨업 HP 범위를 2 올린다(statGrowth.hpStages.test.ts).
const proficiencyRaw = () => ({
  groups: { warrior: { tier: 1, cultivations: 0, cumLevel: 1_200_000 } },
  jobCumLevel: { warrior: 1_200_000 },
  lifeResourceGrowth: { version: 2, rolledLevel: 1, baseHp: 300, baseMp: 150, gainedHp: 0, gainedMp: 0 },
});
const character = { class: "warrior", level: 1, exp: 0 };

describe("레벨업 경로마다 HP 성장 단계를 반영한다", () => {
  it("사냥", () => {
    const run = (hpGrowthStages?: number) => applyHuntProficiency({
      won: false, depth: 1, charSave: character, proficiencyRaw: proficiencyRaw(), equippedSkills: [], proficiencyChancePct: 0,
      levelsGained: 3, rng: () => 0, ...(hpGrowthStages === undefined ? {} : { hpGrowthStages }),
    });
    const base = run();
    expect(run(0).hpGain).toBe(base.hpGain);
    expect(run(2).hpGain).toBe(base.hpGain + 3 * 4);
    expect(run(2).mpGain).toBe(base.mpGain);
    expect(run(2).nextProficiency?.lifeResourceGrowth?.gainedHp).toBe(base.hpGain + 12);
  });

  it("경험치 책", () => {
    const run = (hpGrowthStages?: number) => applyExpTomeGrant(character, proficiencyRaw(), 100, () => 0, hpGrowthStages);
    const base = run();
    expect(base.levelsGained).toBeGreaterThan(0);
    expect(run(0).hpGain).toBe(base.hpGain);
    expect(run(2).hpGain).toBe(base.hpGain + base.levelsGained * 4);
    expect(run(2).mpGain).toBe(base.mpGain);
  });

  it("레벨 목표 지급", () => {
    const run = (hpGrowthStages?: number) => applyLevelTargetGrant(character, proficiencyRaw(), 6, () => 0, hpGrowthStages);
    const base = run();
    expect(base.levelsGained).toBe(5);
    expect(run(0).hpGain).toBe(base.hpGain);
    expect(run(5).hpGain).toBe(base.hpGain + 5 * 10);
    expect(run(5).mpGain).toBe(base.mpGain);
  });
});

describe("상태 묶음의 레벨업 HP 범위 표시", () => {
  it("저장된 단계 수만큼 현재·다음 생 범위가 올라간다", async () => {
    const { proficiencySection } = await import("@/app/api/v2/me/state/stateSections");
    const base = proficiencySection(proficiencyRaw(), character);
    const staged = proficiencySection(proficiencyRaw(), character, 2);
    expect(staged.lifeResourceGrowth.currentRanges.hpPerLevel.min).toBe(base.lifeResourceGrowth.currentRanges.hpPerLevel.min + 4);
    expect(staged.lifeResourceGrowth.nextRejobRanges.hpPerLevel.min).toBe(base.lifeResourceGrowth.nextRejobRanges.hpPerLevel.min + 4);
    expect(staged.lifeResourceGrowth.currentRanges.mpPerLevel).toEqual(base.lifeResourceGrowth.currentRanges.mpPerLevel);
  });
});
