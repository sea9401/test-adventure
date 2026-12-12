import { previewWindCurrent, finishWindCurrent, type WindCurrentSkill } from "@/adventure/data/v2/windCurrent";
import { type PlayerCombat, type BattleStacks } from "./engineState";
import { settleWindCurrentSecret, windCurrentSecret } from "./skillSecretCustom/crystal_artillery";

type WindStacks = Pick<BattleStacks, "windCurrent" | "windCurrentReboundReady">;
type WindPassives = Pick<PlayerCombat, "windCurrentDamagePctPerStack" | "windCurrentMpRestorePctPerStack" | "windCurrentRebound" | "windCurrentShieldPctPerStack" | "windCurrentReleaseEvades" | "skillSecrets">;

/** PvE/PvP 모두 시전 전 기류로 피해를 계산한다. 준비 보너스는 생성량만 바꾼다(비결 폭의는 피해도 올린다). */
export function previewPlayerWindCurrent(stacks: WindStacks, player: WindPassives, skill?: WindCurrentSkill, skillId?: string) {
  const reboundEnabled = player.windCurrentRebound === true;
  const reboundReady = reboundEnabled && stacks.windCurrentReboundReady === true;
  const secret = windCurrentSecret(player.skillSecrets, skillId);
  const base = previewWindCurrent(stacks.windCurrent, player.windCurrentDamagePctPerStack ?? 0, skill, reboundReady ? 1 : 0, secret.cap);
  const reboundDamage = reboundReady && base.current !== undefined && skill?.kind === "gather" ? secret.reboundDamagePct : 0;
  return {
    ...base,
    damageMultiplier: base.damageMultiplier * (1 + reboundDamage / 100),
    skill,
    secret,
    reboundEnabled,
    reboundReady,
    mpRestorePct: player.windCurrentMpRestorePctPerStack ?? 0,
    shieldPct: player.windCurrentShieldPctPerStack ?? 0,
    releaseEvades: player.windCurrentReleaseEvades ?? 0,
  };
}

/** 적중 확정 후에만 자원·재생성 준비·MP를 정산한다. 비용 부족이나 빗나감은 증가량0. */
export function settlePlayerWindCurrent(preview: ReturnType<typeof previewPlayerWindCurrent>, landed: boolean, maxMp: number) {
  const final = finishWindCurrent(preview, landed);
  const active = landed && preview.current !== undefined && final.current !== undefined && preview.skill !== undefined;
  // 비결(연풍·잔풍·풍안)의 확률은 맞은 바람 주문에서만 굴린다. 가득 찬 기류를 소비하면 폭풍의 의지가 발동한다.
  const settled = active
    ? settleWindCurrentSecret(preview.secret, { before: preview.current!, after: final.current!, kind: preview.skill!.kind })
    : { current: final.current, consumed: 0, released: false };
  const gained = Math.max(0, (settled.current ?? 0) - (preview.current ?? 0));
  let reboundReady = preview.reboundReady;
  if (active && preview.reboundEnabled) {
    if (settled.released) reboundReady = true;
    else if (preview.skill?.kind === "gather") reboundReady = false;
  }
  const mp = Math.max(0, maxMp);
  return {
    stacks: {
      ...(settled.current !== undefined ? { windCurrent: settled.current } : {}),
      ...(preview.reboundEnabled ? { windCurrentReboundReady: reboundReady } : {}),
    },
    hastePct: final.hastePct,
    shieldGain: Math.floor(mp * Math.max(0, preview.shieldPct) * gained / 100),
    guaranteedEvades: settled.released ? Math.max(0, Math.floor(preview.releaseEvades)) : 0,
    mpRestore: Math.floor(mp * Math.max(0, preview.mpRestorePct) * gained / 100)
      + Math.floor(mp * preview.secret.releaseMpPct * settled.consumed / 100),
  };
}
