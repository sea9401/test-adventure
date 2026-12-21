import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { store, grantedTitles } = vi.hoisted(() => ({ store: new Map<string, unknown>(), grantedTitles: [] as string[] }));

vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: vi.fn(async () => "u-life-requests") }));
vi.mock("@/db", () => ({ db: { transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback({})) } }));
vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: vi.fn(async (_tx, _uid, key: string, fallback: unknown) => store.has(key) ? store.get(key) : fallback),
  readSave: vi.fn(async (_dbOrTx, _uid, key: string, fallback: unknown) => store.has(key) ? store.get(key) : fallback),
  upsertSave: vi.fn(async (_tx, _uid, key: string, value: unknown) => { store.set(key, value); }),
}));
vi.mock("@/lib/server/grantTitle", () => ({
  grantTitleIfMissingInTx: vi.fn(async (_tx, _uid, titleId: string) => {
    grantedTitles.push(titleId);
    return true;
  }),
}));

import { GET, POST } from "@/app/api/v2/life-requests/route";
import { LIFE_REQUESTS_SAVE_KEY, emptyLifeRequestsState } from "@/adventure/v2/lifeRequests";
import { WOODCUTTING_LOG_KEY } from "@/adventure/v2/woodcuttingSession";
import { MINING_LOG_KEY } from "@/adventure/v2/miningSession";
import { FARM_SAVE_KEY, emptyFarmState } from "@/adventure/v2/farm";
import { LIFE_MAJOR_SAVE_KEY, lifeMajorT100 } from "@/adventure/v2/lifeMajor";
import { LIFE_LEVEL_CURVE_VERSION } from "@/adventure/v2/lifeLevelProgression";
import { LIFE_WORKSHOP_SAVE_KEY } from "@/adventure/v2/lifeWorkshop";
import { resetUserRateLimitForTests } from "@/lib/server/userRateLimit";

function post(body: unknown) {
  return POST(new Request("http://test.local/api/v2/life-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-06T03:00:00+09:00"));
});

afterEach(() => {
  store.clear();
  grantedTitles.length = 0;
  resetUserRateLimitForTests();
  vi.useRealTimers();
});

