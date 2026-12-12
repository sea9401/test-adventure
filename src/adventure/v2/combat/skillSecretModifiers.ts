// 비결 판정 틀: 조건이 맞을 때 판정 하나(피해·치명타·적중도·받는 피해)에 수치를 더한다.
//   조건은 판정하는 순간의 전투 상태로 본다. 전투 시작 값으로 굳히지 않는다.
//   걸리는 수정자가 없으면 0이고, 전투 상태(ctx)도 읽지 않는다.
import type { SkillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";
import type {
  SecretChannel,
  SecretCondition,
  SecretFlag,
  SecretModifier,
  SecretStreak,
  SecretStatusTag,
} from "@/adventure/data/v2/skillSecretFrames";
import { skillSecretKind } from "@/adventure/data/v2/skillSecrets";
import type { V2SkillDefinition, V2SkillId } from "@/adventure/data/v2/v2Skills";
import { windCurrentCap } from "./skillSecretCustom/crystal_artillery";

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
  /** 지금 남아 있는 "다음 행동" 표시. */
  flags?: readonly SecretFlag[];
  /** 마나 실드 내구도가 남아 있는지. */
  selfBarrier?: boolean;
  /** 성역 선포의 남은 행동 수와 성력. */
  sanctuaryTurns?: number;
  holyPower?: number;
  /** 적에게 지속 피해 취약이 걸려 있는지. */
  enemyDotVuln?: boolean;
  /** 적에게 취약이 걸려 있는지. */
  enemyVuln?: boolean;
  /** 고통이 쌓여 있는지. */
  pain?: boolean;
  /** 내게 지속 피해가 걸려 있는지. */
  selfDot?: boolean;
  /** 적에게 내가 건 약화가 남아 있는지. */
  enemyDebuffed?: boolean;
  /** 공격 스킬이 이어질 때 세는 횟수(SecretStreak). */
  hitStreak?: number;
  critStreak?: number;
  critDrought?: number;
  /** 지금 기류와, 가득 찼는지(합을 낼 때 낀 비결의 기류 최대 개수로 채운다). */
  windCurrent?: number;
  windFull?: boolean;
  /** 마지막으로 회복 스킬을 쓴 때의 내 행동 수. */
  healAction?: number;
  /** 마지막으로 적을 빙결시킨 때의 내 행동 수. */
  freezeAction?: number;
  /** 사망 극복 상태. 일어났고 다음 공격 강화도 쓴 뒤에는 undefined다. */
  deathDefy?: "unused" | "ready";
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
    case "flag":
      return ctx.flags?.includes(when.flag) === true;
    case "selfBarrier":
      return ctx.selfBarrier === true;
    case "sanctuary":
      return (ctx.sanctuaryTurns ?? 0) > 0;
    case "holyPower":
      return (ctx.holyPower ?? 0) >= when.min;
    case "enemyDotVuln":
      return ctx.enemyDotVuln === true;
    case "windFull":
      return ctx.windFull === true;
    case "enemyVuln":
      return ctx.enemyVuln === true;
    case "pain":
      return ctx.pain === true;
    case "selfDot":
      return ctx.selfDot === true;
    case "enemyDebuffed":
      return ctx.enemyDebuffed === true;
    case "since": {
      const marked = when.mark === "heal" ? ctx.healAction : ctx.freezeAction;
      const elapsed = marked === undefined ? -1 : ctx.actionsElapsed - marked;
      return elapsed >= 0 && elapsed <= when.within;
    }
    case "deathDefy":
      return ctx.deathDefy === when.state;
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
          : mod.scale.by === "actionsElapsed"
            ? ctx.actionsElapsed
            : (ctx[mod.scale.by] ?? 0);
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

const withWindFull = (ctx: SecretContext, secrets: readonly SkillSecretCombatEffect[]): SecretContext =>
  ctx.windCurrent === undefined ? ctx : { ...ctx, windFull: ctx.windCurrent >= windCurrentCap(secrets) };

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
      resolved ??= withWindFull(ctx(), secrets);
      total += secretModifierValue(mod, effect.value, effect.skillId, channel, resolved);
    }
  }
  return total;
}

/** 피해에 +pct%를 적용한다. pct가 0이면 받은 값 그대로다. */
export function withSecretBonusPct(damage: number, pct: number): number {
  return pct > 0 && damage > 0 ? Math.floor(damage * (1 + pct / 100)) : damage;
}

/** 스킬이 물리인지 마법인지. 직접 피해가 없으면 물리로 본다. */
export function secretAttackOfSkill(def: V2SkillDefinition | undefined): "physicalSkill" | "magicSkill" {
  const magic = def?.effects.some((effect) => effect.kind === "damage" && effect.scaling === "magic");
  return magic ? "magicSkill" : "physicalSkill";
}

