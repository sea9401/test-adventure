// engine.pvpSkillInput.ts에서 옮긴 결속 공격력 계산. 결속 지속 중이면 공격력·마법 공격력에 회복 비율을 곱한다.
import { type PvPSide } from "./engine.pvpState";

export function pvpTier6UnityAttack(side: PvPSide): {
  tier6UnityMult: number;
  tier6UnityAtk: number;
  tier6UnityMagicAtk: number;
} {
  const tier6UnityPct =
    (side.buffs.tier6UnityTurnsLeft ?? 0) > 0
      ? side.buffs.tier6UnityHealPct ?? 0
      : 0;
  const tier6UnityMult = 1 + tier6UnityPct / 100;
  const tier6UnityAtk = Math.floor(side.player.atk * tier6UnityMult);
  const tier6UnityMagicAtk = Math.floor(
    (side.player.magicAtk ?? side.player.atk) * tier6UnityMult,
  );
  return { tier6UnityMult, tier6UnityAtk, tier6UnityMagicAtk };
}
