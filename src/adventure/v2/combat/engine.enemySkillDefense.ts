import {
  applyEvasionDamageReduction,
} from "@/adventure/data/v2/v2CombatConstants";
import { recordCombatMetric } from "./combatDiagnostics";
import {
  healingAfterReceivedMultiplier,
  type V2SkillCastResult,
} from "./combatShared";
import { distributeBoostedHits } from "./hitDistribution";
import { unyieldingDamagePve } from "./unexploredSetPveAdapter";
import { applyCounterIfAny } from "./engine.pveOperations";
import {
  type BattleLogEntry,
  type BattleState,
  type PlayerCombat,
} from "./engineState";
import { appendLog, playerPveEvasionReductionPct } from "./engineSupport";
import { ironWallDamageReductionPct } from "./fortressKnight";
import { withSkillSecretDodge } from "./skillSecretEffects";
import { BUNYEONG_REFILL_LOG_TEXT, consumeGuaranteedEvade } from "./skillSecretEvade";
import {
  resolveMagicBarrierDamage,
  type MagicBarrierDamageResult,
} from "./magicBarrier";
import { weightFullDamageTakenReductionPct } from "./mutationCombat";
import { huskDamageReductionPct } from "./mutantLineCombat";
import { applyNextAttackDamageDown } from "./paragonCombat";
import {
  healToShield,
  lowHpDamageReductionPct,
  onDodgeSpeedBuff,
} from "./signatureEffects";
import {
  resolveTripleWardDamage,
  TRIPLE_WARD_LABELS,
  tripleWardStabilityReductionPct,
  type TripleWardDamageKind,
  type TripleWardState,
} from "./tripleWard";
import { type EnemyHitResolution } from "./unexploredSetEffects";
import { pveSecretModifier } from "./skillSecretContext";

export type EnemySkillMitigation = {
  damage: number;
  evasionReductionPct: number;
  evasionReducedBy: number;
  resolveReducedBy: number;
  endureReducedBy: number;
  passiveReducedBy: number;
  stabilityReducedBy: number;
  stabilityStacksBefore: number;
  wardReductions: Array<{
    kind: TripleWardDamageKind;
    reductionPct: number;
    reducedBy: number;
    remaining: number;
  }>;
  tripleWard: TripleWardState;
  guardReducedBy: number;
  steadfastReducedBy: number;
};

