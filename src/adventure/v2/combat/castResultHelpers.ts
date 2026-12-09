// combatShared.ts에서 옮긴 시전 결과 보조 함수. combatShared가 그대로 다시 내보낸다.
import { COMBO_FINISHER_PERIOD } from "@/adventure/data/v2/v2CombatConstants";
import type { V2BuffMap, V2SkillBuffApply } from "./combatShared";

// 절초 — 평타와 액티브 다단타가 같은 누적 적중 카운터를 공유한다.
// 피해가 0 이하인 분배 타격은 로그에도 표시되지 않으므로 카운터에서도 제외한다.
export function applyComboFinisherToHits(
  rawHits: readonly number[],
  comboHitCount: number,
  bonusPct: number | undefined,
  period = COMBO_FINISHER_PERIOD,
): { hitDamages: number[]; nextComboHitCount: number } {
  const pct = bonusPct ?? 0;
  if (pct <= 0) {
    return { hitDamages: [...rawHits], nextComboHitCount: comboHitCount };
  }
  let nextComboHitCount = comboHitCount;
  const hitDamages = rawHits.map((hit) => {
    if (hit <= 0) return hit;
    nextComboHitCount += 1;
    if (nextComboHitCount % period !== 0) return hit;
    return Math.max(1, Math.floor(hit * (1 + pct / 100)));
  });
  return { hitDamages, nextComboHitCount };
}

// V2BuffMap 갱신 — selfBuff/enemyDebuff effect 의 결과를 stat 키에 박는다.
// 같은 stat 키에 새 entry 박히면 덮어쓰기 (refresh): pct/turns 새 값으로.
// turns 는 +1 박는다 — 다음 턴의 tickV2BuffMap 이 -1 하므로 정확히 N 턴 활성이 되려면 N+1 시드.
// (cd off-by-one 과 같은 패턴 — 매 player turn 진입 시 tick 후 cast/damage 계산.)
export function applyV2BuffsToMap(
  map: V2BuffMap,
  buffs: readonly V2SkillBuffApply[],
): V2BuffMap {
  if (buffs.length === 0) return map;
  const next: V2BuffMap = { ...map };
  for (const b of buffs) {
    next[b.stat] = { pct: b.pct, turns: b.turns + 1 };
  }
  return next;
}
