import { type BattleState, type PlayerCombat } from "./engineState";
import { appendLog } from "./engineSupport";
import { type MagicBarrierDamageResult } from "./magicBarrier";
import { beginBossUniqueAttackPve, bossUniqueDamageTakenPve, finishBossUniqueAttackPve, finishBossUniqueEnemyActionPve, recordBossUniqueHitPve } from "./unexploredBossUniquePveAdapter";
import { afterimageShield, CRYSTAL_FOCUS_LOG_TEXT, crystalFocusStep, defenseAfterColossusCrush, frostMark, ironWallDefGain, precisionShotStep, REVENGE_SPENT_LOG_TEXT, revengeDamageMultiplier, revengePendingAfterAttack, revengeReadyLogText, shouldQueueRevenge, unyieldingDamage, type EnemyHitResolution, type UnexploredAttackContext } from "./unexploredSetEffects";

export function hasUnexploredEffect(
  player: PlayerCombat,
  kind: NonNullable<PlayerCombat["unexploredSetEffects"]>[number]["kind"],
): boolean {
  return player.unexploredSetEffects?.some(effect => effect.kind === kind) ?? false;
}

export function unyieldingDamagePve(
  state: BattleState, player: PlayerCombat, damage: number,
): number {
  const afterSet = hasUnexploredEffect(player, "unyielding_dead")
    ? unyieldingDamage({ damage, hpBefore: state.playerHp, maxHp: state.playerMaxHp, eligibleKind: true })
    : damage;
  return bossUniqueDamageTakenPve(state, player, afterSet);
}

export function recordUnexploredEnemyHit(
  state: BattleState, player: PlayerCombat, hit: EnemyHitResolution,
  shieldAfterAbsorption = state.stacks.playerShield,
): BattleState {
  state = recordBossUniqueHitPve(state, hit, shieldAfterAbsorption);
  const runtime = state.unexploredSetRuntime;
  if (!runtime || hit.fullyEvaded) return state;
  const ironWallDefBonus = hasUnexploredEffect(player, "iron_wall")
    ? ironWallDefGain({
        hpDamage: hit.hpDamage,
        currentBonus: runtime.ironWallDefBonus,
        battleStartDef: runtime.battleStartDef,
      })
    : runtime.ironWallDefBonus;
  const ironWallGain = ironWallDefBonus - runtime.ironWallDefBonus;
  return {
    ...state,
    unexploredSetRuntime: {
      ...runtime,
      ironWallDefBonus,
      // Other shields absorb first; this pool is the last portion of the shared shield.
      afterimageShield: Math.min(runtime.afterimageShield, Math.max(0, shieldAfterAbsorption)),
      enemyActionHpDamage: runtime.enemyActionHpDamage + hit.hpDamage,
      evasionReducedThisEnemyAction: runtime.evasionReducedThisEnemyAction + hit.evasionPreventedDamage,
    },
    log: ironWallGain > 0
      ? appendLog(state.log, {
          kind: "info", turn: "enemy",
          text: `[철벽 누적] 방어 +${ironWallGain} (누적 +${ironWallDefBonus})`,
        })
      : state.log,
  };
}

export function finishUnexploredEnemyAction(
  state: BattleState, player: PlayerCombat,
): BattleState {
  state = finishBossUniqueEnemyActionPve(state, player);
  const runtime = state.unexploredSetRuntime;
  if (!runtime) return state;
  const shield = hasUnexploredEffect(player, "afterimage_coating")
    ? afterimageShield({
        evasionPreventedDamage: runtime.evasionReducedThisEnemyAction,
        currentShield: runtime.afterimageShield,
        maxHp: state.playerMaxHp,
      })
    : runtime.afterimageShield;
  const gain = shield - runtime.afterimageShield;
  const revengeQueued = !runtime.revengePending &&
    hasUnexploredEffect(player, "battle_revenge") &&
    shouldQueueRevenge(runtime.enemyActionHpDamage, state.playerMaxHp);
  let log = gain > 0 ? appendLog(state.log, {
    kind: "info", turn: "enemy", text: `[허상 피막] 보호막 +${gain}`,
  }) : state.log;
  if (revengeQueued) log = appendLog(log, { kind: "info", turn: "enemy", text: revengeReadyLogText() });
  return {
    ...state,
    stacks: gain > 0 ? { ...state.stacks, playerShield: state.stacks.playerShield + gain } : state.stacks,
    unexploredSetRuntime: {
      ...runtime,
      afterimageShield: shield,
      revengePending: runtime.revengePending || revengeQueued,
      enemyActionHpDamage: 0,
      evasionReducedThisEnemyAction: 0,
    },
    log,
  };
}

export function recordUnexploredEnemySkillHits(
  state: BattleState, player: PlayerCombat,
  hits: EnemyHitResolution[], actualHpDamage: number,
): BattleState {
  let remainingHpDamage = actualHpDamage;
  for (const hit of hits) {
    const hpDamage = Math.min(remainingHpDamage, hit.hpDamage);
    remainingHpDamage -= hpDamage;
    state = recordUnexploredEnemyHit(state, player, { ...hit, hpDamage });
  }
  return finishUnexploredEnemyAction(state, player);
}

