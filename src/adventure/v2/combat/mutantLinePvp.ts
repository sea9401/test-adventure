import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { healingReductionPct } from "./burnHealing";
import { recordCombatDamage } from "./combatDiagnostics";
import { healingAfterReceivedMultiplier } from "./combatShared";
import { applyTrackedSetShieldAbsorptionPvP } from "./engine.pvpOperations";
import { scalePvPDamage, scalePvPHealing } from "./engine.pvpScaling";
import { setSide } from "./engine.pvpSide";
import { type PvPBattleState, type PvPSide } from "./engine.pvpState";
import { playerPvpEvasionReductionPct, skillTargetDef, skillTargetMagicDef } from "./engine.pvpStats";
import { applySkillHealing } from "./engine.skillHealing";
import { type PlayerCombat } from "./engineState";
import { appendLog } from "./engineSupport";
import { magicBarrierCombatLogEntries, resolveMagicBarrierDamage } from "./magicBarrier";
import {
  consumeSymbiontStrike,
  equippedMutantLineProfile,
  settleMutantLineAction,
  symbiontIntervalTicks,
  type MutantLineState,
  type PvPCastHit,
} from "./mutantLineCombat";
import {
  afterEvasion,
  crited,
  moltLog,
  regrowLog,
  sporeBloomDamage,
  sporeLog,
  symbiontStrikeDamage,
  type MutantLineHit,
} from "./mutantLineDamage";
import { appendPvPSurvivalLogs, resolvePvPHostileDamageSurvival } from "./pvpHostileDamage";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";
import { recordChargeHpLoss } from "./ruinBladeCombat";

type Key = "p1" | "p2";

const otherOf = (who: Key): Key => (who === "p1" ? "p2" : "p1");
const over = (state: PvPBattleState) =>
  state.phase === "ended" || state.p1.hp <= 0 || state.p2.hp <= 0;

const withLine = (state: PvPBattleState, who: Key, mutantLine: MutantLineState): PvPBattleState =>
  setSide(state, who, { ...state[who], stacks: { ...state[who].stacks, mutantLine } });

const info = (state: PvPBattleState, who: Key, text: string): PvPBattleState => ({
  ...state, log: appendLog(state.log, { kind: "info", text, side: who }),
});

function hitInput(side: PvPSide, opp: PvPSide): MutantLineHit {
  const vulnerable = side.stacks.enemyVulnTurns > 0 ? 1 + side.stacks.enemyVulnPct / 100 : 1;
  const weakened = side.stacks.damageDownTurns > 0 ? 1 - side.stacks.damageDownPct / 100 : 1;
  return {
    player: side.player,
    buffs: {
      self: side.v2SelfBuffs, selfDebuffs: side.v2SelfDebuffs,
      target: opp.v2SelfBuffs, targetDebuffs: opp.v2SelfDebuffs,
    },
    targetDef: skillTargetDef(side, opp),
    targetMagicDef: skillTargetMagicDef(side, opp),
    damageMultiplier: vulnerable * weakened,
    critResistPct: opp.player.critResistPct ?? 0,
  };
}

/**
 * 내 행동과 별개인 추가 피해. 회피 경감, 마나 실드(마법만), 받는 피해 감소, 아레나 배율, 보호막,
 * 생존 효과를 거친다. 반격·반사·피격 자원은 건드리지 않는다. 쓰러지면 전투를 끝낸다.
 */
function dealExtraDamage(
  state: PvPBattleState, who: Key, rawDamage: number, magic: boolean, source: string,
  text: (hpDamage: number) => string,
): { state: PvPBattleState; hpDamage: number } {
  const targetKey = otherOf(who);
  const target = state[targetKey];
  const evasionPct = playerPvpEvasionReductionPct(state, targetKey);
  const reductionPct = pvpSideDamageTakenReductionPct(target, state[who]);
  const barrier = resolveMagicBarrierDamage({
    rawDamage, durability: target.magicBarrier ?? 0, eligible: magic,
    absorbPct: target.player.magicBarrierPvpAbsorbPct,
    efficiencyPct: target.player.magicBarrierPvpEfficiencyPct,
    mitigateBody: (body) => body <= 0 ? 0 : scalePvPDamage(
      state, Math.max(1, Math.floor(afterEvasion(body, evasionPct) * (1 - reductionPct / 100))),
    ),
  });
  const absorbed = Math.min(target.stacks.playerShield, barrier.hpBoundDamage);
  const shieldLeft = target.stacks.playerShield - absorbed;
  const hpDamage = Math.min(target.hp, barrier.hpBoundDamage - absorbed);
  recordCombatDamage(source, targetKey, target.hp, barrier.hpBoundDamage - absorbed, absorbed + barrier.absorbedDamage);
  const survival = resolvePvPHostileDamageSurvival({
    ...target,
    ...(magic && target.magicBarrier != null ? { magicBarrier: barrier.durabilityLeft } : {}),
    stacks: { ...target.stacks, playerShield: shieldLeft },
  }, target.hp - hpDamage, targetKey);
  const tracked = applyTrackedSetShieldAbsorptionPvP(survival.side, absorbed);
  const tier7 = tracked.side.stacks.tier7;
  const charge = tier7?.ruinCharge;
  let next = setSide(state, targetKey, charge ? {
    ...tracked.side,
    stacks: { ...tracked.side.stacks, tier7: { ...tier7, ruinCharge: {
      ...recordChargeHpLoss(charge, hpDamage),
      deathBypassTriggered: charge.deathBypassTriggered || survival.berserkerTriggered,
    } } },
  } : tracked.side);
  for (const entry of magicBarrierCombatLogEntries(barrier)) {
    next = { ...next, log: appendLog(next.log, { ...entry, side: targetKey }) };
  }
  next = { ...next, log: appendLog(next.log, {
    kind: "player_attack", effect: "extra_damage", side: who,
    text: `${text(hpDamage)}${absorbed > 0 ? ` (보호막 ${absorbed} 흡수)` : ""}`,
  }) };
  if (tracked.triggered) {
    next = info(next, targetKey, `[${tracked.label}] 해로운 효과가 해제되고 받는 피해가 감소한다.`);
  }
  next = appendPvPSurvivalLogs(next, targetKey, target.name, survival);
  if (next[targetKey].hp <= 0) {
    next = {
      ...info(next, who, `${target.name}이(가) 쓰러졌다.`),
      phase: "ended", outcome: who === "p1" ? "p1_win" : "p2_win",
    };
  }
  return { state: next, hpDamage };
}

