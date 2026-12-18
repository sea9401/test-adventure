import { deferPainPveSkill } from "./darkPriestAdapters";
import { canMartialCounterHit } from "./martialCounter";
import { STAT_LABELS } from "@/adventure/data/stats";
import { statusNameForDebuffStat } from "@/adventure/data/v2/statusEffects";
import { finishBerserkerCurrentActionGuard } from "./berserkerCombat";
import { healingReductionPct } from "./burnHealing";
import { recordCombatDamage, recordCombatMetric } from "./combatDiagnostics";
import { combatRandom } from "./combatRandom";
import {
  applyV2BuffsToMap,
  applyV2DotsToTarget,
  resolveV2SkillCast,
} from "./combatShared";
import { resolveEnemySkillReflection } from "./engine.enemySkillReflection";
import {
  applyBerserkerHostileDamage,
  applyTrackedSetShieldAbsorptionPve,
  recordEnemyDamage,
} from "./engine.pveOperations";
import { applyPassiveCounterOnHitIfAny } from "./engine.passiveCounter";
import { type BattleState, type PlayerCombat } from "./engineState";
import { appendLog, appendSkillCastLog } from "./engineSupport";
import {
  consumeReactiveDefenseCharges,
  resolveFortressReaction,
} from "./fortressKnight";
import { magicBarrierCombatLogEntries } from "./magicBarrier";
import { effectiveMutationDef } from "./mutationCombat";
import { moltHuskPve } from "./mutantLineMolt";
import { consumeNextAttackDamageDown } from "./paragonCombat";
import { statusBlockOnce } from "./signatureEffects";
import { applyTier6UniquePveEvent } from "./tier6UniquePveAdapter";
import { consumePurificationWard, TRIPLE_WARD_LABELS } from "./tripleWard";
import { recordUnexploredEnemySkillHits } from "./unexploredSetPveAdapter";
import {
  resolveIncomingEnemySkillWithBarrier,
  appendEnemySkillMitigationLogs,
  evadeIncomingEnemySkill,
} from "./engine.enemySkillDefense";

export { resolveEnemySkillReflection } from "./engine.enemySkillReflection";

// 이 모듈에서 가져다 쓰던 곳을 위해 그대로 내보낸다.
export {
  type EnemySkillMitigation,
  reduceIncomingEnemySkillDamage,
  resolveIncomingEnemySkillWithBarrier,
  appendEnemySkillMitigationLogs,
  evadeIncomingEnemySkill,
} from "./engine.enemySkillDefense";