export function sumMagicBarrierDamage(previous: MagicBarrierDamageResult, next: MagicBarrierDamageResult): MagicBarrierDamageResult {
  return {
    ...next,
    bodyRawDamage: previous.bodyRawDamage + next.bodyRawDamage,
    absorbedDamage: previous.absorbedDamage + next.absorbedDamage,
    spillDamage: previous.spillDamage + next.spillDamage,
    durabilitySpent: previous.durabilitySpent + next.durabilitySpent,
    destroyed: previous.destroyed || next.destroyed,
    mitigatedBodyDamage: previous.mitigatedBodyDamage + next.mitigatedBodyDamage,
    hpBoundDamage: previous.hpBoundDamage + next.hpBoundDamage,
  };
}

export function beginUnexploredPlayerAttack(
  state: BattleState, player: PlayerCombat,
  kind: UnexploredAttackContext["kind"], mpActuallySpent = 0,
): { state: BattleState; context: UnexploredAttackContext; damageMult: number; ignoreNormalMiss: boolean } {
  const boss = beginBossUniqueAttackPve(state, player, kind);
  state = boss.state;
  const context: UnexploredAttackContext = {
    kind, mpActuallySpent, hit: false, anyCrit: false, multiHitIndex: 0, multiHitCount: 1,
    ...(boss.defenseMult !== 1 ? { bossDefenseMult: boss.defenseMult } : {}),
  };
  const runtime = state.unexploredSetRuntime;
  if (!runtime) return { state, context, damageMult: boss.damageMult, ignoreNormalMiss: false };
  const crystal = crystalFocusStep({
    count: runtime.paidDirectSkillCount,
    isPaidDirectSkill: hasUnexploredEffect(player, "crystal_focus") && kind === "direct_skill" && mpActuallySpent > 0,
  });
  const precision = precisionShotStep({
    count: runtime.manualBasicAttackCount,
    isManualBasic: hasUnexploredEffect(player, "precision_shot") && kind === "manual_basic",
  });
  return {
    state: { ...state,
      unexploredSetRuntime: { ...runtime,
        paidDirectSkillCount: crystal.count, manualBasicAttackCount: precision.count,
      },
      ...(crystal.consumeOnAttempt
        ? { log: appendLog(state.log, { kind: "info", turn: "player", text: CRYSTAL_FOCUS_LOG_TEXT }) }
        : {}),
    },
    context,
    damageMult: boss.damageMult * crystal.damageMult * precision.damageMult * revengeDamageMultiplier({
      pending: hasUnexploredEffect(player, "battle_revenge") && runtime.revengePending, context,
    }),
    // PvE currently has no ordinary miss roll. This must never bypass damage mitigation.
    ignoreNormalMiss: precision.ignoreNormalMiss,
  };
}

export function finishUnexploredPlayerAttack(
  state: BattleState, player: PlayerCombat, context: UnexploredAttackContext, hpDamage: number,
): BattleState {
  state = finishBossUniqueAttackPve(state, player, context);
  const runtime = state.unexploredSetRuntime;
  if (!runtime) return state;
  const mark = frostMark({
    eligibleCrit: hasUnexploredEffect(player, "frost_mark") && context.hit && context.anyCrit &&
      (context.kind === "manual_basic" || context.kind === "direct_skill"),
    freezingLock: hasUnexploredEffect(player, "freezing_lock"),
  });
  const revengePending = revengePendingAfterAttack({ pending: runtime.revengePending, context, hpDamage });
  let log = runtime.revengePending && !revengePending
    ? appendLog(state.log, { kind: "info", turn: "player", text: REVENGE_SPENT_LOG_TEXT })
    : state.log;
  if (mark) log = appendLog(log, { kind: "info", turn: "player",
    text: `[서리 표식] 속도 −${mark.speedReductionPct}%${mark.accuracyPenalty ? ` · 적중도 −${mark.accuracyPenalty}` : ""} (적 행동 2회)`,
  });
  return {
    ...state,
    unexploredSetRuntime: {
      ...runtime,
      revengePending,
      ...(mark ? { frost: mark } : {}),
    },
    log,
  };
}

export function finishUnexploredFrostEnemyAction(state: BattleState): BattleState {
  const runtime = state.unexploredSetRuntime;
  if (!runtime?.frost || runtime.frost.actions <= 0) return state;
  return { ...state, unexploredSetRuntime: { ...runtime,
    frost: { ...runtime.frost, actions: runtime.frost.actions - 1 },
  } };
}

export function unexploredDefensePve(
  defense: number, player: PlayerCombat, context: UnexploredAttackContext,
): number {
  const afterSet = hasUnexploredEffect(player, "colossus_crush")
    ? defenseAfterColossusCrush({ defense, context }) : defense;
  return context.bossDefenseMult ? Math.floor(afterSet * context.bossDefenseMult) : afterSet;
}
