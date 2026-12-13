import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/adventure/data/v2/coreLoopConfig", async original => ({
  ...await original<typeof import("@/adventure/data/v2/coreLoopConfig")>(),
  V2_CORE_LOOP_V2: false,
  V2_ATB_SKILLS: true,
}));
import type { SignatureEffect } from "@/adventure/data/v2/v2Equipment";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";
import type { PlayerCombat } from "./engine";
import { advanceTurnPvP, castV2SkillOnAttackerTurnPvP, endAttackerPhase, initialBattleStatePvP, type PvPBattleState } from "./engine-pvp";

// 건의 #944: 스킬 본체 피해 뒤에 이어지는 추가 피해(중력 반발·과부하 낙뢰)로 HP가 0이 되면 전투가 그 행동에서
// 끝나지 않고, 상대의 다음 행동 시작(화상 틱)에서야 "쓰러졌다"가 찍혔다. 영겁 기록도 행동 끝에 몰아서 찍혀
// 추가 피해보다 뒤에 보였다.
type Side = "p1" | "p2";
const other = (side: Side): Side => side === "p1" ? "p2" : "p1";
const fighter = (overrides: Partial<PlayerCombat> = {}): PlayerCombat => ({
  hp: 1000, maxHp: 1000, mp: 1000, maxMp: 1000, atk: 100, magicAtk: 100,
  def: 0, magicDef: 0, spd: 100, critChancePct: 0, critMult: 1.5,
  evasionPct: 0, accuracyPct: 100, attackCount: 1, ...overrides,
});
const gravity: SignatureEffect = { trigger: "tier6_unique", mechanic: "gravity_reprisal", label: "중력 반발" };
const skills: V2SkillId[] = ["v2c_martial_combo"];
const indexOfLog = (state: PvPBattleState, needle: string) => state.log.findIndex(e => e.text.includes(needle));
afterEach(() => vi.restoreAllMocks());

describe.each(["p1", "p2"] as const)("%s 스킬 뒤 추가 피해와 사망 판정", side => {
  const target = other(side);
  /** side가 중력 반발을 reprisal만큼 쌓아 둔 채 스킬을 쓴다. */
  function castWithReprisal(defender: PlayerCombat, reprisal: number): PvPBattleState {
    const attacker = fighter({ equipSignatures: [gravity] });
    const initial = initialBattleStatePvP(
      side === "p1" ? attacker : defender,
      side === "p2" ? attacker : defender,
      "P1", "P2",
      side === "p1" ? { learned: skills, equipped: skills } : undefined,
      side === "p2" ? { learned: skills, equipped: skills } : undefined,
      undefined, undefined, side,
    );
    const ready: PvPBattleState = {
      ...initial,
      phase: side,
      [side]: {
        ...initial[side],
        attacksLeft: 1,
        turn: { ...initial[side].turn, firstAttackPending: true },
        stacks: {
          ...initial[side].stacks,
          tier6Uniques: { ...initial[side].stacks.tier6Uniques!, gravityReprisal: reprisal },
        },
      },
    };
    return castV2SkillOnAttackerTurnPvP(ready, side).state;
  }

  it("추가 피해로 쓰러지면 그 행동에서 전투가 끝난다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const next = castWithReprisal(fighter({ hp: 100000, maxHp: 100000 }), 200000);
    expect(next[target].hp).toBe(0);
    expect(next.phase).toBe("ended");
    expect(next.outcome).toBe(side === "p1" ? "p1_win" : "p2_win");
    expect(indexOfLog(next, "쓰러졌다")).toBeGreaterThan(indexOfLog(next, "[중력 반발]"));
  });

  it("영겁 기록은 발동한 자리에 찍히고, 뒤따른 추가 피해로 쓰러지면 그 행동에서 끝난다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const next = castWithReprisal(fighter({ hp: 50, unexploredBossEffects: ["eternal_life"] }), 5000);
    const eternal = indexOfLog(next, "[영겁]");
    expect(eternal).toBeGreaterThanOrEqual(0);
    expect(eternal).toBeLessThan(indexOfLog(next, "[중력 반발]"));
    expect(indexOfLog(next, "쓰러졌다")).toBeGreaterThan(indexOfLog(next, "[중력 반발]"));
    expect(next.phase).toBe("ended");
    const finished = endAttackerPhase(next, side, target, { tickDefenderDots: false });
    expect(finished.log.filter(e => e.text.startsWith("[영겁]"))).toHaveLength(1);
  });

  it("추가 피해가 영겁을 발동시키면 그 피해 바로 뒤에 기록된다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const next = castWithReprisal(fighter({ hp: 100000, maxHp: 100000, unexploredBossEffects: ["eternal_life"] }), 200000);
    expect(next[target].hp).toBe(35000);
    expect(next.phase).not.toBe("ended");
    expect(indexOfLog(next, "[영겁]")).toBeGreaterThan(indexOfLog(next, "[중력 반발]"));
    const finished = endAttackerPhase(next, side, target, { tickDefenderDots: false });
    expect(finished.log.filter(e => e.text.startsWith("[영겁]"))).toHaveLength(1);
  });

  it("연속 기본 공격의 앞 타격에서 발동한 영겁은 다음 타격과 쓰러졌다는 기록보다 앞에 찍힌다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const defender = fighter({ hp: 50, unexploredBossEffects: ["eternal_life"] });
    const attacker = fighter({ atk: 5000 });
    const initial = initialBattleStatePvP(
      side === "p1" ? attacker : defender,
      side === "p2" ? attacker : defender,
      "P1", "P2", undefined, undefined, undefined, undefined, side,
    );
    const ready: PvPBattleState = {
      ...initial,
      phase: side,
      [side]: { ...initial[side], attacksLeft: 2, turn: { ...initial[side].turn, firstAttackPending: true } },
    };
    const first = advanceTurnPvP(ready, { kind: "attack" }, { tickDefenderDots: false });
    expect(first[target].hp).toBe(350);
    expect(first.phase).toBe(side);
    expect(first.log.filter(e => e.text.startsWith("[영겁]"))).toHaveLength(1);
    const second = advanceTurnPvP(first, { kind: "attack" }, { tickDefenderDots: false });
    expect(second.phase).toBe("ended");
    expect(indexOfLog(second, "쓰러졌다")).toBeGreaterThan(indexOfLog(second, "[영겁]"));
    expect(second.log.filter(e => e.text.startsWith("[영겁]"))).toHaveLength(1);
  });
});
