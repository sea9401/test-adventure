import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/adventure/data/v2/coreLoopConfig", async original => ({
  ...await original<typeof import("@/adventure/data/v2/coreLoopConfig")>(),
  V2_CORE_LOOP_V2: false,
  V2_ATB_SKILLS: true,
}));
import type { UnexploredBossEffectKind } from "@/adventure/data/v2/unexploredBossUniqueEffects";
import type { SignatureEffect } from "@/adventure/data/v2/v2Equipment";
import type { PlayerCombat } from "./engine";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";
import { advanceTurnPvP, castV2SkillOnAttackerTurnPvP, endAttackerPhase, initialBattleStatePvP, type PvPBattleState } from "./engine-pvp";
import type { BossUniqueRuntime } from "./unexploredBossUniqueEffects";

// 건의: 절대영도 빙결이 정화결계를 무시했다. 우두머리 유니크가 상대에게 거는 혹한·빙결·중독·방어 감소도
// 다른 상태이상과 같이 장비 1회 방어 → 정화결계 순서로 막히고, 한 행동에서는 한 번만 소비한다.
type Side = "p1" | "p2";
const WARD = { learned: ["v2c_lawguardian_domain" as const], equipped: ["v2c_lawguardian_domain" as const] };
const STATUS_BLOCK: SignatureEffect = { trigger: "status_block_once", label: "시험 정화", statusBlockOnce: true };
const CRIT_CHILL: SignatureEffect = { trigger: "on_crit", label: "한기", chillSlowPct: 35, buffActions: 3 };
const fighter = (overrides: Partial<PlayerCombat> = {}): PlayerCombat => ({
  hp: 100000, maxHp: 100000, mp: 1000, maxMp: 1000, atk: 100, magicAtk: 100,
  def: 0, magicDef: 0, spd: 100, critChancePct: 0, critMult: 1.5,
  evasionPct: 0, accuracyPct: 100, attackCount: 1, ...overrides,
});
const boss = (kinds: UnexploredBossEffectKind[], overrides: Partial<PlayerCombat> = {}) =>
  fighter({ unexploredBossEffects: kinds, ...overrides });
const other = (side: Side): Side => side === "p1" ? "p2" : "p1";
/** `owner`가 우두머리 유니크를, `warded`가 만법수호영역(정화결계 3회)을 가진다. `actor`가 먼저 움직인다. */
function battle(actor: Side, owner: Side, ownerPlayer: PlayerCombat, opponent: PlayerCombat, warded: Side | null): PvPBattleState {
  return initialBattleStatePvP(
    owner === "p1" ? ownerPlayer : opponent,
    owner === "p2" ? ownerPlayer : opponent,
    "P1", "P2",
    warded === "p1" ? WARD : undefined,
    warded === "p2" ? WARD : undefined,
    undefined, undefined, actor,
  );
}
const withBoss = (state: PvPBattleState, side: Side, fields: Partial<BossUniqueRuntime>): PvPBattleState => ({
  ...state, [side]: { ...state[side], stacks: { ...state[side].stacks, unexploredBoss: { ...state[side].stacks.unexploredBoss!, ...fields } } },
});
const withPurification = (state: PvPBattleState, side: Side, purification: number): PvPBattleState => ({
  ...state, [side]: { ...state[side], stacks: { ...state[side].stacks, tripleWard: { ...state[side].stacks.tripleWard, purification } } },
});
const prepare = (state: PvPBattleState, actor: Side): PvPBattleState => ({
  ...state, phase: actor, [actor]: { ...state[actor], attacksLeft: 1, turn: { ...state[actor].turn, firstAttackPending: true } },
});
const basic = (state: PvPBattleState) => advanceTurnPvP(state, { kind: "attack" }, { tickDefenderDots: false });
const action = (state: PvPBattleState, actor: Side) =>
  endAttackerPhase(basic(prepare(state, actor)), actor, other(actor), { tickDefenderDots: false });
const logsOf = (state: PvPBattleState, prefix: string) => state.log.filter(e => e.text.startsWith(prefix));
afterEach(() => vi.restoreAllMocks());

