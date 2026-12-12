// 마력 결계 무리의 전용 처리. 엔진은 skillSecretHooks.ts를 거쳐 부른다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { MAGIC_VULN_STACK_CAP } from "@/adventure/data/v2/v2CombatConstants";
import { combatRandom } from "../combatRandom";
import type { PlayerCombat } from "../engineState";
import { skillSecretValue } from "../skillSecretEffects";

type Secrets = readonly SkillSecretCombatEffect[] | undefined;

/** 심흉: 마법취약이 쌓이는 상한. */
export const SIMHYUNG_STACK_CAP = 5;
/** 응역: 영역 안정이 쌓이는 상한. */
export const EUNGYEOK_STABILITY_CAP = 2;
/** 정좌: 이 비율 이하의 MP에서 명상 회복량이 바뀐다. */
export const JEONGJWA_MP_RATIO = 0.5;

/** 심흉: 마법취약 상한 10 → 5. */
export function magicVulnStackCap(secrets: Secrets): number {
  return skillSecretValue(secrets, "simhyung") !== undefined ? SIMHYUNG_STACK_CAP : MAGIC_VULN_STACK_CAP;
}

/** 삼중 결계가 전투 동안 들고 다니는 비결 수치(응역·불괴). 없으면 undefined. */
export type TripleWardSecret = { stabilityCap?: number; stabilityPct?: number; keepChancePct?: number };

export function tripleWardSecret(secrets: Secrets): TripleWardSecret | undefined {
  const eungyeok = skillSecretValue(secrets, "eungyeok");
  const bulgoe = skillSecretValue(secrets, "bulgoe");
  if (eungyeok === undefined && bulgoe === undefined) return undefined;
  return {
    ...(eungyeok !== undefined ? { stabilityCap: EUNGYEOK_STABILITY_CAP, stabilityPct: eungyeok } : {}),
    ...(bulgoe !== undefined ? { keepChancePct: bulgoe } : {}),
  };
}

/** 마류: 마나 실드 경감률 절반. 재막: 마나 실드 내구도 +n%. 전투 시작 전에 한 번 적용한다. */
export function manaBarrierSecretStats(player: PlayerCombat): PlayerCombat {
  let next = player;
  if (skillSecretValue(player.skillSecrets, "maryu") !== undefined) {
    next = {
      ...next,
      magicBarrierAbsorbPct: (next.magicBarrierAbsorbPct ?? 0) / 2,
      magicBarrierPvpAbsorbPct: (next.magicBarrierPvpAbsorbPct ?? 0) / 2,
    };
  }
  const jaemak = skillSecretValue(player.skillSecrets, "jaemak");
  if (jaemak !== undefined && next.magicBarrierMax) {
    next = { ...next, magicBarrierMax: Math.floor(next.magicBarrierMax * (1 + jaemak / 100)) };
  }
  return next;
}

/**
 * 정좌: MP가 절반 이하일 때 n% 확률로 명상의 회복 비율이 두 배가 된다. 확률은 여기서 굴린다(시전 정산에서 한 번만 부른다).
 * 회복 비율 자체를 올리면 "명상 한 번으로 다음 스킬 값을 채우는" 빌드가 가장 낮은 값에서도 계단처럼 강해져서 확률로 둔다.
 */
export function meditateRestorePct(basePct: number, skillId: string, secrets: Secrets, mp: number, maxMp: number): number {
  if (skillId !== "v2c_mage_meditate") return basePct;
  const jeongjwa = skillSecretValue(secrets, "jeongjwa");
  if (jeongjwa === undefined || mp > maxMp * JEONGJWA_MP_RATIO) return basePct;
  return combatRandom() * 100 < jeongjwa ? basePct * 2 : basePct;
}

/** 귀류: 스킬이 치명타였으면 소비한 MP의 n%를 더한 MP(최대 MP까지). */
export function mpAfterSecretRefund(secrets: Secrets, mp: number, maxMp: number, mpSpent: number, critical: boolean): number {
  const gwiryu = critical ? skillSecretValue(secrets, "gwiryu") : undefined;
  return gwiryu === undefined || mpSpent <= 0 ? mp : Math.min(maxMp, mp + Math.floor((mpSpent * gwiryu) / 100));
}
