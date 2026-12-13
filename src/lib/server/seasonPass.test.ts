import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SEASON_PASS_SAVE_KEY,
  parseSeasonPassSave,
  startSeasonPass,
  type SeasonPassSave,
} from "@/adventure/data/v2/seasonPass";
import {
  snapshotOf,
  type RepeatSave,
  type RepeatSignals,
} from "@/adventure/data/v2/v2RepeatQuests";

const mocks = vi.hoisted(() => ({
  credit: vi.fn(),
  balance: vi.fn(),
  grant: vi.fn(),
  transaction: vi.fn(),
  signalSaves: vi.fn(),
  extras: vi.fn(),
  signals: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: { transaction: mocks.transaction } }));
vi.mock("./adventureCoinAccount", () => ({
  creditAdventureCoins: mocks.credit,
  getAdventureCoinBalance: mocks.balance,
}));
vi.mock("./adventureRewardGrants", () => ({
  grantAdventureRewardsInTx: mocks.grant,
}));
vi.mock("./savesKv", () => ({
  lockSaveForUpdate: vi.fn(),
  readSave: vi.fn(),
  upsertSave: vi.fn(),
}));
vi.mock("./v2QuestSaves", () => ({ readRepeatSignalSaves: mocks.signalSaves }));
vi.mock("./v2QuestContext", () => ({
  REPEAT_QUESTS_KEY: "repeat-quests.v2",
  assembleQuestExtras: mocks.extras,
  buildRepeatSignals: mocks.signals,
}));

import { lockSaveForUpdate, readSave, upsertSave } from "./savesKv";
import {
  claimSeasonPassRewards,
  seasonPassNewbie,
  syncSeasonPass,
} from "./seasonPass";

const kst = (text: string) => Date.parse(`${text}+09:00`);
const NOW = kst("2027-01-05T12:00:00");

const ZERO: RepeatSignals = {
  battleCount: 0,
  fishCaught: 0,
  enhanceAttempts: 0,
  farmHarvests: 0,
  woodcuttingCuts: 0,
  miningSuccesses: 0,
  workshopCrafts: 0,
  arenaTimes: [],
};

function repeatSave(dailyKey: string, weeklyKey: string): RepeatSave {
  const baseline = snapshotOf(ZERO);
  return {
    daily: { key: dailyKey, baseline, claimed: [] },
    weekly: { key: weeklyKey, baseline, claimed: [] },
  };
}

const saves = new Map<string, unknown>();
const passSave = () => parseSeasonPassSave(saves.get(SEASON_PASS_SAVE_KEY));

beforeEach(() => {
  vi.clearAllMocks();
  saves.clear();
  saves.set("character.v2", { class: "warrior", specChoice: null });
  saves.set("proficiency.v2", { jobHistory: ["warrior"] });
  saves.set("repeat-quests.v2", repeatSave("2027-01-05", "2027-01-04"));
  mocks.transaction.mockImplementation(
    async (callback: (tx: object) => unknown) => callback({}),
  );
  vi.mocked(lockSaveForUpdate).mockImplementation(
    async (_tx, _userId, key, fallback) => (saves.get(key) ?? fallback) as never,
  );
  vi.mocked(readSave).mockImplementation(
    async (_tx, _userId, key, fallback) => (saves.get(key) ?? fallback) as never,
  );
  vi.mocked(upsertSave).mockImplementation(async (_tx, _userId, key, value) => {
    saves.set(key, value);
  });
  mocks.signalSaves.mockResolvedValue({ advLogRaw: {} });
  mocks.extras.mockResolvedValue({});
  mocks.signals.mockReturnValue(ZERO);
  mocks.credit.mockResolvedValue({ balance: 0, duplicate: false });
  mocks.balance.mockResolvedValue(0);
  mocks.grant.mockResolvedValue(undefined);
});

describe("신규 줄 대상", () => {
  it("6차 직업을 한 번도 열지 않았으면 대상이다", () => {
    expect(seasonPassNewbie({ class: "warrior" }, { jobHistory: ["warrior"] })).toBe(true);
    expect(seasonPassNewbie({}, {})).toBe(true);
    expect(
      seasonPassNewbie({ class: "warrior" }, { jobHistory: ["aeromancer"] }),
    ).toBe(true);
  });

  it("전직 이력이나 숙련도에 6차 이상 직업이 있으면 대상이 아니다", () => {
    expect(
      seasonPassNewbie({ class: "warrior" }, { jobHistory: ["stormbringer"] }),
    ).toBe(false);
    expect(
      seasonPassNewbie({ class: "warrior" }, { jobCumLevel: { darksaint: 120 } }),
    ).toBe(false);
  });
});