function heal(state: PvPBattleState, who: Key, label: string, amount: number): PvPBattleState {
  const side = state[who];
  if (amount <= 0 || side.hp <= 0) return state;
  const reduction = healingReductionPct(
    side.v2Dots, side.stacks.healReduceTurns > 0 ? side.stacks.healReducePct : 0,
  );
  const raw = healingAfterReceivedMultiplier(Math.floor(amount), side.player.receivedHealMult);
  const healed = applySkillHealing({
    hp: side.hp, maxHp: side.maxHp, player: side.player, playerName: side.name, skillName: label,
    skillHeal: scalePvPHealing(state, Math.floor(raw * (1 - reduction / 100))),
    passiveHeal: 0, log: state.log, side: who, triggeredHeal: true,
  });
  return {
    ...setSide(state, who, {
      ...side, hp: healed.hp,
      stacks: { ...side.stacks, playerShield: side.stacks.playerShield + healed.shield },
    }),
    log: healed.log,
  };
}

/** 공생체 공격 한 번. 교감을 모두 쓴다. */
export function symbiontStrikePvP(state: PvPBattleState, who: Key, powerPct: number): PvPBattleState {
  const side = state[who];
  const line = side.stacks.mutantLine;
  if (over(state) || !line?.symbiont || powerPct <= 0) return state;
  const profile = equippedMutantLineProfile(side.v2Skills.equipped);
  const strike = consumeSymbiontStrike(line, profile);
  const hit = symbiontStrikeDamage({
    ...hitInput(side, state[otherOf(who)]), powerPct: powerPct * strike.damageMultiplier,
  });
  const dealt = dealExtraDamage(
    withLine(state, who, strike.state), who, hit.damage, false, "mutant:symbiont",
    (damage) => `[공생체]${strike.bondSpent > 0 ? ` 교감 ${strike.bondSpent} 소모.` : ""}${crited(hit.crit)} ${damage} 피해를 입혔다.`,
  );
  return heal(dealt.state, who, "굶주린 반려", (dealt.hpDamage * profile.strikeActualDamageHealPct) / 100);
}

/** 내 행동의 시전 처리 끝에서 한 번 부른다. */
export function settleMutantLineActionPvP(
  state: PvPBattleState, who: Key, cast: PvPCastHit,
): { state: PvPBattleState; hastePct: number } {
  const side = state[who];
  const line = side.stacks.mutantLine;
  if (!line || over(state)) return { state, hastePct: 0 };
  const profile = equippedMutantLineProfile(side.v2Skills.equipped);
  const done = settleMutantLineAction({
    state: line, profile, landed: cast.landed, directPhysical: cast.directPhysical,
    statusBlocked: cast.statusBlocked,
    active: cast.skillId ? V2_SKILLS[cast.skillId]?.mutantLine : undefined,
  });
  let next = withLine(state, who, done.state);
  if (done.planted > 0 && !done.bloom) next = info(next, who, sporeLog(done.planted, done.state, profile.sporeCap));
  if (done.shed) next = info(next, who, moltLog(done.state));
  if (done.regrown) next = info(next, who, regrowLog(done.state));
  if (done.bondGained > 0) next = info(next, who, `[교감] +${done.bondGained} (${done.state.symbiont?.bond}/3)`);
  if (done.bloom) {
    const { bloom } = done;
    const opp = next[otherOf(who)];
    const base = hitInput(next[who], opp);
    const hit = sporeBloomDamage({
      ...base, ...bloom,
      damageMultiplier: base.damageMultiplier *
        (1 + (opp.stacks.magicVulnStacks * (side.player.enemyMagicVulnPctPerStack ?? 0)) / 100),
      magicVulnerabilityPct: (side.stacks.enemyMagicVulnTurns ?? 0) > 0 ? side.stacks.enemyMagicVulnPct ?? 0 : 0,
    });
    next = dealExtraDamage(next, who, hit.damage, true, "mutant:bloom",
      (damage) => `만개! 홀씨 ${bloom.count}개가 터져${crited(hit.crit)} ${damage} 피해를 입혔다.`).state;
    next = heal(next, who, "만개", ((side.maxHp * bloom.healMaxHpPct) / 100) * (side.player.healMult ?? 1));
  }
  next = symbiontStrikePvP(next, who, done.strikePct);
  return { state: next, hastePct: done.bloom?.hastePct ?? 0 };
}

/** 다음 공생체 공격까지의 틱. 공생체가 없으면 무한대. */
export function symbiontIntervalPvP(side: PvPSide, player: PlayerCombat = side.player): number {
  return side.stacks.mutantLine?.symbiont
    ? symbiontIntervalTicks(player.lukStat ?? 0, equippedMutantLineProfile(side.v2Skills.equipped))
    : Infinity;
}
