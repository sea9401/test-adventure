// 정밀 사냥꾼 무리의 전용 처리.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import { V2_SKILLS, type V2SkillDefinition, type V2SkillEffect } from "@/adventure/data/v2/v2Skills";
import { MARKSMAN_INSIGHT_ACCURACY_THRESHOLD } from "@/adventure/data/v2/v2SkillsCommonCatalog";
import { combatRandom } from "../combatRandom";
import type { PlayerCombat } from "../engineState";
import { skillSecretValue } from "../skillSecretEffects";

type Secrets = readonly SkillSecretCombatEffect[] | undefined;
type BleedHunt = NonNullable<V2SkillDefinition["bleedHunt"]>;

export const SASI_LOG_TEXT = "[사시 비결] 네 번째 화살을 쏘았다.";

/** 심안: 적중도 초과분 100마다 스킬 치명타 피해 +n%. 공격력 전환은 패시브 연산이 뺀다. */
export function accuracySecretStats(player: PlayerCombat): PlayerCombat {
  const simyan = skillSecretValue(player.skillSecrets, "simyan");
  if (simyan === undefined) return player;
  const excess = Math.max(0, (player.accRating ?? 0) - MARKSMAN_INSIGHT_ACCURACY_THRESHOLD);
  const bonus = (excess * simyan) / 100;
  return bonus > 0 ? { ...player, skillCritDmgPct: (player.skillCritDmgPct ?? 0) + bonus } : player;
}

/** 일시: 연사의 화살을 한 발로 합치고 그 피해를 세 발 합계의 n%로 한다. */
export function ambushSecretDefinition(def: V2SkillDefinition, secrets: Secrets): V2SkillDefinition {
  const ilsi = skillSecretValue(secrets, "ilsi");
  const shots = def.effects.filter((effect) => effect.kind === "damage");
  if (ilsi === undefined || shots.length < 2) return def;
  const sum = (key: "statCoef" | "baseFlat" | "attackCoef" | "primaryStatCoef") =>
    shots.reduce((total, shot) => total + (shot[key] ?? 0), 0);
  const merged: V2SkillEffect = { ...shots[0], damagePct: ilsi };
  for (const key of ["statCoef", "baseFlat", "attackCoef", "primaryStatCoef"] as const) {
    if (shots.some((shot) => shot[key] !== undefined)) merged[key] = sum(key);
  }
  return { ...def, effects: [merged, ...def.effects.filter((effect) => effect.kind !== "damage")] };
}

/** 사시: 연사가 맞으면 n% 확률로 화살 한 발 몫(시전 피해 ÷ 화살 수)의 피해. 실패·비결 없음이면 0. */
export function sasiArrowDamage(
  castSkillId: string | null | undefined,
  secrets: Secrets,
  singleSkillDamage: number,
): number {
  if (castSkillId !== "v2c_ranger_ambush" || singleSkillDamage <= 0) return 0;
  const chance = skillSecretValue(secrets, "sasi");
  if (chance === undefined || combatRandom() * 100 >= chance) return 0;
  const arrows = V2_SKILLS.v2c_ranger_ambush.effects.filter((effect) => effect.kind === "damage").length;
  return Math.max(1, Math.round(singleSkillDamage / Math.max(1, arrows)));
}

/** 추흔: 추격 본능의 사냥 효과가 가속 대신 직접 물리 스킬 피해 +n%를 준다. */
export function secretBleedHunt(skillId: string, hunt: BleedHunt, secrets: Secrets): BleedHunt {
  const chuheun = skillId === "v2c_tracker_instinct" ? skillSecretValue(secrets, "chuheun") : undefined;
  if (chuheun === undefined) return hunt;
  return { ...hunt, directPhysicalHastePct: 0, directPhysicalDamagePct: (hunt.directPhysicalDamagePct ?? 0) + chuheun };
}