export function reduceIncomingEnemySkillDamage(
  state: BattleState,
  player: PlayerCombat,
  result: Pick<V2SkillCastResult, "enemyDamage" | "magicEnemyDamage">,
  applyTripleWard = true,
  prepared?: {
    damageAfterEvasion: number;
    evasionReductionPct: number;
    evasionReducedBy: number;
    magicDamageShare: number;
  },
): EnemySkillMitigation {
  const damage = prepared?.damageAfterEvasion ??
    applyNextAttackDamageDown(result.enemyDamage, state.stacks.nextAttackDamageDownPct);
  if (damage <= 0) {
    return {
      damage: 0,
      evasionReductionPct: 0,
      evasionReducedBy: 0,
      resolveReducedBy: 0,
      endureReducedBy: 0,
      passiveReducedBy: 0,
      stabilityReducedBy: 0,
      stabilityStacksBefore: state.stacks.tripleWard.stabilityStacks,
      wardReductions: [],
      tripleWard: state.stacks.tripleWard,
      guardReducedBy: 0,
      steadfastReducedBy: 0,
    };
  }
  const evasionReductionPct =
    prepared?.evasionReductionPct ?? playerPveEvasionReductionPct(state, player);
  const afterEvasion = prepared?.damageAfterEvasion ??
    applyEvasionDamageReduction(damage, evasionReductionPct);
  const afterUnyielding = prepared
    ? afterEvasion
    : unyieldingDamagePve(state, player, afterEvasion);
  const afterEnemyDamageDown =
    state.stacks.enemyDamageDownTurns > 0 &&
    state.stacks.enemyDamageDownPct > 0
      ? Math.max(
          1,
          Math.floor(
            afterUnyielding * (1 - state.stacks.enemyDamageDownPct / 100),
          ),
        )
      : afterUnyielding;
  const afterResolve =
    state.buffs.playerDmgReductionTurnsLeft > 0 &&
    state.buffs.playerDmgReductionPct > 0
      ? Math.max(
          1,
          Math.floor(
            afterEnemyDamageDown *
              (1 - state.buffs.playerDmgReductionPct / 100),
          ),
        )
      : afterEnemyDamageDown;
  const endurePct = player.enchantEndurePct ?? 0;
  const afterEndure =
    endurePct > 0
      ? Math.max(1, Math.floor(afterResolve * (1 - endurePct / 100)))
      : afterResolve;
  const activeReductionPct =
    state.stacks.skillDmgReduceTurns > 0
      ? state.stacks.skillDmgReducePct
      : 0;
  const lowHpReductionPct = lowHpDamageReductionPct(
    player.equipSignatures,
    state.playerHp,
    player.maxHp,
  );
  const generalReductionPct =
    (player.passiveDamageTakenReductionPct ?? 0) +
    pveSecretModifier(state, player, "damageTakenReductionPct", { attack: "incoming" }) +
    activeReductionPct +
    ironWallDamageReductionPct(state.stacks.ironWallReflectCharges, player.skillSecrets) +
    lowHpReductionPct + weightFullDamageTakenReductionPct(state.stacks.mutationWeight, state.v2Skills?.equipped) + huskDamageReductionPct(state.stacks.mutantLine, state.v2Skills?.equipped);
  const openingMagicReductionPct =
    result.magicEnemyDamage > 0 &&
    state.turn.enemyPhasesCompleted <
      (player.passiveOpeningMagicDamageReductionPhases ?? 0)
      ? (player.passiveOpeningMagicDamageReductionPct ?? 0)
      : 0;
  const magicDamageShare = prepared?.magicDamageShare ?? Math.min(
    1,
    Math.max(0, result.magicEnemyDamage / Math.max(1, damage)),
  );
  const passiveReductionPct =
    generalReductionPct + openingMagicReductionPct * magicDamageShare;
  const afterPassive = passiveReductionPct > 0
    ? Math.max(
        1,
        Math.floor(afterEndure * (1 - passiveReductionPct / 100)),
      )
    : afterEndure;
  const stabilityPct = applyTripleWard
    ? tripleWardStabilityReductionPct(state.stacks.tripleWard)
    : 0;
  const afterStability = stabilityPct > 0
    ? Math.max(1, Math.floor(afterPassive * (1 - stabilityPct / 100)))
    : afterPassive;
  let tripleWard = state.stacks.tripleWard;
  const wardReductions: EnemySkillMitigation["wardReductions"] = [];
  let afterWards = afterStability;
  if (applyTripleWard && afterStability > 0) {
    const physicalDamage = Math.floor(afterStability * (1 - magicDamageShare));
    const magicDamage = afterStability - physicalDamage;
    let resolvedTotal = 0;
    for (const [kind, part] of [
      ["physical", physicalDamage],
      ["magic", magicDamage],
    ] as const) {
      if (part <= 0) continue;
      const ward = resolveTripleWardDamage(tripleWard, kind, "pve", [part]);
      tripleWard = ward.state;
      resolvedTotal += ward.totalDamage;
      if (ward.consumed) {
        wardReductions.push({
          kind,
          reductionPct: ward.reductionPct,
          reducedBy: part - ward.totalDamage,
          remaining: ward.remaining,
        });
      }
    }
    afterWards = resolvedTotal;
  }
  const guard = player.guard;
  const afterGuard =
    guard &&
    guard.turns > 0 &&
    state.turn.enemyPhasesCompleted < guard.turns
      ? Math.max(0, afterWards - guard.reduction)
      : afterWards;
  const steadfastFlat = player.steadfastWillFlat ?? 0;
  const afterSteadfast =
    steadfastFlat > 0 ? Math.max(0, afterGuard - steadfastFlat) : afterGuard;
  return {
    damage: afterSteadfast,
    evasionReductionPct,
    evasionReducedBy: prepared?.evasionReducedBy ?? damage - afterEvasion,
    resolveReducedBy: afterEnemyDamageDown - afterResolve,
    endureReducedBy: afterResolve - afterEndure,
    passiveReducedBy: afterEndure - afterPassive,
    stabilityReducedBy: afterPassive - afterStability,
    stabilityStacksBefore: state.stacks.tripleWard.stabilityStacks,
    wardReductions,
    tripleWard,
    guardReducedBy: afterWards - afterGuard,
    steadfastReducedBy: afterGuard - afterSteadfast,
  };
}

