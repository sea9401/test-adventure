import { afterEach, describe, expect, it, vi } from "vitest";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import type { V2Dot } from "./combatDots";
import { applyPlayerV2SkillCast, initialBattleState, type PlayerCombat } from "./engine";
import { advanceTurnPvP, castV2SkillOnAttackerTurnPvP, initialBattleStatePvP } from "./engine-pvp";
import { resolvePlayerPhase } from "./engine.playerPhase";
import { skillSecretCombatEffect } from "@/adventure/data/v2/skillSecretLoadout";

afterEach(() => vi.restoreAllMocks());

const dummy = { name: "허수아비", tags: [], hp: 10_000_000, atk: 0, def: 0, spd: 1, exp: 0 };
const buffs = { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} };
const base: PlayerCombat = {
  hp: 1_000_000, maxHp: 1_000_000, atk: 5_000, strStat: 300, def: 100,
  spd: 200, accuracyPct: 100, evasionPct: 0, attackCount: 1,
  mp: 1_000_000, maxMp: 1_000_000,
};
const foe: PlayerCombat = { ...base, spd: 50 };
const withSecret = (kindId: string, value: number): PlayerCombat => ({
  ...base,
  skillSecrets: [skillSecretCombatEffect(kindId, value)],
});
const only = (...ids: string[]): V2SkillsState => ({ learned: ids as never, equipped: ids as never });
const hasLog = (log: readonly { text: string }[], text: string) => log.some((entry) => entry.text.includes(text));
const bleed = (stacks: number): V2Dot => ({
  tag: "bleed", label: "출혈", stacks, maxStacks: 10, turns: 3,
  flatPerStack: 10, atkCoefPerStack: 0, pctMaxHpPerStack: 0, sourceAtk: 0,
});
const bleedOf = (dots: readonly V2Dot[]) => dots.find((dot) => dot.tag === "bleed");

type PveState = ReturnType<typeof initialBattleState>;
type PvpState = ReturnType<typeof initialBattleStatePvP>;
const bleedingPve = (stacks: number) => (s: PveState) => ({ ...s, enemyV2Dots: [bleed(stacks)] });
const bleedingPvp = (stacks: number) => (s: PvpState) => ({ ...s, p2: { ...s.p2, v2Dots: [bleed(stacks)] } });

function castPve(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PveState) => s, roll = 0) {
  vi.spyOn(Math, "random").mockReturnValue(roll);
  const before = prepare(initialBattleState(player, dummy, "야수", skills));
  const out = applyPlayerV2SkillCast(before, player, buffs);
  vi.restoreAllMocks();
  return { out, dealt: before.enemyHp - out.state.enemyHp };
}

function castPvp(player: PlayerCombat, skills: V2SkillsState, prepare = (s: PvpState) => s, roll = 0) {
  vi.spyOn(Math, "random").mockReturnValue(roll);
  const before = prepare(initialBattleStatePvP(player, foe, "가", "나", skills, { learned: [], equipped: [] }));
  const out = castV2SkillOnAttackerTurnPvP(before, "p1");
  vi.restoreAllMocks();
  return { out, dealt: before.p2.hp - out.state.p2.hp };
}

describe("열상 비결(상처 덧내기)", () => {
  const skills = only("v2c_beastwarrior_reopen");

  it("PvE: 맞으면 출혈 1중첩 대신 확률로 2중첩을 덧낸다", () => {
    expect(bleedOf(castPve(base, skills, bleedingPve(5)).out.state.enemyV2Dots)?.stacks).toBe(6);
    const hit = castPve(withSecret("yeolsang", 100), skills, bleedingPve(5));
    expect(bleedOf(hit.out.state.enemyV2Dots)?.stacks).toBe(7);
    expect(hasLog(hit.out.state.log, "[열상 비결]")).toBe(true);
    expect(bleedOf(castPve(withSecret("yeolsang", 25), skills, bleedingPve(5), 0.9).out.state.enemyV2Dots)?.stacks).toBe(6);
  });

  it("PvP: 맞으면 출혈 1중첩 대신 확률로 2중첩을 덧낸다", () => {
    expect(bleedOf(castPvp(base, skills, bleedingPvp(5)).out.state.p2.v2Dots)?.stacks).toBe(6);
    const hit = castPvp(withSecret("yeolsang", 100), skills, bleedingPvp(5));
    expect(bleedOf(hit.out.state.p2.v2Dots)?.stacks).toBe(7);
    expect(hasLog(hit.out.state.log, "[열상 비결]")).toBe(true);
  });
});

describe("탐식 비결(원시 포식)", () => {
  const skills = only("v2c_primalpredator_primalfeast");

  it("PvE: 출혈 8중첩부터 사냥 효과가 켜지고 효과는 비결 수치만큼", () => {
    expect(castPve(base, skills, bleedingPve(8)).out.selfHastePct).toBe(0);
    expect(castPve(withSecret("tamsik", 90), skills, bleedingPve(8)).out.selfHastePct).toBeCloseTo(13.5, 6);
    expect(castPve(base, skills, bleedingPve(10)).out.selfHastePct).toBe(15);
  });

  it("PvP: 출혈 8중첩부터 사냥 효과가 켜지고 효과는 비결 수치만큼", () => {
    expect(castPvp(base, skills, bleedingPvp(8)).out.selfHastePct).toBe(0);
    expect(castPvp(withSecret("tamsik", 90), skills, bleedingPvp(8)).out.selfHastePct).toBeCloseTo(13.5, 6);
  });

  it("100%를 넘는 수치는 가속을 기본값보다 키우지 않는다(행동 속도·회복량을 올리는 효과는 두지 않음)", () => {
    expect(castPve(withSecret("tamsik", 104), skills, bleedingPve(8)).out.selfHastePct).toBe(15);
    expect(castPvp(withSecret("tamsik", 104), skills, bleedingPvp(8)).out.selfHastePct).toBe(15);
  });
});

describe("혈향 비결(피 냄새)", () => {
  it("PvE: 출혈 중첩당 기본 공격 피해가 비결 수치만큼 늘어난다", () => {
    const attack = (player: PlayerCombat) => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      const state = bleedingPve(10)(initialBattleState(player, dummy, "야수", only()));
      const ready = { ...state, playerAttacksLeft: 1 };
      const after = resolvePlayerPhase(ready, player, "야수", { kind: "attack" });
      vi.restoreAllMocks();
      return ready.enemyHp - after.enemyHp;
    };
    const plain = attack(base);
    expect(attack(withSecret("hyeolhyang", 1.5)) / plain).toBeCloseTo(1.15, 2);
  });

  it("PvP: 출혈 중첩당 기본 공격 피해가 비결 수치만큼 늘어난다", () => {
    const attack = (player: PlayerCombat) => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      const state = bleedingPvp(10)(initialBattleStatePvP(player, foe, "가", "나", only(), only()));
      const after = advanceTurnPvP(state, { kind: "attack" });
      vi.restoreAllMocks();
      return state.p2.hp - after.p2.hp;
    };
    const plain = attack(base);
    expect(attack(withSecret("hyeolhyang", 1.5)) / plain).toBeCloseTo(1.15, 2);
  });
});
