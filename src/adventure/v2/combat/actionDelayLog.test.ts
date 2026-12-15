// 건의 #968 — 행동 지연이 전투 기록에 나오지 않아, 보스가 전투 내내 움직이지 않는 이유를 알 수 없던 문제.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/adventure/data/v2/coreLoopConfig")>();
  return { ...actual, V2_CORE_LOOP_V2: true, V2_ATB_SKILLS: true };
});

import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import { ATB_TIMELINE_TICK_CAP } from "./combatTimeline";
import { resolveBattle, type PlayerCombat } from "./engine";
import { resolveBattlePvP } from "./engine-pvp";
import type { BattleLogEntry } from "./engineState";

afterEach(() => vi.restoreAllMocks());

const DELAY_SKILL = "v2c_celestialdragon_combo"; // 천룡난무 — 적 다음 행동 40% 지연
const delaySkills: V2SkillsState = {
  learned: [DELAY_SKILL],
  equipped: [DELAY_SKILL],
  pattern: { blocks: [{ condition: { kind: "always" }, action: { kind: "skill", skillId: DELAY_SKILL } }] },
};
const caster = (spd: number, mp = 1_000_000): PlayerCombat => ({
  hp: 20_000, maxHp: 20_000, atk: 100, strStat: 50, def: 300, spd,
  evasionPct: 0, attackCount: 1, accuracyPct: 100, maxMp: 1_000_000, mp,
});
const boss = { name: "흉포한 산군", tags: [], hp: 900_000_000, atk: 1, def: 0, spd: 6, exp: 0, drops: [] };

type TextEntry = Exclude<BattleLogEntry, { kind: "hp_bar" }>;
const texts = (log: readonly BattleLogEntry[]) =>
  log.filter((entry): entry is TextEntry => entry.kind !== "hp_bar");
const delayRows = (log: readonly BattleLogEntry[]) =>
  texts(log).filter((entry) => entry.text.startsWith("[행동 지연]"));

function hunt(player: PlayerCombat) {
  vi.spyOn(Math, "random").mockReturnValue(0.1);
  return resolveBattle(player, boss as never, "나", {
    pickAction: () => ({ kind: "attack" }), potions: {}, v2Skills: delaySkills,
  } as never).finalState.log;
}

/** "…다음 행동 1,234틱(59틱 밀림)" 의 1,234. */
const announcedTick = (text: string) =>
  Number(text.match(/다음 행동 ([\d,]+)틱\(\d+틱 밀림\)$/)![1].replaceAll(",", ""));

describe("사냥·토벌 행동 지연 기록", () => {
  it("지연을 건 행동 안에 얼마나 밀렸고 언제 움직이는지 적는다", () => {
    // MP는 한 번 쓸 만큼만: 지연이 한 번이면 적은 정확히 적힌 틱에 움직인다.
    const log = hunt(caster(60, 250));
    const rows = delayRows(log);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.turn).toBe("player");
    expect(rows[0]!.text).toMatch(/^\[행동 지연\] 흉포한 산군의 다음 행동 [\d,]+틱\(\d+틱 밀림\)$/);

    const last = rows.at(-1)!;
    const next = texts(log).find((entry) => entry.turn === "enemy" && (entry.t ?? 0) > last.t!)!;
    expect(Math.round(next.t!)).toBe(announcedTick(last.text));
  });

  it("지연이 쌓여 전투가 끝날 때까지 못 움직이면 끝나는 시점 뒤의 틱이 남는다", () => {
    const log = hunt(caster(1_900));
    expect(texts(log).some((entry) => entry.kind === "enemy_attack")).toBe(false);
    expect(announcedTick(delayRows(log).at(-1)!.text)).toBeGreaterThan(ATB_TIMELINE_TICK_CAP);
  });
});

describe("아레나 행동 지연 기록", () => {
  it("실제로 밀린 만큼만 적고, 한도에 닿아 밀리지 않은 시전에는 적지 않는다", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    const slow: PlayerCombat = {
      hp: 50_000_000, maxHp: 50_000_000, atk: 1, strStat: 1, def: 0, spd: 86,
      evasionPct: 0, attackCount: 1, accuracyPct: 100,
    };
    const log = resolveBattlePvP(caster(1_900), slow, "빠른 쪽", "느린 쪽", {
      pickAction: () => ({ kind: "attack" }), potions: { p1: {}, p2: {} }, v2Skills: { p1: delaySkills },
    } as never).finalState.log;
    const rows = delayRows(log);
    const casts = texts(log).filter((entry) => entry.skillCast?.skillId === DELAY_SKILL);

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(casts.length);
    expect(rows.every((entry) => entry.side === "p1" && entry.text.includes("느린 쪽의 다음 행동"))).toBe(true);
    expect(rows.some((entry) => /\(0틱 밀림\)/.test(entry.text))).toBe(false);
  });
});