export function resolveIncomingEnemySkillWithBarrier(
  state: BattleState,
  player: PlayerCombat,
  result: Pick<V2SkillCastResult, "enemyDamage" | "magicEnemyDamage"> & Partial<Pick<V2SkillCastResult, "hitDamages">>,
): {
  barrier: MagicBarrierDamageResult;
  mitigation: EnemySkillMitigation;
  hits?: EnemyHitResolution[];
} {
  if (state.unexploredSetRuntime && (result.hitDamages?.length ?? 0) > 1 && result.enemyDamage > 0) {
    const actionDamage = result.enemyDamage;
    const rawHits = distributeBoostedHits(result.hitDamages!, actionDamage);
    const magicDamageShare = Math.min(1, Math.max(0,
      result.magicEnemyDamage / Math.max(1, result.enemyDamage)));
    const barrierPartition = resolveMagicBarrierDamage({
      rawDamage: actionDamage,
      durability: state.playerMagicBarrier ?? 0,
      absorbPct: player.magicBarrierAbsorbPct,
      efficiencyPct: player.magicBarrierEfficiencyPct,
      eligible: true,
      mitigateBody: (bodyRawDamage) => bodyRawDamage,
    });
    const bodyAfterDamageDown = applyNextAttackDamageDown(
      barrierPartition.bodyRawDamage,
      state.stacks.nextAttackDamageDownPct,
    );
    const bodyRawHits = distributeBoostedHits(rawHits, bodyAfterDamageDown);
    const evasionReductionPct = playerPveEvasionReductionPct(state, player);
    const bodyAfterEvasion = applyEvasionDamageReduction(
      bodyAfterDamageDown,
      evasionReductionPct,
    );
    const bodyAfterEvasionHits = distributeBoostedHits(bodyRawHits, bodyAfterEvasion);
    const evasionReducedHits = distributeBoostedHits(
      bodyRawHits,
      bodyAfterDamageDown - bodyAfterEvasion,
    );
    const spillHits = distributeBoostedHits(rawHits, barrierPartition.spillDamage);
    let currentHp = state.playerHp;
    let currentShield = state.stacks.playerShield;
    let cumulativeAfterUnyielding = 0;
    let previousMitigatedBody = 0;
    let finalMitigation: EnemySkillMitigation | undefined;
    const hits: EnemyHitResolution[] = [];
    for (let index = 0; index < rawHits.length; index += 1) {
      const hitAfterUnyielding = unyieldingDamagePve(
        { ...state, playerHp: currentHp },
        player,
        bodyAfterEvasionHits[index]!,
      );
      cumulativeAfterUnyielding += hitAfterUnyielding;
      const cumulativeMitigation = reduceIncomingEnemySkillDamage(
        state,
        player,
        {
          enemyDamage: cumulativeAfterUnyielding,
          magicEnemyDamage: Math.floor(cumulativeAfterUnyielding * magicDamageShare),
        },
        true,
        {
          damageAfterEvasion: cumulativeAfterUnyielding,
          evasionReductionPct,
          evasionReducedBy: bodyAfterDamageDown - bodyAfterEvasion,
          magicDamageShare,
        },
      );
      const mitigatedBody = Math.max(0, cumulativeMitigation.damage - previousMitigatedBody);
      previousMitigatedBody += mitigatedBody;
      const hpBoundDamage = mitigatedBody + spillHits[index]!;
      const shieldAbsorbed = Math.min(currentShield, hpBoundDamage);
      const hpDamage = Math.min(currentHp, hpBoundDamage - shieldAbsorbed);
      hits.push({
        rawDirectDamage: rawHits[index]!,
        damageAfterEvasion: rawHits[index]! - evasionReducedHits[index]!,
        evasionPreventedDamage: evasionReducedHits[index]!,
        shieldAbsorbed,
        hpDamage,
        fullyEvaded: false,
      });
      currentShield -= shieldAbsorbed;
      currentHp -= hpDamage;
      finalMitigation = cumulativeMitigation;
    }
    const mitigation = finalMitigation ?? reduceIncomingEnemySkillDamage(
      state, player, { enemyDamage: 0, magicEnemyDamage: 0 }, false,
    );
    return {
      barrier: {
        ...barrierPartition,
        mitigatedBodyDamage: previousMitigatedBody,
        hpBoundDamage: previousMitigatedBody + barrierPartition.spillDamage,
      },
      mitigation,
      hits,
    };
  }
  let mitigation: EnemySkillMitigation | undefined;
  const magicShare = Math.min(
    1,
    Math.max(0, result.magicEnemyDamage / Math.max(1, result.enemyDamage)),
  );
  const barrier = resolveMagicBarrierDamage({
    rawDamage: result.enemyDamage,
    durability: state.playerMagicBarrier ?? 0,
    absorbPct: player.magicBarrierAbsorbPct,
    efficiencyPct: player.magicBarrierEfficiencyPct,
    eligible: true,
    mitigateBody: (bodyRawDamage) => {
      mitigation = reduceIncomingEnemySkillDamage(state, player, {
        enemyDamage: bodyRawDamage,
        magicEnemyDamage: Math.floor(bodyRawDamage * magicShare),
      });
      return mitigation.damage;
    },
  });
  return {
    barrier,
    mitigation:
      mitigation ?? reduceIncomingEnemySkillDamage(state, player, result, false),
  };
}

