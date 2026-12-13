import { type PvPBattleState, type PvPSide } from "./engine.pvpState";
import { setSide } from "./engine.pvpSide";
import { appendLog } from "./engineSupport";
import { statusBlockOnce } from "./signatureEffects";
import { consumePurificationWard, TRIPLE_WARD_LABELS } from "./tripleWard";

type Key = "p1" | "p2";
const otherKey = (key: Key): Key => key === "p1" ? "p2" : "p1";

/**
 * 장비·세트 효과가 스킬 판정 밖에서 상대에게 새 상태이상을 걸 때 쓰는 공용 관문.
 * 스킬·평타 본체와 같은 순서로 소비한다: 장비 1회 방어가 먼저, 그다음 정화결계.
 */

/** 대상이 새 상태이상을 막을 수단을 아직 갖고 있는지. */
export function canBlockStatusPvp(side: PvPSide): boolean {
  return (!!statusBlockOnce(side.player.equipSignatures) && !side.flags.statusBlockUsed) ||
    side.stacks.tripleWard.purification > 0;
}

/** 행동 시작 때의 대상과 견주어, 이 행동에서 이미 상태이상을 막았는지. 같은 행동에서는 다시 소비하지 않는다. */
export function statusBlockedSincePvp(before: PvPSide, now: PvPSide): boolean {
  return now.stacks.tripleWard.purification < before.stacks.tripleWard.purification ||
    (now.flags.statusBlockUsed && !before.flags.statusBlockUsed);
}

/** 방어 수단 하나를 소비한다. 남은 수단이 없으면 null. */
export function consumeStatusBlockSidePvp(
  side: PvPSide, key: Key,
): { side: PvPSide; log: { kind: "info"; side: Key; text: string } } | null {
  const equipment = statusBlockOnce(side.player.equipSignatures);
  if (equipment && !side.flags.statusBlockUsed) {
    return {
      side: { ...side, flags: { ...side.flags, statusBlockUsed: true } },
      log: { kind: "info", side: otherKey(key), text: `[${equipment.label}] ${side.name} 상태이상을 막았다.` },
    };
  }
  const ward = consumePurificationWard(side.stacks.tripleWard);
  if (!ward.consumed) return null;
  return {
    side: { ...side, stacks: { ...side.stacks, tripleWard: ward.state } },
    log: { kind: "info", side: key, text: `[${TRIPLE_WARD_LABELS.purification}] ${side.name} 상태이상을 막았다. (${ward.remaining}회 남음)` },
  };
}

export function consumeStatusBlockPvp(state: PvPBattleState, key: Key): PvPBattleState {
  const consumed = consumeStatusBlockSidePvp(state[key], key);
  return consumed
    ? setSide({ ...state, log: appendLog(state.log, consumed.log) }, key, consumed.side)
    : state;
}
