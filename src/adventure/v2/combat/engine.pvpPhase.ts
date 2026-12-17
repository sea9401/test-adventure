import { CRIT_PCT_CAP } from "@/adventure/data/stats";
import { carryBossUniqueStacks, flushBossUniqueLogsPvp } from "./unexploredBossUniquePvpSurvival";
import { canMartialCounterHit } from "./martialCounter";
import { deferPain } from "./darkPriest";
import { painDeferLog, settlePainPvp } from "./darkPriestAdapters";
import {
applyEvasionDamageReduction,
CRIT_MULT_BASE,
ETERNAL_GALE_ABSOLUTE_CAP,
GALE_CHAIN_MAX_PER_TURN,
HEAVEN_DECREE_HP_PCT,
IMPACT_WAVE_INTERVAL,
LUCKY_STAR_DAMAGE_MULT,
POWER_ATTACK_TURN_INTERVAL,
PVP_CRIT_RESIST_MAX_FRACTION,
pvpEvasionDamageReductionPct,
} from "@/adventure/data/v2/v2CombatConstants";
import { finishBerserkerCurrentActionGuard } from "./berserkerCombat";
import { recordCombatDamage, recordCombatMetric } from "./combatDiagnostics";
import { combatRandom } from "./combatRandom";
import { hyeolhyangBasicAttackMult } from "./skillSecretJudgements";
import { applyV2DotsToTarget, damageBetween, extractApEffect, healingAfterReceivedMultiplier, v2AtkBuffMult, v2DefBuffMult } from "./combatShared";
import { distributeBoostedHits } from "./hitDistribution";
import { consumeDuelistBasicHit, duelistDeclarationProgress, interruptDuelistRamp, type DuelistBasicHitModifiers } from "./duelistCombat";
import { applyDefIgnore, computeAfterCrush, computeBalanceCritBonus, computeBerserkBonus, computeCritOverflowBonus, computeStormBonus, resolveCriticalChanceAfterResistance } from "./engine.damageHelpers";
import { actorKeys, setSide } from "./engine.pvpSide";
import { applyOnHitReflect, applyPerAttackDodge, applyPotionTo, applyPvPOnHitDots, applyShadowStepDodge, applyTrackedSetShieldAbsorptionPvP, endAttackerPhase, finishPvPBerserkerAttackAction, maybeApplyRuneCounter } from "./engine.pvpOperations";
import { attackerFacingDef, decrementTimedEffects, effectivePvPAccuracyRating, rollPvPAttackCount } from "./engine.pvpStats";
import { maybeApplyMartialCounter } from "./engine.pvpCounter";
import { releaseSwordShadowAfterPvPAction } from "./engine.pvpShadow";
import { scalePvPDamage, scalePvPHealing } from "./engine.pvpScaling";
import { type PvPAttackDamageResult, type PvPBattleState, type PvPPhaseEndOptions, type PvPSide, type PvPSideBuffs } from "./engine.pvpState";
import { type EquippedAPSkill, type PlayerAction } from "./engineState";
import { appendLog } from "./engineSupport";
import { magicBarrierCombatLogEntries, resolveMagicBarrierDamage } from "./magicBarrier";
import { equippedWeightSpeedMultiplier } from "./mutationCombat";
import { moltSpeedMultiplier } from "./mutantLineCombat";
import { applyNextAttackDamageDown, consumeNextAttackDamageDown, paragonBasicBonus } from "./paragonCombat";
import { makePlayerPoisonDot } from "./playerDotDamage";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";
import { applyBerserkerHostileDamagePvP } from "./pvpHostileDamage";
import { statusBlockedSincePvp } from "./pvpStatusBlock";
import { recordChargeHpLoss } from "./ruinBladeCombat";
import { canApplyShock } from "./shockAction";
import { everyNHitsEffect, firesOnCritPoison, formatChillSlowLog, formatDefDebuffLog, formatShockAppliedLog, healToShield, onCritEnemyChill, onCritEnemyDefDebuff, onCritSpeedBuff, onHitTakenDefGain, rollOnHitBleed, rollOnHitPoison, rollOnHitShock, SIGNATURE_CRIT_POISON_PCT_MAX_HP_PER_STACK, SIGNATURE_HIT_POISON_PCT_MAX_HP_PER_STACK, statusBlockOnce } from "./signatureEffects";
import { applyTier6UniquePvpEvent, tier6PvpDotContext, tier6PvpStatusKindCount } from "./tier6UniquePvpAdapter";
import { consumePurificationWard, resolveTripleWardDamage, TRIPLE_WARD_LABELS, tripleWardStabilityReductionPct } from "./tripleWard";
import { type UnexploredAttackContext } from "./unexploredSetEffects";
import { appendIronWallGainLogPvP, beginUnexploredAttackPvP, finishUnexploredActionPvP, finishUnexploredAttackPvP, recordUnexploredHitPvP, unexploredDefensePvP, unyieldingDamagePvP } from "./unexploredSetPvpAdapter";
import { pvpSecretModifier } from "./skillSecretContext";

