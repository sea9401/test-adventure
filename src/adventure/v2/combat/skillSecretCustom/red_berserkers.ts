// 붉은 광전사 무리의 전용 처리.
import type { PlayerCombat } from "../engineState";
import { skillSecretValue } from "../skillSecretEffects";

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
