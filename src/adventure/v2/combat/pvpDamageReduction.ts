import { type PvPSide } from "./engine.pvpState";
import { ironWallDamageReductionPct } from "./fortressKnight";
import { lowHpDamageReductionPct } from "./signatureEffects";
import { weightFullDamageTakenReductionPct } from "./mutationCombat";

export function pvpSideDamageTakenReductionPct(side: PvPSide): number {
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
      activePct +
      ironWallDamageReductionPct(side.stacks.ironWallReflectCharges, side.player.skillSecrets) +
      signaturePct +
      weightFullDamageTakenReductionPct(side.stacks.mutationWeight, side.v2Skills?.equipped),
  );
}
