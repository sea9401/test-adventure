import { settlePainPvp } from "./darkPriestAdapters";
import { consumeBossUniqueHastePvp } from "./unexploredBossUniquePvpAdapter";
import { bossUniqueSelfSpeedMult, bossUniqueTargetSpeedMult } from "./unexploredBossUniqueEffects";
import type { PotionId } from "@/adventure/data/potions";
import { V2_ATB_SKILLS } from "@/adventure/data/v2/coreLoopConfig";
import { combatRandom } from "./combatRandom";
import { tickV2BuffMap } from "./combatShared";
import { ATB_TIMELINE_TICK_CAP, actionInterval, battleTickCap } from "./combatTimeline";
import { consumeDuelistCritHaste } from "./duelistCombat";
import { pvpSideResourceSnapshot } from "./unexploredSetPvpAdapter";
import { applyEvasionActionRecoveryPvP, endAttackerPhase, tickPvPSideDotsOnAction } from "./engine.pvpOperations";
import { decrementTimedEffects, rollPvPAttackCount } from "./engine.pvpStats";
import { initialBattleStatePvP } from "./engine.pvpInitialState";
import { advanceTurnPvP } from "./engine.pvpPhase";
import { castV2SkillOnAttackerTurnPvP } from "./engine.pvpSkillAction";
import { type PvPBattleResolution, type PvPBattleState, type PvPOutcome, type PvPResolveContext, type PvPSide } from "./engine.pvpState";
import { type BattleLogEntry, type PlayerAction, type PlayerCombat } from "./engineState";
import { appendLog } from "./engineSupport";
import { equippedWeightSpeedMultiplier } from "./mutationCombat";
import { equippedMutantLineProfile, moltSpeedMultiplier } from "./mutantLineCombat";
import { symbiontIntervalPvP, symbiontStrikePvP } from "./mutantLinePvp";
import { appendActionDelayLog } from "./actionDelayLog";
import { applyPendingActionDelay } from "./pvpActionDelay";
import { pickPvpInitiative, type PvPInitiativeActor } from "./pvpInitiative";
import { enterShockAction } from "./shockAction";

// PvE 사냥과 같은 틱 상한(6,000)을 사용한다. 양쪽 모두 플레이어 스케일 SPD를 쓰므로 실제 행동 수는
// 각자의 actionInterval에 따라 달라지며, 장기전만 사냥과 동일한 타임라인 길이까지 허용한다.
export const PVP_ATB_TICK_CAP = ATB_TIMELINE_TICK_CAP;
export const PVP_ATB_ACTION_GUARD = 2000;

function hpBarEntry(state: PvPBattleState, tick?: number): BattleLogEntry {
  const playerResources = pvpSideResourceSnapshot(state.p1);
  const enemyResources = pvpSideResourceSnapshot(state.p2);
  return {
    kind: "hp_bar",
    text: "",
    ...(tick != null ? { t: tick } : {}),
    playerHp: state.p1.hp,
    playerMaxHp: state.p1.maxHp,
    enemyHp: state.p2.hp,
    enemyMaxHp: state.p2.maxHp,
    playerMp: state.p1.mp,
    playerMaxMp: state.p1.maxMp,
    enemyMp: state.p2.mp,
    enemyMaxMp: state.p2.maxMp,
    playerMagicBarrier: state.p1.magicBarrier,
    playerMagicBarrierMax: state.p1.maxMagicBarrier,
    enemyMagicBarrier: state.p2.magicBarrier,
    enemyMagicBarrierMax: state.p2.maxMagicBarrier,
    ...(playerResources
      ? {
          playerSignatureResources: playerResources,
        }
      : {}),
    ...(enemyResources
      ? {
          enemySignatureResources: enemyResources,
        }
      : {}),
  };
}

function atbPlayerView(player: PlayerCombat): PlayerCombat {
  return {
    ...player,
    extraAttackChancePct: 0,
    extraAttackChancePctWhileEnemyBleeding: 0,
  };
}