// v2 적(몬스터) 스킬 시전 — applyPlayerV2SkillCast 의 적 대칭판(ATB 라이브 경로용).
//   ⚠️ ATB 전용: 버프/디버프 tick 은 tickEnemyBundleEntry/tickPlayerBundleEntry(번들)가 이미 했으므로
//   여기선 tick 없이 cast 결정 + 효과 적용만 한다(player cast 헬퍼와 동일 소유권 모델 — 이중 tick 방지).
//   레거시 advanceTurn 의 인라인 적 cast 는 자체 tick 을 가지므로 별개이며, 양쪽 모두 직접 피해를
//   보호막으로 먼저 흡수하고 HP 피해가 남을 때만 피격 반격을 허용한다.
//   🔑 v2Skills 미장착 몹은 즉시 no-op → 기존 전투 전부 byte-identical(골든 불변). MP·쿨다운(소모) +
//   데미지/힐/HP비용/자버프/적디버프/도트 + lethal 까지. "시전=평타 XOR"(skipBasic)은 호출부가 처리.
export function applyEnemyV2SkillCast(
  state: BattleState,
  player: PlayerCombat,
): { state: BattleState; castFired: boolean } {
  if (state.enemyV2Skills.equipped.length === 0) {
    return { state, castFired: false };
  }
  let result = resolveV2SkillCast({
    diagnosticActor: "enemy",
    skills: state.enemyV2Skills,
    cooldowns: state.enemyV2SkillCooldowns,
    procRoll: combatRandom() * 100,
    procChanceBonus:
      state.stacks.enemySkillProcDownTurns > 0
        ? -state.stacks.enemySkillProcDownPct
        : 0,
    attacker: {
      mp: state.enemyMp,
      atk: state.enemy.atk,
      maxHp: state.enemy.hp,
      def: state.enemy.def,
      currentHp: state.enemyHp,
      maxMp: state.enemyMaxMp,
      selfBuffs: state.enemyV2SelfBuffs,
      selfDebuffs: state.enemyV2Debuffs,
      characterElement: state.enemy.element,
    },
    target: {
      def: effectiveMutationDef(
        player.def + (state.unexploredSetRuntime?.ironWallDefBonus ?? 0),
        state.stacks.mutationWeight,
        player.stoneskinDefPctPerWeight ?? 0,
      ),
      magicDef: player.magicDef,
      selfBuffs: state.v2SelfBuffs,
      selfDebuffs: state.v2SelfDebuffs,
      currentHp: state.playerHp,
      maxHp: state.playerMaxHp,
      bleedStacks: state.playerV2Dots
        .filter((d) => d.tag === "bleed")
        .reduce((s, d) => s + d.stacks, 0),
      poisonStacks: state.playerV2Dots
        .filter((d) => d.tag === "poison")
        .reduce((s, d) => s + d.stacks, 0),
    },
  });
  // 미발동 — 쿨다운 tick(resolveV2SkillCast 내부) + MP(불변)만 반영, 평타로 폴백.
  if (!result.castSkillId) {
    return {
      state: {
        ...state,
        enemyMp: result.nextMp,
        enemyV2SkillCooldowns: result.nextCooldowns,
      },
      castFired: false,
    };
  }
  if (result.castSkillName) {
    state = {
      ...state,
      log: appendSkillCastLog(
        state.log,
        result.castSkillId,
        result.castSkillName,
        { turn: "enemy" },
      ),
    };
  }
  const guaranteedEvade = evadeIncomingEnemySkill(state, player, result);
  state = guaranteedEvade.state;
  result = guaranteedEvade.result;
  if (state.phase === "ended") {
    return {
      state: {
        ...state,
        enemyMp: result.nextMp,
        enemyV2SkillCooldowns: result.nextCooldowns,
      },
      castFired: true,
    };
  }
  let nextPlayerHp = state.playerHp;
  const hpBeforeEnemySkill = state.playerHp;
  let nextEnemyHp = state.enemyHp;
  let nextLog = state.log;
  const fortressReaction = resolveFortressReaction({
    landed: result.enemyDamage > 0,
    defenderDef: effectiveMutationDef(
      player.def,
      state.stacks.mutationWeight,
      player.stoneskinDefPctPerWeight ?? 0,
    ),
    impact: state.stacks.fortressImpact,
    impactOnHit: player.fortressImpactOnHit ?? false,
    ironWallReflectCharges: state.stacks.ironWallReflectCharges,
    secrets: player.skillSecrets,
    maxHp: state.playerMaxHp,
  });
  const resolvedEnemySkill = resolveIncomingEnemySkillWithBarrier(
    state,
    player,
    result,
  );
  const mitigation = resolvedEnemySkill.mitigation;
  nextLog = appendEnemySkillMitigationLogs(nextLog, mitigation);
  const enemySkillMagicBarrier = resolvedEnemySkill.barrier;
  const enemySkillShieldAbsorbed = Math.min(
    state.stacks.playerShield,
    enemySkillMagicBarrier.hpBoundDamage,
  );
  let enemySkillDamageToHp: number;
  [state, nextLog, enemySkillDamageToHp] = deferPainPveSkill(state, result.hitDamages.length ? result.hitDamages : [result.enemyDamage], enemySkillMagicBarrier.hpBoundDamage, state.stacks.playerShield, nextLog);
  const nextPlayerShield =
    state.stacks.playerShield - enemySkillShieldAbsorbed;
  const enemySkillReflection = resolveEnemySkillReflection(
    state,
    player,
    result,
    mitigation,
    enemySkillDamageToHp,
    enemySkillShieldAbsorbed,
    fortressReaction,
  );
  const reactiveDefenseCharges = consumeReactiveDefenseCharges(
    {
      evasion: state.stacks.skillEvasionTurns,
      damageReduction: state.stacks.skillDmgReduceTurns,
      reflect: state.stacks.skillReflectBoostTurns,
    },
    {
      evasionUsed:
        result.enemyDamage > 0 && state.stacks.skillEvasionTurns > 0,
      landed: result.enemyDamage > 0,
      reflectEligible: enemySkillReflection.genericReflectEligible,
    },
  );
  if (result.enemyDamage > 0 && result.castSkillName) {
    recordCombatDamage(result.castSkillId ?? "enemy_skill", "player", nextPlayerHp, enemySkillDamageToHp, enemySkillShieldAbsorbed + enemySkillMagicBarrier.absorbedDamage);
    if (enemySkillShieldAbsorbed > 0) {
      nextLog = appendLog(nextLog, {
        kind: "info",
        text: `[철벽] 보호막이 ${enemySkillShieldAbsorbed} 흡수 (남은 ${nextPlayerShield})`,
      });
    }
    for (const entry of magicBarrierCombatLogEntries(enemySkillMagicBarrier)) {
      nextLog = appendLog(nextLog, entry);
    }
    nextPlayerHp = Math.max(0, nextPlayerHp - enemySkillDamageToHp);
    nextLog = appendLog(nextLog, {
      kind: "enemy_attack",
      text: `${result.castSkillName}! ${enemySkillDamageToHp} 피해를 입혔다.`,
      enemyHpDamage: enemySkillDamageToHp,
    });
    const survival = applyBerserkerHostileDamage(
      { ...state, playerHp: nextPlayerHp, log: nextLog },
      player,
      nextPlayerHp,
    );
    state = survival.state;
    nextPlayerHp = state.playerHp;
    nextLog = state.log;
  }
  if (fortressReaction.impact > state.stacks.fortressImpact) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[충격 방벽] 충격 +${fortressReaction.impact - state.stacks.fortressImpact} (현재 ${fortressReaction.impact}/3)`,
      turn: "enemy",
    });
  }
  if (enemySkillReflection.damage > 0) {
    recordCombatDamage("reflect", "enemy", nextEnemyHp, enemySkillReflection.damage);
    nextEnemyHp = Math.max(0, nextEnemyHp - enemySkillReflection.damage);
    state = recordEnemyDamage(state, enemySkillReflection.damage);
    nextLog = appendLog(nextLog, {
      kind: "player_attack",
      text: `[${enemySkillReflection.labels.join(" + ")}] ${state.enemy.name}에게 ${enemySkillReflection.damage} 반사 피해.`,
      turn: "enemy",
    });
  }
  if (fortressReaction.ironWallReflected) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[철벽 태세] 철벽 반사 ${fortressReaction.ironWallReflectCharges}회 남음`,
      turn: "enemy",
    });
  }
  const enemySkillEnduranceFires =
    nextPlayerHp <= 0 &&
    !!player.enduranceActive &&
    !state.flags.enduranceTriggered;
  if (enemySkillEnduranceFires) {
    recordCombatMetric("survival_restoration", "endurance", "player", 1);
    nextPlayerHp = 1;
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[불굴] 마지막 한 숨! HP 1로 버텼다!`,
      turn: "enemy",
    });
  }
  if (nextEnemyHp > 0 && result.selfHeal > 0 && result.castSkillName) {
    const healReduce =
      healingReductionPct(state.enemyV2Dots, state.stacks.enemyHealReduceTurns > 0 ? state.stacks.enemyHealReducePct : 0);
    const effHeal =
      healReduce > 0
        ? Math.floor(result.selfHeal * (1 - healReduce / 100))
        : result.selfHeal;
    const before = nextEnemyHp;
    nextEnemyHp = Math.min(state.enemy.hp, nextEnemyHp + effHeal);
    const actual = nextEnemyHp - before;
    recordCombatMetric("healing", result.castSkillId ?? "enemy_skill", "enemy", actual);
    if (actual > 0) {
      nextLog = appendLog(nextLog, {
        kind: "enemy_attack",
        text: `${result.castSkillName}! ${state.enemy.name} HP ${actual} 회복했다.`,
      });
    }
  }
  if (nextEnemyHp > 0 && result.selfHpCost > 0) {
    nextEnemyHp = Math.max(1, nextEnemyHp - result.selfHpCost);
  }
  const nextEnemySelfBuffs = applyV2BuffsToMap(
    state.enemyV2SelfBuffs,
    result.selfBuffsToApply,
  );
  const sigStatusBlock = statusBlockOnce(player.equipSignatures);
  const hasHostileStatus =
    result.enemyDebuffsToApply.length > 0 ||
    result.dotsToApplyToTarget.length > 0;
  const statusBlockTargetEffects =
    hasHostileStatus &&
    !!sigStatusBlock &&
    !state.flags.statusBlockUsed;
  const purificationBlockTargetEffects =
    hasHostileStatus &&
    !statusBlockTargetEffects &&
    mitigation.tripleWard.purification > 0;
  const blockHostileStatus =
    statusBlockTargetEffects || purificationBlockTargetEffects;
  const nextTripleWard = purificationBlockTargetEffects
    ? consumePurificationWard(mitigation.tripleWard).state
    : mitigation.tripleWard;
  const nextPlayerDebuffs = blockHostileStatus
    ? state.v2SelfDebuffs
    : applyV2BuffsToMap(state.v2SelfDebuffs, result.enemyDebuffsToApply);
  const nextPlayerDots = blockHostileStatus
    ? state.playerV2Dots
    : applyV2DotsToTarget(state.playerV2Dots, result.dotsToApplyToTarget, state.playerMaxHp);
  for (const b of result.selfBuffsToApply) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[${result.castSkillName ?? "강화"}] ${STAT_LABELS[b.stat]} +${b.pct}% (${b.turns}행동)`,
      turn: "enemy",
    });
  }
  for (const d of blockHostileStatus ? [] : result.enemyDebuffsToApply) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[${[result.castSkillName, statusNameForDebuffStat(d.stat)].filter(Boolean).join(" + ") || "약화"}] ${STAT_LABELS[d.stat]} -${d.pct}% (대상 행동 ${d.turns}회)`,
      turn: "enemy",
    });
  }
  if (statusBlockTargetEffects && sigStatusBlock) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[${sigStatusBlock.label}] 상태이상을 막았다.`,
      turn: "enemy",
    });
  }
  if (purificationBlockTargetEffects) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[${TRIPLE_WARD_LABELS.purification}] 상태이상을 막았다. (${nextTripleWard.purification}회 남음)`,
      turn: "enemy",
    });
  }
  for (const dot of blockHostileStatus ? [] : result.dotsToApplyToTarget) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[${[result.castSkillName, dot.label].filter(Boolean).join(" + ")}] +${dot.stacks}스택 (${dot.turns}회)`,
      turn: "enemy",
    });
  }
  const actualEnemySkillHpDamage = Math.max(0, hpBeforeEnemySkill - nextPlayerHp);
  const countered =
    canMartialCounterHit(player, enemySkillDamageToHp, enemySkillShieldAbsorbed, enemySkillMagicBarrier.absorbedDamage) && result.castSkillName
      ? applyPassiveCounterOnHitIfAny(
          {
            ...state,
            stacks: { ...state.stacks, fortressImpact: fortressReaction.impact },
            playerHp: nextPlayerHp,
            enemyHp: nextEnemyHp,
            log: nextLog,
          },
          player,
        )
      : null;
  if (countered) {
    nextPlayerHp = countered.playerHp;
    nextEnemyHp = countered.enemyHp;
    nextLog = countered.log;
  }
  let nextState: BattleState = {
    ...state,
    playerHp: nextPlayerHp,
    playerMagicBarrier: enemySkillMagicBarrier.durabilityLeft,
    enemyHp: nextEnemyHp,
    enemyMp: result.nextMp,
    enemyV2SkillCooldowns: result.nextCooldowns,
    enemyV2SelfBuffs: nextEnemySelfBuffs,
    v2SelfDebuffs: nextPlayerDebuffs,
    playerV2Dots: nextPlayerDots,
    flags: {
      ...state.flags,
      enduranceTriggered:
        state.flags.enduranceTriggered || enemySkillEnduranceFires,
      statusBlockUsed:
        state.flags.statusBlockUsed || statusBlockTargetEffects,
    },
    stacks: {
      ...state.stacks,
      tripleWard: nextTripleWard,
      ...consumeNextAttackDamageDown(state.stacks, result.enemyDamage > 0),
      playerShield: nextPlayerShield + fortressReaction.secretShieldGain,
      skillEvasionTurns: reactiveDefenseCharges.evasion,
      skillDmgReduceTurns: reactiveDefenseCharges.damageReduction,
      skillReflectBoostTurns: reactiveDefenseCharges.reflect,
      ...(countered?.stacks.dreadnought ? { dreadnought: countered.stacks.dreadnought } : {}),
      fortressImpact: countered?.stacks.fortressImpact ?? fortressReaction.impact,
      ironWallReflectCharges: fortressReaction.ironWallReflectCharges,
    },
    log: nextLog,
  };
  nextState = applyTrackedSetShieldAbsorptionPve(
    nextState,
    player,
    enemySkillShieldAbsorbed,
  );
  const skillHits = resolvedEnemySkill.hits ?? [{
    rawDirectDamage: result.enemyDamage,
    damageAfterEvasion: result.enemyDamage - mitigation.evasionReducedBy,
    evasionPreventedDamage: mitigation.evasionReducedBy,
    shieldAbsorbed: enemySkillShieldAbsorbed,
    hpDamage: Math.max(0, hpBeforeEnemySkill - (enemySkillEnduranceFires ? 1 : Math.max(0, hpBeforeEnemySkill - enemySkillDamageToHp))),
    fullyEvaded: result.enemyDamage <= 0,
  }];
  nextState = moltHuskPve(recordUnexploredEnemySkillHits(nextState, player, skillHits, actualEnemySkillHpDamage), result.enemyDamage > 0);
  if (
    nextState.stacks.tier6Uniques &&
    state.stacks.playerShield > 0 &&
    nextPlayerShield <= 0 &&
    enemySkillShieldAbsorbed > 0
  ) {
    nextState = applyTier6UniquePveEvent(nextState, player, {
      kind: "shield_broken",
      shieldBefore: state.stacks.playerShield,
      overflowDamage: enemySkillDamageToHp,
      maxHp: nextState.playerMaxHp,
      origin: {
        actionId: nextState.turn.enemyPhasesCompleted + 1,
        eventId: nextState.log.length,
      },
    });
  }
  if (nextState.stacks.tier6Uniques) {
    nextState = applyTier6UniquePveEvent(nextState, player, {
      kind: "hp_threshold",
      currentHp: nextState.playerHp,
      maxHp: nextState.playerMaxHp,
      origin: {
        actionId: nextState.turn.enemyPhasesCompleted + 1,
        eventId: nextState.log.length,
      },
    });
  }
  if (countered?.phase === "ended") {
    nextState = {
      ...nextState,
      phase: "ended",
      outcome: countered.outcome,
    };
  } else if (nextState.playerHp <= 0) {
    nextState = {
      ...nextState,
      log: appendLog(nextState.log, {
        kind: "info",
        text: `플레이어가 쓰러졌다.`,
        turn: "enemy",
      }),
      outcome: "lose",
      phase: "ended",
    };
  } else if (nextState.enemyHp <= 0) {
    nextState = {
      ...nextState,
      enemyHp: 0,
      log: appendLog(nextState.log, {
        kind: "info",
        text: `${state.enemy.name}을(를) 쓰러뜨렸다!`,
        turn: "enemy",
      }),
      outcome: "win",
      phase: "ended",
    };
  }
  if (nextState.berserker) {
    nextState = {
      ...nextState,
      berserker: finishBerserkerCurrentActionGuard(nextState.berserker),
    };
  }
  return { state: nextState, castFired: true };
}
