import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/adventure/data/v2/coreLoopConfig", async original => ({
  ...await original<typeof import("@/adventure/data/v2/coreLoopConfig")>(),
  V2_CORE_LOOP_V2: false,
  V2_ATB_SKILLS: true,
}));
import { UNEXPLORED_SPECIALTY_TAG_SETS } from "@/adventure/data/v2/unexploredSpecialtyEquipment";
import type { SignatureEffect } from "@/adventure/data/v2/v2Equipment";
import type { PlayerCombat } from "./engine";
import { makeBleedDot } from "./combatShared";
import { advanceTurnPvP, castV2SkillOnAttackerTurnPvP, initialBattleStatePvP, type PvPBattleState } from "./engine-pvp";
import { makePlayerPoisonDot } from "./playerDotDamage";
import { applyTier6UniquePvpEvent } from "./tier6UniquePvpAdapter";

// 6차 유니크의 중독·방어 감소·출혈 갱신과 미개척지 세트의 서리 표식도 다른 상태이상과 같이
// 장비 1회 방어 → 정화결계 순서로 막히고, 한 행동에서는 한 번만 소비한다.
type Side = "p1" | "p2";
type SetEffectKind = NonNullable<PlayerCombat["unexploredSetEffects"]>[number]["kind"];
const WARD = { learned: ["v2c_lawguardian_domain" as const], equipped: ["v2c_lawguardian_domain" as const] };
const STATUS_BLOCK: SignatureEffect = { trigger: "status_block_once", label: "시험 정화", statusBlockOnce: true };
const CRIT_CHILL: SignatureEffect = { trigger: "on_crit", label: "한기", chillSlowPct: 35, buffActions: 3 };
const tier6 = (...mechanics: NonNullable<SignatureEffect["mechanic"]>[]): SignatureEffect[] =>
  mechanics.map(mechanic => ({ trigger: "tier6_unique", mechanic, label: mechanic }));
const setEffects = (...kinds: SetEffectKind[]) => UNEXPLORED_SPECIALTY_TAG_SETS.flatMap(set =>
  set.thresholds.flatMap(t => "effect" in t && kinds.includes(t.effect.kind) ? [t.effect] : []));
const fighter = (overrides: Partial<PlayerCombat> = {}): PlayerCombat => ({
  hp: 100000, maxHp: 100000, mp: 1000, maxMp: 1000, atk: 100, magicAtk: 100,
  def: 0, magicDef: 0, spd: 100, critChancePct: 0, critMult: 1.5,
  evasionPct: 0, accuracyPct: 100, attackCount: 1, ...overrides,
});
const other = (side: Side): Side => side === "p1" ? "p2" : "p1";
/** `side`가 공격자, 상대가 만법수호영역(정화결계 3회)을 가진다. */
function battle(side: Side, attacker: PlayerCombat, defender = fighter()): PvPBattleState {
  return initialBattleStatePvP(
    side === "p1" ? attacker : defender, side === "p2" ? attacker : defender,
    "P1", "P2", side === "p1" ? undefined : WARD, side === "p2" ? undefined : WARD,
    undefined, undefined, side,
  );
}
const withPurification = (state: PvPBattleState, side: Side, purification: number): PvPBattleState => ({
  ...state, [side]: { ...state[side], stacks: { ...state[side].stacks, tripleWard: { ...state[side].stacks.tripleWard, purification } } },
});
const prepare = (state: PvPBattleState, actor: Side): PvPBattleState => ({
  ...state, phase: actor, [actor]: { ...state[actor], attacksLeft: 1, turn: { ...state[actor].turn, firstAttackPending: true } },
});
const basic = (state: PvPBattleState) => advanceTurnPvP(state, { kind: "attack" }, { tickDefenderDots: false });
const logsOf = (state: PvPBattleState, prefix: string) => state.log.filter(e => e.text.startsWith(prefix));
const hit = (attackKind: "basic" | "skill", status: { bleed?: number; poison?: number } = {}) => ({
  kind: "direct_hit", damage: 100, crit: false, attackKind, paidMp: 0, statusKinds: 1,
  bleedStacks: status.bleed ?? 0, bleedRemainingDamage: (status.bleed ?? 0) * 100,
  poisonStacks: status.poison ?? 0, poisonRemainingDamage: (status.poison ?? 0) * 100,
  magicAtk: 100, maxHp: 100000, origin: { actionId: 1, eventId: 1 },
} as const);
afterEach(() => vi.restoreAllMocks());