describe("life requests route", () => {
  it("returns graded daily choices, a weekly chain, and existing-content links", async () => {
    const response = await GET(new Request("http://test.local/api/v2/life-requests"));
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.daily).toHaveLength(12);
    expect(json.weekly).toHaveLength(2);
    expect(json.chain).toHaveLength(15);
    expect(json.chain.every((entry: { chainClosed: boolean }) => entry.chainClosed === false)).toBe(true);
    expect(json.special).toHaveLength(5);
    expect(json.gradeProgress.currentGrade).toBe("normal");
    expect(json.requesterProgress).toHaveLength(5);
    expect(json.reroll).toMatchObject({ used: false, rerolledLane: null });
    expect(json.daily.every((entry: { itemKind: string }) => entry.itemKind === "material" || entry.itemKind === "crafted")).toBe(true);
    expect(json.linkedSources.map((entry: { id: string }) => entry.id)).toEqual(["farm", "cooking", "fishing"]);
  });

  it("consumes materials, grants gold and activity xp, then blocks duplicate delivery", async () => {
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const request = board.daily.find((entry: { activity: string; grade: string }) => entry.activity === "woodcutting" && entry.grade === "normal");
    store.set("character.v2", { gold: 100, materials: { [request.itemId]: request.quantity + 2 } });

    const response = await post({ requestId: request.id, scope: "daily" });
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.result.rewardGold).toBe(request.rewardGold);
    expect(store.get("character.v2")).toMatchObject({ gold: 100 + request.rewardGold, materials: { [request.itemId]: 2 } });
    const log = store.get(request.activity === "woodcutting" ? WOODCUTTING_LOG_KEY : MINING_LOG_KEY) as { xp?: number };
    expect(log.xp).toBe(request.rewardXp);
    expect(store.get(LIFE_REQUESTS_SAVE_KEY)).toMatchObject({ stats: { totalDeliveries: 1, dailyDeliveries: 1 } });
    expect(store.get(LIFE_REQUESTS_SAVE_KEY)).toMatchObject({
      requesterTrust: { [request.requesterId]: 1 },
      records: { byGrade: { normal: 1 }, goldEarned: request.rewardGold },
      history: [{ requestId: request.id }],
    });

    const duplicate = await post({ requestId: request.id, scope: "daily" });
    expect(duplicate.status).toBe(400);
    expect(await duplicate.json()).toMatchObject({ error: "already_completed" });
  });

  it("does not consume or complete an understocked request", async () => {
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const request = board.daily.find((entry: { itemKind: string; grade: string }) => entry.itemKind === "material" && entry.grade === "normal");
    store.set("character.v2", { materials: { [request.itemId]: request.quantity - 1 } });
    const response = await post({ requestId: request.id, scope: "daily" });
    expect(response.status).toBe(409);
    expect(store.has(LIFE_REQUESTS_SAVE_KEY)).toBe(false);
  });

  it("blocks locked grades and enforces chained request order", async () => {
    const initial = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const skilled = initial.daily.find((entry: { grade: string }) => entry.grade === "skilled");
    const lockedGrade = await post({ requestId: skilled.id, scope: "daily" });
    expect(lockedGrade.status).toBe(400);
    expect(await lockedGrade.json()).toMatchObject({ error: "grade_locked" });

    const state = emptyLifeRequestsState("2026-08-06", "2026-08-03");
    store.set(LIFE_REQUESTS_SAVE_KEY, { ...state, stats: { ...state.stats, totalDeliveries: 10 } });
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const second = board.chain[1];
    const lockedChain = await post({ requestId: second.id, scope: "chain" });
    expect(lockedChain.status).toBe(400);
    expect(await lockedChain.json()).toMatchObject({ error: "chain_locked" });

    const first = board.chain[0];
    store.set("character.v2", { materials: { [first.itemId]: first.quantity } });
    const completed = await post({ requestId: first.id, scope: "chain" });
    expect(completed.status).toBe(200);
    expect(store.get(LIFE_REQUESTS_SAVE_KEY)).toMatchObject({ chain: { completedIds: [first.id] }, stats: { chainDeliveries: 1 } });
  });

  it("closes the other chain bundles after the first stage of one bundle is delivered", async () => {
    const state = emptyLifeRequestsState("2026-08-06", "2026-08-03");
    store.set(LIFE_REQUESTS_SAVE_KEY, { ...state, stats: { ...state.stats, totalDeliveries: 10 } });
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    type ChainEntry = { id: string; itemId: string; itemKind: string; quantity: number; requesterId: string; chainStage: number; chainBundleId: string; chainClosed: boolean };
    const chain = board.chain as ChainEntry[];
    const chosen = chain.find((entry) => entry.requesterId === "innkeeper" && entry.chainStage === 1)!;
    const other = chain.find((entry) => entry.requesterId === "carpenter" && entry.chainStage === 1)!;
    expect(chosen.itemKind).toBe("material");
    store.set("character.v2", { materials: { [chosen.itemId]: chosen.quantity, [other.itemId]: other.quantity } });

    const delivered = await post({ requestId: chosen.id, scope: "chain" });
    expect(delivered.status).toBe(200);
    const after = await delivered.json();
    for (const entry of after.chain as ChainEntry[]) {
      expect(entry.chainClosed).toBe(entry.chainBundleId !== chosen.chainBundleId);
    }
    expect(store.get(LIFE_REQUESTS_SAVE_KEY)).toMatchObject({ requesterTrust: { innkeeper: 2, carpenter: 0 } });

    const blocked = await post({ requestId: other.id, scope: "chain" });
    expect(blocked.status).toBe(400);
    expect(await blocked.json()).toMatchObject({ error: "chain_closed" });
  });

  it("allows five daily rerolls and rejects the sixth", async () => {
    const before = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const previous = before.reroll.lanes.find((entry: { lane: string }) => entry.lane === "woodcutting").title;
    const response = await post({ action: "reroll", lane: "woodcutting" });
    const after = await response.json();
    expect(response.status).toBe(200);
    expect(after.reroll).toMatchObject({ used: false, count: 1, remaining: 4, rerolledLane: "woodcutting" });
    expect(after.reroll.lanes.find((entry: { lane: string }) => entry.lane === "woodcutting").title).not.toBe(previous);

    for (let i = 0; i < 4; i++) expect((await post({action:"reroll", lane:"mining"})).status).toBe(200);
    const duplicate = await post({ action: "reroll", lane: "mining" });
    expect(duplicate.status).toBe(400);
    expect(await duplicate.json()).toMatchObject({ error: "reroll_used" });
  });

  it("does not reroll a lane that already has a completed delivery", async () => {
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const request = board.daily.find((entry: { lane: string; grade: string }) => entry.lane === "woodcutting" && entry.grade === "normal");
    store.set("character.v2", { materials: { [request.itemId]: request.quantity } });
    expect((await post({ requestId: request.id, scope: "daily" })).status).toBe(200);
    const response = await post({ action: "reroll", lane: "woodcutting" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "reroll_completed" });
  });

  it("offers a second reroll candidate at requester trust 5", async () => {
    const state = emptyLifeRequestsState("2026-08-06", "2026-08-03");
    store.set(LIFE_REQUESTS_SAVE_KEY, { ...state, requesterTrust: { ...state.requesterTrust, carpenter: 5 } });
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const woodcutting = board.reroll.lanes.find((entry: { lane: string }) => entry.lane === "woodcutting");
    expect(woodcutting.candidates).toHaveLength(2);
    const response = await post({ action: "reroll", lane: "woodcutting", offset: 2 });
    expect(response.status).toBe(200);
    expect((await response.json()).reroll).toMatchObject({ rerolledLane: "woodcutting", rerolledOffset: 2 });
  });

  it("unlocks requester weekly work at trust 15 and shares the normal weekly limit", async () => {
    const state = emptyLifeRequestsState("2026-08-06", "2026-08-03");
    store.set(LIFE_REQUESTS_SAVE_KEY, { ...state, stats: { ...state.stats, totalDeliveries: 15 }, requesterTrust: { ...state.requesterTrust, carpenter: 15 } });
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const special = board.special.find((entry: { requesterId: string }) => entry.requesterId === "carpenter");
    expect(special.requesterUnlocked).toBe(true);
    store.set("character.v2", { materials: { [special.itemId]: special.quantity } });
    expect((await post({ requestId: special.id, scope: "weekly" })).status).toBe(200);
    const regular = board.weekly[0];
    const blocked = await post({ requestId: regular.id, scope: "weekly" });
    expect(blocked.status).toBe(400);
    expect(await blocked.json()).toMatchObject({ error: "period_limit" });
  });

  it("grants the requester title once when trust first reaches 35", async () => {
    const state = emptyLifeRequestsState("2026-08-06", "2026-08-03");
    store.set(LIFE_REQUESTS_SAVE_KEY, { ...state, requesterTrust: { ...state.requesterTrust, carpenter: 34 } });
    const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
    const request = board.daily.find((entry: { requesterId: string; grade: string }) => entry.requesterId === "carpenter" && entry.grade === "normal");
    store.set("character.v2", { materials: { [request.itemId]: request.quantity } });
    const response = await post({ requestId: request.id, scope: "daily" });
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(grantedTitles).toEqual(["life_request_jimmy_regular"]);
    expect(json.result.grantedTitleNames).toEqual(["지미의 믿을 만한 손"]);
  });

  // 건의 #988 — Lv.100 전공 생활의 의뢰 경험치는 다른 생활 활동처럼 명장 경험치로 쌓인다.
  describe("명장 경험치", () => {
    type BoardRequest = { id: string; activity: string; grade: string; itemKind: string; itemId: string; quantity: number; rewardXp: number };

    async function woodcuttingRequest(): Promise<BoardRequest> {
      const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
      const request = board.daily.find((entry: BoardRequest) => entry.activity === "woodcutting" && entry.itemKind === "material" && entry.grade === "normal");
      store.set("character.v2", { materials: { [request.itemId]: request.quantity } });
      return request;
    }

    it("Lv.100 전공 생활의 의뢰 경험치를 명장 경험치로 쌓는다", async () => {
      const t100 = lifeMajorT100("woodcutting");
      const request = await woodcuttingRequest();
      store.set(WOODCUTTING_LOG_KEY, { levelCurveVersion: LIFE_LEVEL_CURVE_VERSION, xp: t100 });
      store.set(LIFE_MAJOR_SAVE_KEY, { version: 1, major: "woodcutting", minor: null, masteryXp: { woodcutting: 100 } });

      const response = await post({ requestId: request.id, scope: "daily" });

      expect(response.status).toBe(200);
      expect(store.get(LIFE_MAJOR_SAVE_KEY)).toMatchObject({ masteryXp: { woodcutting: 100 + request.rewardXp } });
      expect((store.get(WOODCUTTING_LOG_KEY) as { xp: number }).xp).toBe(t100);
    });

    it("상한에 걸쳐 넘친 만큼만 명장 경험치로 쌓는다", async () => {
      const t100 = lifeMajorT100("woodcutting");
      const request = await woodcuttingRequest();
      store.set(WOODCUTTING_LOG_KEY, { levelCurveVersion: LIFE_LEVEL_CURVE_VERSION, xp: t100 - 5 });
      // 부전공도 적립률은 같다. 전공은 Lv.100에서만 고를 수 있지만 저장 값으로 직접 둔다.
      store.set(LIFE_MAJOR_SAVE_KEY, { version: 1, major: "mining", minor: "woodcutting" });

      const response = await post({ requestId: request.id, scope: "daily" });

      expect(response.status).toBe(200);
      expect(store.get(LIFE_MAJOR_SAVE_KEY)).toMatchObject({ masteryXp: { woodcutting: request.rewardXp - 5 } });
      expect((store.get(WOODCUTTING_LOG_KEY) as { xp: number }).xp).toBe(t100);
    });

    it("전공이 아닌 생활의 의뢰 경험치는 명장 경험치로 쌓지 않는다", async () => {
      const t100 = lifeMajorT100("woodcutting");
      const request = await woodcuttingRequest();
      store.set(WOODCUTTING_LOG_KEY, { levelCurveVersion: LIFE_LEVEL_CURVE_VERSION, xp: t100 });
      const lifeMajor = { version: 1, major: "mining", minor: null, masteryXp: { mining: 7 } };
      store.set(LIFE_MAJOR_SAVE_KEY, lifeMajor);

      const response = await post({ requestId: request.id, scope: "daily" });

      expect(response.status).toBe(200);
      expect(store.get(LIFE_MAJOR_SAVE_KEY)).toEqual(lifeMajor);
    });

    it("농사 의뢰 경험치도 명장 경험치로 쌓는다", async () => {
      // 주간 의뢰는 주마다 둘씩 돌아가며 나온다. 농사 의뢰가 나오는 주를 찾는다.
      let request: BoardRequest | undefined;
      for (let week = 0; week < 10 && !request; week += 1) {
        vi.setSystemTime(new Date(Date.parse("2026-08-06T03:00:00+09:00") + week * 7 * 86_400_000));
        const board = await (await GET(new Request("http://test.local/api/v2/life-requests"))).json();
        request = board.weekly.find((entry: BoardRequest) => entry.activity === "farming");
      }
      expect(request).toBeDefined();
      const t100 = lifeMajorT100("farming");
      const farm = emptyFarmState(Date.now());
      store.set(FARM_SAVE_KEY, { ...farm, stats: { ...farm.stats, farmingXp: t100 } });
      store.set(LIFE_WORKSHOP_SAVE_KEY, { crafting: { balances: { [request!.itemId]: request!.quantity } } });
      store.set(LIFE_MAJOR_SAVE_KEY, { version: 1, major: "farming", minor: null });

      const response = await post({ requestId: request!.id, scope: "weekly" });

      expect(response.status).toBe(200);
      expect(store.get(LIFE_MAJOR_SAVE_KEY)).toMatchObject({ masteryXp: { farming: request!.rewardXp } });
      expect((store.get(FARM_SAVE_KEY) as { stats: { farmingXp: number } }).stats.farmingXp).toBe(t100);
    });
  });
});