function flagsOfCondition(when: SecretCondition | undefined, into: Set<SecretFlag>): void {
  if (!when) return;
  if (when.kind === "flag") into.add(when.flag);
  if (when.kind === "all") for (const part of when.of) flagsOfCondition(part, into);
}

function flagsOfEffect(effect: SkillSecretCombatEffect): Set<SecretFlag> {
  const flags = new Set<SecretFlag>();
  for (const mod of skillSecretKind(effect.kindId)?.frame.modifiers ?? []) flagsOfCondition(mod.when, flags);
  return flags;
}

const sameFlags = (a: readonly SecretFlag[] | undefined, b: readonly SecretFlag[]) =>
  (a?.length ?? 0) === b.length && b.every((flag) => a?.includes(flag));

/** 회피한 뒤의 표시. 그 표시를 쓰는 비결이 없으면 받은 값을 그대로 돌려준다. */
export function secretFlagsAfterDodge(
  flags: readonly SecretFlag[] | undefined,
  secrets: readonly SkillSecretCombatEffect[] | undefined,
): readonly SecretFlag[] | undefined {
  if (!secrets || flags?.includes("afterDodge")) return flags;
  return secrets.some((effect) => flagsOfEffect(effect).has("afterDodge")) ? [...(flags ?? []), "afterDodge"] : flags;
}

/**
 * 스킬을 쓴 뒤의 표시. 직접 피해를 준 스킬은 남아 있던 표시를 모두 쓰고, 이번 시전이 만든 표시를 남긴다.
 * 피해를 주지 못한 시전과 회복·버프 스킬은 표시를 쓰지 않는다. 바뀐 게 없으면 받은 값을 그대로 돌려준다.
 */
export function secretFlagsAfterCast(
  flags: readonly SecretFlag[] | undefined,
  secrets: readonly SkillSecretCombatEffect[] | undefined,
  cast: { def: V2SkillDefinition; damaged: boolean; critical: boolean },
): readonly SecretFlag[] | undefined {
  if (!secrets || secrets.length === 0) return flags;
  const used = new Set<SecretFlag>();
  let ownSkillUsed = false;
  for (const effect of secrets) {
    const effectFlags = flagsOfEffect(effect);
    for (const flag of effectFlags) used.add(flag);
    if (effectFlags.has("afterOwnSkill") && effect.skillId === cast.def.id) ownSkillUsed = true;
  }
  if (used.size === 0) return flags;
  const next: SecretFlag[] = cast.damaged ? [] : [...(flags ?? [])];
  const add = (flag: SecretFlag) => {
    if (used.has(flag) && !next.includes(flag)) next.push(flag);
  };
  if (cast.damaged) {
    if (cast.critical) add("afterSkillCrit");
    add(secretAttackOfSkill(cast.def) === "magicSkill" ? "afterMagicSkill" : "afterPhysicalSkill");
  }
  else if (cast.def.effects.some((effect) => effect.kind === "damage")) add("afterMiss");
  if (cast.def.effects.some((effect) => effect.kind === "heal")) add("afterHeal");
  if (ownSkillUsed) add("afterOwnSkill");
  return sameFlags(flags, next) ? flags : next;
}

type SinceMark = Extract<SecretCondition, { kind: "since" }>["mark"];

function watchesMark(when: SecretCondition | undefined, mark: SinceMark): boolean {
  if (!when) return false;
  return when.kind === "since" ? when.mark === mark : when.kind === "all" && when.of.some((part) => watchesMark(part, mark));
}

/** 낀 비결 가운데 "회복 스킬을 쓴 뒤"(heal)·"빙결시킨 뒤"(freeze) 조건을 쓰는 것이 있는지. */
export function secretsWatchHeal(secrets: readonly SkillSecretCombatEffect[] | undefined, mark: SinceMark = "heal"): boolean {
  return (secrets ?? []).some((effect) =>
    (skillSecretKind(effect.kindId)?.frame.modifiers ?? []).some((mod) => watchesMark(mod.when, mark)));
}

/** 낀 비결의 수정자가 비례 기준으로 쓰는 횟수들. */
export function secretStreaksWatched(secrets: readonly SkillSecretCombatEffect[] | undefined): ReadonlySet<SecretStreak> {
  const watched = new Set<SecretStreak>();
  for (const effect of secrets ?? []) {
    for (const mod of skillSecretKind(effect.kindId)?.frame.modifiers ?? []) {
      const by = mod.scale?.by;
      if (by === "hitStreak" || by === "critStreak" || by === "critDrought") watched.add(by);
    }
  }
  return watched;
}
