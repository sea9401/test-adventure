import { type BattleState } from "./engineState";
import { colonyRegeneration } from "./unexploredSetEffects";
import { healingReductionPct } from "./burnHealing";
import { recordCombatMetric } from "./combatDiagnostics";
import { type BattleLogEntry, type PlayerCombat } from "./engineState";
import { appendLog } from "./engineSupport";
import { startBossUniquePlayerActionPve } from "./unexploredBossUniquePveAdapter";
import { healingAfterReceivedMultiplier, type V2SkillCastResult } from "./combatShared";
import { healToShield } from "./signatureEffects";
import { healSecretShield } from "./skillSecretCustom/regenerating_swarm";

/** 스킬 자체 회복과 패시브 흡혈의 상한·로그·회복 보호막 처리를 PvE/PvP에서 공유한다. */
export function applySkillHealing({
  hp, maxHp, player, playerName, skillName, skillId, skillHeal, passiveHeal, log, side, triggeredHeal = false,
}: {
  hp: number;
  maxHp: number;
  player: PlayerCombat;
  playerName: string;
  skillName: string | null;
  skillId?: string | null;
  skillHeal: number;
  triggeredHeal?: boolean;
  passiveHeal: number;
  log: BattleLogEntry[];
  side?: "p1" | "p2";
}): { hp: number; shield: number; log: BattleLogEntry[] } {
  let shield = 0;
  for (const kind of ["skill", "passive"] as const) {
    const amount = kind === "skill" ? skillHeal : passiveHeal;
    if (amount <= 0 || (kind === "skill" ? !skillName : hp <= 0)) continue;
    const actual = Math.min(maxHp - hp, amount);
    // 비결(성막·자광·호신): 회복 스킬의 넘친 회복량·회복량이 보호막이 된다. 체력이 가득이어도 얻는다.
    const secretShield = kind === "skill"
      ? healSecretShield(player.skillSecrets, { skillId, calculated: amount, actual: Math.max(0, actual) })
      : 0;
    if (secretShield > 0) {
      shield += secretShield;
      log = appendLog(log, {
        kind: "info",
        text: `[비결] ${side ? `${playerName} ` : ""}보호막 +${secretShield}`,
        ...(side ? { side } : { turn: "player" as const }),
      });
    }
    if (actual <= 0) continue;
    hp += actual;
    recordCombatMetric("healing", kind === "skill" ? (skillId ?? "skill") : "passive_lifesteal", side ?? "player", actual);
    const overflow = amount > actual ? ` (산출 ${amount})` : "";
    log = appendLog(log, {
      kind: kind === "skill" && !triggeredHeal ? "player_attack" : "info",
      text: kind === "skill"
        ? `${skillName}! ${side ? `${playerName} ` : ""}HP ${actual} 회복했다.${overflow}`
        : `[패시브 흡혈] ${playerName}의 HP +${actual}`,
      ...(side ? { side } : kind === "passive" ? { turn: "player" as const } : {}),
    });
    const sigShield = healToShield(player.equipSignatures, {
      actualHeal: actual, calculatedHeal: amount, maxHp,
    });
    if (sigShield) {
      shield += sigShield.amount;
      log = appendLog(log, {
        kind: "info",
        text: `[${sigShield.label}] ${side ? `${playerName} ` : ""}보호막 +${sigShield.amount}`,
        ...(side ? { side } : { turn: "player" as const }),
      });
    }
  }
  return { hp, shield, log };
}

/** 피해 기반 자체 회복에는 일반 회복량 증가를 다시 곱하지 않는다. */
export function skillSelfHealingAmount(
  result: Pick<V2SkillCastResult, "selfHeal" | "healFromActualDamagePct">,
  actualDamage: number,
  unityMultiplier: number,
  receivedHealMultiplier?: number,
): number {
  const base = result.selfHeal + Math.floor(
    (actualDamage * Math.max(0, result.healFromActualDamagePct)) / 100,
  );
  return healingAfterReceivedMultiplier(
    Math.floor(base * unityMultiplier), receivedHealMultiplier,
  );
}

/** 자기 행동 하나가 끝날 때마다 한 번 호출되는 재생 지점. 보스 고유의 행동당 효과도 여기서 처리한다. */
export function applyColonyRegenerationPve(state: BattleState, player: PlayerCombat, playerName: string): BattleState {
  state = startBossUniquePlayerActionPve(state, player);
  if (!player.unexploredSetEffects?.some(effect => effect.kind === "colony_regeneration")) return state;
  const heal = colonyRegeneration({
    hp: state.playerHp, maxHp: state.playerMaxHp,
    receivedHealMult: Math.min(1, player.receivedHealMult ?? 1) * (1 - healingReductionPct(state.playerV2Dots) / 100),
  });
  if (heal <= 0) return state;
  return { ...state, playerHp: state.playerHp + heal, log: appendLog(state.log, {
    kind: "info", turn: "player", text: `[군체 재생] ${playerName}의 HP +${heal}`,
  }) };
}
