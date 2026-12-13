// 그림자 추적자 무리의 전용 처리.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { PainSecret } from "../darkPriest";
import type { PlayerCombat } from "../engineState";
import { skillSecretValue } from "../skillSecretEffects";

type Secrets = readonly SkillSecretCombatEffect[] | undefined;

/** 흑약: 고통으로 유예하는 비율에 곱하는 값. */
export const HEUGYAK_DEFER_SCALE = 0.5;

/** 습영: 그림자 도약을 쓰면 다음 직접 피해 스킬을 확정 치명타로 예약한다(회피 뒤 확정 치명타와 같은 자리). */
export function secretCritPending<T extends { skillCritAfterEvadePending: boolean }>(
  flags: T,
  secrets: Secrets,
  castSkillId: string | null | undefined,
): T {
  if (castSkillId !== "v2c_shadow_shadowstep" || flags.skillCritAfterEvadePending) return flags;
  return skillSecretValue(secrets, "seubyeong") === undefined ? flags : { ...flags, skillCritAfterEvadePending: true };
}

/** 삼재: 힘·행운·민첩 가운데 가장 낮은 값 ÷ 가장 높은 값만큼 스킬 치명타 피해 +n%. 전투 시작 전에 한 번 적용한다. */
export function triadSecretStats(player: PlayerCombat): PlayerCombat {
  const samjae = skillSecretValue(player.skillSecrets, "samjae");
  if (samjae === undefined) return player;
  const stats = [player.strStat, player.lukStat, player.dexStat].map((value) => Math.max(0, value ?? 0));
  const highest = Math.max(...stats);
  const bonus = highest > 0 ? (samjae * Math.min(...stats)) / highest : 0;
  return bonus > 0 ? { ...player, skillCritDmgPct: (player.skillCritDmgPct ?? 0) + bonus } : player;
}

/** 검은 축복: 흑약(유예 비율 절반)·감내(저장 상한 = 최대 체력의 n%). 전투를 시작할 때 고통에 싣는다. */
export function painSecret(secrets: Secrets): PainSecret | undefined {
  if (skillSecretValue(secrets, "heugyak") !== undefined) return { deferScale: HEUGYAK_DEFER_SCALE };
  const gamnae = skillSecretValue(secrets, "gamnae");
  return gamnae === undefined ? undefined : { capPct: gamnae };
}
