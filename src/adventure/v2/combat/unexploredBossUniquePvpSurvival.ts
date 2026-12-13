import { recordCombatMetric } from "./combatDiagnostics";
import { setSide } from "./engine.pvpSide";
import { type PvPBattleState, type PvPSide } from "./engine.pvpState";
import { appendLog } from "./engineSupport";
import { bossUniqueLethalSave } from "./unexploredBossUniqueEffects";

// 적대 피해 공통 관문(pvpHostileDamage)이 쓰는 영겁 처리. 관문과 어댑터의 순환 의존을 피하려고 분리했다.

/** 관문 결과에서 HP만 꺼내 쓰는 호출부가 보스 고유 상태(영겁 횟수·보류 로그)를 잃지 않게 옮긴다. */
export function carryBossUniqueStacks(
  from: PvPSide,
): Pick<PvPSide["stacks"], "unexploredBoss" | "unexploredBossLogs"> {
  return {
    ...(from.stacks.unexploredBoss ? { unexploredBoss: from.stacks.unexploredBoss } : {}),
    ...(from.stacks.unexploredBossLogs ? { unexploredBossLogs: from.stacks.unexploredBossLogs } : {}),
  };
}

/** 적대 피해 공통 관문에서 HP가 0 이하가 될 때. 로그는 보류했다가 호출부가 flushBossUniqueLogsPvp로 남긴다. */
export function bossUniqueLethalSavePvp(side: PvPSide): PvPSide {
  if (side.hp > 0) return side;
  const saved = bossUniqueLethalSave(side.stacks.unexploredBoss, side.player.unexploredBossEffects, {
    hpAfterDamage: side.hp,
    maxHp: side.maxHp,
  });
  if (!saved) return side;
  recordCombatMetric("survival_restoration", "unexplored_eternal", side.name, saved.hp);
  return {
    ...side,
    hp: saved.hp,
    stacks: {
      ...side.stacks,
      unexploredBoss: saved.runtime,
      unexploredBossLogs: [
        ...(side.stacks.unexploredBossLogs ?? []),
        `[영겁] ${side.name} 쓰러지지 않고 HP ${saved.hp}로 버텼다. 피해와 속도가 끓어오른다.`,
      ],
    },
  };
}

/** 보류된 영겁 로그를 꺼내고 비운 사이드를 돌려준다. */
export function takeBossUniqueLogs(side: PvPSide): { side: PvPSide; texts: string[] } {
  const pending = side.stacks.unexploredBossLogs;
  if (!pending?.length) return { side, texts: [] };
  const { unexploredBossLogs: _taken, ...stacks } = side.stacks;
  void _taken;
  return { side: { ...side, stacks }, texts: pending };
}

/**
 * 보류된 영겁 로그를 전투 기록에 남긴다. 피해를 반영한 직후에 불러, 같은 행동에서 뒤따르는 추가 피해나
 * "쓰러졌다"보다 앞에 찍히게 한다(건의 #944). 행동 종료 때 한 번 더 불러 남은 것을 비운다.
 */
export function flushBossUniqueLogsPvp(state: PvPBattleState, key: "p1" | "p2"): PvPBattleState {
  const taken = takeBossUniqueLogs(state[key]);
  if (!taken.texts.length) return state;
  let log = state.log;
  for (const text of taken.texts) log = appendLog(log, { kind: "info", side: key, text });
  return setSide({ ...state, log }, key, taken.side);
}