describe("패스 맞추기", () => {
  it("첫 시즌 전에는 아무것도 읽거나 쓰지 않는다", async () => {
    const save = await syncSeasonPass("u1", kst("2026-12-20T12:00:00"));

    expect(save).toEqual({ seasons: [] });
    expect(readSave).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("그 시즌에 처음 읽을 때 시즌을 시작하고 신규 여부를 정한다", async () => {
    const save = await syncSeasonPass("u1", NOW);

    expect(save.seasons).toHaveLength(1);
    expect(save.seasons[0]).toMatchObject({ seasonId: "s1", xp: 0, newbie: true });
    expect(passSave()).toEqual(save);
  });

  it("6차 직업을 연 계정은 신규 줄 없이 시작한다", async () => {
    saves.set("proficiency.v2", { jobHistory: ["warrior", "stormbringer"] });

    const save = await syncSeasonPass("u1", NOW);

    expect(save.seasons[0].newbie).toBe(false);
  });

  it("채운 퀘스트의 경험치를 넣고, 바뀐 것이 없으면 쓰지 않는다", async () => {
    mocks.signals.mockReturnValue({ ...ZERO, battleCount: 30, fishCaught: 3 });

    const first = await syncSeasonPass("u1", NOW);
    expect(first.seasons[0].xp).toBe(40);
    expect(upsertSave).toHaveBeenCalledTimes(1);

    const again = await syncSeasonPass("u1", NOW);
    expect(again.seasons[0].xp).toBe(40);
    expect(upsertSave).toHaveBeenCalledTimes(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it("퀘스트 화면이 넘겨준 저장과 신호를 쓰면 다시 읽지 않는다", async () => {
    const save = await syncSeasonPass("u1", NOW, {
      repeat: repeatSave("2027-01-05", "2027-01-04"),
      signals: { ...ZERO, battleCount: 30 },
    });

    expect(save.seasons[0].xp).toBe(20);
    expect(mocks.extras).not.toHaveBeenCalled();
    expect(mocks.signalSaves).not.toHaveBeenCalled();
  });

  it("주기를 아직 넘기지 않은 저장이면 지난 주기 것을 넣는다", async () => {
    // 어제 전투 30회를 채웠고 오늘은 패스 화면부터 열었다.
    saves.set("repeat-quests.v2", repeatSave("2027-01-04", "2027-01-04"));
    mocks.signals.mockReturnValue({ ...ZERO, battleCount: 30 });

    const save = await syncSeasonPass("u1", NOW);

    expect(save.seasons[0].xp).toBe(20);
    // 패스는 퀘스트 저장을 고치지 않는다.
    expect(saves.get("repeat-quests.v2")).toEqual(repeatSave("2027-01-04", "2027-01-04"));
  });
});

describe("단계 보상 받기", () => {
  function withXp(xp: number, patch: Partial<SeasonPassSave["seasons"][number]> = {}) {
    const started = startSeasonPass({ seasons: [] }, NOW, false);
    saves.set(SEASON_PASS_SAVE_KEY, {
      seasons: [{ ...started.seasons[0], xp, ...patch }],
    });
  }

  it("오른 단계의 주화와 아이템을 받는다", async () => {
    withXp(520);
    mocks.balance.mockResolvedValue(200);

    const result = await claimSeasonPassRewards("u1", NOW);

    expect(result).toMatchObject({ ok: true, coins: 200 });
    if (!result.ok) throw new Error("unreachable");
    // 1~5단계: 단계마다 20
    expect(result.granted.coins).toBe(100);
    expect(mocks.credit).toHaveBeenCalledTimes(1);
    expect(mocks.credit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "u1",
        coins: 100,
        eventKey: "pass:s1:basic:1-5",
        kind: "pass_level",
        sourceId: "s1",
      }),
    );
    expect(mocks.grant).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      result.granted.items,
      NOW,
    );
    expect(result.granted.items.length).toBeGreaterThan(0);
    expect(passSave().seasons[0].claimed.basic).toBe(5);
    expect(result.view.current).toMatchObject({ level: 5, claimable: 0 });
  });

  it("프리미엄과 신규 줄은 줄마다 따로 장부에 남긴다", async () => {
    withXp(200, { premium: true, newbie: true });

    const result = await claimSeasonPassRewards("u1", NOW);

    expect(result.ok).toBe(true);
    expect(mocks.credit.mock.calls.map((call) => call[1].eventKey)).toEqual([
      "pass:s1:basic:1-2",
      "pass:s1:premium:1-2",
    ]);
    // 신규 줄은 주화가 없어 장부에 남기지 않고 아이템만 준다.
    expect(passSave().seasons[0].claimed).toEqual({ basic: 2, premium: 2, newbie: 2 });
    expect(mocks.grant).toHaveBeenCalledTimes(1);
  });

  it("받을 것이 없으면 아무것도 바꾸지 않는다", async () => {
    withXp(520, { claimed: { basic: 5, premium: 0, newbie: 0 } });

    const result = await claimSeasonPassRewards("u1", NOW);

    expect(result).toMatchObject({ ok: false, error: "nothing_to_claim" });
    expect(mocks.credit).not.toHaveBeenCalled();
    expect(mocks.grant).not.toHaveBeenCalled();
  });

  it("받기 전에 방금 채운 퀘스트의 경험치부터 넣는다", async () => {
    withXp(80);
    mocks.signals.mockReturnValue({ ...ZERO, battleCount: 30 });

    const result = await claimSeasonPassRewards("u1", NOW);

    expect(result.ok).toBe(true);
    expect(passSave().seasons[0]).toMatchObject({ xp: 100, claimed: { basic: 1 } });
  });

  it("첫 시즌 전에는 받을 것이 없다", async () => {
    const result = await claimSeasonPassRewards("u1", kst("2026-12-20T12:00:00"));

    expect(result).toMatchObject({ ok: false, error: "nothing_to_claim" });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
