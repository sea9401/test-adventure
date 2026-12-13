import type { PlayerCombat } from "./engineState";
/**
 * 반격 원량에 더하는 활력·방어력 몫. ATK 보정과 별개로 활력·방어 버프 배율을 적용하고, 반사 증폭과 상대 방어 계산 전에 더한다.
 * 방어력 몫(2026-12-13)은 전투 시작 방어력 × 계수이며, 계수가 없으면(반격 계열 미장착) 0이다.
 */
export function martialCounterVitality(player: PlayerCombat, vitMultiplier = 1): number {
  const multiplier = Math.max(0, vitMultiplier);
  return Math.floor(Math.max(0, player.vitStat ?? 0) * Math.max(0, player.passiveCounterVitCoef ?? 0) * multiplier)
    + Math.floor(Math.max(0, player.def ?? 0) * Math.max(0, player.passiveCounterDefCoef ?? 0) * multiplier);
}
export function canMartialCounterHit(player: PlayerCombat, hpDamage: number, shieldDamage: number, barrierDamage = 0): boolean {
  return hpDamage > 0 || ((player.passiveCounterVitCoef ?? 0) > 0 && shieldDamage + barrierDamage > 0);
}
