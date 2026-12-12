// 붉은 광전사 무리의 전용 처리.
import { V2_STAT_KEYS, type V2StatKey } from "@/adventure/data/v2/v2StatKeys";
import type { PlayerCombat } from "../engineState";
import { skillSecretValue } from "../skillSecretEffects";

/** 극일·일극: 가장 많이 기른 능력치. 같으면 능력치 순서가 앞선 쪽이다. */
export function topGrownStat(grown: Partial<Record<V2StatKey, number>> | undefined): V2StatKey {
  let top: V2StatKey = V2_STAT_KEYS[0];
  for (const key of V2_STAT_KEYS) {
    if ((grown?.[key] ?? 0) > (grown?.[top] ?? 0)) top = key;
  }
  return top;
}

/** 육합: 여섯 능력치 가운데 가장 낮은 값 ÷ 가장 높은 값만큼 스킬 피해 +n%. 전투 시작 전에 한 번 적용한다. */
export function balancedStatsSecretStats(player: PlayerCombat): PlayerCombat {
  const yukhap = skillSecretValue(player.skillSecrets, "yukhap");
  if (yukhap === undefined) return player;
  const stats = [player.strStat, player.dexStat, player.vitStat, player.intStat, player.spiStat, player.lukStat]
    .map((value) => Math.max(0, value ?? 0));
  const highest = Math.max(...stats);
  const bonus = highest > 0 ? (yukhap * Math.min(...stats)) / highest : 0;
  if (bonus <= 0) return player;
  return {
    ...player,
    physicalSkillDamagePct: (player.physicalSkillDamagePct ?? 0) + bonus,
    magicSkillDamagePct: (player.magicSkillDamagePct ?? 0) + bonus,
  };
}
