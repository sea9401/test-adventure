// 비결 수정자가 보는 전투 상태를 PvE·PvP 상태에서 뽑는다.
//   두 엔진은 상태 모양이 달라 여기서만 맞춘다. 수정자 판정(skillSecretModifiers.ts)은 엔진을 모른다.
import type { SecretChannel } from "@/adventure/data/v2/skillSecretFrames";
import type { BerserkerCombatState } from "./berserkerCombat";
import type { V2Dot } from "./combatDots";
import type { PvPSide } from "./engine.pvpState";
import type { BattleState, PlayerCombat } from "./engineState";
import { secretModifierTotal, type SecretContext } from "./skillSecretModifiers";

export { secretAttackOfSkill } from "./skillSecretModifiers";

/** 판정마다 달라지는 부분. 나머지는 전투 상태에서 읽는다. */
export type SecretContextPatch = Pick<SecretContext, "attack"> &
  Partial<Pick<SecretContext, "castSkillId" | "isCrit">>;

const deathDefy = (berserker: BerserkerCombatState | undefined): SecretContext["deathDefy"] =>
  berserker?.deathDamageReady ? "ready" : berserker?.deathOvercomeUsed ? undefined : "unused";

const pct = (value: number, max: number) => (max > 0 ? (Math.max(0, value) / max) * 100 : 0);

function dotStacks(dots: readonly V2Dot[], tag: V2Dot["tag"]): number {
  return dots.reduce((sum, dot) => (dot.tag === tag && dot.turns > 0 ? sum + dot.stacks : sum), 0);
}

export function pveSecretContext(state: BattleState, patch: SecretContextPatch): SecretContext {
  return {
    ...patch,
    selfHpPct: pct(state.playerHp, state.playerMaxHp),
    selfMpPct: pct(state.playerMp, state.playerMaxMp),
    selfShield: state.stacks.playerShield > 0,
    enemyHpPct: pct(state.enemyHp, state.enemy.hp),
    enemyStatus: {
      poison: dotStacks(state.enemyV2Dots, "poison"),
      bleed: dotStacks(state.enemyV2Dots, "bleed"),
      burn: dotStacks(state.enemyV2Dots, "burn"),
      chill: state.stacks.enemyFrostChillStacks ?? 0,
      magicVuln: state.stacks.enemyMagicVulnStacks,
    },
    actionsElapsed: state.turn.completedPlayerTurns,
    flags: state.stacks.skillSecretRuntime?.flags,
    deathDefy: deathDefy(state.berserker),
    selfBarrier: (state.playerMagicBarrier ?? 0) > 0,
    sanctuaryTurns: state.stacks.holyPower?.sanctuaryTurns,
    holyPower: state.stacks.holyPower?.power,
    enemyDotVuln: state.stacks.enemyDotVulnTurns > 0,
    windCurrent: state.stacks.windCurrent,
    enemyVuln: state.stacks.enemyVulnTurns > 0,
    pain: (state.stacks.pain?.debt ?? 0) > 0,
    selfDot: state.playerV2Dots.some((dot) => dot.turns > 0 && dot.stacks > 0),
    enemyDebuffed: Object.keys(state.enemyV2Debuffs).length > 0,
    hitStreak: state.stacks.skillSecretRuntime?.hitStreak,
    critStreak: state.stacks.skillSecretRuntime?.critStreak,
    critDrought: state.stacks.skillSecretRuntime?.critDrought,
    healAction: state.stacks.skillSecretRuntime?.healAction,
    freezeAction: state.stacks.skillSecretRuntime?.freezeAction,
  };
}

/** side가 비결을 낀 쪽, opp가 상대다. */
export function pvpSecretContext(side: PvPSide, opp: PvPSide, patch: SecretContextPatch): SecretContext {
  return {
    ...patch,
    selfHpPct: pct(side.hp, side.maxHp),
    selfMpPct: pct(side.mp, side.maxMp),
    selfShield: side.stacks.playerShield > 0,
    enemyHpPct: pct(opp.hp, opp.maxHp),
    enemyStatus: {
      poison: dotStacks(opp.v2Dots, "poison"),
      bleed: dotStacks(opp.v2Dots, "bleed"),
      burn: dotStacks(opp.v2Dots, "burn"),
      chill: opp.stacks.frostChillStacks ?? 0,
      magicVuln: opp.stacks.magicVulnStacks,
    },
    actionsElapsed: side.turn.completedPlayerTurns,
    flags: side.stacks.skillSecretRuntime?.flags,
    deathDefy: deathDefy(side.berserker),
    selfBarrier: (side.magicBarrier ?? 0) > 0,
    sanctuaryTurns: side.stacks.holyPower?.sanctuaryTurns,
    holyPower: side.stacks.holyPower?.power,
    enemyDotVuln: opp.stacks.dotVulnTurns > 0,
    windCurrent: side.stacks.windCurrent,
    // 취약은 건 쪽의 기록이고, 행동을 시작할 때 한 번 줄어든 뒤에도 남아야 걸려 있는 것이다.
    enemyVuln: side.stacks.enemyVulnTurns > 1,
    pain: (side.stacks.pain?.debt ?? 0) > 0,
    selfDot: side.v2Dots.some((dot) => dot.turns > 0 && dot.stacks > 0),
    enemyDebuffed: Object.keys(opp.v2SelfDebuffs).length > 0,
    hitStreak: side.stacks.skillSecretRuntime?.hitStreak,
    critStreak: side.stacks.skillSecretRuntime?.critStreak,
    critDrought: side.stacks.skillSecretRuntime?.critDrought,
    healAction: side.stacks.skillSecretRuntime?.healAction,
    freezeAction: side.stacks.skillSecretRuntime?.freezeAction,
  };
}

/** PvE에서 플레이어의 비결 수정자 합. 비결이 없으면 전투 상태를 읽지 않고 0이다. */
export function pveSecretModifier(
  state: BattleState,
  player: PlayerCombat,
  channel: SecretChannel,
  patch: SecretContextPatch,
): number {
  return secretModifierTotal(player.skillSecrets, channel, () => pveSecretContext(state, patch));
}

/** PvP에서 side의 비결 수정자 합. */
export function pvpSecretModifier(
  side: PvPSide,
  opp: PvPSide,
  channel: SecretChannel,
  patch: SecretContextPatch,
): number {
  return secretModifierTotal(side.player.skillSecrets, channel, () => pvpSecretContext(side, opp, patch));
}
