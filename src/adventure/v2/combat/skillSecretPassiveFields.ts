// 패시브 합계의 값을 바로 바꾸는 룬. 전투 능력치(withSkillSecretPassives)와 스킬 화면의 장착 패시브 합계가 같이 쓴다.
//   엔진을 끌어오지 않도록 스킬 정의만 읽는다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { SkillSecretKindId } from "@/adventure/data/v2/skillSecrets";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";

export function skillSecretValue(
  effects: readonly SkillSecretCombatEffect[] | undefined,
  kindId: SkillSecretKindId,
): number | undefined {
  return effects?.find((effect) => effect.kindId === kindId)?.value;
}

/** 사연: 절초 주기. */
export const SAYEON_COMBO_PERIOD = 3;

export type SecretPassiveFields = {
  enemyMagicDefReductionPct?: number;
  comboFinisherBonusPct?: number;
  comboFinisherPeriod?: number;
  freezeDamagePct?: number;
  freezeDelayPct?: number;
  magicSkillDamagePct?: number;
};

/** 간파·사연·동결·과전을 적용한 사본. 걸리는 룬이 없으면 받은 객체를 그대로 돌려준다. */
export function withSecretPassiveFields<T extends SecretPassiveFields>(
  fields: T,
  effects: readonly SkillSecretCombatEffect[] | undefined,
): T {
  let next = fields;
  // 간파: 갑주 간파 I의 방어 감소가 마법 공격에도 걸린다(마법 방어 n% 감소).
  const ganpa = skillSecretValue(effects, "ganpa");
  if (ganpa !== undefined) {
    next = { ...next, enemyMagicDefReductionPct: (next.enemyMagicDefReductionPct ?? 0) + ganpa };
  }
  // 사연: 천룡의 호흡 절초가 셋째 적중마다, 폭발 피해 30% → n%.
  const sayeon = skillSecretValue(effects, "sayeon");
  if (sayeon !== undefined) {
    const breathPct = V2_SKILLS.v2c_celestialdragon_breath.passive?.comboFinisherBonusPct ?? 0;
    next = {
      ...next,
      comboFinisherBonusPct: (next.comboFinisherBonusPct ?? 0) - breathPct + sayeon,
      comboFinisherPeriod: SAYEON_COMBO_PERIOD,
    };
  }
  // 동결: 빙점 지배의 빙결 지연 40%를 버리고(다른 출처가 더 크면 유지) 빙결 피해 50% → n%.
  const donggyeol = skillSecretValue(effects, "donggyeol");
  if (donggyeol !== undefined) {
    const freezing = V2_SKILLS.v2c_cryomancer_freezingpoint.passive;
    const delay = next.freezeDelayPct ?? 0;
    next = {
      ...next,
      freezeDamagePct: (next.freezeDamagePct ?? 0) - (freezing?.freezeDamagePct ?? 0) + donggyeol,
      freezeDelayPct: delay > (freezing?.freezeDelayPct ?? 0) ? delay : undefined,
    };
  }
  // 과전: 과충전의 마법 스킬 피해 +5%를 빼고 MP 50% 이상일 때만 +n%(엔진 판정).
  if (skillSecretValue(effects, "gwajeon") !== undefined) {
    const overchargePct = V2_SKILLS.v2c_lightningmage_overcharge.passive?.magicSkillDamagePct ?? 0;
    next = { ...next, magicSkillDamagePct: (next.magicSkillDamagePct ?? 0) - overchargePct };
  }
  return next;
}