// 평타 1회 데미지 캐스케이드 (engine.ts computeAttackDamage 의 PvP 미러).
// 암살/분쇄/방어관통 → ATK 보너스 → 크리 → 베이스뎀 → 처형·크리·행운별·암살 배수 →
// 천명·충돌파·폭풍·속박 합산까지. 모든 경로가 값 계산이며 동작은 인라인 시절과 1비트도 다르지
// 않다(combatGolden PvP 매트릭스 가드). 방어자 측 데미지 감산·로그·DoT 는 호출부에 남는다.
function computeAttackDamagePvP(
  attacker: PvPSide,
  defender: PvPSide,
  powerBonus: number,
  isFirstAttackOfTurn: boolean,
  turnNumber: number,
  nextBuffsTimedFromAp: PvPSide["buffs"],
  apMultEffect: Parameters<typeof extractApEffect>[0],
  apAtkMult: number,
  apHits: number,
  apIgnoresDef: boolean,
  duelistModifiers: DuelistBasicHitModifiers,
  attackContext: UnexploredAttackContext,
): PvPAttackDamageResult {
  // 암살 (특기) — 전투 첫 공격 시 1회, DEF 무시 + 데미지 배수.
  const assassinFires =
    (attacker.player.assassinateDmgMult ?? 0) > 1 &&
    !attacker.flags.assassinateUsed &&
    attacker.turn.completedPlayerTurns === 0 &&
    isFirstAttackOfTurn;
  // 약점 적중 — 큐가 있으면 이 공격은 적 DEF 일부 관통.
  const weakpointDefIgnore = attacker.stacks.weakpointDefIgnoreLeft > 0;
  // 분쇄 — 강공격 발동 턴 그 공격에 한해 적 DEF -crushDefReduction.
  // 2026-05-23: 암살/약점/AP 방어 관통은 완전 무시(0)가 아니라 DEF_IGNORE_FRACTION(30%)만 무시.
  // engine.ts 와 동일 — 분쇄(고정 감산) 후 30% 곱연산 관통.
  const crushReduction = attacker.player.crushDefReduction ?? 0;
  const usesMagicBasicAttack =
    attacker.player.passiveMagicBasicAttack === true &&
    (attacker.player.magicAtk ?? 0) > attacker.player.atk;
  const baseDef = usesMagicBasicAttack
    ? Math.max(0, defender.player.magicDef ?? defender.player.def)
    : attackerFacingDef(attacker, defender, nextBuffsTimedFromAp);
  const afterCrush = computeAfterCrush(baseDef, powerBonus, crushReduction);
  const afterIgnore = applyDefIgnore(
    afterCrush,
    assassinFires || weakpointDefIgnore || apIgnoresDef,
  );
  const basicPenetrationPct =
    (attacker.player.passiveDefPenetrationPct ?? 0) +
    (attacker.player.basicDefPenetrationPct ?? 0) +
    duelistModifiers.basicDefPenetrationPct;
  const targetDef = basicPenetrationPct > 0
    ? Math.round(afterIgnore * (1 - basicPenetrationPct / 100))
    : afterIgnore;

  // 광전사 (특기) — 잃은 HP 비율만큼 ATK 가산.
  const berserkBonus = computeBerserkBonus(
    attacker.player.atk,
    attacker.hp,
    attacker.maxHp,
    attacker.player.berserkAtkPctPerLostHpPct,
  );
  // 질풍검 — 턴 첫 공격에 (그 턴 공격 횟수 × N).
  const gustBonus =
    (attacker.player.gustAtkPerAttack ?? 0) > 0 && isFirstAttackOfTurn
      ? attacker.attacksLeft * attacker.player.gustAtkPerAttack!
      : 0;
  // 불굴의 일격 (2티어) — 턴 첫 공격에 (누적 받은 피해 × N).
  const enduringStrikeBonus =
    (attacker.player.enduringStrikeMult ?? 0) > 0 && isFirstAttackOfTurn
      ? Math.floor(
          attacker.stacks.damageTakenThisCombat *
            attacker.player.enduringStrikeMult!,
        )
      : 0;
  // 회전 운기 — 매 턴 시작 시 +cyclingChiPerTurn(%) 누적, 그 턴 즉시 적용.
  const cyclingChiThisTurn =
    attacker.buffs.cyclingChiBonus +
    (isFirstAttackOfTurn ? attacker.player.cyclingChiPerTurn ?? 0 : 0);
  // 크리티컬 — 기본 + 행운 + 천칭 + 만물 행운 + 회전 운기. 천칭은 SPD 차이 × N, 폭주/둔화 반영.
  const baseCritPct = attacker.player.critChancePct ?? 0;
  const luckCritBonus = attacker.flags.luckyBuffActive
    ? attacker.player.doubleLuck?.crit ?? 0
    : 0;
  const effectiveAtkSpd =
    (nextBuffsTimedFromAp.playerSpdTurnsLeft > 0
      ? attacker.player.spd * nextBuffsTimedFromAp.playerSpdMult
      : attacker.player.spd) *
    equippedWeightSpeedMultiplier(attacker.stacks.mutationWeight, attacker.v2Skills?.equipped) * moltSpeedMultiplier(attacker.stacks.mutantLine, attacker.v2Skills?.equipped);
  const effectiveDefSpd =
    (nextBuffsTimedFromAp.enemySpdTurnsLeft > 0
      ? defender.player.spd * nextBuffsTimedFromAp.enemySpdMult
      : defender.player.spd) *
    equippedWeightSpeedMultiplier(defender.stacks.mutationWeight, defender.v2Skills?.equipped) * moltSpeedMultiplier(defender.stacks.mutantLine, defender.v2Skills?.equipped);
  const balanceCritBonus = computeBalanceCritBonus(
    effectiveAtkSpd,
    effectiveDefSpd,
    attacker.player.balanceCritPctPerSpdDiff,
  );
  const universalLuckBonus = attacker.player.universalLuckBonusPct ?? 0;
  // PR2-B 연환집중 — 치명률 temp 버프(%p).
  const skillCritThisTurn =
    attacker.stacks.skillCritTurns > 0 ? attacker.stacks.skillCritPct : 0;
  // 크리 확률 CRIT_PCT_CAP 캡 + 초과분 → 크리뎀 변환 (PvE 와 대칭, engine.ts 동일 패턴).
  const rawCritPct =
    baseCritPct +
    luckCritBonus +
    balanceCritBonus +
    universalLuckBonus +
    cyclingChiThisTurn +
    skillCritThisTurn +
    duelistModifiers.basicCritChancePct;
  // PR-2 — 피격자(defender)의 치명타 저항(정신)만큼 공격자 크리 확률 차감. PvE 몹은 크리 없어 PvP 한정.
  const basicCritCap = Math.max(
    CRIT_PCT_CAP,
    attacker.player.basicCritChanceCap ?? CRIT_PCT_CAP,
    duelistModifiers.basicCritChanceCap,
  );
  const critResolution = resolveCriticalChanceAfterResistance(
    rawCritPct,
    defender.player.critResistPct ?? 0,
    basicCritCap,
    PVP_CRIT_RESIST_MAX_FRACTION,
  );
  const effectiveCritPct = critResolution.effectiveCritPct;
  // 연쇄 운명 — 큐가 있으면 강제 크리. 큐는 이번 공격에 소비.
  const fatedChainConsumed = attacker.flags.fatedChainCritPending;
  // 집중의 호흡 (AP) — 큐가 있으면 이 공격 크리 강제 + 크리뎀 보너스. 1회 소비.
  const focusedBreathConsumed = attacker.turn.focusedBreathCritDmgBonusPct > 0;
  const guaranteedCrit = fatedChainConsumed || focusedBreathConsumed;
  const critOverflowDmgBonus = guaranteedCrit
    ? computeCritOverflowBonus(rawCritPct)
    : critResolution.overflowDamageBonus;
  const focusedBreathCritDmgBonus = focusedBreathConsumed
    ? attacker.turn.focusedBreathCritDmgBonusPct / 100
    : 0;
  const critRoll = guaranteedCrit
    ? true
    : effectiveCritPct > 0
      ? combatRandom() * 100 < effectiveCritPct
      : false;
  // 광기 (AP) — 자신 ATK +pct%. atk_multiplier 적용 전에 가산.
  const madnessAtkBonus =
    nextBuffsTimedFromAp.playerAtkBuffTurnsLeft > 0 &&
    nextBuffsTimedFromAp.playerAtkBuffPct > 0
      ? Math.floor((attacker.player.atk * nextBuffsTimedFromAp.playerAtkBuffPct) / 100)
      : 0;
  // 베이스 데미지 — ATK + rampage + powerBonus + berserk + gust + enduringStrike + madness vs targetDef.
  const basicAttackPower = usesMagicBasicAttack
    ? (attacker.player.magicAtk ?? attacker.player.atk)
    : attacker.player.atk;
  const baseAtkValue =
    basicAttackPower +
    attacker.buffs.rampageAtkBonus +
    powerBonus +
    berserkBonus +
    gustBonus +
    enduringStrikeBonus +
    madnessAtkBonus;
  // 약점 분석으로 인한 본인 ATK 페널티 (defender 가 적용한 페널티) 반영.
  const baseAtkWithAnalysis = Math.max(
    0,
    baseAtkValue - defender.buffs.opponentAtkPenalty,
  );
  // PR-5a: v2 buff/debuff 격리 해제 — 일반 공격 damage 에도 v2 buff 곱셈.
  // attacker 측 v2 atk-stats buff/debuff 합산 → atk 곱. defender 측 vit buff/debuff → def 곱.
  const v2AtkMultAttacker = v2AtkBuffMult(attacker.v2SelfBuffs, attacker.v2SelfDebuffs);
  const v2DefMultDefender = v2DefBuffMult(defender.v2SelfBuffs, defender.v2SelfDebuffs);
  const v2EffectiveAtk = v2AtkMultAttacker !== 1
    ? Math.floor(baseAtkWithAnalysis * v2AtkMultAttacker)
    : baseAtkWithAnalysis;
  const selectedTargetDef = v2DefMultDefender !== 1
    ? Math.floor(targetDef * v2DefMultDefender)
    : targetDef;
  const v2EffectiveTargetDef = unexploredDefensePvP(selectedTargetDef, attacker, attackContext);
  // AP 스킬의 atk_multiplier 는 모든 ATK 합산 후 곱.
  const atkForDmg =
    apAtkMult !== 1
      ? Math.floor(v2EffectiveAtk * apAtkMult)
      : v2EffectiveAtk;
  const baseDmgSingleHit = damageBetween(atkForDmg + paragonBasicBonus(attacker.player, v2EffectiveAtk, duelistModifiers), v2EffectiveTargetDef);
  // 광살참 (AP) — 같은 fire 에서 hits 번 반복. apHits=1 이면 그대로.
  const baseDmgBeforeDuelist = apHits > 1 ? baseDmgSingleHit * apHits : baseDmgSingleHit;
  const stanceDmg = (attacker.player.duelistStanceBonusPct ?? 0) > 0
    ? Math.max(1, Math.floor(baseDmgBeforeDuelist * (1 + attacker.player.duelistStanceBonusPct! / 100)))
    : baseDmgBeforeDuelist;
  const declarationDamagePct =
    duelistModifiers.basicDamagePct + duelistModifiers.rampDamagePct;
  const baseDmg = declarationDamagePct > 0
    ? Math.max(1, Math.floor(stanceDmg * (1 + declarationDamagePct / 100)))
    : stanceDmg;
  // 처형 — defender 의 HP 비율이 임계 미만이면 데미지 ×mult.
  const exMult = attacker.player.executionDamageMult ?? 1;
  const exFraction = attacker.player.executionHpFraction ?? 0;
  const executionActive =
    exMult > 1 && exFraction > 0 && defender.hp / defender.maxHp < exFraction;
  const dmgAfterExecution = executionActive
    ? Math.max(1, Math.floor(baseDmg * exMult))
    : baseDmg;
  // 집중의 호흡 (AP) — 그 1발 한정 critMult +pct% (가산 후 한 번에 곱).
  const critMult =
    (attacker.player.critMult ?? CRIT_MULT_BASE) +
    focusedBreathCritDmgBonus +
    critOverflowDmgBonus +
    duelistModifiers.basicCritMultAdd;
  const dmgAfterCrit = critRoll
    ? Math.floor(dmgAfterExecution * critMult)
    : dmgAfterExecution;
  // 행운의 별 (5티어).
  const luckyStarPct = attacker.player.luckyStarChancePct ?? 0;
  const luckyStarFires =
    luckyStarPct > 0 && combatRandom() * 100 < luckyStarPct;
  const dmgAfterLuckyStar = luckyStarFires
    ? Math.floor(dmgAfterCrit * LUCKY_STAR_DAMAGE_MULT)
    : dmgAfterCrit;
  // 암살 — 모든 배수 후 ×N.
  const dmg = assassinFires
    ? Math.floor(dmgAfterLuckyStar * attacker.player.assassinateDmgMult!)
    : dmgAfterLuckyStar;
  // 천명 (4티어) — 확률로 적 현재 HP 의 N% 추가 고정 피해.
  const decreeFires =
    (attacker.player.heavenDecreeChancePct ?? 0) > 0 &&
    combatRandom() * 100 < attacker.player.heavenDecreeChancePct!;
  const decreeDmg = decreeFires
    ? Math.floor((defender.hp * HEAVEN_DECREE_HP_PCT) / 100)
    : 0;
  // 충돌파 (6티어) — 매 IMPACT_WAVE_INTERVAL 턴마다 본타 첫 공격에 추가 고정 피해.
  const impactPct = attacker.player.impactWaveHpPct ?? 0;
  const impactFires =
    impactPct > 0 &&
    isFirstAttackOfTurn &&
    turnNumber % IMPACT_WAVE_INTERVAL === 0;
  const impactDmg = impactFires
    ? Math.floor((defender.hp * impactPct) / 100)
    : 0;
  // 폭풍 일격 (AP) — fire 시 (player.atk × spdPct/100) 추가 고정 데미지. targetDef 무시.
  const stormBonus = computeStormBonus(attacker.player.atk, apMultEffect);
  const totalDmgBeforeVuln = dmg + decreeDmg + impactDmg + stormBonus;
  // PR2-B 속박 — 시전자(attacker)가 속박 활성 시 가하는 피해 +%. 모든 평타 배수 끝 마지막 곱(PvE 미러).
  const totalDmgAfterVuln =
    attacker.stacks.enemyVulnTurns > 0
      ? Math.max(
          1,
          Math.floor(totalDmgBeforeVuln * (1 + attacker.stacks.enemyVulnPct / 100)),
        )
      : totalDmgBeforeVuln;
  const timedDamageDown =
    attacker.stacks.damageDownTurns > 0 && attacker.stacks.damageDownPct > 0
      ? Math.max(
          1,
          Math.floor(totalDmgAfterVuln * (1 - attacker.stacks.damageDownPct / 100)),
        )
      : totalDmgAfterVuln;
  const totalDmg = applyNextAttackDamageDown(timedDamageDown, attacker.stacks.nextAttackDamageDownPct);
  const fixedDamage = decreeDmg + impactDmg + stormBonus;
  // Preserve the existing integer allocation after vulnerability/damage down;
  // execution bypasses durability without turning its direct body into fixed damage.
  const [directDmg, independentDmg] = distributeBoostedHits(
    [dmg, fixedDamage],
    totalDmg,
  );
  const manaShieldEligibleDmg = executionActive ? 0 : directDmg;
  const manaShieldBypassDmg = independentDmg + (executionActive ? directDmg : 0);
  return {
    assassinFires, critRoll, crushReduction, cyclingChiThisTurn, decreeFires, dmg, directDmg, enduringStrikeBonus, executionActive, fatedChainConsumed, focusedBreathConsumed, impactFires, luckyStarFires, manaShieldBypassDmg, manaShieldEligibleDmg, totalDmg, weakpointDefIgnore,
  };
}

