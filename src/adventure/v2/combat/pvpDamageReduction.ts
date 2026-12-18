import { type PvPSide } from "./engine.pvpState";
import { ironWallDamageReductionPct } from "./fortressKnight";
import { lowHpDamageReductionPct } from "./signatureEffects";
import { weightFullDamageTakenReductionPct } from "./mutationCombat";
import { huskDamageReductionPct } from "./mutantLineCombat";
import { pvpSecretModifier } from "./skillSecretContext";

/** side가 받는 쪽, attacker가 때리는 쪽이다. attacker가 없으면 룬의 조건부 감소는 빠진다(전투 밖 계산용). */
export function pvpSideDamageTakenReductionPct(side: PvPSide, attacker?: PvPSide): number {
  const activePct =
    side.stacks.skillDmgReduceTurns > 0
      ? side.stacks.skillDmgReducePct
      : 0;
  const signaturePct = lowHpDamageReductionPct(
    side.player.equipSignatures,
    side.hp,
    side.maxHp,
  );
  return Math.max(
    0,
    (side.player.passiveDamageTakenReductionPct ?? 0) +
      (attacker ? pvpSecretModifier(side, attacker, "damageTakenReductionPct", { attack: "incoming" }) : 0) +
      activePct +
      ironWallDamageReductionPct(side.stacks.ironWallReflectCharges, side.player.skillSecrets) +
      signaturePct +
      weightFullDamageTakenReductionPct(side.stacks.mutationWeight, side.v2Skills?.equipped) +
      huskDamageReductionPct(side.stacks.mutantLine, side.v2Skills?.equipped),
  );
}
