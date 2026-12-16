import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 태초의 성소 연습 — 입장 횟수를 쓰지 않고 문장·심층 증표·완주 기록도 남기지 않는다.

const f = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  battle: vi.fn(),
  prepare: vi.fn(),
  limited: vi.fn(),
  grantTitle: vi.fn(async () => true),
}));
vi.mock("@/db", () => ({ db: { transaction: async (fn: (tx: object) => Promise<unknown>) => fn({}) } }));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: async () => "user" }));
vi.mock("@/lib/server/userRateLimit", () => ({ enforceUserAndIpRateLimit: f.limited }));
vi.mock("@/adventure/data/v2/coreLoopConfig", async (original) => ({ ...await original<object>(), V2_UNEXPLORED: true }));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: async (_tx: unknown, _user: string, key: string, fallback: unknown) => f.store.get(key) ?? fallback,
  lockSaveForUpdate: async (_tx: unknown, _user: string, key: string, fallback: unknown) => f.store.get(key) ?? fallback,
  upsertSave: async (_tx: unknown, _user: string, key: string, value: unknown) => { f.store.set(key, value); },
}));
vi.mock("@/lib/server/v2BattlePrep", () => ({ prepareV2BattleActor: f.prepare }));
vi.mock("@/adventure/v2/combat/engine", () => ({ resolveBattle: f.battle }));
vi.mock("@/adventure/data/v2/replayPayload", () => ({ toReplayPayload: () => ({ log: [] }) }));
vi.mock("@/lib/server/grantTitle", () => ({ grantTitleIfMissingInTx: f.grantTitle }));

import { SANCTUARY_SAVE_KEY, parseSanctuaryState, sanctuaryChoices, sanctuaryEnemy, sanctuaryNode } from "@/adventure/data/v2/sanctuaryDungeon";
import { DEEP_SHOP_SAVE_KEY } from "@/adventure/v2/deepShop";
import { POST } from "./route";

const CHARACTER = { level: 100, gold: 42 };
const WIN = { outcome: "win", turns: 3, finalState: { playerHp: 800, playerMp: 250, v2SkillCooldowns: {} } };
const LOSE = { outcome: "lose", turns: 3, finalState: { playerHp: 0, playerMp: 0, v2SkillCooldowns: {} } };
const post = (body: unknown) =>
  POST(new Request("http://test/api/v2/sanctuary-dungeon", { method: "POST", body: JSON.stringify(body) }));
const current = () => parseSanctuaryState(f.store.get(SANCTUARY_SAVE_KEY));
const action = (name: string, extra = {}) => post({ action: name, expectedRevision: current().revision, ...extra });
const practice = (name: string, extra = {}) => action(name, { mode: "practice", ...extra });
const seed = (extra: Record<string, unknown>) =>
  f.store.set(SANCTUARY_SAVE_KEY, { ...parseSanctuaryState({}), ...extra });
/** 연습이 건드리면 안 되는 것: 캐릭터(문장·골드), 심층 증표, 칭호. */
const expectNothingGranted = () => {
  expect(f.store.get("character.v2")).toEqual(CHARACTER);
  expect(f.store.has(DEEP_SHOP_SAVE_KEY)).toBe(false);
  expect(f.grantTitle).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  f.store.clear();
  f.store.set("character.v2", { ...CHARACTER });
  f.limited.mockReturnValue(null);
  f.prepare.mockResolvedValue({
    player: { player: { hp: 1000, maxHp: 1000, mp: 300, maxMp: 300, atk: 100, magicAtk: 100, spd: 30 } },
    skills: { equipped: [], learned: [] },
  });
  f.battle.mockReset();
  f.battle.mockReturnValue(WIN);
  vi.spyOn(Math, "random").mockReturnValue(0);
});
afterEach(() => vi.restoreAllMocks());

