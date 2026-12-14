// 빙결 군단 무리의 전용 처리.
import { EQUIPMENT_MAGIC_SKILL_CRIT_MAX_MULT } from "@/adventure/data/v2/skillCritical";
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import type { PlayerCombat } from "../engineState";
import { skillSecretValue } from "../skillSecretEffects";

type Secrets = readonly SkillSecretCombatEffect[] | undefined;

/** 완전식이 완성되는 단계 합계. */
const FORMULA_STAGES = 3;
/** 약식이 낮춘 단계 합계. */
export const YAKSIK_FORMULA_STAGES = 2;
/** 사냥·탑에서 완성 주문이 얻는 관통·피해 증가(%). 아레나 값은 이 값에 대한 비율로 따라간다. */
const FORMULA_PIERCE_PCT = 35;
const FORMULA_DAMAGE_PCT = 50;

/** 약식: 완전식이 합계 2단계로 완성된다. */
export function formulaStagesToComplete(secrets: Secrets): number {
  return skillSecretValue(secrets, "yaksik") === undefined ? FORMULA_STAGES : YAKSIK_FORMULA_STAGES;
}

/**
 * 완성 주문이 얻는 값. base는 엔진이 쓰던 값이다(사냥·탑 35/50/20, 아레나 20/30/12).
 *   정식: 관통이 n%. 약식: 피해 증가가 n%이고 다음 행동을 앞당기지 않는다.
 *   룬 수치는 소수 한 자리라 반올림하지 않는다(정수로 자르면 약식 하급이 0%, 정식 하급이 효과 없음이 된다).
 */
export function formulaBonus(kind: "pierce" | "damage" | "haste", base: number, secrets: Secrets): number {
  if (kind === "pierce") {
    const jeongsik = skillSecretValue(secrets, "jeongsik");
    return jeongsik === undefined ? base : (base * jeongsik) / FORMULA_PIERCE_PCT;
  }
  const yaksik = skillSecretValue(secrets, "yaksik");
  if (yaksik === undefined) return base;
  return kind === "haste" ? 0 : (base * yaksik) / FORMULA_DAMAGE_PCT;
}

/** 초변: 치명타 확률 1%마다 바뀌는 마법 스킬 치명타 피해(%). */
export const CHOBYEON_PCT_PER_CRIT = 0.5;

/**
 * 원초 증폭. 전투 시작 전에 한 번 적용한다.
 *   초변: 장비의 치명타 피해 대신 내 치명타 확률 1%마다 마법 스킬 치명타 피해 0.5%, 상한 n%.
 *     (수치를 변환율로 두면 치명타 확률이 높은 빌드가 가장 낮은 값에서도 상한에 닿아 등급이 뜻을 잃는다. 측정 보고서 참고)
 *   초극: 변환 상한이 n%p 늘어난다. 변환 곡선이 상한에 비례하므로 변환값도 같은 비율로 늘어난다.
 */
export function amplifySecretStats(player: PlayerCombat): PlayerCombat {
  const cap = EQUIPMENT_MAGIC_SKILL_CRIT_MAX_MULT * 100;
  const chobyeon = skillSecretValue(player.skillSecrets, "chobyeon");
  if (chobyeon !== undefined) {
    return { ...player, equipmentMagicSkillCritDmgPct: Math.min(chobyeon, Math.max(0, player.critChancePct ?? 0) * CHOBYEON_PCT_PER_CRIT) };
  }
  const chogeuk = skillSecretValue(player.skillSecrets, "chogeuk");
  const converted = player.equipmentMagicSkillCritDmgPct ?? 0;
  return chogeuk === undefined || converted <= 0
    ? player
    : { ...player, equipmentMagicSkillCritDmgPct: (converted * (cap + chogeuk)) / cap };
}

/**
 * 수련: 사냥 승리당 숙달 포인트 보너스. base는 장착한 패시브의 합이다.
 *   전념은 수련 몫을 거두고, 면려는 n% 확률로 하나 더 준다(면려를 낀 때만 굴린다).
 */
export function secretProfPerKillBonus(base: number, secrets: Secrets, rng: () => number): number {
  if (!secrets || secrets.length === 0) return base;
  if (skillSecretValue(secrets, "jeonnyeom") !== undefined) {
    return Math.max(0, base - (V2_SKILLS.v2c_none_diligence.passive?.profPerKillBonus ?? 0));
  }
  const myeollyeo = skillSecretValue(secrets, "myeollyeo");
  return myeollyeo !== undefined && rng() * 100 < myeollyeo ? base + 1 : base;
}