describe.each(["p1", "p2"] as const)("%s 6차 유니크 상태이상과 정화결계", side => {
  const target = other(side);

  it("양면침 중독은 결계에 막히고, 같은 행동의 여러 타격이 결계를 한 번만 쓴다", () => {
    const initial = battle(side, fighter({ equipSignatures: tier6("venom_burst") }));
    let state = applyTier6UniquePvpEvent(initial, side, target, hit("skill"), initial[target]);
    state = applyTier6UniquePvpEvent(state, side, target, hit("skill"), initial[target]);
    expect(state[target].v2Dots).toEqual([]);
    expect(state[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(state, "[정화결계]")).toHaveLength(1);
    expect(logsOf(state, "[양면침 중독]")).toHaveLength(0);
    const spent = withPurification(initial, target, 0);
    const open = applyTier6UniquePvpEvent(spent, side, target, hit("skill"), spent[target]);
    expect(open[target].v2Dots.find(dot => dot.tag === "poison")?.stacks).toBe(1);
  });

  it("만독 폭발은 피해와 중독 소비를 남기고 부식 잔독·마법방어 감소만 막힌다", () => {
    const initial = battle(side, fighter({ equipSignatures: tier6("venom_burst", "venom_balance") }));
    const poison = makePlayerPoisonDot({ stacks: 6, pctMaxHpPerStack: 0.004 }, initial[side].player);
    const poisoned = { ...initial, [target]: { ...initial[target], v2Dots: [poison] } };
    const state = applyTier6UniquePvpEvent(poisoned, side, target, hit("basic", { poison: 6 }), poisoned[target]);
    expect(state[target].hp).toBeLessThan(initial[target].hp);
    expect(state[target].v2Dots).toEqual([]);
    expect(state[side].buffs.enemyMagicDefDebuffTurnsLeft ?? 0).toBe(0);
    expect(state[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(state, "[만독 폭발]").length).toBeGreaterThan(0);
    expect(logsOf(state, "[부식 잔독]")).toHaveLength(0);
    expect(logsOf(state, "[부식의 저울]")).toHaveLength(0);
  });

  it("혈맥 폭발은 피해를 남기고 방어 감소와 출혈 지속 갱신만 막힌다", () => {
    const initial = battle(side, fighter({ equipSignatures: tier6("bleed_burst", "bleed_aftermath") }));
    const bleed = makeBleedDot({ stacks: 10, turns: 2, flatPerStack: 10, sourceAtk: 100 });
    const bleeding = { ...initial, [target]: { ...initial[target], v2Dots: [bleed] } };
    const state = applyTier6UniquePvpEvent(bleeding, side, target, hit("basic", { bleed: 10 }), bleeding[target]);
    expect(state[target].hp).toBeLessThan(initial[target].hp);
    expect(state[target].v2Dots).toEqual([bleed]);
    expect(state[side].buffs.enemyDefDebuffTurnsLeft).toBe(0);
    expect(state[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(state, "[상흔 계수]")).toHaveLength(0);
    expect(logsOf(state, "[상흔 고정]")).toHaveLength(0);
    expect(logsOf(state, "[정화결계]")).toHaveLength(1);
  });

  it("장비의 상태이상 1회 방어를 정화결계보다 먼저 쓴다", () => {
    const initial = battle(side, fighter({ equipSignatures: tier6("venom_burst") }), fighter({ equipSignatures: [STATUS_BLOCK] }));
    const state = applyTier6UniquePvpEvent(initial, side, target, hit("skill"), initial[target]);
    expect(state[target].flags.statusBlockUsed).toBe(true);
    expect(state[target].stacks.tripleWard.purification).toBe(3);
    expect(state[target].v2Dots).toEqual([]);
    expect(logsOf(state, "[시험 정화]")).toHaveLength(1);
  });

  it("스킬 시전의 양면침 중독도 결계 한 번으로 막힌다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const skills = { learned: ["v2c_martial_combo" as const], equipped: ["v2c_martial_combo" as const] };
    const attacker = fighter({ equipSignatures: tier6("venom_burst") });
    const initial = initialBattleStatePvP(
      side === "p1" ? attacker : fighter(), side === "p2" ? attacker : fighter(),
      "P1", "P2", side === "p1" ? skills : WARD, side === "p2" ? skills : WARD,
      undefined, undefined, side,
    );
    const cast = castV2SkillOnAttackerTurnPvP(prepare(initial, side), side);
    expect(cast.castFired).toBe(true);
    expect(cast.state[target].hp).toBeLessThan(initial[target].hp);
    expect(cast.state[target].v2Dots).toEqual([]);
    expect(cast.state[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(cast.state, "[정화결계]")).toHaveLength(1);
    const open = castV2SkillOnAttackerTurnPvP(prepare(withPurification(initial, target, 0), side), side);
    expect(open.state[target].v2Dots.some(dot => dot.tag === "poison")).toBe(true);
  });

  it("평타에서 장비 한기를 이미 막았으면 6차 유니크가 결계를 더 쓰지 않는다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const attacker = fighter({ critChancePct: 100, equipSignatures: [CRIT_CHILL, ...tier6("venom_burst", "venom_balance")] });
    const initial = battle(side, attacker);
    const poison = makePlayerPoisonDot({ stacks: 6, pctMaxHpPerStack: 0.004 }, initial[side].player);
    const next = basic(prepare({ ...initial, [target]: { ...initial[target], v2Dots: [poison] } }, side));
    expect(logsOf(next, "[만독 폭발]").length).toBeGreaterThan(0);
    expect(next[target].v2Dots).toEqual([]);
    expect(next[side].buffs.enemyMagicDefDebuffTurnsLeft ?? 0).toBe(0);
    expect(next[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(next, "[정화결계]")).toHaveLength(1);
  });
});

describe.each(["p1", "p2"] as const)("%s 서리 표식과 정화결계", side => {
  const target = other(side);
  const frost = (overrides: Partial<PlayerCombat> = {}) =>
    fighter({ critChancePct: 100, unexploredSetEffects: setEffects("frost_mark", "freezing_lock"), ...overrides });

  it("치명타의 서리 표식이 결계에 막힌다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const next = basic(prepare(battle(side, frost()), side));
    expect(next[target].unexploredDebuffs).toBeUndefined();
    expect(next[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(next, "[서리 표식]")).toHaveLength(0);
    expect(logsOf(next, "[정화결계]")).toHaveLength(1);
    expect(next[target].hp).toBeLessThan(100000);
  });

  it("결계가 없으면 서리 표식이 그대로 걸린다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const next = basic(prepare(withPurification(battle(side, frost()), target, 0), side));
    expect(next[target].unexploredDebuffs).toEqual({ frostActions: 2, speedReductionPct: 20, accuracyPenalty: 12 });
    expect(logsOf(next, "[서리 표식]")).toHaveLength(1);
  });

  it("장비 1회 방어를 먼저 쓰고, 우두머리 유니크 혹한과 겹쳐도 한 번만 소비한다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const equipment = basic(prepare(battle(side, frost(), fighter({ equipSignatures: [STATUS_BLOCK] })), side));
    expect(equipment[target].flags.statusBlockUsed).toBe(true);
    expect(equipment[target].stacks.tripleWard.purification).toBe(3);
    expect(equipment[target].unexploredDebuffs).toBeUndefined();

    const both = basic(prepare(battle(side, frost({ unexploredBossEffects: ["glacial_crush"] })), side));
    expect(both[target].unexploredDebuffs).toBeUndefined();
    expect(both[side].stacks.unexploredBoss?.targetChill).toBe(0);
    expect(both[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(both, "[정화결계]")).toHaveLength(1);
  });
});