describe.each(["p1", "p2"] as const)("%s 우두머리 유니크 상태이상과 정화결계", side => {
  const target = other(side);

  it("정화결계가 혹한 누적과 절대영도 빙결을 막고 한 번 소비된다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const initial = withBoss(battle(side, side, boss(["absolute_zero"]), fighter(), target), side, { targetChill: 8 });
    const next = basic(prepare(initial, side));
    expect(next[target].stacks.shockAction).toBeUndefined();
    expect(next[side].stacks.unexploredBoss).toMatchObject({ targetChill: 8, freezeBonusPending: false });
    expect(next[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(next, "[절대영도]")).toHaveLength(0);
    expect(logsOf(next, "[정화결계]")).toHaveLength(1);
    expect(next[target].hp).toBeLessThan(initial[target].hp);
  });

  it("정화결계가 남아 있지 않으면 절대영도가 그대로 빙결시킨다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const initial = withPurification(
      withBoss(battle(side, side, boss(["absolute_zero"]), fighter(), target), side, { targetChill: 8 }), target, 0,
    );
    const next = basic(prepare(initial, side));
    expect(next[target].stacks.shockAction).toBe("pending");
    expect(logsOf(next, "[절대영도]")).toHaveLength(1);
    expect(logsOf(next, "[정화결계]")).toHaveLength(0);
  });

  it("같은 행동의 장비 상태이상을 이미 막았으면 결계를 더 쓰지 않고 빙결도 막는다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const owner = boss(["absolute_zero"], { critChancePct: 100, equipSignatures: [CRIT_CHILL] });
    const initial = withBoss(battle(side, side, owner, fighter(), target), side, { targetChill: 8 });
    const next = basic(prepare(initial, side));
    expect(next[target].stacks.shockAction).toBeUndefined();
    expect(next[side].stacks.unexploredBoss?.targetChill).toBe(8);
    expect(next[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(next, "[정화결계]")).toHaveLength(1);
    expect(logsOf(next, "[절대영도]")).toHaveLength(0);
  });

  it("장비의 상태이상 1회 방어를 정화결계보다 먼저 쓴다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const initial = battle(side, side, boss(["glacial_crush"]), fighter({ equipSignatures: [STATUS_BLOCK] }), target);
    const first = basic(prepare(initial, side));
    expect(first[target].flags.statusBlockUsed).toBe(true);
    expect(first[target].stacks.tripleWard.purification).toBe(3);
    expect(first[side].stacks.unexploredBoss?.targetChill).toBe(0);
    expect(logsOf(first, "[시험 정화]")).toHaveLength(1);
    const second = basic(prepare(first, side));
    expect(second[target].stacks.tripleWard.purification).toBe(2);
    expect(second[side].stacks.unexploredBoss?.targetChill).toBe(0);
  });

  it("결계를 다 쓰면 혹한이 쌓이고, 혹한이 가득 차 더 늘지 않으면 결계를 쓰지 않는다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const start = battle(side, side, boss(["glacial_crush"]), fighter(), target);
    const open = basic(prepare(withPurification(start, target, 0), side));
    expect(open[side].stacks.unexploredBoss?.targetChill).toBe(2);
    const full = basic(prepare(withBoss(start, side, { targetChill: 10 }), side));
    expect(full[target].stacks.tripleWard.purification).toBe(3);
    expect(full[side].stacks.unexploredBoss?.targetChill).toBe(10);
  });

  it("천공 포격은 고정 피해를 주되 방어 감소는 정화결계에 막힌다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const initial = withBoss(battle(side, side, boss(["infinite_focus"]), fighter(), target), side, { focus: 19 });
    const next = basic(prepare(initial, side));
    expect(next[side].stacks.unexploredBoss?.focus).toBe(0);
    expect(logsOf(next, "[천공 포격]").map(e => e.text)).toEqual([`[천공 포격] ${next[target].name}에게 150 추가 피해`]);
    expect(next[side].buffs.enemyDefDebuffTurnsLeft).toBe(0);
    expect(next[target].stacks.tripleWard.purification).toBe(2);
  });

  it("적중 중독이 이 행동에서 결계를 썼으면 혹한이 결계를 더 쓰지 않는다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const owner = boss(["glacial_crush"], { poisonOnHit: { pctMaxHpPerStack: 1 } });
    const next = basic(prepare(battle(side, side, owner, fighter(), target), side));
    expect(next[target].v2Dots).toEqual([]);
    expect(next[side].stacks.unexploredBoss?.targetChill).toBe(0);
    expect(next[target].stacks.tripleWard.purification).toBe(2);
  });

  it.each([
    ["상태이상이 실린 스킬(재앙의 낙인)", "v2c_calamitycaller_brand"],
    ["상태이상이 없는 스킬", "v2c_martial_combo"],
  ] as const)("%s 시전에서도 결계 한 번으로 빙결까지 막는다", (_label, skillId) => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const skills: V2SkillId[] = [skillId];
    const loadout = { learned: skills, equipped: skills };
    const initial = withBoss(initialBattleStatePvP(
      side === "p1" ? boss(["absolute_zero"]) : fighter(),
      side === "p2" ? boss(["absolute_zero"]) : fighter(),
      "P1", "P2",
      side === "p1" ? loadout : WARD,
      side === "p2" ? loadout : WARD,
      undefined, undefined, side,
    ), side, { targetChill: 8 });
    const cast = castV2SkillOnAttackerTurnPvP(prepare(initial, side), side);
    expect(cast.castFired).toBe(true);
    expect(cast.state[target].hp).toBeLessThan(initial[target].hp);
    expect(cast.state[target].stacks.shockAction).toBeUndefined();
    expect(cast.state[target].v2Dots).toEqual([]);
    expect(cast.state[side].stacks.unexploredBoss?.targetChill).toBe(8);
    expect(cast.state[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(cast.state, "[정화결계]")).toHaveLength(1);
    expect(logsOf(cast.state, "[절대영도]")).toHaveLength(0);
  });

  it("피격 반응(응고독 반격·영구빙 갑주)도 공격자의 정화결계에 막힌다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    let venom = withBoss(battle(target, side, boss(["coagulated_venom"]), fighter(), target), side, { coagulation: 2 });
    venom = action(venom, target);
    expect(venom[target].v2Dots.filter(dot => dot.tag === "poison")).toEqual([]);
    expect(venom[side].stacks.unexploredBoss?.coagulation).toBe(0);
    expect(venom[target].stacks.tripleWard.purification).toBe(2);
    expect(logsOf(venom, "[응고독 반격]")).toHaveLength(0);
    expect(logsOf(venom, "[정화결계]")).toHaveLength(1);

    const armor = action(battle(target, side, boss(["frozen_bulwark"]), fighter(), target), target);
    expect(armor[side].stacks.unexploredBoss?.targetChill).toBe(0);
    expect(armor[target].stacks.tripleWard.purification).toBe(2);
    const open = action(withPurification(battle(target, side, boss(["frozen_bulwark"]), fighter(), target), target, 0), target);
    expect(open[side].stacks.unexploredBoss?.targetChill).toBe(1);
  });
});