export function appendEnemySkillMitigationLogs(
  log: BattleLogEntry[],
  mitigation: EnemySkillMitigation,
): BattleLogEntry[] {
  let next = log;
  if (mitigation.evasionReducedBy > 0) {
    next = appendLog(next, {
      kind: "info",
      text: `[회피 경감 ${mitigation.evasionReductionPct.toFixed(1)}%] 피해 -${mitigation.evasionReducedBy}`,
    });
  }
  if (mitigation.resolveReducedBy > 0) {
    next = appendLog(next, {
      kind: "info",
      text: `[결의] 피해 -${mitigation.resolveReducedBy}`,
    });
  }
  if (mitigation.endureReducedBy > 0) {
    next = appendLog(next, {
      kind: "info",
      text: `[인내] 피해 -${mitigation.endureReducedBy}`,
    });
  }
  if (mitigation.passiveReducedBy > 0) {
    next = appendLog(next, {
      kind: "info",
      text: `[받피감] 피해 -${mitigation.passiveReducedBy}`,
    });
  }
  if (mitigation.stabilityReducedBy > 0) {
    next = appendLog(next, {
      kind: "info",
      text: `[영역 안정 ${mitigation.stabilityStacksBefore}중첩] 피해 -${mitigation.stabilityReducedBy}`,
    });
  }
  for (const ward of mitigation.wardReductions) {
    next = appendLog(next, {
      kind: "info",
      text: `[${TRIPLE_WARD_LABELS[ward.kind]}] 직접 ${ward.kind === "magic" ? "마법" : "물리"} 피해 ${ward.reductionPct}% 감소 (${ward.remaining}회 남음)`,
    });
  }
  if (mitigation.guardReducedBy > 0) {
    next = appendLog(next, {
      kind: "info",
      text: `[가드] 피해 -${mitigation.guardReducedBy}`,
    });
  }
  if (mitigation.steadfastReducedBy > 0) {
    next = appendLog(next, {
      kind: "info",
      text: `[굳건한 의지] 피해 -${mitigation.steadfastReducedBy}`,
    });
  }
  return next;
}

