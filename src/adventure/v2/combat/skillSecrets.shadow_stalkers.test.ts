import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { resolveEnemyPhase } from "./engine.enemyPhase";
import { applyDodgeEffects } from "./engine.pvpOperations";
import { playerPvpEvasionReductionPct } from "./engine.pvpStats";
import { playerPveEvasionReductionPct } from "./engineSupport";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 100, def: 0, spd: 100, exp: 0, accuracy: 60 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 5_000, strStat: 300, def: 100,
  spd: 100, accuracyPct: 100, evasionPct: 40, evaRating: 40, accRating: 60, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const withSecret = (kindId: string, value: number, extra: Partial<PlayerCombat> = {}): PlayerCombat => ({
  ...base,
  ...extra,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });
const hasLog = (log: readonly { text: string }[], text: string) => log.some((entry) => entry.text.includes(text));

type PveState = ReturnType<typeof initialBattleState>;
type PvpState = ReturnType<typeof initialBattleStatePvP>;
const pveRuntime = (runtime: object) => (s: PveState) => ({ ...s, stacks: { ...s.stacks, skillSecretRuntime: runtime } });
const pvpRuntime = (runtime: object) => (s: PvpState) => ({
  ...s,
  p1: { ...s.p1, stacks: { ...s.p1.stacks, skillSecretRuntime: runtime } },
});

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PveState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleState(player, dummy, "그림자", skills));
  const out = applyPlayerV2SkillCast(before, player, buffs);
  vi.restoreAllMocks();
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PvpState) => s) {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = prepare(initialBattleStatePvP(player, base, "가", "나", skills, { learned: [], equipped: [] }));
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  vi.restoreAllMocks();
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

describe("분영 비결(그림자 도약)", () => {
  const skills = only("v2c_shadow_shadowstep");
  const strike = { name: "허수아비", tags: [], hp: 10_000_000, atk: 100, def: 0, spd: 100, exp: 0, accuracy: 10_000 };
  // 그림자 도약을 쓴 뒤 적 공격을 두 번 받는다. 확정 회피는 1개.
  const pve = (player: PlayerCombat, roll: number) => {
    vi.spyOn(Math, "random").mockReturnValue(roll);
    const cast = applyPlayerV2SkillCast(initialBattleState(player, strike, "그림자", skills), player, buffs).state;
    const first = resolveEnemyPhase(cast, player, "그림자", true);
    const second = resolveEnemyPhase(first, player, "그림자", true);
    vi.restoreAllMocks();
    return { cast, first, second };
  };

  it("PvE: 확정 회피가 발동하면 비결 확률로 한 번 더 얻고 전투당 한 번이다", () => {
    const plain = pve(base, 0.99);
    expect(plain.cast.stacks.evadesRemaining).toBe(1);
    expect(plain.first.stacks.evadesRemaining).toBe(0);
    const hit = pve(withSecret("bunyeong", 25), 0.24);
    expect(hit.first.stacks.evadesRemaining).toBe(1);
    expect(hasLog(hit.first.log, "[분영 비결]")).toBe(true);
    expect(hit.second.stacks.evadesRemaining).toBe(0);
    const miss = pve(withSecret("bunyeong", 25), 0.25);
    expect(miss.first.stacks.evadesRemaining).toBe(0);
  });

  it("그림자 도약은 비결이 있어도 전투당 한 번만 쓴다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const player = withSecret("bunyeong", 25);
    let state = initialBattleState(player, dummy, "그림자", skills);
    let casts = 0;
    for (let action = 0; action < 8; action += 1) {
      const out = applyPlayerV2SkillCast(state, player, buffs);
      if (out.castFired) casts += 1;
      state = { ...out.state, stacks: { ...out.state.stacks, evadesRemaining: 0 } };
    }
    expect(casts).toBe(1);
  });

  it("PvP: 확정 회피가 발동하면 비결 확률로 한 번 더 얻는다", () => {
    const run = (roll: number) => {
      vi.spyOn(Math, "random").mockReturnValue(roll);
      const cast = castV2SkillOnAttackerTurnPvP(
        initialBattleStatePvP(withSecret("bunyeong", 25), base, "가", "나", skills, { learned: [], equipped: [] }),
        "p1",
      ).state;
      const dodged = applyDodgeEffects(cast, "p2", "p1", "회피", true, false);
      vi.restoreAllMocks();
      return dodged;
    };
    expect(run(0.24).p1.stacks.evadesRemaining).toBe(1);
    expect(hasLog(run(0.24).log, "[분영 비결]")).toBe(true);
    expect(run(0.25).p1.stacks.evadesRemaining).toBe(0);
  });
});