export function advanceTurnPvP(
  state: PvPBattleState,
  action: PlayerAction = { kind: "attack" },
  options: PvPPhaseEndOptions = {},
): PvPBattleState {
  if (state.phase === "ended") return state;
  const actor = state.phase;
  const next = advanceTurnPvPBody(state, action, options);
  // A normal phase exit already completes its action. Direct lethal hits return before that exit.
  return next.phase === "ended" && !options.embeddedBasic &&
    next[actor].turn.completedPlayerTurns === state[actor].turn.completedPlayerTurns
    ? finishUnexploredActionPvP(next, actor, actor === "p1" ? "p2" : "p1") : next;
}

function advanceTurnPvPBody(
  state: PvPBattleState,
  action: PlayerAction = { kind: "attack" },
  phaseEndOptions: PvPPhaseEndOptions = {},
): PvPBattleState {
  if (state.phase === "ended") return state;
  const { atkKey, defKey } = actorKeys(state.phase);

  // 새 attacker 턴 진입 시 timed 효과 -1 + 빛의 활공 큐 소비.
  // turn 1 (completedPlayerTurns=0) 은 가드 — 발동된 적 없음. endAttackerPhase 가 다음 공격자의
  // attacksLeft 에 rollAttackCount + nextTurnAttackBonus 만 더해두므로 큐 소비는 여기서.
  if (
    !phaseEndOptions.embeddedBasic && state[atkKey].turn.firstAttackPending &&
    state[atkKey].turn.completedPlayerTurns > 0
  ) {
    const a = state[atkKey];
    const consumeQueued = a.turn.queuedExtraAttacks;
    state = setSide(state, atkKey, {
      ...a,
      attacksLeft: a.attacksLeft + consumeQueued,
      buffs: decrementTimedEffects(a.buffs),
      turn: { ...a.turn, queuedExtraAttacks: 0 },
    });
  }

  // ── 공격 페이즈 ──────────────────────────────────────────────────────────
  // 공격자의 모든 공격을 처리 → 마지막 공격 후 연타/광속/풍사슬/연참 체크 → 끝나면 상대 페이즈로.
  // 포션 사용은 한 번 마시고 즉시 페이즈 종료.

  if (action.kind === "use_potion") {
    let st = applyPotionTo(state, atkKey, action.potion);
    const a = st[atkKey];
    st = setSide(st, atkKey, {
      ...a,
      duelistBuff: interruptDuelistRamp(a.duelistBuff),
      attacksLeft: rollPvPAttackCount(a, st[defKey]),
      turn: { ...a.turn, firstAttackPending: true },
    });
    return endAttackerPhase(st, atkKey, defKey, phaseEndOptions);
  }

  let attacker = state[atkKey];
  let defender = state[defKey];

  // 강공격 — POWER_ATTACK_TURN_INTERVAL 턴마다 첫 공격에 ATK + powerAttackBonus.
  const turnNumber = attacker.turn.completedPlayerTurns + 1;
  const isFirstAttackOfTurn = !phaseEndOptions.embeddedBasic && attacker.turn.firstAttackPending;
  // Embedded basics resolve their own normal hit effects, but never recurse into
  // another generated attack through weakpoint, every-N, or tier-6 hooks.
  const allowGeneratedAttackHooks = !phaseEndOptions.embeddedBasic;
  const unexploredAttack = beginUnexploredAttackPvP(state, atkKey,
    phaseEndOptions.basicOrigin ?? (isFirstAttackOfTurn ? "manual_basic" : "extra_basic"));
  state = unexploredAttack.state;
  attacker = state[atkKey];
  if (isFirstAttackOfTurn && attacker.stacks.tier6Uniques) {
    state = applyTier6UniquePvpEvent(state, atkKey, defKey, {
      kind: "action_start",
      shield: attacker.stacks.playerShield,
      maxHp: attacker.maxHp,
      origin: { actionId: turnNumber, eventId: state.log.length },
    });
    attacker = state[atkKey];
    defender = state[defKey];
  }
  if (isFirstAttackOfTurn && attacker.attacksLeft > 1) {
    state = {
      ...state,
      log: appendLog(state.log, {
        kind: "info",
        text: `${attacker.name}의 ${attacker.attacksLeft}회 공격!`,
      }),
    };
  }
  const powerBonus =
    isFirstAttackOfTurn &&
    turnNumber % POWER_ATTACK_TURN_INTERVAL === 0 &&
    (attacker.player.powerAttackBonus ?? 0) > 0
      ? attacker.player.powerAttackBonus!
      : 0;
  const consumedDuelist = attacker.duelistBuff
    ? consumeDuelistBasicHit(attacker.duelistBuff)
    : {
        modifiers: {
          basicDamagePct: 0,
          basicCritChancePct: 0,
          basicDefPenetrationPct: 0,
          rampDamagePct: 0,
          basicCritMultAdd: 0,
          basicCritChanceCap: CRIT_PCT_CAP,
        },
        buff: null,
      };

  // AP 스킬 — 그 턴 첫 공격 명중에 슬롯 순서로 최대 3개 발동. 공격형은 최대 1개.
  // AP 스킬은 v2 미장착(equippedAPSkills 항상 빈값) — 발동 경로 제거, no-op 상수로 통과.
  const apSel: {
    offensive: EquippedAPSkill | null;
    utilities: EquippedAPSkill[];
    totalCost: number;
  } = { offensive: null, utilities: [], totalCost: 0 };
  const apOffensiveFires = apSel.offensive;
  const apUtilityFires = apSel.utilities;
  const apAllFired = apOffensiveFires
    ? [apOffensiveFires, ...apUtilityFires]
    : apUtilityFires;
  const apOffensiveSkill = apOffensiveFires?.skill ?? null;
  const apAllFiredSkills = apAllFired.map((e) => e.skill);
  // atk_multiplier 계열 — 광살참(multi_hit_self_damage) / 천뢰(atk_multiplier_with_silence)
  // 도 atkMult/ignoresDef/ignoresEvasion 공유.
  // apMultEffect 는 아래(atk_plus_spd_pct_bonus·multi_hit_self_damage 자해)에서도 쓰여 유지.
  // 파생은 combatShared.extractApEffect 로 단일화 — PvE 엔진과 공유(divergence 방지).
  const apMultEffect = apOffensiveSkill?.effect;
  const {
    atkMult: apAtkMult,
    ignoresDef: apIgnoresDef,
    ignoresEvasion: apIgnoresEvasion,
    hits: apHits,
  } = extractApEffect(apMultEffect);

  // ── 잔상 (defender 측 enemyAttackBlockedCount) ────────────────────────────
  // 방어자가 직전 자기 페이즈에서 잔상을 발동했으면, 이번 공격을 통째 무효. 1회 소비.
  // dodge cascade 보다 우선 (가장 강력한 회피). AP 회복은 행동 시도이므로 +1.
  if (defender.buffs.enemyAttackBlockedCount > 0) {
    const blockedLog = appendLog(state.log, {
      kind: "info",
      text: `[잔상] ${defender.name}: ${attacker.name}의 공격이 잔상을 베었다.`,
    });
    const nextAttacker: PvPSide = {
      ...attacker,
      attacksLeft: attacker.attacksLeft - (phaseEndOptions.embeddedBasic ? 0 : 1),
      turn: phaseEndOptions.embeddedBasic ? attacker.turn : { ...attacker.turn, firstAttackPending: false },
    };
    const nextDefender: PvPSide = {
      ...defender,
      buffs: {
        ...defender.buffs,
        enemyAttackBlockedCount: defender.buffs.enemyAttackBlockedCount - 1,
      },
    };
    const nextSt = setSide(
      setSide({ ...state, log: blockedLog }, atkKey, nextAttacker),
      defKey,
      nextDefender,
    );
    if (phaseEndOptions.embeddedBasic || nextAttacker.attacksLeft > 0) return nextSt;
    return endAttackerPhase(nextSt, atkKey, defKey, phaseEndOptions);
  }

  // ── 방어자 완전 회피 cascade + 일반 회피 경감 ─────────────────────────────
  // 1. 그림자 보법 — 페이즈 첫 공격(firstAttackPending) 시 한 번만 굴려, 발동하면 페이즈 통째 회피.
  // 2. 회피 강화 (evadesRemaining) — 잔량 > 0 이면 우선 1 소비, 이 공격 회피.
  // 3. 일반 회피도 — 적중도와 대결해 직접 피해를 일정 비율 경감.
  // 4. 행운의 방패 (luckyShieldBlockPct) — 완전 무효 확률 굴림.
  // 명시적 완전 회피에만 dodge effects(곡예/무한 가시/반사 회피/반격/유격)를 적용한다.

  // AP 스킬의 ignoresEvasion = true (천살 등) 면 회피 cascade 전체 스킵.
  let evasionReductionPct = 0;
  if (!apIgnoresEvasion) {
    if (isFirstAttackOfTurn) {
      const shadowStepPct = defender.player.shadowStepPct ?? 0;
      if (shadowStepPct > 0 && combatRandom() * 100 < shadowStepPct) {
        return applyShadowStepDodge(state, atkKey, defKey, phaseEndOptions);
      }
    }
    if (defender.stacks.evadesRemaining > 0) {
      return applyPerAttackDodge(
        state,
        atkKey,
        defKey,
        `[회피 강화] ${defender.name}이(가) 공격을 회피했다.`,
        true,
        true,
        phaseEndOptions,
      );
    }
    const precisionMult = attacker.player.precisionEvasionMult ?? 1;
    // 이중 행운·만물 행운·회전 운기·선풍각은 기본 회피도에 곱하는 증가율이다.
    const luckEvadeBonus = defender.flags.luckyBuffActive
      ? defender.player.doubleLuck?.evade ?? 0
      : 0;
    const universalLuckEvadeBonus = defender.player.universalLuckBonusPct ?? 0;
    // PR2-B 선풍각 — 회피 temp 버프. PvP 는 회피가 유효축이라 실제 작동.
    const skillEvadeBonus =
      defender.stacks.skillEvasionTurns > 0 ? defender.stacks.skillEvasionPct : 0;
    const temporaryEvasionIncreasePct =
      luckEvadeBonus +
      universalLuckEvadeBonus +
      defender.buffs.cyclingChiBonus +
      skillEvadeBonus;
    const defenderEvaR = Math.max(
      0,
      (defender.player.evaRating ?? defender.player.evasionPct ?? 0) *
        precisionMult *
        (1 + Math.max(0, temporaryEvasionIncreasePct) / 100),
    );
    const attackerAccR = effectivePvPAccuracyRating(attacker, defender);
    evasionReductionPct = pvpEvasionDamageReductionPct(
      defenderEvaR,
      attackerAccR,
    );
    const luckyShieldPct = defender.player.luckyShieldBlockPct ?? 0;
    if (luckyShieldPct > 0 && combatRandom() * 100 < luckyShieldPct) {
      return applyPerAttackDodge(
        state,
        atkKey,
        defKey,
        `[행운의 방패] ${defender.name}이(가) 공격을 흘려보냈다.`,
        false,
        false,
        phaseEndOptions,
      );
    }
  }

  // AP 스킬 시한부 버프 — 발동턴 damage calc 부터 효과 받도록 attacker.buffs 를 미리 갱신.
  // decrementTimedEffects 는 다음 attacker 페이즈 진입 시 -1 → 발동턴 + (turns-1) 후속 = 총 turns 턴.
  // dodge cascade 직후이라 — 회피된 공격에는 AP 가 발동 안 하니 위에서 이미 return 된 상태.
  const nextBuffsTimedFromAp = attacker.buffs;

  const { assassinFires, critRoll, crushReduction, cyclingChiThisTurn, decreeFires, dmg: dmgBeforeEvasion, directDmg, enduringStrikeBonus, executionActive, fatedChainConsumed, focusedBreathConsumed, impactFires, luckyStarFires, manaShieldBypassDmg, manaShieldEligibleDmg, totalDmg: totalDmgBeforeEvasion, weakpointDefIgnore } = computeAttackDamagePvP(
    attacker,
    defender,
    powerBonus,
    isFirstAttackOfTurn,
    turnNumber,
    nextBuffsTimedFromAp,
    apMultEffect,
    apAtkMult,
    apHits,
    apIgnoresDef,
    consumedDuelist.modifiers,
    unexploredAttack.context,
  );
  const basicDamageMult = phaseEndOptions.basicDamageMult ?? (1 + (
    unexploredAttack.context.kind === "manual_basic"
      ? attacker.player.basicAttackDamagePct ?? 0 : attacker.player.extraBasicAttackDamagePct ?? 0
  ) / 100);
  const finalDirectMult = basicDamageMult * unexploredAttack.damageMult * hyeolhyangBasicAttackMult(attacker.player.skillSecrets, defender.v2Dots) * (1 + pvpSecretModifier(attacker, defender, "damagePct", { attack: "basic" }) / 100);
  const dmg = Math.floor(applyEvasionDamageReduction(
    dmgBeforeEvasion,
    evasionReductionPct,
  ) * finalDirectMult + 1e-9);
  let evasionPreventedDamage = 0;
  let mitigatedDirectBodyDamage = 0;
  let totalDmg = 0;
  let damageBeforeSetEffects = 0;
  let damageAfterUnyielding = 0;
  const labels: string[] = [];
  if (phaseEndOptions.embeddedBasic && attacker.stacks.unexplored?.chainDriveResolving) labels.push("연쇄 구동");
  if (powerBonus > 0) labels.push("강공격");
  if (powerBonus > 0 && crushReduction > 0) labels.push("분쇄");
  if (executionActive) labels.push("처형");
  if (critRoll) labels.push("치명타");
  if ((attacker.player.duelistStanceBonusPct ?? 0) > 0) labels.push("결투 태세");
  if (luckyStarFires) labels.push("행운의 별");
  if (assassinFires) labels.push("암살");
  if (decreeFires) labels.push("천명");
  if (impactFires) labels.push("충돌파");
  if (enduringStrikeBonus > 0) labels.push("불굴의 일격");
  if (weakpointDefIgnore) labels.push("약점 적중");
  if (fatedChainConsumed) labels.push("연쇄 운명");
  for (const skill of apAllFiredSkills) labels.push(skill.name);
  const prefix = labels.length > 0 ? `[${labels.join(" + ")}] ` : "";
  // ── 방어자 측 데미지 감산 (결의 → 가드 → 굳건한 의지 → 철벽 → 불굴 → 흡혈 갑옷) ──
  // 결의 (AP, defender 가 자기에게 시전한 효과) — 받는 피해 -pct%. 다른 감산 전에 먼저 적용.
  const resolveReductionActive =
    defender.buffs.playerDmgReductionTurnsLeft > 0 &&
    defender.buffs.playerDmgReductionPct > 0;
  let dmgAfterResolve = 0;
  // 별빛 인내(enchant endure) — 받는 피해 -pct%. 결의 다음·가드 전 곱연산, 항상 활성, 최소 1.
  //   PvE(enemyPhase)에선 적용되나 PvP 에선 inert 였던 걸 미러(2026-06-19, full mirror).
  const endurePct = defender.player.enchantEndurePct ?? 0;
  let enduredDmg = 0;
  // 받피감 — 패시브 + 액티브 임시 버프 + 저체력 성물을 합산해 인내 다음·가드 전에 적용한다.
  const passiveReducePct = pvpSideDamageTakenReductionPct(defender, attacker);
  let passiveReduced = 0;
  let stabilityReduced = 0;
  let wardReduced = 0;
  let nextTripleWard = defender.stacks.tripleWard;
  let wardDamageReductionPct = 0;
  let wardDamageRemaining = 0;
  const wardDamageKind =
    attacker.player.passiveMagicBasicAttack === true &&
    (attacker.player.magicAtk ?? 0) > attacker.player.atk
      ? "magic"
      : "physical";
  const guard = defender.player.guard;
  let guarded = 0;
  const steadfastFlat = defender.player.steadfastWillFlat ?? 0;
  let afterSteadfast = 0;
  const magicBarrier = resolveMagicBarrierDamage({
    rawDamage: manaShieldEligibleDmg,
    durability: defender.magicBarrier ?? 0,
    absorbPct: defender.player.magicBarrierPvpAbsorbPct,
    efficiencyPct: defender.player.magicBarrierPvpEfficiencyPct,
    eligible: manaShieldEligibleDmg > 0,
    mitigateBody: (bodyRawDamage) => {
      const bodyAndBypassDamage = bodyRawDamage + manaShieldBypassDmg;
      if (bodyAndBypassDamage <= 0) return 0;
      totalDmg = applyEvasionDamageReduction(
        bodyAndBypassDamage,
        evasionReductionPct,
      );
      damageBeforeSetEffects = totalDmg;
      // Mana durability partitions raw damage first. Independent fixed damage stays outside set effects.
      const bodyDirectRaw = executionActive ? directDmg : bodyRawDamage;
      const directAfterEvasion = applyEvasionDamageReduction(bodyDirectRaw, evasionReductionPct);
      evasionPreventedDamage = Math.max(0, bodyDirectRaw - directAfterEvasion);
      const boostedDirect = Math.floor(directAfterEvasion * finalDirectMult + 1e-9);
      const reducedDirect = unyieldingDamagePvP(defender, boostedDirect);
      const independent = totalDmg - directAfterEvasion;
      totalDmg = independent + boostedDirect;
      damageAfterUnyielding = independent + reducedDirect;
      dmgAfterResolve = resolveReductionActive
        ? Math.max(
            1,
            Math.floor(
              damageAfterUnyielding *
                (1 - defender.buffs.playerDmgReductionPct / 100),
            ),
          )
        : damageAfterUnyielding;
      enduredDmg =
        endurePct > 0
          ? Math.max(
              1,
              Math.floor(dmgAfterResolve * (1 - endurePct / 100)),
            )
          : dmgAfterResolve;
      passiveReduced =
        passiveReducePct > 0
          ? Math.max(
              1,
              Math.floor(enduredDmg * (1 - passiveReducePct / 100)),
            )
          : enduredDmg;
      const stabilityPct = tripleWardStabilityReductionPct(nextTripleWard);
      stabilityReduced = stabilityPct > 0
        ? Math.max(
            1,
            Math.floor(passiveReduced * (1 - stabilityPct / 100)),
          )
        : passiveReduced;
      const ward = resolveTripleWardDamage(
        nextTripleWard,
        wardDamageKind,
        "pvp",
        [stabilityReduced],
      );
      nextTripleWard = ward.state;
      wardReduced = ward.totalDamage;
      wardDamageReductionPct = ward.reductionPct;
      wardDamageRemaining = ward.remaining;
      guarded =
        guard &&
        guard.turns > 0 &&
        defender.turn.enemyPhasesCompleted < guard.turns
          ? Math.max(0, wardReduced - guard.reduction)
          : wardReduced;
      afterSteadfast =
        steadfastFlat > 0 ? Math.max(0, guarded - steadfastFlat) : guarded;
      const mitigatedBodyDamage = scalePvPDamage(state, afterSteadfast);
      // Allocate integers before shield/survival, multiplying before dividing so
      // an exact 50/97 direct partition cannot round down to 49.
      [mitigatedDirectBodyDamage] = distributeBoostedHits(
        [reducedDirect, independent], mitigatedBodyDamage,
      );
      return mitigatedBodyDamage;
    },
  });
  const resolveApplied = dmgAfterResolve < damageAfterUnyielding;
  const endureApplied = enduredDmg < dmgAfterResolve;
  const passiveReduceApplied = passiveReduced < enduredDmg;
  const guardApplied = guarded < wardReduced;
  const steadfastApplied = afterSteadfast < guarded;
  const shieldAbsorbed = Math.min(
    defender.stacks.playerShield,
    magicBarrier.hpBoundDamage,
  );
  const painHit = deferPain(defender.stacks.pain, magicBarrier.hpBoundDamage - shieldAbsorbed, true);
  const dmgToHp = painHit.immediate;
  if (painHit.deferred > 0) defender = { ...defender, stacks: { ...defender.stacks, pain: painHit.state } };
  recordCombatDamage("basic", defKey, defender.hp, dmgToHp, shieldAbsorbed + magicBarrier.absorbedDamage);
  const newShield = defender.stacks.playerShield - shieldAbsorbed;
  // 보호막이 공격을 전부 흡수한 경우에는 피격 반사·반격이 발동하지 않는다.
  // 보호막을 뚫고 HP 피해가 남은 공격은 기존과 동일하게 처리한다.
  const hitStoppedByShield = shieldAbsorbed > 0 && dmgToHp <= 0;
  // 불굴 — HP 0 직전 1 로 막아준다 (전투당 1회).
  const berserkerSurvival = applyBerserkerHostileDamagePvP(
    defender,
    defender.hp - dmgToHp,
    defKey,
  );
  const defenderAfterSurvival = berserkerSurvival.side;
  const wouldKill = defenderAfterSurvival.hp <= 0;
  const enduranceFires =
    wouldKill &&
    !!defender.player.enduranceActive &&
    !defender.flags.enduranceTriggered;
  const defenderHpAfterDmg = enduranceFires
    ? 1
    : defenderAfterSurvival.hp;
  if (enduranceFires) recordCombatMetric("survival_restoration", "endurance", defKey, 1);
  // Durability spill belongs to the eligible direct body, not independent damage.
  // Ordinary shields absorb the direct partition first; survival bounds actual HP loss.
  const directHpDamage = Math.max(0, Math.min(
    defender.hp - defenderHpAfterDmg,
    mitigatedDirectBodyDamage + magicBarrier.spillDamage - shieldAbsorbed,
  ));
  // 흡혈 갑옷 — 받은 HP 피해의 N% HP 회복 (생존 시).
  const bloodfeastPct = defender.player.bloodfeastPct ?? 0;
  const bloodfeastHeal =
    bloodfeastPct > 0 &&
    dmgToHp > 0 &&
    defenderHpAfterDmg > 0 &&
    !berserkerSurvival.triggered
      ? Math.floor((dmgToHp * bloodfeastPct) / 100)
      : 0;
  const newDefenderHp =
    bloodfeastHeal > 0
      ? Math.min(defender.maxHp, defenderHpAfterDmg + bloodfeastHeal)
      : defenderHpAfterDmg;
  const bloodfeastActualHeal = newDefenderHp - defenderHpAfterDmg;
  recordCombatMetric("healing", "bloodfeast", defKey, bloodfeastActualHeal);
  const defenderHealShield = healToShield(
    defender.player.equipSignatures,
    {
      actualHeal: bloodfeastActualHeal,
      calculatedHeal: bloodfeastHeal,
      maxHp: defender.maxHp,
    },
  );
  const newShieldAfterHeal = newShield + (defenderHealShield?.amount ?? 0);
  const sigDefGain = onHitTakenDefGain(defender.player.equipSignatures);
  const passiveDefGainPct = defender.player.defGainOnHitPct ?? 0;
  const braceGainPct = passiveDefGainPct + (sigDefGain?.pct ?? 0);
  const prevBraceDefBonus = defender.stacks.braceDefBonus ?? 0;
  const nextBraceDefBonus =
    braceGainPct > 0 && dmgToHp > 0
      ? Math.min(
          defender.player.def,
          prevBraceDefBonus + Math.floor((dmgToHp * braceGainPct) / 100),
        )
      : prevBraceDefBonus;
  const braceDefDelta = nextBraceDefBonus - prevBraceDefBonus;
  // ── 로그 — 결의 → 가드 → 굳건한 의지 → 철벽 → 본타 → 불굴 → 흡혈 갑옷 → 이중 행운 → 흡혈 ──
  let log = state.log;
  if (painHit.deferred > 0) log = appendLog(log, painDeferLog(painHit.deferred, painHit.state!.debt, { side: atkKey }));
  if (damageBeforeSetEffects < totalDmgBeforeEvasion) {
    log = appendLog(log, {
      kind: "info",
      text: `[회피 경감 ${evasionReductionPct.toFixed(1)}%] ${defender.name} 피해 -${totalDmgBeforeEvasion - damageBeforeSetEffects}`,
    });
  }
  if (resolveApplied) {
    log = appendLog(log, {
      kind: "info",
      text: `[결의] ${defender.name} 피해 -${damageAfterUnyielding - dmgAfterResolve}`,
    });
  }
  if (endureApplied) {
    log = appendLog(log, {
      kind: "info",
      text: `[인내] ${defender.name} 피해 -${dmgAfterResolve - enduredDmg}`,
    });
  }
  if (passiveReduceApplied) {
    log = appendLog(log, {
      kind: "info",
      text: `[받피감] ${defender.name} 피해 -${enduredDmg - passiveReduced}`,
    });
  }
  if (stabilityReduced < passiveReduced) {
    log = appendLog(log, {
      kind: "info",
      text: `[영역 안정 ${defender.stacks.tripleWard.stabilityStacks}중첩] ${defender.name} 피해 -${passiveReduced - stabilityReduced}`,
    });
  }
  if (wardDamageReductionPct > 0) {
    log = appendLog(log, {
      kind: "info",
      text: `[${TRIPLE_WARD_LABELS[wardDamageKind]}] ${defender.name} 직접 ${wardDamageKind === "magic" ? "마법" : "물리"} 피해 ${wardDamageReductionPct}% 감소 (${wardDamageRemaining}회 남음)`,
    });
  }
  if (guardApplied) {
    log = appendLog(log, {
      kind: "info",
      text: `[가드] ${defender.name} 피해 -${passiveReduced - guarded}`,
    });
  }
  if (steadfastApplied) {
    log = appendLog(log, {
      kind: "info",
      text: `[굳건한 의지] ${defender.name} 피해 -${guarded - afterSteadfast}`,
    });
  }
  if (shieldAbsorbed > 0) {
    log = appendLog(log, {
      kind: "info",
      text: `[철벽] ${defender.name} 보호막이 ${shieldAbsorbed} 흡수 (남은 ${newShield})`,
    });
  }
  for (const entry of magicBarrierCombatLogEntries(magicBarrier)) {
    log = appendLog(log, { ...entry, side: defKey });
  }
  log = appendLog(log, {
    kind: "player_attack",
    text: `${prefix}공격! ${dmgToHp} 피해를 입혔다.`,
  });
  if (attacker.duelistBuff) {
    log = appendLog(log, {
      kind: "info",
      text: duelistDeclarationProgress(
        consumedDuelist.buff,
        attacker.duelistBuff.declarationName,
      ),
      side: atkKey,
    });
  }
  if (berserkerSurvival.triggered) {
    log = appendLog(log, {
      kind: "info",
      text: `[사망 극복] ${defender.name}이(가) 쓰러지지 않고 HP ${defenderHpAfterDmg}로 돌아왔다.`,
      side: defKey,
    });
    if ((defender.player.berserkerMadnessRank ?? 0) >= 4) {
      log = appendLog(log, {
        kind: "info",
        text: `[패황의 지배] 다음 공격 강화 · 멸왕일도 1회 재충전.`,
        side: defKey,
      });
    }
  }
  if (enduranceFires) {
    log = appendLog(log, {
      kind: "info",
      text: `[불굴] ${defender.name} 마지막 한 숨! HP 1로 버텼다!`,
    });
  }
  if (bloodfeastHeal > 0) {
    log = appendLog(log, {
      kind: "info",
      text: `[흡혈 갑옷] ${defender.name}의 HP +${bloodfeastHeal}`,
    });
  }
  if (defenderHealShield) {
    log = appendLog(log, {
      kind: "info",
      text: `[${defenderHealShield.label}] ${defender.name} 보호막 +${defenderHealShield.amount}`,
    });
  }
  if (braceDefDelta > 0) {
    const label = [passiveDefGainPct > 0 ? "강체" : null, sigDefGain?.label]
      .filter(Boolean)
      .join(" + ");
    log = appendLog(log, {
      kind: "info",
      text: `[${label}] ${defender.name} 방어 +${braceDefDelta}`,
      side: defKey,
    });
  }
  // 이중 행운 — 첫 크리 발동 순간 활성화.
  const shouldActivateLucky =
    critRoll &&
    !attacker.flags.luckyBuffActive &&
    (attacker.player.doubleLuck?.crit ?? 0) > 0;
  if (shouldActivateLucky) {
    log = appendLog(log, {
      kind: "info",
      text: `[이중 행운] ${attacker.name} 회피/치명타 +${attacker.player.doubleLuck!.crit}% 발동!`,
    });
  }
  // 흡혈 / 행운의 흡혈 / 흡혈의 룬 — 보호막을 뚫고 실제 HP에 가한 피해의 N% HP 회복.
  // 방어막에 전량 흡수돼 로그상 0 피해인 공격은 흡혈도 0이어야 한다.
  const lifestealDamage = Math.min(dmg, dmgToHp);
  const lifestealHeal =
    critRoll && (attacker.player.lifestealCritHealPct ?? 0) > 0
      ? Math.floor((lifestealDamage * attacker.player.lifestealCritHealPct!) / 100)
      : 0;
  const luckyLifestealHeal =
    (attacker.player.luckyLifestealPct ?? 0) > 0
      ? Math.floor((lifestealDamage * attacker.player.luckyLifestealPct!) / 100)
      : 0;
  const runeLifestealHeal =
    (attacker.player.runeLifestealPct ?? 0) > 0
      ? Math.floor((lifestealDamage * attacker.player.runeLifestealPct!) / 100)
      : 0;
  const apLifestealHeal =
    nextBuffsTimedFromAp.playerLifestealTurnsLeft > 0 &&
    nextBuffsTimedFromAp.playerLifestealPct > 0
      ? Math.floor(
          (lifestealDamage * nextBuffsTimedFromAp.playerLifestealPct) / 100,
        )
      : 0;
  // 별빛 흡혈은 장착 패시브 흡혈과 별개로 유지한다.
  const enchantLifestealHeal =
    (attacker.player.enchantLifestealPct ?? 0) > 0
      ? Math.floor((lifestealDamage * attacker.player.enchantLifestealPct!) / 100)
      : 0;
  const passiveLifestealHeal = healingAfterReceivedMultiplier(
    scalePvPHealing(state, Math.floor(
      (Math.max(0, defender.hp - Math.max(0, defenderHpAfterDmg)) *
        (attacker.player.passiveLifestealPct ?? 0)) / 100,
    )),
    attacker.player.receivedHealMult,
  );
  const totalLifestealHeal =
    lifestealHeal +
    luckyLifestealHeal +
    runeLifestealHeal +
    apLifestealHeal +
    enchantLifestealHeal +
    passiveLifestealHeal;
  const newAttackerHp =
    totalLifestealHeal > 0
      ? Math.min(attacker.maxHp, attacker.hp + totalLifestealHeal)
      : attacker.hp;
  const actualLifesteal = newAttackerHp - attacker.hp;
  recordCombatMetric("healing", "lifesteal", atkKey, actualLifesteal);
  let attackerHealShieldAmount = 0;
  if (actualLifesteal > 0) {
    const lsLabels: string[] = [];
    if (lifestealHeal > 0) lsLabels.push("흡혈");
    if (luckyLifestealHeal > 0) lsLabels.push("행운의 흡혈");
    if (runeLifestealHeal > 0) lsLabels.push("흡혈의 룬");
    if (apLifestealHeal > 0) lsLabels.push("흡령");
    if (enchantLifestealHeal > 0) lsLabels.push("별빛 흡혈");
    if (passiveLifestealHeal > 0) lsLabels.push("패시브 흡혈");
    log = appendLog(log, {
      kind: "info",
      text: `[${lsLabels.join(" + ")}] ${attacker.name}의 HP +${actualLifesteal}`,
    });
    const attackerHealShield = healToShield(
      attacker.player.equipSignatures,
      {
        actualHeal: actualLifesteal,
        calculatedHeal: totalLifestealHeal,
        maxHp: attacker.maxHp,
      },
    );
    if (attackerHealShield) {
      attackerHealShieldAmount += attackerHealShield.amount;
      log = appendLog(log, {
        kind: "info",
        text: `[${attackerHealShield.label}] ${attacker.name} 보호막 +${attackerHealShield.amount}`,
      });
    }
  }
  // 출혈/중독 — 적중 시 defender.v2Dots 에 tagged DoT 로 누적.
  // 약점 적중 — 크리 발동 시 그 턴 1회, DEF 무시 큐 추가 + 추가타.
  const weakpointFires =
    allowGeneratedAttackHooks &&
    critRoll &&
    (attacker.player.weakpointExtraAttacks ?? 0) > 0 &&
    !attacker.turn.weakpointUsedThisTurn;
  const weakpointAdd = weakpointFires
    ? attacker.player.weakpointExtraAttacks!
    : 0;
  if (weakpointFires) {
    log = appendLog(log, {
      kind: "info",
      text: `[약점 적중] 빈틈을 노려 한 번 더!`,
    });
  }
  // 연쇄 운명 — 크리 시 그 턴 1회, 다음 공격 크리 강제 큐.
  const fatedChainFires =
    critRoll &&
    !!attacker.player.fatedChainActive &&
    !attacker.turn.fatedChainTriggeredThisTurn;
  if (fatedChainFires) {
    log = appendLog(log, {
      kind: "info",
      text: `[연쇄 운명] ${attacker.name}: 별빛이 다음 결을 점지했다 (다음 공격 치명타 보장).`,
    });
  }
  const newWeakpointLeft =
    Math.max(
      0,
      attacker.stacks.weakpointDefIgnoreLeft - (weakpointDefIgnore ? 1 : 0),
    ) + weakpointAdd;
  // ── AP 스킬 명중 시 부가 효과 dispatch (engine.ts:1189-1363 PvP 미러) ──────────
  // 즉시 효과 (atk_multiplier 계열 외):
  let attackerHpAfterAPHeal = newAttackerHp;
  let apBleedAdd = 0;
  let apEvadesAdd = 0;
  let comboExtraAttacks = 0;
  let queuedExtraAttacksAdd = 0;
  let focusedBreathQueueBonusPct = 0;

  for (const skill of apAllFiredSkills) {
    const effect = skill.effect;
    if (effect.kind === "heal_pct") {
      const amount = scalePvPHealing(
        state,
        Math.floor((attacker.maxHp * effect.pct) / 100),
      );
      const healed = Math.min(attacker.maxHp, attackerHpAfterAPHeal + amount);
      const actual = healed - attackerHpAfterAPHeal;
      attackerHpAfterAPHeal = healed;
      if (actual > 0) {
        log = appendLog(log, {
          kind: "info",
          text: `[${skill.name}] ${attacker.name}의 HP +${actual}`,
        });
        const apHealShield = healToShield(
          attacker.player.equipSignatures,
          {
            actualHeal: actual,
            calculatedHeal: amount,
            maxHp: attacker.maxHp,
          },
        );
        if (apHealShield) {
          attackerHealShieldAmount += apHealShield.amount;
          log = appendLog(log, {
            kind: "info",
            text: `[${apHealShield.label}] ${attacker.name} 보호막 +${apHealShield.amount}`,
          });
        }
      }
    } else if (effect.kind === "apply_bleed") {
      apBleedAdd += effect.stacks;
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${defender.name}에게 출혈 +${effect.stacks}스택`,
      });
    } else if (effect.kind === "add_guaranteed_evades") {
      apEvadesAdd += effect.count;
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] 보장 회피 +${effect.count}`,
      });
    } else if (effect.kind === "extra_attack_this_turn") {
      comboExtraAttacks += effect.count;
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] 이번 턴 추가 공격 +${effect.count}`,
      });
    } else if (effect.kind === "queued_extra_attacks_next_turn") {
      queuedExtraAttacksAdd += effect.count;
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] 다음 턴 기본 공격 +${effect.count}회`,
      });
    } else if (effect.kind === "crit_buff_next_attack") {
      focusedBreathQueueBonusPct = effect.critDmgBonusPct;
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] 다음 공격 치명타 보장 + 치명타 피해 +${effect.critDmgBonusPct}%`,
      });
    } else if (effect.kind === "cleanse_debuffs") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${attacker.name}의 모든 디버프 해제`,
      });
    } else if (effect.kind === "player_dmg_reduction_turns") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${effect.turns}행동 동안 받는 피해 -${effect.pct}%`,
      });
    } else if (effect.kind === "enemy_def_debuff_pct_turns") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${effect.turns}행동 동안 ${defender.name}의 방어력 -${effect.pct}%`,
      });
    } else if (effect.kind === "player_atk_buff_def_debuff_pct_turns") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${effect.turns}행동 동안 공격력 +${effect.atkPct}%, 방어력 -${effect.defPct}%`,
      });
    } else if (effect.kind === "enemy_spd_mult_turns") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${effect.turns}행동 동안 ${defender.name}의 속도 ×${effect.mult}`,
      });
    } else if (effect.kind === "player_spd_mult_turns") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${effect.turns}행동 동안 속도 ×${effect.mult}`,
      });
    } else if (effect.kind === "atk_multiplier_with_silence") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${defender.name} ${effect.silenceTurns}행동 동안 스킬 봉인 (PvP 에선 무효)`,
      });
    } else if (effect.kind === "block_next_enemy_attack") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${defender.name}의 다음 공격 ${effect.count}회 무효`,
      });
    } else if (effect.kind === "lifesteal_dmg_pct_turns") {
      log = appendLog(log, {
        kind: "info",
        text: `[${skill.name}] ${effect.turns}행동 동안 가한 피해의 ${effect.pct}% HP 회복`,
      });
    }
  }

  // 광살참 (multi_hit_self_damage) — 공격형 fire 에서만 자해 HP.
  const madSlashSelfDmg =
    apMultEffect?.kind === "multi_hit_self_damage"
      ? Math.floor((attacker.maxHp * apMultEffect.selfDmgPct) / 100)
      : 0;
  const attackerHpAfterMadSlash =
    madSlashSelfDmg > 0
      ? Math.max(0, attackerHpAfterAPHeal - madSlashSelfDmg)
      : attackerHpAfterAPHeal;
  if (madSlashSelfDmg > 0) {
    log = appendLog(log, {
      kind: "info",
      text: `[${apOffensiveSkill!.name}] ${attacker.name}의 HP -${madSlashSelfDmg} (자해)`,
    });
  }
  // 고유 시그니처 on-crit(Phase 2·PvP 미러) — 군림=공격자 속도 버프, 독니=방어자 중독.
  //   미장착=null/false → byte-identical. critRoll + 피해 발생 게이트.
  const sigDealtDamage = totalDmg > 0;
  // every-N(PvP 미러) — 평타·스킬 공용 실제 적중 N회마다 추가 기본 공격.
  const sigEvery = everyNHitsEffect(attacker.player.equipSignatures);
  const sigEveryN = sigEvery?.hits ?? 0;
  const signatureBonusAttacksLeft = attacker.stacks.signatureBonusAttacksLeft;
  const isSignatureBonusAttack =
    !phaseEndOptions.embeddedBasic &&
    signatureBonusAttacksLeft > 0 &&
    attacker.attacksLeft <= signatureBonusAttacksLeft;
  const nextSigHitCount =
    allowGeneratedAttackHooks &&
    sigEveryN > 0 && sigDealtDamage && !isSignatureBonusAttack
      ? attacker.stacks.signatureHitCount + 1
      : attacker.stacks.signatureHitCount;
  const sigExtraAttack =
    sigEveryN > 0 &&
    nextSigHitCount > attacker.stacks.signatureHitCount &&
    nextSigHitCount % sigEveryN === 0
      ? 1
      : 0;
  if (sigExtraAttack > 0) {
    log = appendLog(log, {
      kind: "info",
      text: `[${sigEvery?.label ?? "연격"}] ${attacker.name} ${sigEveryN}회 적중! 추가 기본 공격!`,
    });
  }
  const sigCritSpeedBuff = onCritSpeedBuff(
    attacker.player.equipSignatures,
    critRoll,
    sigDealtDamage,
  );
  const sigCritPoison = firesOnCritPoison(
    attacker.player.equipSignatures,
    critRoll,
    sigDealtDamage,
  );
  const sigHitPoison = rollOnHitPoison(attacker.player.equipSignatures, sigDealtDamage);
  const sigHitBleed = rollOnHitBleed(attacker.player.equipSignatures, sigDealtDamage);
  // 한기(동결의 갑주) — 공격자 크리 시 방어자 둔화. 공격자 buffs.enemySpdMult 가 상대(방어자)
  //   속도를 늦춘다(effectiveSideSpd: other.enemySpdMult 가 who 를 슬로우). 군림(자속도+)의 거울.
  const sigCritChill = onCritEnemyChill(
    attacker.player.equipSignatures,
    critRoll,
    sigDealtDamage,
  );
  const sigCritDefDebuff = onCritEnemyDefDebuff(
    attacker.player.equipSignatures,
    critRoll,
    sigDealtDamage,
  );
  const sigStatusBlock = statusBlockOnce(defender.player.equipSignatures);
  const sigEnemySlowActiveMult =
    nextBuffsTimedFromAp.enemySpdTurnsLeft > 0
      ? nextBuffsTimedFromAp.enemySpdMult
      : 1;
  const sigHitShock = canApplyShock(defender.stacks.shockAction)
    ? rollOnHitShock(attacker.player.equipSignatures, sigDealtDamage)
    : null;
  const sigStatusFired =
    apBleedAdd > 0 ||
    sigCritPoison ||
    !!sigHitPoison ||
    !!sigHitBleed ||
    !!sigCritChill ||
    !!sigHitShock ||
    !!sigCritDefDebuff;
  const statusBlockSigStatus =
    sigStatusFired && !!sigStatusBlock && !defender.flags.statusBlockUsed;
  const purificationBlockSigStatus =
    sigStatusFired &&
    !statusBlockSigStatus &&
    nextTripleWard.purification > 0;
  const blockSigStatus =
    statusBlockSigStatus || purificationBlockSigStatus;
  if (purificationBlockSigStatus) {
    nextTripleWard = consumePurificationWard(nextTripleWard).state;
  }
  if (statusBlockSigStatus && sigStatusBlock) {
    log = appendLog(log, {
      kind: "info",
      text: `[${sigStatusBlock.label}] ${defender.name} 상태이상을 막았다.`,
    });
  } else if (purificationBlockSigStatus) {
    log = appendLog(log, {
      kind: "info",
      text: `[${TRIPLE_WARD_LABELS.purification}] ${defender.name} 상태이상을 막았다. (${nextTripleWard.purification}회 남음)`,
    });
  } else if (sigCritPoison) {
    log = appendLog(log, {
      kind: "info",
      text: `[독니] ${defender.name}을(를) 중독시켰다!`,
    });
  }
  if (!blockSigStatus && sigHitPoison) {
    log = appendLog(log, {
      kind: "info",
      text: `[${sigHitPoison.label}] ${defender.name}에게 중독 ${sigHitPoison.stacks}스택을 남겼다.`,
    });
  }
  if (!blockSigStatus && sigHitBleed) {
    log = appendLog(log, {
      kind: "info",
      text: `[${sigHitBleed.label}] ${defender.name}에게 출혈 ${sigHitBleed.stacks}스택을 남겼다.`,
    });
  }
  if (sigCritSpeedBuff) {
    log = appendLog(log, {
      kind: "info",
      text: `[${sigCritSpeedBuff.label}] 결정타! 속도가 솟구친다!`,
    });
  }
  if (!blockSigStatus && sigCritChill) {
    log = appendLog(log, {
      kind: "info",
      text: formatChillSlowLog(defender.name, sigCritChill),
    });
  }
  if (!blockSigStatus && sigCritDefDebuff) {
    log = appendLog(log, {
      kind: "info",
      text: formatDefDebuffLog(defender.name, sigCritDefDebuff),
    });
  }
  if (!blockSigStatus && sigHitShock) {
    log = appendLog(log, {
      kind: "info",
      text: formatShockAppliedLog(defender.name, sigHitShock),
    });
  }
  const sigSpdActiveMult =
    nextBuffsTimedFromAp.playerSpdTurnsLeft > 0
      ? nextBuffsTimedFromAp.playerSpdMult
      : 1;
  // 지속 효과 (PR-2 미러).
  // 여기는 cyclingChiBonus(매 턴 누적) 만 추가한다.
  const nextBuffsTimed: PvPSideBuffs = {
    ...nextBuffsTimedFromAp,
    cyclingChiBonus: cyclingChiThisTurn,
    // 군림 on-crit 속도 버프 병합(미발동=빈 객체·기존 버프보다 약하면 Math.max 로 유지).
    ...(sigCritSpeedBuff
      ? {
          playerSpdMult: Math.max(sigSpdActiveMult, sigCritSpeedBuff.mult),
          playerSpdTurnsLeft: Math.max(
            nextBuffsTimedFromAp.playerSpdTurnsLeft,
            sigCritSpeedBuff.turns,
          ),
        }
      : {}),
    // 한기 on-crit 적 둔화 병합(가장 강한 슬로우=Math.min·미발동=빈 객체).
    ...(!statusBlockSigStatus && sigCritChill
      ? {
          enemySpdMult: Math.min(sigEnemySlowActiveMult, sigCritChill.mult),
          enemySpdTurnsLeft: Math.max(
            nextBuffsTimedFromAp.enemySpdTurnsLeft,
            sigCritChill.turns,
          ),
        }
      : {}),
    // 표식 on-crit 적 방어 감소 병합(AP 약점 노출과 같은 enemyDef 슬롯).
    ...(!statusBlockSigStatus && sigCritDefDebuff
      ? {
          enemyDefDebuffPct: Math.max(
            nextBuffsTimedFromAp.enemyDefDebuffTurnsLeft > 0
              ? nextBuffsTimedFromAp.enemyDefDebuffPct
              : 0,
            sigCritDefDebuff.pct,
          ),
          enemyDefDebuffTurnsLeft: Math.max(
            nextBuffsTimedFromAp.enemyDefDebuffTurnsLeft,
            sigCritDefDebuff.turns,
          ),
        }
      : {}),
  };
  // 사이드 갱신 — 공격자 + 방어자.
  // attacksLeft 는 아래 분기에서 setSide 로 명시적으로 덮어쓰므로 여기 안 박음 (연환격 가산은 그 변수에서).
  const newAttacker: PvPSide = {
    ...attacker,
    duelistBuff: consumedDuelist.buff,
    duelistCritHastePending:
      attacker.duelistCritHastePending ||
      (critRoll && (attacker.player.basicCritHastePct ?? 0) > 0),
    hp: attackerHpAfterMadSlash,
    flags: {
      ...attacker.flags,
      assassinateUsed: attacker.flags.assassinateUsed || assassinFires,
      luckyBuffActive: attacker.flags.luckyBuffActive || shouldActivateLucky,
      fatedChainCritPending: fatedChainFires
        ? true
        : fatedChainConsumed
          ? false
          : attacker.flags.fatedChainCritPending,
    },
    buffs: nextBuffsTimed,
    stacks: {
      ...attacker.stacks,
      ...consumeNextAttackDamageDown(attacker.stacks, true),
      playerShield: attacker.stacks.playerShield + attackerHealShieldAmount,
      evadesRemaining: attacker.stacks.evadesRemaining + apEvadesAdd,
      weakpointDefIgnoreLeft: newWeakpointLeft,
      signatureHitCount: nextSigHitCount, // 평타·스킬 공용 every-N 카운터(미장착=불변)
      signatureBonusAttacksLeft:
        Math.max(
          0,
          signatureBonusAttacksLeft - (isSignatureBonusAttack ? 1 : 0),
        ) + sigExtraAttack,
    },
    turn: {
      ...attacker.turn,
      critThisTurn: attacker.turn.critThisTurn || critRoll,
      fatedChainTriggeredThisTurn:
        attacker.turn.fatedChainTriggeredThisTurn || fatedChainFires,
      weakpointUsedThisTurn:
        attacker.turn.weakpointUsedThisTurn || weakpointFires,
      // 집중의 호흡 — 발동되면 큐잉, 큐 활성 중 평타 1회 발사 시 0 으로 소비.
      focusedBreathCritDmgBonusPct: focusedBreathQueueBonusPct > 0
        ? focusedBreathQueueBonusPct
        : focusedBreathConsumed
          ? 0
          : attacker.turn.focusedBreathCritDmgBonusPct,
      // 빛의 활공 — 다음 턴 attacksLeft 가산할 큐. 일반 평타에선 유지.
      queuedExtraAttacks: queuedExtraAttacksAdd > 0
        ? queuedExtraAttacksAdd
        : attacker.turn.queuedExtraAttacks,
    },
  };
  const guardedDefender = defenderAfterSurvival.berserker
    ? {
        ...defenderAfterSurvival,
        berserker: finishBerserkerCurrentActionGuard(
          defenderAfterSurvival.berserker,
        ),
      }
    : defenderAfterSurvival;
  const newDefenderBeforeTrackedShield: PvPSide = applyPvPOnHitDots({
    ...guardedDefender,
    // 독니 on-crit 독(Phase 2) 합류 — 미발동=defender.v2Dots 그대로.
    v2Dots: !blockSigStatus && (sigCritPoison || sigHitPoison)
      ? applyV2DotsToTarget(defender.v2Dots, [
          ...(sigCritPoison
            ? [
                makePlayerPoisonDot({
                  stacks: 1,
                  pctMaxHpPerStack: SIGNATURE_CRIT_POISON_PCT_MAX_HP_PER_STACK,
                }, attacker.player),
              ]
            : []),
          ...(sigHitPoison
            ? [
                makePlayerPoisonDot({
                  stacks: sigHitPoison.stacks,
                  pctMaxHpPerStack: SIGNATURE_HIT_POISON_PCT_MAX_HP_PER_STACK,
                }, attacker.player),
              ]
            : []),
        ], defender.maxHp)
      : defender.v2Dots,
    hp: newDefenderHp,
    magicBarrier: magicBarrier.durabilityLeft,
    flags: {
      ...defender.flags,
      enduranceTriggered: defender.flags.enduranceTriggered || enduranceFires,
      statusBlockUsed: defender.flags.statusBlockUsed || statusBlockSigStatus,
    },
    stacks: {
      ...defender.stacks,
      ...carryBossUniqueStacks(defenderAfterSurvival),
      ...(defender.stacks.tier7?.ruinCharge
        ? {
            tier7: {
              ...defender.stacks.tier7,
              ruinCharge: {
                ...recordChargeHpLoss(
                  defender.stacks.tier7.ruinCharge,
                  Math.min(defender.hp, dmgToHp),
                ),
                deathBypassTriggered:
                  defender.stacks.tier7.ruinCharge.deathBypassTriggered ||
                  berserkerSurvival.triggered,
              },
            },
          }
        : {}),
      tripleWard: nextTripleWard,
      playerShield: newShieldAfterHeal,
      damageTakenThisCombat: defender.stacks.damageTakenThisCombat + dmgToHp,
      braceDefBonus: nextBraceDefBonus,
      ...(!blockSigStatus && sigHitShock
        ? { shockAction: "pending" as const }
        : {}),
    },
  }, attacker, {
    bleedStacks: blockSigStatus
      ? 0
      : apBleedAdd + (sigHitBleed?.stacks ?? 0),
    blockStatus: blockSigStatus,
  });
  const trackedShieldBreak = applyTrackedSetShieldAbsorptionPvP(
    newDefenderBeforeTrackedShield,
    shieldAbsorbed,
    defender.stacks.playerShield,
  );
  const newDefender = recordUnexploredHitPvP(trackedShieldBreak.side, {
    rawDirectDamage: dmgBeforeEvasion, damageAfterEvasion: dmg,
    evasionPreventedDamage, shieldAbsorbed,
    hpDamage: directHpDamage,
    fullyEvaded: false,
  });
  log = appendIronWallGainLogPvP(log, trackedShieldBreak.side, newDefender, defKey);
  if (trackedShieldBreak.triggered) {
    log = appendLog(log, {
      kind: "info",
      text: `[${trackedShieldBreak.label ?? "보호막 해방"}] ${defender.name}의 해로운 효과가 해제되고 받는 피해가 감소한다.`,
      side: defKey,
    });
  }
  const tier6DotsBefore = tier6PvpDotContext(defender);
  const tier6StatusKindsBefore = tier6PvpStatusKindCount(attacker, defender);
  let next: PvPBattleState = setSide(
    setSide({ ...state, log }, atkKey, newAttacker),
    defKey,
    newDefender,
  );
  // 이 타격에서 발동한 영겁은 같은 행동의 다음 타격·추가 피해보다 먼저 기록한다(건의 #944).
  next = flushBossUniqueLogsPvp(next, defKey);
  next = finishUnexploredAttackPvP(next, atkKey, defKey, {
    ...unexploredAttack.context, hit: dmg > 0, anyCrit: critRoll,
    // 적중 출혈·중독(applyPvPOnHitDots)이 이 행동에서 방어 수단을 소비한 경우도 포함한다.
    statusBlocked: blockSigStatus || statusBlockedSincePvp(defender, newDefender),
  }, directHpDamage);
  if (
    newDefender.stacks.tier6Uniques &&
    defender.stacks.playerShield > 0 &&
    newDefender.stacks.playerShield <= 0 &&
    shieldAbsorbed > 0
  ) {
    next = applyTier6UniquePvpEvent(next, defKey, atkKey, {
      kind: "shield_broken",
      shieldBefore: defender.stacks.playerShield,
      overflowDamage: dmgToHp,
      maxHp: defender.maxHp,
      origin: { actionId: turnNumber, eventId: next.log.length },
    });
  }
  if (sigDealtDamage && next[atkKey].stacks.tier6Uniques) {
    next = applyTier6UniquePvpEvent(next, atkKey, defKey, {
      kind: "direct_hit",
      damage: totalDmg,
      crit: critRoll,
      attackKind: "basic",
      paidMp: 0,
      statusKinds: tier6StatusKindsBefore,
      bleedStacks: tier6DotsBefore.bleed.stacks,
      bleedRemainingDamage: tier6DotsBefore.bleed.remainingDamage,
      poisonStacks: tier6DotsBefore.poison.stacks,
      poisonRemainingDamage: tier6DotsBefore.poison.remainingDamage,
      magicAtk: Math.floor(
        (attacker.player.magicAtk ?? attacker.player.atk) *
          ((nextBuffsTimedFromAp.tier6UnityTurnsLeft ?? 0) > 0
            ? 1 + (nextBuffsTimedFromAp.tier6UnityHealPct ?? 0) / 100
            : 1),
      ),
      maxHp: attacker.maxHp,
      suppressGeneratedAttacks: !allowGeneratedAttackHooks,
      origin: { actionId: turnNumber, eventId: next.log.length + 1 },
    }, defender);
  }
  if (next[defKey].stacks.tier6Uniques) {
    next = applyTier6UniquePvpEvent(next, defKey, atkKey, {
      kind: "hp_threshold",
      currentHp: next[defKey].hp,
      maxHp: next[defKey].maxHp,
      origin: { actionId: turnNumber, eventId: next.log.length },
    });
  }
  if (next[defKey].hp <= 0) {
    const endedState: PvPBattleState = {
      ...next,
      log: appendLog(next.log, {
        kind: "info",
        text: `${defender.name}이(가) 쓰러졌다.`,
      }),
      phase: "ended",
      outcome: atkKey === "p1" ? "p1_win" : "p2_win",
    };
    return releaseSwordShadowAfterPvPAction(
      endedState.usesAtb ? endedState : settlePainPvp(endedState, atkKey),
      atkKey,
      defKey,
    );
  }
  // ── on-hit reflect (반사 갑주 + 가시 갑옷 + 무한 가시) — 공격자에게 반사 피해 ──
  // 베이스는 회피 경감 후 totalDmg(그 밖의 받피감·가드·보호막 적용 전).
  if (!hitStoppedByShield) {
    const reflectResult = applyOnHitReflect(
      next,
      atkKey,
      defKey,
      totalDmg,
      false,
    );
    next = reflectResult.state;
    if (reflectResult.attackerKilled) return next;
    // ── 반격의 룬 — 피격 후 일정 확률로 ATK 카운터 ──
    const runeCounterResult = maybeApplyRuneCounter(
      next,
      atkKey,
      defKey,
      false,
    );
    next = runeCounterResult.state;
    if (runeCounterResult.attackerKilled) return next;
  } else {
    // 철벽 태세와 충격 방벽은 일반 보호막이 피해를 전부 받아도 적중한 직접 공격에 반응한다.
    next = applyOnHitReflect(next, atkKey, defKey, totalDmg, false, true).state;
  }
  if ((!hitStoppedByShield || canMartialCounterHit(defender.player, dmgToHp, shieldAbsorbed, magicBarrier.absorbedDamage)) && next[atkKey].hp > 0 && next[defKey].hp > 0) {
    // ── 무도가/절정 반격 패시브 — 피격 후 일정 확률로 ATK 카운터(PvE enemyPhase 미러) ──
    const martialCounterResult = maybeApplyMartialCounter(
      next,
      atkKey,
      defKey,
      false,
    );
    next = martialCounterResult.state;
    if (martialCounterResult.attackerKilled) return next;
  }
  next = finishPvPBerserkerAttackAction(
    next,
    atkKey,
    attacker.berserker,
  );
  if (phaseEndOptions.embeddedBasic) {
    return next;
  }
  // 남은 공격 횟수 — 연환격(comboExtraAttacks) 도 포함.
  const attacksLeft =
    next[atkKey].attacksLeft - 1 +
    weakpointAdd +
    comboExtraAttacks +
    sigExtraAttack;
  if (attacksLeft > 0) {
    return setSide(next, atkKey, {
      ...next[atkKey],
      attacksLeft,
      turn: { ...next[atkKey].turn, firstAttackPending: false },
    });
  }
  // 연타 — extraAttackEveryNTurns N 의 배수일 때.
  const interval = attacker.player.extraAttackEveryNTurns;
  const canDoubleStrike =
    !!interval &&
    interval > 0 &&
    turnNumber % interval === 0 &&
    !attacker.turn.doubleStrikeUsedThisTurn;
  if (canDoubleStrike) {
    next = {
      ...next,
      log: appendLog(next.log, { kind: "info", text: `[연타] ${attacker.name} 한 번 더!` }),
    };
    return setSide(next, atkKey, {
      ...next[atkKey],
      attacksLeft: 1,
      turn: {
        ...next[atkKey].turn,
        doubleStrikeUsedThisTurn: true,
        firstAttackPending: false,
      },
    });
  }
  // 광속.
  const lightspeedPct = attacker.player.lightspeedExtraAttackPct ?? 0;
  const canLightspeed =
    lightspeedPct > 0 &&
    !attacker.turn.lightspeedUsedThisTurn &&
    combatRandom() * 100 < lightspeedPct;
  if (canLightspeed) {
    next = {
      ...next,
      log: appendLog(next.log, {
        kind: "info",
        text: `[광속] ${attacker.name} 잔상이 한 번 더!`,
      }),
    };
    return setSide(next, atkKey, {
      ...next[atkKey],
      attacksLeft: 1,
      turn: {
        ...next[atkKey].turn,
        lightspeedUsedThisTurn: true,
        firstAttackPending: false,
      },
    });
  }
  // 풍사슬 (5티어) — 추가 공격 후 확률로 1회 더. 캡 GALE_CHAIN_MAX_PER_TURN (6티어 무한 풍사슬 시 ETERNAL_GALE_ABSOLUTE_CAP).
  const baseGalePct = attacker.player.galeChainChancePct ?? 0;
  const eternalBonusPct = attacker.player.eternalGaleBonusPct ?? 0;
  const effectiveGalePct = baseGalePct + eternalBonusPct;
  const galeChainReady =
    attacker.turn.doubleStrikeUsedThisTurn ||
    attacker.turn.lightspeedUsedThisTurn ||
    attacker.turn.galeChainsThisTurn > 0;
  const galeCap = attacker.player.eternalGaleNoCap
    ? ETERNAL_GALE_ABSOLUTE_CAP
    : GALE_CHAIN_MAX_PER_TURN;
  const canGaleChain =
    effectiveGalePct > 0 &&
    galeChainReady &&
    attacker.turn.galeChainsThisTurn < galeCap &&
    combatRandom() * 100 < effectiveGalePct;
  if (canGaleChain) {
    next = {
      ...next,
      log: appendLog(next.log, {
        kind: "info",
        text: `[풍사슬] ${attacker.name} 바람이 한 번 더!`,
      }),
    };
    return setSide(next, atkKey, {
      ...next[atkKey],
      attacksLeft: 1,
      turn: {
        ...next[atkKey].turn,
        galeChainsThisTurn: next[atkKey].turn.galeChainsThisTurn + 1,
        firstAttackPending: false,
      },
    });
  }
  // 연참 (특기) — 그 턴 크리 1회 이상이면 추가 공격 N회.
  const canRiposte =
    (attacker.player.riposteExtra ?? 0) > 0 &&
    !attacker.turn.riposteUsedThisTurn &&
    next[atkKey].turn.critThisTurn;
  if (canRiposte) {
    next = {
      ...next,
      log: appendLog(next.log, {
        kind: "info",
        text: `[연참] ${attacker.name} 빈틈을 노려 한 번 더!`,
      }),
    };
    return setSide(next, atkKey, {
      ...next[atkKey],
      attacksLeft: attacker.player.riposteExtra!,
      turn: {
        ...next[atkKey].turn,
        riposteUsedThisTurn: true,
        firstAttackPending: false,
      },
    });
  }
  // 공격 턴 종료.
  return endAttackerPhase(next, atkKey, defKey, phaseEndOptions);
}