export function effectiveSideSpd(
  state: PvPBattleState,
  who: "p1" | "p2",
): number {
  const side = state[who];
  const other = state[who === "p1" ? "p2" : "p1"];
  let spd = side.player.spd;
  if (side.buffs.playerSpdTurnsLeft > 0) {
    spd *= side.buffs.playerSpdMult;
  }
  if (other.buffs.enemySpdTurnsLeft > 0) {
    spd *= other.buffs.enemySpdMult;
  }
  return spd * equippedWeightSpeedMultiplier(side.stacks.mutationWeight, side.v2Skills?.equipped) *
    moltSpeedMultiplier(side.stacks.mutantLine, side.v2Skills?.equipped) *
    (1 - (side.unexploredDebuffs?.speedReductionPct ?? 0) / 100) *
    bossUniqueSelfSpeedMult(side.stacks.unexploredBoss) *
    bossUniqueTargetSpeedMult(other.stacks.unexploredBoss);
}

function nextActorPvP(
  p1NextTick: number,
  p2NextTick: number,
  tiePriority: PvPInitiativeActor,
): "p1" | "p2" {
  if (p1NextTick !== p2NextTick) {
    return p1NextTick < p2NextTick ? "p1" : "p2";
  }
  return tiePriority;
}

function tagNewLogEntries(
  state: PvPBattleState,
  prevLogLen: number,
  side: "p1" | "p2",
  tick?: number,
): PvPBattleState {
  if (state.log.length <= prevLogLen) return state;
  return {
    ...state,
    log: state.log.map((entry, idx) => {
      if (idx < prevLogLen) return entry;
      const withSide = entry.side ? entry : { ...entry, side };
      // ATB 틱 스탬프(UI 윈도우 그룹화용) — 이미 찍혔으면 보존.
      return tick != null && withSide.t == null
        ? { ...withSide, t: tick }
        : withSide;
    }),
  };
}

function forceAtbTimeout(
  state: PvPBattleState,
  turns: number,
  consumed: PvPBattleResolution["potionsConsumed"],
  tickCap: number,
): PvPBattleResolution {
  const p1Frac = Math.max(0, state.p1.hp - (state.p1.stacks.pain?.debt ?? 0)) / state.p1.maxHp;
  const p2Frac = Math.max(0, state.p2.hp - (state.p2.stacks.pain?.debt ?? 0)) / state.p2.maxHp;
  const outcome: PvPOutcome =
    p1Frac > p2Frac ? "p1_win" : p2Frac > p1Frac ? "p2_win" : "draw";
  return {
    outcome,
    finalState: {
      ...state,
      log: appendLog(
        appendLog(state.log, {
          kind: "info",
          text: `${tickCap}틱 경과, 남은 HP 비율로 승부를 판정했다.`,
        }),
        hpBarEntry(state),
      ),
      phase: "ended",
      outcome,
    },
    potionsConsumed: consumed,
    turns,
  };
}

function forceActionGuardDraw(
  state: PvPBattleState,
  turns: number,
  consumed: PvPBattleResolution["potionsConsumed"],
): PvPBattleResolution {
  return {
    outcome: "draw",
    finalState: {
      ...state,
      log: appendLog(state.log, hpBarEntry(state)),
      phase: "ended",
      outcome: "draw",
    },
    potionsConsumed: consumed,
    turns,
  };
}

function withAtbPlayers(state: PvPBattleState): PvPBattleState {
  return {
    ...state,
    p1: { ...state.p1, player: atbPlayerView(state.p1.player) },
    p2: { ...state.p2, player: atbPlayerView(state.p2.player) },
  };
}

function ensureBundleReady(state: PvPBattleState, who: "p1" | "p2"): PvPBattleState {
  const side: PvPSide = state[who];
  if (side.attacksLeft > 0) return state;
  const other = state[who === "p1" ? "p2" : "p1"];
  return {
    ...state,
    [who]: {
      ...side,
      attacksLeft: rollPvPAttackCount(side, other) + side.nextTurnAttackBonus,
      nextTurnAttackBonus: 0,
      turn: { ...side.turn, firstAttackPending: true },
    },
  };
}

