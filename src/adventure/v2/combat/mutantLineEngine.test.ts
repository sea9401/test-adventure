import { afterEach, describe, expect, it, vi } from "vitest";
import type { Monster } from "@/adventure/data/monsters";
import type { V2SkillId, V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { initialBattleState, type BattleState, type PlayerCombat } from "./engine";
import { initialBattleStatePvP, type PvPBattleState } from "./engine-pvp";
import { effectivePlayerSpd, resolveBattleAtb } from "./engine.atb";
import { resolveEnemyPhase } from "./engine.enemyPhase";
import { applyEnemyV2SkillCast } from "./engine.enemySkills";
import { applyPlayerV2SkillCast } from "./engine.playerSkills";
import { effectiveSideSpd, resolveBattlePvPAtb } from "./engine.pvp-atb";
import { castV2SkillOnAttackerTurnPvP } from "./engine.pvpSkillAction";
import { parseCombatPattern } from "./combatPattern";
import { mutantLineResources } from "./mutantLineCombat";
import { settleMutantLineActionPve, symbiontStrikePve } from "./mutantLinePve";
import { settleMutantLineActionPvP, symbiontStrikePvP } from "./mutantLinePvp";
import { pvpSideDamageTakenReductionPct } from "./pvpDamageReduction";

const PLAYER: PlayerCombat = {
  hp: 10_000, maxHp: 10_000, mp: 100_000, maxMp: 100_000, atk: 1_000, magicAtk: 1_000,
  def: 100, magicDef: 100, vitStat: 100, dexStat: 100, lukStat: 500, spiStat: 500,
  spd: 100, evasionPct: 0, accuracyPct: 100, attackCount: 1,
};
const ENEMY: Monster = {
  name: "훈련 표적", tags: [], hp: 1_000_000, atk: 500, def: 400, magicDef: 400, spd: 1, exp: 0,
};
const loadout = (...ids: V2SkillId[]): V2SkillsState => ({ learned: ids, equipped: ids });
const NONE = loadout();
const ALWAYS_PROC = 0; // 확률 판정 통과, 치명타 확률 0이므로 치명타는 나지 않는다.

const pve = (skills: V2SkillsState, enemy = ENEMY, player = PLAYER): BattleState =>
  initialBattleState(player, enemy, "수집가", skills);
const pvp = (p1: V2SkillsState, p2 = NONE, defender = PLAYER): PvPBattleState =>
  initialBattleStatePvP(PLAYER, defender, "P1", "P2", p1, p2);
const ended = (state: BattleState, skillId: V2SkillId | null = null, landed = false) =>
  settleMutantLineActionPve(state, PLAYER, "수집가", { skillId, landed, directPhysical: true });
const texts = (state: { log: { text: string }[] }) => state.log.map((entry) => entry.text).join("\n");
const ctx = (v2Skills: V2SkillsState) => ({
  potions: {}, pickAction: () => ({ kind: "attack" as const }), v2Skills, forceAtbSkills: true,
});
const pvpCtx = (p1: V2SkillsState, p2 = NONE) => ({
  potions: { p1: {}, p2: {} }, pickAction: () => ({ kind: "attack" as const }),
  v2Skills: { p1, p2 }, initiativeRoll: 0,
});

afterEach(() => vi.restoreAllMocks());

describe("홀씨와 만개 연결", () => {
  const sow = loadout("v2c_alraune_sporesow");

  it("스킬이 안 나간 행동도 만개까지 남은 행동을 줄이고, 방어는 한 번만 뺀다", () => {
    let state = ended(pve(sow), "v2c_alraune_sporesow", true).state;
    expect(state.stacks.mutantLine?.spores).toEqual({ count: 2, actionsLeft: 3 });
    state = ended(ended(state).state).state;
    const hp = state.enemyHp;
    state = ended(state).state;
    // 홀씨 2개: 1000 × 0.2 × 2 + 500 × 0.5 × 2 − 마법 방어 400 = 500
    expect(hp - state.enemyHp).toBe(500);
    expect(state.stacks.mutantLine?.spores).toBeUndefined();
    expect(texts(state)).toContain("만개! 홀씨 2개가 터져 500 피해를 입혔다.");
  });

  it("엔진 시전이 명중하면 홀씨가 붙는다", () => {
    vi.spyOn(Math, "random").mockReturnValue(ALWAYS_PROC);
    const state = pve(sow);
    const cast = applyPlayerV2SkillCast(state, PLAYER, { selfBuffs: {}, selfDebuffs: {}, enemyDebuffs: {} }, "수집가");
    expect(cast.castFired).toBe(true);
    expect(cast.state.stacks.mutantLine?.spores?.count).toBe(2);
    const arena = castV2SkillOnAttackerTurnPvP(pvp(sow), "p1").state;
    expect(arena.p1.stacks.mutantLine?.spores?.count).toBe(2);
    expect(arena.p2.stacks.mutantLine).toBeUndefined();
  });

  it("만개로 적이 쓰러지면 그 자리에서 이긴다", () => {
    vi.spyOn(Math, "random").mockReturnValue(ALWAYS_PROC);
    const skills = loadout("v2c_alraune_sporesow");
    const battle = resolveBattleAtb(PLAYER, { ...ENEMY, hp: 5_000, atk: 1 }, "수집가", ctx(skills));
    expect(battle.outcome).toBe("win");
    expect(texts(battle.finalState)).toContain("만개!");
    const last = pve(skills, { ...ENEMY, hp: 300 });
    const dying = { ...last, stacks: { ...last.stacks, mutantLine: { spores: { count: 6, actionsLeft: 1 } } } };
    expect(ended(dying).state.enemyHp).toBe(0);
  });

  it("아레나에서 만개는 보호막을 먼저 깎고 쓰러지면 전투를 끝낸다", () => {
    const base = pvp(sow);
    const armed: PvPBattleState = {
      ...base,
      p1: { ...base.p1, stacks: { ...base.p1.stacks, mutantLine: { spores: { count: 6, actionsLeft: 1 } } } },
      p2: { ...base.p2, stacks: { ...base.p2.stacks, playerShield: 100 } },
    };
    const none = { skillId: null, landed: false, directPhysical: false, statusBlocked: false };
    const hit = settleMutantLineActionPvP(armed, "p1", none).state;
    // 1000 × 0.2 × 6 + 500 × 0.5 × 6 − 마법 방어 100 = 2600
    expect(hit.p2.stacks.playerShield).toBe(0);
    expect(armed.p2.hp - hit.p2.hp).toBe(2_500);
    const lethal = settleMutantLineActionPvP({ ...armed, p2: { ...armed.p2, hp: 50 } }, "p1", none).state;
    expect(lethal).toMatchObject({ phase: "ended", outcome: "p1_win" });
  });

  it("상태이상이 막힌 아레나 시전은 홀씨를 심지 않는다", () => {
    const blocked = settleMutantLineActionPvP(pvp(sow), "p1", {
      skillId: "v2c_alraune_sporesow", landed: true, directPhysical: false, statusBlocked: true,
    });
    expect(blocked.state.p1.stacks.mutantLine?.spores).toBeUndefined();
  });
});

describe("허물과 탈피 연결", () => {
  const husk = loadout("v2c_insectkin_hardhusk");

  it("맞으면 한 겹 벗고 빨라진다", () => {
    const before = pve(husk);
    const after = resolveEnemyPhase(before, PLAYER, "수집가", true);
    expect(after.stacks.mutantLine?.husk).toMatchObject({ layers: 2, molts: 1 });
    expect(texts(after)).toContain("[탈피] 허물 2겹 남음 · 탈피 1/3");
    expect(effectivePlayerSpd(PLAYER, after)).toBeGreaterThan(effectivePlayerSpd(PLAYER, before));
  });

  it("적 스킬에 맞아도 벗겨지고, 허물이 온전할수록 덜 아프다", () => {
    vi.spyOn(Math, "random").mockReturnValue(ALWAYS_PROC);
    const taken = (skills: V2SkillsState) =>
      PLAYER.hp - resolveEnemyPhase(pve(skills, { ...ENEMY, atk: 5_000 }), PLAYER, "수집가", true).playerHp;
    expect(taken(husk) / taken(NONE)).toBeCloseTo(0.88, 2);
    const enemy: Monster = { ...ENEMY, v2MaxMp: 1_000, v2Skills: loadout("mob_crushing_blow") } as Monster;
    const cast = applyEnemyV2SkillCast(pve(husk, enemy), PLAYER);
    if (cast.castFired) expect(cast.state.stacks.mutantLine?.husk?.layers).toBe(2);
  });

  it("아레나에서도 받는 피해와 속도가 같이 바뀐다", () => {
    const state = pvp(NONE, husk);
    expect(pvpSideDamageTakenReductionPct(state.p2)).toBe(12);
    const molted = { ...state, p2: { ...state.p2, stacks: { ...state.p2.stacks, mutantLine: { husk: { layers: 0, molts: 3, actions: 0 } } } } };
    expect(pvpSideDamageTakenReductionPct(molted.p2)).toBe(0);
    expect(effectiveSideSpd(molted, "p2") / effectiveSideSpd(state, "p2")).toBeCloseTo(1.06, 5);
    vi.spyOn(Math, "random").mockReturnValue(ALWAYS_PROC);
    const hit = castV2SkillOnAttackerTurnPvP(pvp(loadout("v2c_insectkin_mandible"), husk), "p1").state;
    expect(hit.p2.stacks.mutantLine?.husk).toMatchObject({ layers: 2, molts: 1 });
  });
});

describe("공생체 연결", () => {
  const symbiont = loadout("v2c_symbiote_instinct");

  it("공생체 공격은 대상 방어력의 일부만 받고 교감을 모두 쓴다", () => {
    const base = pve(symbiont);
    const state = { ...base, stacks: { ...base.stacks, mutantLine: { symbiont: { bond: 3, followUp: false } } } };
    const struck = symbiontStrikePve(state, PLAYER, "수집가", 100);
    // (1000 × 0.3 + 500 × 0.5 − 400 × 0.25) × 1.6 = 720
    expect(state.enemyHp - struck.enemyHp).toBe(720);
    expect(struck.stacks.mutantLine?.symbiont?.bond).toBe(0);
  });

  it("내 행동 사이에 공격하며 턴 수를 늘리지 않는다", () => {
    const enemy = { ...ENEMY, hp: 10_000_000, atk: 1 };
    const limited = { ...ctx(symbiont), maxTurns: 10 };
    const battle = resolveBattleAtb(PLAYER, enemy, "수집가", limited);
    expect(battle.turns).toBe(10);
    const strikes = battle.finalState.log.filter((entry) => entry.text.startsWith("[공생체]"));
    expect(strikes.length).toBeGreaterThan(3);
    expect(strikes.every((entry) => entry.t != null)).toBe(true);
  });

  it("공생체가 마지막 일격을 넣어도 이긴 것으로 끝난다", () => {
    const slow = { ...PLAYER, spd: 1, atk: 10 };
    const battle = resolveBattleAtb(slow, { ...ENEMY, hp: 60, atk: 1 }, "수집가", ctx(symbiont));
    expect(battle.outcome).toBe("win");
    expect(battle.finalState.enemyHp).toBe(0);
  });

  it("피해 측정은 공생체와 만개 피해를 더한다", () => {
    vi.spyOn(Math, "random").mockReturnValue(ALWAYS_PROC);
    const battle = resolveBattleAtb(PLAYER, { ...ENEMY, atk: 1 }, "수집가", {
      ...ctx(loadout("v2c_symbiote_instinct", "v2c_alraune_sporesow")),
      tickCap: 1_000, damageMeter: { continueAfterDefeat: true, refillHp: 1_000_000 },
    });
    expect(battle.damageDealtTotal).toBe(1_000_000 - battle.finalState.enemyHp);
  });

  it("맥박 나누기는 같은 시간에 더 많이 행동하게 한다", () => {
    const run = (skills: V2SkillsState) =>
      resolveBattleAtb(PLAYER, { ...ENEMY, atk: 1 }, "수집가", { ...ctx(skills), tickCap: 3_000 }).turns;
    expect(run(loadout("v2c_symbiote_instinct", "v2c_twinborn_sharedpulse"))).toBeGreaterThan(run(symbiont));
  });

  it("아레나에서 불굴은 한 번만 버티고 다음 공생체 공격에 쓰러진다", () => {
    const base = pvp(symbiont, NONE, { ...PLAYER, enduranceActive: true });
    const low = { ...base, p2: { ...base.p2, hp: 5 } };
    const first = symbiontStrikePvP(low, "p1", 100);
    expect(first.p2.hp).toBe(1);
    expect(first.phase).not.toBe("ended");
    expect(symbiontStrikePvP(first, "p1", 100)).toMatchObject({ phase: "ended", outcome: "p1_win" });
    expect(symbiontStrikePvP({ ...first, phase: "ended" }, "p1", 100).p2.hp).toBe(1);
  });

  it("상대의 파멸 충전은 공생체에게 잃은 HP도 모은다", () => {
    const base = pvp(symbiont);
    const ruinCharge = { startHp: base.p2.hp, actualHpLost: 0, deathBypassTriggered: false, intentAtStart: 3 };
    const charging = {
      ...base, p2: { ...base.p2, stacks: { ...base.p2.stacks, tier7: { ...base.p2.stacks.tier7, ruinCharge } } },
    };
    const struck = symbiontStrikePvP(charging, "p1", 100);
    const lost = charging.p2.hp - struck.p2.hp;
    expect(lost).toBeGreaterThan(0);
    expect(struck.p2.stacks.tier7?.ruinCharge).toEqual({ ...ruinCharge, actualHpLost: lost });
  });

  it("아레나 전투에서도 행동과 별개로 공격한다", () => {
    const battle = resolveBattlePvPAtb(PLAYER, { ...PLAYER, hp: 100_000, maxHp: 100_000 }, "P1", "P2", pvpCtx(symbiont));
    expect(battle.finalState.log.some((entry) => entry.side === "p1" && entry.text.startsWith("[공생체]"))).toBe(true);
    expect(battle.finalState.log.some((entry) => entry.side === "p2" && entry.text.startsWith("[공생체]"))).toBe(false);
  });
});

describe("전투 패턴 조건", () => {
  it.each(["spores", "husk", "molt", "bond"] as const)("%s 조건을 저장했다가 그대로 읽는다", (resource) => {
    const blocks = [{
      condition: { kind: "self_resource", resource, op: "atLeast", value: 2 },
      action: { kind: "skill", skillId: "v2c_imago_emergence" },
    }];
    expect(parseCombatPattern({ blocks }).blocks).toEqual(blocks);
  });

  it("심은 홀씨와 벗은 허물이 다음 행동의 패턴 조건에 보인다", () => {
    const resources = mutantLineResources({
      spores: { count: 5, actionsLeft: 2 }, husk: { layers: 1, molts: 2, actions: 0 },
      symbiont: { bond: 3, followUp: false },
    });
    expect(resources).toMatchObject({ spores: 5, husk: 1, molt: 2, bond: 3 });
  });
});

describe("장착하지 않은 전투", () => {
  it("상태를 만들지 않고 로그에도 흔적이 없다", () => {
    expect(pve(NONE).stacks).not.toHaveProperty("mutantLine");
    expect(pvp(NONE).p1.stacks).not.toHaveProperty("mutantLine");
    // 액티브만 장착하면 핵심 패시브가 필요한 자원은 생기지 않는다.
    expect(pve(loadout("v2c_insectkin_shedhusk", "v2c_symbiote_awaken")).stacks.mutantLine).toEqual({});
    vi.spyOn(Math, "random").mockReturnValue(ALWAYS_PROC);
    const battle = resolveBattleAtb(PLAYER, { ...ENEMY, hp: 10_000, atk: 1 }, "수집가",
      ctx(loadout("v2c_insectkin_shedhusk", "v2c_symbiote_awaken")));
    expect(battle.outcome).toBe("win");
    expect(texts(battle.finalState)).not.toMatch(/\[탈피\]|\[공생체\]|\[교감\]/);
  });
});
