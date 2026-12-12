import { applyEmblemLevelGrowth } from "@/lib/server/emblemLevelGrowth";
import { applyExpGain } from "@/lib/leveling";
import { parseV2Class, tier1ClassOf } from "@/adventure/data/v2/classes";
import {
  parseProficiencyForChar,
  setGrown,
  effectiveLevelCap,
  type V2ProficiencyState,
} from "@/adventure/data/v2/proficiency";
import {
  lifeResourceRangesForProficiency,
  rollLevelGrowth,
} from "@/adventure/data/v2/statGrowth";
import { rollLifeResourceLevels } from "@/adventure/data/v2/lifeResourceGrowth";
import { V2_STAT_KEYS } from "@/adventure/data/v2/v2StatKeys";
import { v2LevelGrowthHpMp } from "@/lib/server/derivePlayerCombatV2";

// 「경험치의 비약」(테스트 전용 레어맵) 1회 사용 시 지급하는 EXP.
export const EXP_TOME_GRANT = 1_000_000;

export type ExpTomeGrantResult = {
  level: number;
  exp: number;
  levelsGained: number;
  proficiency: V2ProficiencyState;
  hpGain: number;
  mpGain: number;
};

// hunt 라우트의 레벨업 블록(EXP → 레벨 → 랜덤 스탯 성장)을 그대로 재현한다.
// 테스트용 EXP 묘약이 "한 판 사냥처럼" 캐릭터를 키우도록 — 같은 원시 함수(applyExpGain ·
// rollLevelGrowth)를 써서 동작을 일치시킨다. 라이브 hunt 라우트는 건드리지 않는다.
//   - 레벨 캡: 코어루프 on = 단일 캡, off = 차수 캡(effectiveLevelCap 이 플래그 처리).
//   - 직업 숙련도는 사냥 승리 보상이라 EXP 묘약으로 오르지 않는다.
export function applyExpTomeGrant(
  charSave: {
    class?: unknown;
    level?: number;
    exp?: number;
    specChoice?: unknown;
    emblems?: unknown;
  },
  proficiencyRaw: unknown,
  grant: number = EXP_TOME_GRANT,
  rand: () => number = Math.random,
  /** 열린 HP 성장 단계 수(레벨업 HP 범위에 반영). */
  hpGrowthStages: number = 0,
): ExpTomeGrantResult {
  const playerClass = parseV2Class(charSave.class);
  const group = tier1ClassOf(playerClass);
  let prof = parseProficiencyForChar(proficiencyRaw, charSave);

  // 레벨 캡 입력 — hunt 와 동일하게 prof.groups[현직군].tier ?? 1 을 넘긴다.
  // 코어루프 on 에서는 effectiveLevelCap 이 단일 캡으로 평탄화하고, 무직은 만렙 캡을 쓴다.
  const classTier = group === "none" ? 4 : (prof.groups[group]?.tier ?? 1);
  const levelCap = effectiveLevelCap(group === "none" ? 4 : classTier);

  const curLevel = Math.max(1, charSave.level ?? 1);
  const curExp = Math.max(0, charSave.exp ?? 0);
  const expResult = applyExpGain(curLevel, curExp, grant, levelCap);
  let hpGain = 0;
  let mpGain = 0;

  if (expResult.levelsGained > 0) {
    // 레벨업 수만큼 랜덤 스탯 성장 굴림 — 무직 포함 모든 직군 적용(hunt 와 동일).
    const grownBefore = prof.grown;
    let grown = grownBefore;
    let emblemHp = 0;
    let emblemMp = 0;
    for (let i = 0; i < expResult.levelsGained; i++) {
      grown = rollLevelGrowth(grown, playerClass, prof, rand);
      const emblem = applyEmblemLevelGrowth({ proficiency: setGrown(prof, grown), emblems: charSave.emblems, levelsGained: 1, rng: rand });
      prof = emblem.proficiency;
      grown = prof.grown;
      emblemHp += emblem.gained.hp;
      emblemMp += emblem.gained.mp;
    }
    prof = setGrown(prof, grown);
    if (prof.lifeResourceGrowth) {
      const rolled = rollLifeResourceLevels(
        prof.lifeResourceGrowth,
        curLevel,
        expResult.levelsGained,
        lifeResourceRangesForProficiency(prof, prof.lifeResourceGrowth.version, hpGrowthStages),
        rand,
      );
      prof = { ...prof, lifeResourceGrowth: rolled.record };
      hpGain = rolled.hpGain;
      mpGain = rolled.mpGain;
    } else {
      const statGains = Object.fromEntries(
        V2_STAT_KEYS.map((stat) => [
          stat,
          Math.max(0, (grown[stat] ?? 0) - (grownBefore[stat] ?? 0)),
        ]),
      ) as Record<(typeof V2_STAT_KEYS)[number], number>;
      const legacy = v2LevelGrowthHpMp({
        levelsGained: expResult.levelsGained,
        strGained: statGains.str,
        vitGained: statGains.vit,
        intGained: statGains.int,
      });
      hpGain = legacy.hp;
      mpGain = legacy.mp;
    }
    hpGain += emblemHp;
    mpGain += emblemMp;
  }

  return {
    level: expResult.level,
    exp: expResult.exp,
    levelsGained: expResult.levelsGained,
    proficiency: prof,
    hpGain,
    mpGain,
  };
}