export function resolveBattlePvPAtb(
  p1Player: PlayerCombat,
  p2Player: PlayerCombat,
  p1Name: string,
  p2Name: string,
  ctx: PvPResolveContext,
): PvPBattleResolution {
  const initiative = pickPvpInitiative(
    p1Player.spd,
    p2Player.spd,
    ctx.initiativeRoll ?? combatRandom(),
  );
  const potions = {
    p1: { ...ctx.potions.p1 },
    p2: { ...ctx.potions.p2 },
  };
  const consumed = {
    p1: {} as Partial<Record<PotionId, number>>,
    p2: {} as Partial<Record<PotionId, number>>,
  };
  let state = initialBattleStatePvP(
    atbPlayerView(p1Player),
    atbPlayerView(p2Player),
    p1Name,
    p2Name,
    ctx.v2Skills?.p1,
    ctx.v2Skills?.p2,
    ctx.damageMultiplier,
    ctx.sustainMultiplier,
    initiative,
    ctx.healingMultiplier,
  );
  state = { ...withAtbPlayers(state), usesAtb: true };
  if (state.p1.hp <= 0 && state.p2.hp <= 0) {
    state = { ...state, outcome: "draw", phase: "ended" };
  } else if (state.p1.hp <= 0) {
    state = { ...state, outcome: "p2_win", phase: "ended" };
  } else if (state.p2.hp <= 0) {
    state = { ...state, outcome: "p1_win", phase: "ended" };
  }
  if (ctx.openingNote) {
    state = {
      ...state,
      log: [...state.log, { kind: "info", text: ctx.openingNote, turn: "player" }],
    };
  }

  // 선공 추첨은 첫 행동 순서만 정한다. 양쪽 모두 같은 tick에 첫 행동을 얻고,
  // 이후부터 각자의 actionInterval로 행동 빈도 차이를 만든다.
  let p1NextTick = 0;
  let p2NextTick = 0;
  const symbiontNextTick = { p1: symbiontIntervalPvP(state.p1), p2: symbiontIntervalPvP(state.p2) };
  // 대기 중인 행동에 쌓인 지연(틱). 한 행동은 자기 행동 간격만큼까지만 밀린다.
  const pendingDelay = { p1: 0, p2: 0 };
  let tiePriority = initiative;
  let actions = 0;
  const tickCap = battleTickCap(ctx.tickCap);
  let turns = 0;
  let lastTick = 0; // 최종 hp_bar 스탬프용(루프 밖)

  while (state.phase !== "ended") {
    if (ctx.logMode === "summary") state = { ...state, log: [] };
    const nextTick = Math.min(p1NextTick, p2NextTick, symbiontNextTick.p1, symbiontNextTick.p2);
    lastTick = nextTick;
    if (nextTick > tickCap) {
      return forceAtbTimeout(state, turns, consumed, tickCap);
    }
    if (actions >= PVP_ATB_ACTION_GUARD) {
      return forceActionGuardDraw(state, turns, consumed);
    }

    // 공생체는 같은 틱의 캐릭터 행동이 모두 끝난 뒤 움직인다. 내 행동이 아니므로 턴에 세지 않는다.
    if (nextTick < Math.min(p1NextTick, p2NextTick)) {
      const owner = nextActorPvP(symbiontNextTick.p1, symbiontNextTick.p2, tiePriority);
      const logStart = state.log.length;
      state = tagNewLogEntries(withAtbPlayers(symbiontStrikePvP(state, owner, 100)), logStart, owner, nextTick);
      symbiontNextTick[owner] = nextTick + symbiontIntervalPvP(state[owner]);
      const pull = (actionInterval(effectiveSideSpd(state, owner)) *
        equippedMutantLineProfile(state[owner].v2Skills?.equipped).strikeHastePct) / 100;
      if (pull > 0 && owner === "p1") p1NextTick = Math.max(nextTick + 1, p1NextTick - pull);
      else if (pull > 0) p2NextTick = Math.max(nextTick + 1, p2NextTick - pull);
      if (state.phase !== "ended") state = { ...state, log: appendLog(state.log, hpBarEntry(state, nextTick)) };
      continue;
    }

    const tied = p1NextTick === p2NextTick;
    const who = nextActorPvP(p1NextTick, p2NextTick, tiePriority);
    const other = who === "p1" ? "p2" : "p1";
    const frostBefore = state[other].unexploredDebuffs?.speedReductionPct ?? 0;
    const otherIntervalBefore = actionInterval(effectiveSideSpd(state, other));
    let newEnemyDelay = 0;
    if (tied) tiePriority = other;
    actions += 1;
    state = ensureBundleReady({ ...state, phase: who }, who);

    // DoT 는 피격시킨 상대의 행동 종료가 아니라, 대상 본인의 실제 ATB 행동 시작에 틱한다.
    const dotLogLen = state.log.length;
    state = withAtbPlayers(tickPvPSideDotsOnAction(state, who));
    state = tagNewLogEntries(state, dotLogLen, who, nextTick);
    if (state.phase === "ended") {
      turns += 1;
      break;
    }
    let castSelfHastePct = 0;
    const shockEntry = enterShockAction(state[who].stacks.shockAction);
    if (state[who].stacks.shockAction !== shockEntry.next) {
      const side = state[who];
      state = {
        ...state,
        [who]: {
          ...side,
          stacks: { ...side.stacks, shockAction: shockEntry.next },
        },
      };
    }
    if (shockEntry.skip) {
      const side = state[who];
      const tickClassicBuffs = side.turn.completedPlayerTurns > 0;
      const forcedRuinRelease = side.stacks.tier7?.ruinCharge != null;
      state = {
        ...state,
        [who]: {
          ...side,
          attacksLeft: 0,
          buffs: tickClassicBuffs && !forcedRuinRelease
            ? decrementTimedEffects(side.buffs)
            : side.buffs,
          v2SelfBuffs: forcedRuinRelease
            ? side.v2SelfBuffs
            : tickV2BuffMap(side.v2SelfBuffs),
          v2SelfDebuffs: forcedRuinRelease
            ? side.v2SelfDebuffs
            : tickV2BuffMap(side.v2SelfDebuffs),
        },
        log: appendLog(state.log, {
          kind: "info",
          text: `[감전] ${side.name}이(가) 움직이지 못했다.`,
          side: who,
          t: nextTick,
        }),
      };
      if (forcedRuinRelease) {
        const cast = castV2SkillOnAttackerTurnPvP(state, who);
        state = withAtbPlayers(cast.state);
        castSelfHastePct = cast.selfHastePct;
        if (cast.enemyDelayPct > 0) {
          const push =
            actionInterval(effectiveSideSpd(state, other)) *
            (cast.enemyDelayPct / 100);
          newEnemyDelay += push;
        }
      }
      if (state.phase !== "ended") {
        state = withAtbPlayers(
          endAttackerPhase(state, who, other, {
            tickDefenderDots: false,
            skipOffensiveFollowups: true,
          }),
        );
      }
    } else {
      state = withAtbPlayers(applyEvasionActionRecoveryPvP(state, who));

      // v2 스킬 시전(V2_ATB_SKILLS) — 스킬이 발동하면 이번 행동을 소진해 평타를 대체한다.
      // 다단 적중 시그니처로 생긴 추가 기본 공격만 같은 번들에서 평타로 이어진다. PvP 의 v2 buff tick 은
      // castV2SkillOnAttackerTurnPvP 내부가 소유(번들엔 tick 없음) → 이중 tick 없음.
      let castFired = false;
      if (V2_ATB_SKILLS) {
        const castLogLen = state.log.length;
        const cast = castV2SkillOnAttackerTurnPvP(state, who);
        state = withAtbPlayers(cast.state);
        state = tagNewLogEntries(state, castLogLen, who, nextTick);
        castFired = cast.castFired;
        castSelfHastePct = cast.selfHastePct;
        if (cast.enemyDelayPct > 0) {
          // 대지 — 상대(other)의 다음 행동(p?NextTick 에 예약됨)을 상대 인터벌의 pct% 만큼 뒤로 민다.
          const push =
            actionInterval(effectiveSideSpd(state, other)) *
            (cast.enemyDelayPct / 100);
          newEnemyDelay += push;
        }
        if (
          cast.castFired &&
          cast.signatureExtraActions <= 0 &&
          state.phase === who
        ) {
          state = withAtbPlayers(
            endAttackerPhase(state, who, other, { tickDefenderDots: false }),
          );
          state = tagNewLogEntries(state, castLogLen, who, nextTick);
        }
      }

      if (state.phase === who) {
        let action: PlayerAction = { kind: "attack" };
        // 스킬로 얻은 추가 기본 공격은 PvE와 동일하게 평타로만 소비한다.
        if (!castFired) {
          const picked = ctx.pickAction(state, who);
          if (picked.kind === "use_potion") {
            const have = potions[who][picked.potionId] ?? 0;
            if (have > 0) {
              potions[who][picked.potionId] = have - 1;
              consumed[who][picked.potionId] =
                (consumed[who][picked.potionId] ?? 0) + 1;
              action = picked;
            }
          } else {
            action = picked;
          }
        }

        while (state.phase === who) {
          const prevLogLen = state.log.length;
          state = withAtbPlayers(
            advanceTurnPvP(state, action, { tickDefenderDots: false,
              ...(castFired ? { basicOrigin: "extra_basic" as const } : {}),
            }),
          );
          state = tagNewLogEntries(state, prevLogLen, who, nextTick);
          action = { kind: "attack" };
          if (state.phase === "ended") break;
        }
      }
    }

    // Rescale only existing progress when frost strength changes. Same-cast delay is added afterward.
    if (frostBefore !== (state[other].unexploredDebuffs?.speedReductionPct ?? 0)) {
      const queued = other === "p1" ? p1NextTick : p2NextTick;
      const otherIntervalNow = actionInterval(effectiveSideSpd(state, other));
      const rescheduled = nextTick + Math.ceil(Math.max(0, queued - nextTick) *
        otherIntervalNow / otherIntervalBefore);
      if (other === "p1") p1NextTick = rescheduled;
      else p2NextTick = rescheduled;
      pendingDelay[other] *= otherIntervalNow / otherIntervalBefore;
    }
    const enemyDelay = applyPendingActionDelay({
      accumulated: pendingDelay[other],
      requested: newEnemyDelay,
      interval: actionInterval(effectiveSideSpd(state, other)),
    });
    pendingDelay[other] = enemyDelay.accumulated;
    if (other === "p1") p1NextTick += enemyDelay.applied;
    else p2NextTick += enemyDelay.applied;

    const painLogStart = state.log.length;
    state = settlePainPvp(state, who);
    state = tagNewLogEntries(state, painLogStart, who, nextTick);
    const bossHaste = consumeBossUniqueHastePvp(state, other);
    state = bossHaste.state;
    if (bossHaste.pct > 0) {
      const pull = actionInterval(effectiveSideSpd(state, other)) * (bossHaste.pct / 100);
      if (other === "p1") p1NextTick = Math.max(nextTick + 1, p1NextTick - pull);
      else p2NextTick = Math.max(nextTick + 1, p2NextTick - pull);
    }
    const shadowReleaseHastePct =
      state[other].stacks.tier7?.shadowReleaseHastePct ?? 0;
    if (shadowReleaseHastePct > 0) {
      const pull =
        actionInterval(effectiveSideSpd(state, other)) *
        (shadowReleaseHastePct / 100);
      if (other === "p1") p1NextTick = Math.max(nextTick + 1, p1NextTick - pull);
      else p2NextTick = Math.max(nextTick + 1, p2NextTick - pull);
      const hastenedSide = state[other];
      state = {
        ...state,
        [other]: {
          ...hastenedSide,
          stacks: {
            ...hastenedSide.stacks,
            tier7: {
              ...hastenedSide.stacks.tier7,
              shadowReleaseHastePct: 0,
            },
          },
        },
      };
    }

    // 지연 뒤에 상대 행동을 앞당기는 효과까지 끝난 틱을 적는다.
    if (enemyDelay.applied > 0 && state.phase !== "ended") {
      state = {
        ...state,
        log: appendActionDelayLog(state.log, {
          targetName: state[other].name,
          delayTicks: enemyDelay.applied,
          nextActionTick: other === "p1" ? p1NextTick : p2NextTick,
          tick: nextTick,
          actor: { side: who },
        }),
      };
    }

    // 바람 — 이번 액터의 다음 행동 틱을 가속(pct% 단축). 미시전이면 0 → 무변.
    const actingSide = state[who];
    const duelistHaste = consumeDuelistCritHaste(
      actionInterval(effectiveSideSpd(state, who)) * (1 - castSelfHastePct / 100),
      actingSide.player.basicCritHastePct ?? 0,
      actingSide.duelistCritHastePending === true,
    );
    if (who === "p1") p1NextTick += duelistHaste.interval;
    else p2NextTick += duelistHaste.interval;
    pendingDelay[who] = 0;
    state = {
      ...state,
      [who]: { ...actingSide, duelistCritHastePending: duelistHaste.pending },
    };
    turns += 1;

    if (state.phase !== "ended") {
      state = {
        ...state,
        phase: other,
        log: appendLog(state.log, hpBarEntry(state, nextTick)),
      };
    }
  }

  return {
    outcome: state.outcome ?? "draw",
    finalState: { ...state, log: appendLog(state.log, hpBarEntry(state, lastTick)) },
    potionsConsumed: consumed,
    turns,
  };
}
