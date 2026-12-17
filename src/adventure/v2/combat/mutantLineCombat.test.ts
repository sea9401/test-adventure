import { describe, expect, it } from "vitest";
import type { MutantLineMechanic } from "@/adventure/data/v2/mutantLines";
import {
  consumeSymbiontStrike,
  initialMutantLineState,
  moltFromHit,
  mutantLineDamageTakenReductionPct,
  mutantLineProfile,
  mutantLineSpeedMultiplier,
  resolveMutantLineCast,
  settleMutantLineAction,
  symbiontIntervalTicks,
  type MutantLineState,
} from "./mutantLineCombat";

const profile = (...passives: MutantLineMechanic[]) => mutantLineProfile(passives);
const HUSK: MutantLineMechanic = { husk: true, huskReductionPctPerLayer: 4, moltSpeedPct: 2 };
const act = (
  state: MutantLineState | undefined,
  active: MutantLineMechanic | undefined,
  passives: MutantLineMechanic[] = [],
  extra: { landed?: boolean; directPhysical?: boolean; statusBlocked?: boolean } = {},
) =>
  settleMutantLineAction({
    state, active, profile: profile(...passives),
    landed: extra.landed ?? active != null, directPhysical: extra.directPhysical ?? true, statusBlocked: extra.statusBlocked ?? false,
  });

describe("홀씨와 만개", () => {
  it("처음 심은 행동을 빼고 세 번 더 행동하면 한꺼번에 터진다", () => {
    let r = act({}, { plantSpores: 2 });
    expect(r.state.spores).toEqual({ count: 2, actionsLeft: 3 });
    r = act(r.state, undefined);
    expect(r.state.spores).toEqual({ count: 2, actionsLeft: 2 });
    r = act(r.state, { plantSpores: 2 });
    expect(r.state.spores).toEqual({ count: 4, actionsLeft: 1 });
    r = act(r.state, { plantSpores: 1 });
    expect(r.bloom).toMatchObject({ count: 5 });
    expect(r.state.spores).toBeUndefined();
  });

  it("최대치를 넘지 않고, 최대치 패시브가 한도를 올린다", () => {
    const full = { spores: { count: 5, actionsLeft: 3 } };
    expect(act(full, { plantSpores: 3 }).state.spores?.count).toBe(6);
    expect(act(full, { plantSpores: 3 }, [{ sporeCapBonus: 2 }]).state.spores?.count).toBe(8);
  });

  it("빗나가거나 상태이상이 막히면 심지 않는다", () => {
    expect(act({}, { plantSpores: 2 }, [], { landed: false }).state.spores).toBeUndefined();
    expect(act({}, { plantSpores: 2 }, [], { statusBlocked: true }).state.spores).toBeUndefined();
  });

  it("즉시 만개는 명중했을 때만 앞당기고 피해와 회복을 더한다", () => {
    const state = { spores: { count: 5, actionsLeft: 3 } };
    const active = { detonate: { bloomDamagePct: 20, healMaxHpPctPerSpore: 1 } };
    const passives = [{ bloomDamagePct: 10, bloomMagicDefPiercePct: 20, bloomHealMaxHpPctPerSpore: 0.5, bloomHaste: { minSpores: 5, pct: 12 } }];
    expect(act(state, active, passives).bloom).toEqual({
      count: 5, damagePct: 30, magicDefPiercePct: 20, healMaxHpPct: 7.5, hastePct: 12,
    });
    expect(act(state, active, passives, { landed: false }).bloom).toBeUndefined();
    expect(act({ spores: { count: 4, actionsLeft: 1 } }, undefined, passives).bloom?.hastePct).toBe(0);
  });

  it("홀씨가 남는 패시브는 남은 홀씨로 새 주기를 시작한다", () => {
    const r = act({ spores: { count: 6, actionsLeft: 1 } }, undefined, [{ sporesRetained: 2 }]);
    expect(r.bloom?.count).toBe(6);
    expect(r.state.spores).toEqual({ count: 2, actionsLeft: 3 });
    expect(act({ spores: { count: 1, actionsLeft: 1 } }, undefined, [{ sporesRetained: 2 }]).state.spores?.count).toBe(1);
  });
});

