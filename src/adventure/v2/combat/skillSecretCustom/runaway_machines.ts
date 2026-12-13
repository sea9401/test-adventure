// 폭주 기계 무리의 전용 처리.
import type { PlayerCombat } from "../engineState";
import { skillSecretValue } from "../skillSecretEffects";

/** 합기: 마법 공격력 ÷ 물리 공격력(1까지)만큼 물리 스킬 피해 +n%. 전투 시작 전에 한 번 적용한다. */
export function hybridSecretStats(player: PlayerCombat): PlayerCombat {
  const hapgi = skillSecretValue(player.skillSecrets, "hapgi");
  if (hapgi === undefined || player.atk <= 0) return player;
  const bonus = hapgi * Math.min(1, Math.max(0, player.magicAtk ?? 0) / player.atk);
  return bonus > 0 ? { ...player, physicalSkillDamagePct: (player.physicalSkillDamagePct ?? 0) + bonus } : player;
}