describe("월영 비결(흑월지배)", () => {
  const skills = only("v2c_warrior_strike");
  const critSecret = withSecret("wolyeong", 24, { critChancePct: 100 });

  it("PvE: 회피한 뒤 다음 스킬이 치명타면 치명타 피해가 늘고 한 번 쓴다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const fresh = initialBattleState(critSecret, dummy, "그림자", skills);
    const dodged = resolveEnemyPhase({ ...fresh, stacks: { ...fresh.stacks, evadesRemaining: 1 } }, critSecret, "그림자", true);
    vi.restoreAllMocks();
    expect(dodged.stacks.skillSecretRuntime?.wolyeongReady).toBe(true);
    const ready = castPve(critSecret, skills, pveRuntime({ wolyeongReady: true }));
    expect(ready.dealt).toBeGreaterThan(castPve(critSecret, skills).dealt);
    expect(ready.out.state.stacks.skillSecretRuntime?.wolyeongReady).toBeFalsy();
  });

  it("PvP: 회피한 뒤 다음 스킬이 치명타면 치명타 피해가 늘고 한 번 쓴다", () => {
    const dodge = (s: PvpState) => applyDodgeEffects(s, "p2", "p1", "회피", false, false);
    const ready = castPvp(critSecret, skills, dodge);
    expect(ready.dealt).toBeGreaterThan(castPvp(critSecret, skills).dealt);
    expect(ready.out.state.p1.stacks.skillSecretRuntime?.wolyeongReady).toBeFalsy();
  });
});

describe("잠영 비결(은신)", () => {
  it("PvE: 회피할 때마다 적 적중도가 줄고(최대 3중첩) 회피 경감이 커진다", () => {
    const player = withSecret("jamyeong", 6);
    vi.spyOn(Math, "random").mockReturnValue(0);
    const fresh = initialBattleState(player, dummy, "그림자", only());
    const dodged = resolveEnemyPhase({ ...fresh, stacks: { ...fresh.stacks, evadesRemaining: 1 } }, player, "그림자", true);
    const capped = resolveEnemyPhase(
      { ...pveRuntime({ jamyeongStacks: 3 })(fresh), stacks: { ...fresh.stacks, evadesRemaining: 1, skillSecretRuntime: { jamyeongStacks: 3 } } },
      player, "그림자", true,
    );
    vi.restoreAllMocks();
    expect(dodged.stacks.skillSecretRuntime?.jamyeongStacks).toBe(1);
    expect(capped.stacks.skillSecretRuntime?.jamyeongStacks).toBe(3);
    expect(playerPveEvasionReductionPct(pveRuntime({ jamyeongStacks: 3 })(fresh), player))
      .toBeGreaterThan(playerPveEvasionReductionPct(fresh, player));
  });

  it("PvP: 회피할 때마다 상대 적중도가 줄고 회피 경감이 커진다", () => {
    const player = withSecret("jamyeong", 6);
    const fresh = initialBattleStatePvP(player, base, "가", "나", only(), only());
    const dodged = applyDodgeEffects(fresh, "p2", "p1", "회피", false, false);
    expect(dodged.p1.stacks.skillSecretRuntime?.jamyeongStacks).toBe(1);
    expect(playerPvpEvasionReductionPct(pvpRuntime({ jamyeongStacks: 3 })(fresh), "p1"))
      .toBeGreaterThan(playerPvpEvasionReductionPct(fresh, "p1"));
  });
});