describe("허물과 탈피", () => {
  it("핵심 패시브가 있어야 허물이 생긴다", () => {
    expect(initialMutantLineState(profile(HUSK)).husk).toEqual({ layers: 3, molts: 0, actions: 0 });
    expect(initialMutantLineState(profile({ moltSpeedPct: 2 })).husk).toBeUndefined();
    const cast = resolveMutantLineCast({
      state: {}, active: { shed: { damagePct: 20, hastePct: 10 }, damagePctPerHusk: 10 }, profile: profile(),
    });
    expect(cast).toEqual({ damagePct: 0, physicalSkillPct: 0, piercePct: 0, hastePct: 0, actualDamageHealPct: 0 });
  });

  it("맞으면 한 겹 벗고 탈피는 3에서 멈춘다", () => {
    let state: MutantLineState = initialMutantLineState(profile(HUSK));
    for (const [layers, molts] of [[2, 1], [1, 2], [0, 3]]) {
      state = moltFromHit(state);
      expect(state.husk).toMatchObject({ layers, molts });
    }
    expect(moltFromHit(state)).toBe(state);
    expect(moltFromHit({})).toEqual({});
  });

  it("남은 겹은 피해를 줄이고 탈피는 속도를 올린다", () => {
    const p = profile(HUSK, { huskReductionPctPerLayer: 2, moltSpeedPct: 3 }, { fullMoltDamageReductionPct: 6 });
    const at = (layers: number, molts: number) => ({ husk: { layers, molts, actions: 0 } });
    expect(mutantLineDamageTakenReductionPct(at(3, 0), p)).toBe(18);
    expect(mutantLineDamageTakenReductionPct(at(0, 3), p)).toBe(6);
    expect(mutantLineSpeedMultiplier(at(0, 3), p)).toBeCloseTo(1.15);
    expect(mutantLineSpeedMultiplier(undefined, p)).toBe(1);
  });

  it("허물을 벗는 스킬은 벗을 겹이 있을 때만 보상을 받는다", () => {
    const active = { shed: { damagePct: 20, hastePct: 10 } };
    const p = profile(HUSK);
    const full = initialMutantLineState(p);
    expect(resolveMutantLineCast({ state: full, active, profile: p })).toMatchObject({ damagePct: 20, hastePct: 10 });
    expect(act(full, active, [HUSK]).state.husk).toMatchObject({ layers: 2, molts: 1 });
    const bare = { husk: { layers: 0, molts: 3, actions: 0 } };
    expect(resolveMutantLineCast({ state: bare, active, profile: p })).toMatchObject({ damagePct: 0, hastePct: 0 });
  });

  it("다시 자란 허물은 탈피 횟수를 줄이지 않는다", () => {
    let state: MutantLineState = { husk: { layers: 0, molts: 3, actions: 0 } };
    for (let i = 0; i < 5; i += 1) state = act(state, undefined, [HUSK, { huskRegenActions: 5 }]).state;
    expect(state.husk).toEqual({ layers: 1, molts: 3, actions: 0 });
  });

  it("탈피가 최대일 때만 관통·가속·회복과 물리 스킬 피해가 붙는다", () => {
    const p = profile(HUSK, { moltPhysicalSkillPct: 3 }, { fullMoltPhysicalSkillPct: 10 });
    const active = { damagePctPerMolt: 8, fullMolt: { piercePct: 12, hastePct: 15, actualDamageHealPct: 10 } };
    expect(resolveMutantLineCast({ state: { husk: { layers: 1, molts: 2, actions: 0 } }, active, profile: p }))
      .toEqual({ damagePct: 16, physicalSkillPct: 6, piercePct: 0, hastePct: 0, actualDamageHealPct: 0 });
    expect(resolveMutantLineCast({ state: { husk: { layers: 0, molts: 3, actions: 0 } }, active, profile: p }))
      .toEqual({ damagePct: 24, physicalSkillPct: 19, piercePct: 12, hastePct: 15, actualDamageHealPct: 10 });
  });
});

describe("공생체와 교감", () => {
  const SYM: MutantLineMechanic = { symbiont: true };
  it("핵심 패시브가 없으면 교감도 즉시 공격도 없다", () => {
    const r = act({}, { bondGain: 2, strikePct: 100 });
    expect(r.state.symbiont).toBeUndefined();
    expect(r.strikePct).toBe(0);
    expect(initialMutantLineState(profile(SYM)).symbiont).toEqual({ bond: 0, followUp: false });
  });

  it("교감은 3까지 쌓이고 공생체가 때릴 때 전부 쓴다", () => {
    const p = profile(SYM, { symbiontDamagePct: 25 }, { followUpPhysicalSkillPct: 10 });
    let state = act(initialMutantLineState(p), { bondGain: 2 }, [SYM]).state;
    state = act(state, { bondGain: 2 }, [SYM]).state;
    expect(state.symbiont?.bond).toBe(3);
    const strike = consumeSymbiontStrike(state, p);
    expect(strike.damageMultiplier).toBeCloseTo(1.6 * 1.25);
    expect(strike.state.symbiont).toEqual({ bond: 0, followUp: true });
    expect(resolveMutantLineCast({ state: strike.state, active: {}, profile: p }).physicalSkillPct).toBe(10);
    // 평타나 마법 스킬은 강화를 쓰지 않는다.
    expect(act(strike.state, undefined, [SYM]).state.symbiont?.followUp).toBe(true);
    expect(act(strike.state, {}, [SYM], { directPhysical: false }).state.symbiont?.followUp).toBe(true);
    expect(act(strike.state, {}, [SYM]).state.symbiont?.followUp).toBe(false);
  });

  it("융합 강타는 교감을 써서 피해를 올리고 명중하면 비운다", () => {
    const p = profile(SYM);
    const state = { symbiont: { bond: 3, followUp: false } };
    const active = { bondSpend: { damagePctPerBond: 12, fullPiercePct: 10 } };
    expect(resolveMutantLineCast({ state, active, profile: p })).toMatchObject({ damagePct: 36, piercePct: 10 });
    expect(act(state, active, [SYM]).state.symbiont?.bond).toBe(0);
    expect(act(state, active, [SYM], { landed: false }).state.symbiont?.bond).toBe(3);
  });

  it("간격은 행운이 오르면 짧아지고 30틱 밑으로 내려가지 않는다", () => {
    const p = profile(SYM);
    const at = (luk: number, prof = p) => symbiontIntervalTicks(luk, prof);
    expect(at(0)).toBeGreaterThan(at(100));
    expect(at(300, profile(SYM, { symbiontSpeedPct: 20 }))).toBeLessThan(at(300));
    expect(at(1_000_000)).toBe(30);
    expect(at(Number.NaN)).toBe(at(0));
  });
});