describe("태초의 성소 연습", () => {
  it("오늘 입장을 다 써도 시작할 수 있고 입장 횟수를 쓰지 않는다", async () => {
    seed({ attemptsUsed: 3 });

    expect((await action("start")).status).toBe(409);
    const response = await practice("start", { difficulty: "hard" });

    expect(response.status).toBe(200);
    expect((await response.json()).attemptsLeft).toBe(0);
    expect(current()).toMatchObject({ attemptsUsed: 3, difficulty: "hard" });
    expect(current().active?.mode).toBe("practice");
  });

  it("한 번씩 싸워 완주해도 문장·증표·완주 기록이 남지 않는다", async () => {
    seed({ clears: 4, deepBest: 2, deepBestAt: 777 });
    await practice("start", { difficulty: "hard", deepStage: 3 });

    let last: Record<string, unknown> = {};
    for (let step = 0; step < 40 && current().active; step += 1) {
      const active = current().active!;
      if (sanctuaryNode(active).kind === "battle") {
        last = await (await action("fight")).json();
        expect(last.droppedEmblems).toEqual([]);
        expect(current().pendingEmblems).toEqual([]);
      } else {
        expect((await action("choose", { choiceId: sanctuaryChoices(active)[0].id })).status).toBe(200);
      }
    }

    expect(last).toMatchObject({ practice: true, finalClear: true, gainedEmblems: [], deepTokensGained: 0 });
    expect(current()).toMatchObject({ active: null, attemptsUsed: 0, clears: 4, deepBest: 2, deepBestAt: 777 });
    expectNothingGranted();
  });

  it("실전과 같은 적과 싸운다", async () => {
    seed({ clears: 1, deepBest: 4 });
    await practice("start", { difficulty: "hard", deepStage: 5 });
    const active = current().active!;
    expect(active.mode).toBe("practice");

    await action("fight");

    expect(f.battle.mock.calls[0][1]).toEqual(sanctuaryEnemy({ ...active, mode: "normal" }, "hard"));
  });

  it("고를 수 있는 심층 단계는 실전과 같다", async () => {
    seed({ clears: 1, deepBest: 2 });

    expect((await practice("start", { difficulty: "hard", deepStage: 4 })).status).toBe(409);
    expect((await practice("start", { difficulty: "normal", deepStage: 1 })).status).toBe(400);
    expect((await practice("start", { difficulty: "hard", deepStage: 3 })).status).toBe(200);
    expect(current().active).toMatchObject({ mode: "practice", deepStage: 3 });
  });

  it("패배하거나 도중에 끝내도 실전 기록과 입장 횟수는 그대로다", async () => {
    seed({ attemptsUsed: 1, clears: 2 });
    await practice("start");
    f.battle.mockReturnValueOnce(LOSE);
    expect(await (await action("fight")).json()).toMatchObject({ practice: true, failed: true });
    expect(current()).toMatchObject({ active: null, attemptsUsed: 1, clears: 2 });

    await practice("start");
    await action("fight");
    const ended = await (await action("withdraw")).json();
    expect(ended).toMatchObject({ practice: true, withdrawn: true, gainedEmblems: [] });
    expect(current()).toMatchObject({ active: null, attemptsUsed: 1, clears: 2 });
    expectNothingGranted();
  });

  it("자동 진행은 연습 한 번만 하고 실전 입장은 남겨 둔다", async () => {
    seed({ clears: 1 });

    const json = await (await practice("auto", { difficulty: "hard", deepStage: 1, maxRuns: 3 })).json();

    expect(json.auto.runs).toEqual([
      { practice: true, deepStage: 1, deepTokens: 0, difficulty: "hard", cleared: true, endedAt: "태초의 문지기", gainedEmblems: [], lostEmblems: 0 },
    ]);
    expect(json.attemptsLeft).toBe(3);
    expect(f.battle).toHaveBeenCalledTimes(7);
    expect(current()).toMatchObject({ active: null, attemptsUsed: 0, clears: 1, deepBest: 0 });
    expectNothingGranted();
  });

  it("오늘 입장을 다 써도 연습 자동 진행을 할 수 있고, 진 곳을 알려 준다", async () => {
    seed({ attemptsUsed: 3 });
    for (let i = 0; i < 4; i++) f.battle.mockReturnValueOnce(WIN);
    f.battle.mockReturnValueOnce(LOSE);

    const json = await (await practice("auto")).json();

    expect(json.auto.runs).toEqual([
      { practice: true, difficulty: "normal", cleared: false, endedAt: "문장의 파수꾼", gainedEmblems: [], lostEmblems: 0 },
    ]);
    expect(current().attemptsUsed).toBe(3);
  });

  it("진행 중인 연습에서 일괄 진행을 눌러도 실전 입장으로 넘어가지 않는다", async () => {
    await practice("start", { difficulty: "hard" });

    const json = await (await action("auto", { difficulty: "hard" })).json();

    expect(json.auto.runs).toHaveLength(1);
    expect(json.auto.runs[0].practice).toBe(true);
    expect(current()).toMatchObject({ active: null, attemptsUsed: 0, clears: 0 });
    expectNothingGranted();
  });

  it("진행 중인 실전 탐험을 연습으로 대신 진행하지 않는다", async () => {
    await action("start");
    const before = current();

    for (const name of ["start", "auto"]) {
      const response = await practice(name);
      expect(response.status).toBe(409);
      expect((await response.json()).error).toBe("already_active");
    }

    expect(current()).toEqual(before);
    expect(f.battle).not.toHaveBeenCalled();
  });

  it("모르는 진행 방식은 거절하고 입장 횟수를 쓰지 않는다", async () => {
    for (const name of ["start", "auto"]) {
      const response = await action(name, { mode: "free" });
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe("invalid_mode");
    }
    expect(current().attemptsUsed).toBe(0);
  });

  it("횟수 제한이 없는 만큼 연습 요청에는 별도 호출 한도를 둔다", async () => {
    f.limited.mockImplementation((_req: Request, options: { action: string }) =>
      options.action === "v2:sanctuary-dungeon:practice" ? Response.json({ ok: false, error: "rate_limited" }, { status: 429 }) : null);

    expect((await practice("auto")).status).toBe(429);
    expect((await practice("start")).status).toBe(429);
    expect(f.battle).not.toHaveBeenCalled();
    expect((await action("start")).status).toBe(200);
  });
});
