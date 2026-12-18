import { evasionDamageReductionPct } from "@/adventure/data/v2/v2CombatConstants";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import { healingAfterBurn } from "./burnHealing";
import { healingAfterReceivedMultiplier } from "./combatShared";
import { applyEnemyDamage, playerSkillTargetDef, playerSkillTargetMagicDef } from "./engine.pveOperations";
import { applySkillHealing } from "./engine.skillHealing";
import { type BattleState, type PlayerCombat } from "./engineState";
import { appendLog } from "./engineSupport";
import {
  consumeSymbiontStrike,
  equippedMutantLineProfile,
  settleMutantLineAction,
  symbiontIntervalTicks,
  type CastHit,
  type MutantLineState,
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

const over = (state: BattleState) =>
  state.phase === "ended" || state.enemyHp <= 0 || state.playerHp <= 0;

const withLine = (state: BattleState, mutantLine: MutantLineState): BattleState => ({
  ...state, stacks: { ...state.stacks, mutantLine },
});

const info = (state: BattleState, text: string): BattleState => ({
  ...state, log: appendLog(state.log, { kind: "info", text, turn: "player" }),
});

function hitInput(state: BattleState, player: PlayerCombat): MutantLineHit {
  const { stacks } = state;
  return {
    player,
    buffs: {
      self: state.v2SelfBuffs, selfDebuffs: state.v2SelfDebuffs,
      target: state.enemyV2SelfBuffs, targetDebuffs: state.enemyV2Debuffs,
    },
    targetDef: playerSkillTargetDef(state, player),
    targetMagicDef: playerSkillTargetMagicDef(state, player),
    damageMultiplier: stacks.enemyVulnTurns > 0 ? 1 + stacks.enemyVulnPct / 100 : 1,
    critResistPct: 0,
  };
}

function evade(state: BattleState, player: PlayerCombat, damage: number): number {
  const down = state.stacks.enemyEvasionDownTurns > 0 ? state.stacks.enemyEvasionDownPct : 0;
  return afterEvasion(damage, evasionDamageReductionPct(
    Math.max(0, state.enemy.evasionPct ?? 0) *
      (1 - Math.min(100, Math.max(0, down)) / 100) * (player.precisionEvasionMult ?? 1),
    player.accRating ?? player.accuracyPct ?? 0,
  ));
}

function heal(state: BattleState, player: PlayerCombat, name: string, label: string, amount: number): BattleState {
  if (amount <= 0 || state.playerHp <= 0) return state;
  const healed = applySkillHealing({
    hp: state.playerHp, maxHp: state.playerMaxHp, player, playerName: name, skillName: label,
    skillHeal: healingAfterBurn(
      healingAfterReceivedMultiplier(Math.floor(amount), player.receivedHealMult), state.playerV2Dots,
    ),
    passiveHeal: 0, log: state.log, triggeredHeal: true,
  });
  return {
    ...state, playerHp: healed.hp, log: healed.log,
    stacks: { ...state.stacks, playerShield: state.stacks.playerShield + healed.shield },
  };
}

/** 공생체 공격 한 번. 교감을 모두 쓴다. 적이 쓰러지면 종료 처리는 호출부가 한다. */
export function symbiontStrikePve(
  state: BattleState, player: PlayerCombat, playerName: string, powerPct: number,
): BattleState {
  const line = state.stacks.mutantLine;
  if (over(state) || !line?.symbiont || powerPct <= 0) return state;
  const profile = equippedMutantLineProfile(state.v2Skills.equipped);
  const strike = consumeSymbiontStrike(line, profile);
  const hit = symbiontStrikeDamage({
    ...hitInput(state, player), powerPct: powerPct * strike.damageMultiplier,
  });
  const damage = evade(state, player, hit.damage);
  const dealt = Math.min(state.enemyHp, damage);
  const struck = applyEnemyDamage(withLine(state, strike.state), damage, "mutant:symbiont");
  const logged: BattleState = {
    ...struck,
    log: appendLog(struck.log, {
      kind: "player_attack", effect: "extra_damage", turn: "player",
      text: `[공생체]${strike.bondSpent > 0 ? ` 교감 ${strike.bondSpent} 소모.` : ""}${crited(hit.crit)} ${damage} 피해를 입혔다.`,
    }),
  };
  return heal(logged, player, playerName, "굶주린 반려", (dealt * profile.strikeActualDamageHealPct) / 100);
}

/** 내 행동의 시전 처리 끝에서 한 번 부른다. */
export function settleMutantLineActionPve(
  state: BattleState, player: PlayerCombat, playerName: string, cast: CastHit,
): { state: BattleState; hastePct: number } {
  const line = state.stacks.mutantLine;
  if (!line || over(state)) return { state, hastePct: 0 };
  const profile = equippedMutantLineProfile(state.v2Skills.equipped);
  const done = settleMutantLineAction({
    state: line, profile, landed: cast.landed, directPhysical: cast.directPhysical, statusBlocked: false,
    active: cast.skillId ? V2_SKILLS[cast.skillId]?.mutantLine : undefined,
  });
  let next = withLine(state, done.state);
  if (done.planted > 0 && !done.bloom) next = info(next, sporeLog(done.planted, done.state, profile.sporeCap));
  if (done.shed) next = info(next, moltLog(done.state));
  if (done.regrown) next = info(next, regrowLog(done.state));
  if (done.bondGained > 0) next = info(next, `[교감] +${done.bondGained} (${done.state.symbiont?.bond}/3)`);
  if (done.bloom) {
    const { stacks } = next;
    const base = hitInput(next, player);
    const hit = sporeBloomDamage({
      ...base, ...done.bloom,
      damageMultiplier: base.damageMultiplier *
        (1 + (stacks.enemyMagicVulnStacks * (player.enemyMagicVulnPctPerStack ?? 0)) / 100),
      magicVulnerabilityPct: (stacks.enemyMagicVulnTurns ?? 0) > 0 ? stacks.enemyMagicVulnPct ?? 0 : 0,
    });
    const damage = evade(next, player, hit.damage);
    next = applyEnemyDamage(next, damage, "mutant:bloom");
    next = {
      ...next,
      log: appendLog(next.log, {
        kind: "player_attack", effect: "extra_damage", turn: "player",
        text: `만개! 홀씨 ${done.bloom.count}개가 터져${crited(hit.crit)} ${damage} 피해를 입혔다.`,
      }),
    };
    next = heal(next, player, playerName, "만개",
      ((state.playerMaxHp * done.bloom.healMaxHpPct) / 100) * (player.healMult ?? 1));
  }
  next = symbiontStrikePve(next, player, playerName, done.strikePct);
  return { state: next, hastePct: done.bloom?.hastePct ?? 0 };
}

/** 다음 공생체 공격까지의 틱. 공생체가 없으면 무한대. */
export function symbiontIntervalPve(state: BattleState, player: PlayerCombat): number {
  return state.stacks.mutantLine?.symbiont
    ? symbiontIntervalTicks(player.lukStat ?? 0, equippedMutantLineProfile(state.v2Skills.equipped))
    : Infinity;
}
