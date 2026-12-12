// 수정 포대 무리의 전용 처리(기류·오원소 폭주).
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type { V2SkillDefinition, V2SkillEffect } from "@/adventure/data/v2/v2Skills";
import { WIND_CURRENT_MAX } from "@/adventure/data/v2/windCurrent";
import { combatRandom } from "../combatRandom";
import { skillSecretValue } from "../skillSecretEffects";

type Secrets = readonly SkillSecretCombatEffect[] | undefined;

/** 농류: 기류 최대 개수. */
export const NONGNYU_WIND_CAP = 2;
/** 풍안: 이 개수 이상을 소비하면 폭풍의 의지가 확률로 발동한다. */
export const PUNGAN_MIN_RELEASE = 2;
/** 다원: 개벽 변형이 요구하는 장착 주문 수. */
const SURGE_ELEMENT_SPELL_COUNT = 5;

const chance = (pct: number | undefined): boolean => (pct ?? 0) > 0 && combatRandom() * 100 < pct!;

/** 기류 최대 개수. */
export function windCurrentCap(secrets: Secrets): number {
  return skillSecretValue(secrets, "nongnyu") === undefined ? WIND_CURRENT_MAX : NONGNYU_WIND_CAP;
}

/**
 * 전투 패턴 조건이 보는 기류. 농류로 최대가 줄어도 가득 찬 기류는 원래 최대(3)로 알려
 * 템페스트 버스트의 기본 조건("기류 3 이상")과 직접 만든 "가득 찼을 때" 조건이 그대로 맞게 한다.
 */
export function patternWindCurrent(value: number | undefined, secrets: Secrets): number | undefined {
  const cap = windCurrentCap(secrets);
  return value !== undefined && cap < WIND_CURRENT_MAX && value >= cap ? WIND_CURRENT_MAX : value;
}

/** 바람 주문 한 번의 정산에 쓰는 비결 값. 확률은 굴리지 않은 값이다. */
export function windCurrentSecret(secrets: Secrets, skillId?: string) {
  return {
    cap: windCurrentCap(secrets),
    /** 연풍: 질풍술이 맞으면 기류를 하나 더 얻을 확률. */
    extraGatherChancePct: skillId === "v2c_windmage_tempest" ? (skillSecretValue(secrets, "yeonpung") ?? 0) : 0,
    /** 잔풍: 템페스트 버스트가 기류 하나를 남길 확률. */
    keepChancePct: skillId === "v2c_stormbringer_burst" ? (skillSecretValue(secrets, "janpung") ?? 0) : 0,
    /** 풍식: 소비한 기류당 최대 MP 회복 비율. */
    releaseMpPct: skillSecretValue(secrets, "pungsik") ?? 0,
    /** 폭의: 기류를 가득 소비한 뒤 다음 모으는 주문의 피해 증가. */
    reboundDamagePct: skillSecretValue(secrets, "pogui") ?? 0,
    /** 풍안: 가득 차지 않은 기류를 소비해도 폭풍의 의지가 발동할 확률. */
    partialReboundChancePct: skillSecretValue(secrets, "pungan") ?? 0,
  };
}
export type WindCurrentSecret = ReturnType<typeof windCurrentSecret>;

/** 바람 주문이 맞은 뒤의 기류와 폭풍의 의지 발동 여부. 확률은 여기서 굴린다. */
export function settleWindCurrentSecret(
  secret: WindCurrentSecret,
  wind: { before: number; after: number; kind: "gather" | "release" },
): { current: number; consumed: number; released: boolean } {
  if (wind.kind === "gather") {
    const extra = wind.after < secret.cap && chance(secret.extraGatherChancePct) ? 1 : 0;
    return { current: wind.after + extra, consumed: 0, released: false };
  }
  const consumed = wind.before;
  const full = consumed > 0 && consumed >= secret.cap;
  const released = full || (consumed >= PUNGAN_MIN_RELEASE && chance(secret.partialReboundChancePct));
  return { current: consumed > 0 && chance(secret.keepChancePct) ? 1 : wind.after, consumed, released };
}

/** 역풍: 회피한 뒤의 기류. 기류 자리가 없으면(기류 패시브 없음) 그대로다. */
export function windCurrentAfterDodge(current: number | undefined, secrets: Secrets): number | undefined {
  const pct = skillSecretValue(secrets, "yeokpung");
  if (pct === undefined || current === undefined || current >= windCurrentCap(secrets)) return current;
  return chance(pct) ? current + 1 : current;
}

const scaleDamage = (effects: readonly V2SkillEffect[], pct: number): V2SkillEffect[] =>
  effects.map((effect) => (effect.kind === "damage" ? { ...effect, damagePct: pct } : effect));

/** 오원소 폭주: 다원(개벽 대신 장착 주문당 피해)·공진(환류 대신 추가 피해)·환원(환류 증가). */
export function surgeSecretDefinition(
  def: V2SkillDefinition,
  secrets: Secrets,
  equipped: ReadonlySet<string> | undefined,
): V2SkillDefinition {
  let next = def;
  const dawon = skillSecretValue(secrets, "dawon");
  if (dawon !== undefined && next.castVariants) {
    const isGenesis = (variant: NonNullable<V2SkillDefinition["castVariants"]>[number]) =>
      (variant.requiredEquippedSkillIds?.length ?? 0) >= SURGE_ELEMENT_SPELL_COUNT;
    const spells = next.castVariants.find(isGenesis)?.requiredEquippedSkillIds ?? [];
    const count = spells.filter((id) => equipped?.has(id)).length;
    const pct = 100 + dawon * count;
    const variants = next.castVariants.filter((variant) => !isGenesis(variant));
    next = count > 0
      ? {
          ...next,
          effects: scaleDamage(next.effects, pct),
          castVariants: variants.map((variant) => ({ ...variant, effects: scaleDamage(variant.effects, pct) })),
        }
      : { ...next, castVariants: variants };
  }
  const gongjin = skillSecretValue(secrets, "gongjin");
  const hwanwon = skillSecretValue(secrets, "hwanwon");
  if ((gongjin !== undefined || hwanwon !== undefined) && next.equippedSynergies) {
    next = {
      ...next,
      equippedSynergies: next.equippedSynergies.map((synergy) => {
        if (synergy.requiredSkillId !== "v2c_elementallord_resonance") return synergy;
        if (gongjin !== undefined) {
          return {
            ...synergy,
            effects: scaleDamage(synergy.effects.filter((effect) => effect.kind !== "manaRestore"), 100 + gongjin),
          };
        }
        return {
          ...synergy,
          effects: synergy.effects.map((effect) =>
            effect.kind === "manaRestore" && effect.pctMaxMp !== undefined
              ? { ...effect, pctMaxMp: (effect.pctMaxMp * (100 + hwanwon!)) / 100 }
              : effect),
        };
      }),
    };
  }
  return next;
}

/**
 * MP를 쓰는 스킬의 마나 회복은 쓴 MP까지만 돌아온다. 환원을 끼면 오원소 폭주의 그 상한도 n% 늘어난다
 * (최대 MP가 넉넉해 이미 상한에 닿은 캐릭터에게도 "환류가 n% 늘어난다"가 그대로 맞게).
 */
export function manaRestoreCap(mpSpent: number, skillId: string, secrets: Secrets): number {
  const hwanwon = skillId === "v2c_elementallord_surge" ? skillSecretValue(secrets, "hwanwon") : undefined;
  return hwanwon === undefined ? mpSpent : Math.floor((mpSpent * (100 + hwanwon)) / 100);
}