export function evadeIncomingEnemySkill(
  state: BattleState,
  player: PlayerCombat,
  result: V2SkillCastResult,
): { state: BattleState; result: V2SkillCastResult } {
  if (
    !result.castSkillId ||
    result.enemyDamage <= 0 ||
    state.stacks.evadesRemaining <= 0
  ) {
    return { state, result };
  }

  let nextLog = appendLog(state.log, {
    kind: "info",
    text: `[회피 강화] ${state.enemy.name}의 ${result.castSkillName ?? "스킬 공격"}을(를) 회피했다!`,
  });
  const critAfterEvadePrepared =
    !!player.skillCritAfterEvade && !state.flags.skillCritAfterEvadePending;
  if (critAfterEvadePrepared) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[흑월지배] 다음 직접 피해 스킬 치명타 준비.`,
    });
  }

  const evadeHeal = healingAfterReceivedMultiplier(
    player.evadeHealAmount ?? 0,
    player.receivedHealMult,
  );
  const nextPlayerHp =
    evadeHeal > 0
      ? Math.min(state.playerMaxHp, state.playerHp + evadeHeal)
      : state.playerHp;
  const actualHeal = nextPlayerHp - state.playerHp;
  recordCombatMetric("healing", "dodge", "player", actualHeal);
  const sigShield =
    actualHeal > 0
      ? healToShield(player.equipSignatures, {
          actualHeal,
          calculatedHeal: evadeHeal,
          maxHp: state.playerMaxHp,
        })
      : null;
  if (actualHeal > 0) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[곡예] 플레이어의 HP +${actualHeal}`,
    });
  }
  if (sigShield) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[${sigShield.label}] 플레이어 보호막 +${sigShield.amount}`,
    });
  }

  const speedBuff = onDodgeSpeedBuff(player.equipSignatures);
  if (speedBuff) {
    nextLog = appendLog(nextLog, {
      kind: "info",
      text: `[${speedBuff.label}] 플레이어의 속도 +${Math.round((speedBuff.mult - 1) * 100)}% (${speedBuff.turns}행동)`,
    });
  }
  const activeSpeedMult =
    state.buffs.playerSpdTurnsLeft > 0 ? state.buffs.playerSpdMult : 1;
  const evade = consumeGuaranteedEvade(state.stacks, player.skillSecrets);
  if (evade.refilled) nextLog = appendLog(nextLog, { kind: "info", text: BUNYEONG_REFILL_LOG_TEXT });
  let nextState: BattleState = {
    ...state,
    playerHp: nextPlayerHp,
    playerAttacksLeft:
      state.playerAttacksLeft + (player.skirmishNextTurnBonus ?? 0),
    buffs: speedBuff
      ? {
          ...state.buffs,
          playerSpdMult: Math.max(activeSpeedMult, speedBuff.mult),
          playerSpdTurnsLeft: Math.max(
            state.buffs.playerSpdTurnsLeft,
            speedBuff.turns,
          ),
        }
      : state.buffs,
    flags: critAfterEvadePrepared
      ? { ...state.flags, skillCritAfterEvadePending: true }
      : state.flags,
    stacks: {
      ...evade.stacks,
      playerShield:
        state.stacks.playerShield + (sigShield?.amount ?? 0),
    },
    log: nextLog,
  };
  const counter = applyCounterIfAny(nextState, player);
  nextState = withSkillSecretDodge(counter.state, player.skillSecrets);

  return {
    state: nextState,
    result: {
      ...result,
      enemyDamage: 0,
      magicEnemyDamage: 0,
      dotsToApplyToTarget: [],
      enemyDebuffsToApply: [],
      enemyVulnToApply: undefined,
      enemyEvasionDownToApply: undefined,
      enemyAccuracyDownToApply: undefined,
      enemyDelayToApply: undefined,
      enemyHealReduceToApply: undefined,
      enemyDamageDownToApply: undefined,
      enemySkillProcDownToApply: undefined,
      enemyDotVulnToApply: undefined,
    },
  };
}
