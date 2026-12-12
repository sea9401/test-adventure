// 재생 군체 무리의 전용 처리.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { skillSecretValue } from "../skillSecretEffects";

type Secrets = readonly SkillSecretCombatEffect[] | undefined;

/** 성축: 성역 선포가 행동마다 주는 성력(없으면 undefined = 원래대로 10과 회복). */
export function sanctuaryPowerGain(secrets: Secrets): number | undefined {
  return skillSecretValue(secrets, "seongchuk");
}

/**
 * 회복 스킬 한 번이 주는 비결 보호막.
 *   성막·포만(원시 포식): 넘친 회복량의 n%. 자광·명의: 심판의 빛·현장 처치가 실제로 회복한 체력의 n%. 호신: 회복량(산출값)의 n%.
 *   심판의 빛은 잃은 체력의 일부를 회복해 넘치지 않으므로 자광은 회복한 양을 기준으로 한다.
 */
export function healSecretShield(
  secrets: Secrets,
  heal: { skillId?: string | null; calculated: number; actual: number },
): number {
  if (!secrets || secrets.length === 0 || heal.calculated <= 0) return 0;
  const overflow = Math.max(0, heal.calculated - heal.actual);
  const poman = heal.skillId === "v2c_primalpredator_primalfeast" ? (skillSecretValue(secrets, "poman") ?? 0) : 0;
  const seongmak = (skillSecretValue(secrets, "seongmak") ?? 0) + poman;
  const jagwang = heal.skillId === "v2c_templar_smite" ? (skillSecretValue(secrets, "jagwang") ?? 0) : 0;
  const hosin = skillSecretValue(secrets, "hosin") ?? 0;
  const myeongui = heal.skillId === "v2c_fieldmedic_treatment" ? (skillSecretValue(secrets, "myeongui") ?? 0) : 0;
  return (
    Math.floor((overflow * seongmak) / 100) +
    Math.floor((Math.max(0, heal.actual) * (jagwang + myeongui)) / 100) +
    Math.floor((heal.calculated * hosin) / 100)
  );
}
