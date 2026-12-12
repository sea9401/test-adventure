// 비결 판정 틀: 조건이 맞을 때 판정 하나(피해·치명타·적중도·받는 피해)에 수치를 더한다.
//   조건은 판정하는 순간의 전투 상태로 본다. 전투 시작 값으로 굳히지 않는다.
//   걸리는 수정자가 없으면 0이고, 전투 상태(ctx)도 읽지 않는다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type {
  SecretChannel,
  SecretCondition,
  SecretModifier,
  SecretStatusTag,
} from "@/adventure/data/v2/skillSecretFrames";
import { skillSecretKind } from "@/adventure/data/v2/skillSecrets";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";

/** 판정하는 순간의 전투 상태. PvE와 PvP가 각자 만들어 넘긴다(skillSecretContext.ts). */
export type SecretContext = {
  attack: "basic" | "physicalSkill" | "magicSkill" | "dot" | "incoming";
  /** 시전 중인 스킬. 기본 공격이면 없다. */
  castSkillId?: V2SkillId;
  isCrit?: boolean;
  /** 0~100 */
  selfHpPct: number;
  selfMpPct: number;
  selfShield: boolean;
  enemyHpPct: number;
  /** 적에게 걸린 상태의 중첩 수. */
  enemyStatus: Partial<Record<SecretStatusTag, number>>;
  /** 내가 끝낸 행동 수. */
  actionsElapsed: number;
};

function attackMatches(mod: SecretModifier, ctx: SecretContext): boolean {
  if (mod.channel === "dotDamagePct") return ctx.attack === "dot";
  if (mod.channel === "damageTakenReductionPct") return ctx.attack === "incoming";
  if (ctx.attack === "dot" || ctx.attack === "incoming") return false;
  if (mod.channel === "accuracyPct") return true;
  switch (mod.attack) {
    case undefined:
      return true;
    case "basic":
      return ctx.attack === "basic";
    case "skill":
      return ctx.attack !== "basic";
    case "physical":
      return ctx.attack !== "magicSkill";
    default:
      return ctx.attack === mod.attack;
  }
}

function conditionHolds(when: SecretCondition | undefined, ctx: SecretContext): boolean {
  if (!when) return true;
  switch (when.kind) {
    case "selfHp":
      return when.op === "gte" ? ctx.selfHpPct >= when.pct : ctx.selfHpPct <= when.pct;
    case "selfMp":
      return when.op === "gte" ? ctx.selfMpPct >= when.pct : ctx.selfMpPct <= when.pct;
    case "enemyHp":
      return when.op === "gte" ? ctx.enemyHpPct >= when.pct : ctx.enemyHpPct <= when.pct;
    case "selfShield":
      return ctx.selfShield;
    case "enemyStatus":
      return (ctx.enemyStatus[when.tag] ?? 0) >= when.min;
    case "crit":
      return ctx.isCrit === true;
    case "notCrit":
      return ctx.isCrit === false;
    case "actions":
      return when.op === "gte" ? ctx.actionsElapsed >= when.count : ctx.actionsElapsed <= when.count;
    case "all":
      return when.of.every((part) => conditionHolds(part, ctx));
  }
}

function scaleRatio(mod: SecretModifier, ctx: SecretContext): number {
  if (!mod.scale) return 1;
  const amount =
    mod.scale.by === "selfHpPct"
      ? ctx.selfHpPct
      : mod.scale.by === "selfMpPct"
        ? ctx.selfMpPct
        : mod.scale.by === "missingHpPct"
          ? 100 - ctx.selfHpPct
          : ctx.actionsElapsed;
  return Math.min(1, Math.max(0, amount / mod.scale.full));
}

/** 수정자 하나가 이 판정에 주는 값. ownSkillId는 비결이 걸린 스킬이다. */
export function secretModifierValue(
  mod: SecretModifier,
  n: number,
  ownSkillId: string,
  channel: SecretChannel,
  ctx: SecretContext,
): number {
  if (mod.channel !== channel || !attackMatches(mod, ctx)) return 0;
  if (mod.ownSkillOnly && ctx.castSkillId !== ownSkillId) return 0;
  if (!conditionHolds(mod.when, ctx)) return 0;
  return n * (mod.factor ?? 1) * scaleRatio(mod, ctx);
}

/**
 * 낀 비결의 수정자가 이 판정에 주는 값의 합. ctx는 걸리는 수정자가 있을 때만 만든다.
 */
export function secretModifierTotal(
  secrets: readonly SkillSecretCombatEffect[] | undefined,
  channel: SecretChannel,
  ctx: () => SecretContext,
): number {
  if (!secrets || secrets.length === 0) return 0;
  let total = 0;
  let resolved: SecretContext | undefined;
  for (const effect of secrets) {
    const modifiers = skillSecretKind(effect.kindId)?.frame.modifiers;
    if (!modifiers) continue;
    for (const mod of modifiers) {
      if (mod.channel !== channel) continue;
      resolved ??= ctx();
      total += secretModifierValue(mod, effect.value, effect.skillId, channel, resolved);
    }
  }
  return total;
}

/** 피해에 +pct%를 적용한다. pct가 0이면 받은 값 그대로다. */
export function withSecretBonusPct(damage: number, pct: number): number {
  return pct > 0 && damage > 0 ? Math.floor(damage * (1 + pct / 100)) : damage;
}
