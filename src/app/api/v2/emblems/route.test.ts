import { beforeEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  userId: "user" as string | null,
  character: {} as Record<string, unknown> | null,
  lockSave: vi.fn(), upsert: vi.fn(), limit: vi.fn(),
}));
vi.mock("@/db", () => ({ db: { transaction: async (fn: (tx: object) => Promise<unknown>) => fn({}) } }));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: async () => fixture.userId }));
vi.mock("@/lib/server/userRateLimit", () => ({ enforceUserAndIpRateLimit: fixture.limit }));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: async () => fixture.character,
  lockSaveForUpdate: fixture.lockSave,
  upsertSave: fixture.upsert,
}));
import { GET, POST } from "./route";
const post = (body: unknown) => POST(new Request("http://test/api/v2/emblems", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  fixture.userId = "user";
  fixture.character = { level: 100, gold: 42, emblems: { revision: 0, slots: ["a", null, null, null], owned: [{ iid: "a", kind: "hp", grade: 1 }, { iid: "b", kind: "hp", grade: 1 }] } };
  fixture.lockSave.mockImplementation(async () => fixture.character);
  fixture.upsert.mockImplementation(async (_tx, _user, _key, value) => { fixture.character = value; });
  fixture.limit.mockReturnValue(null);
});

describe("emblem route", () => {
  it("rejects unauthenticated reads and writes", async () => {
    fixture.userId = null;
    expect((await GET()).status).toBe(401);
    expect((await post({ action: "equip" })).status).toBe(401);
    expect(fixture.upsert).not.toHaveBeenCalled();
  });
  it("reads four slots without awarding retroactive growth", async () => {
    const response = await GET();
    expect((await response.json()).emblems.slots).toEqual(["a", null, null, null]);
    expect(fixture.upsert).not.toHaveBeenCalled();
  });
  it("changes only the authoritative inventory after locking the character", async () => {
    const response = await post({ action: "equip", iid: "b", slot: 1, expectedRevision: 0 });
    expect(response.status).toBe(200);
    expect(fixture.lockSave).toHaveBeenCalledWith(expect.anything(), "user", "character.v2", null);
    expect(fixture.character).toMatchObject({ level: 100, gold: 42, emblems: { slots: ["a", "b", null, null], revision: 1 } });
    const replay = await post({ action: "equip", iid: "b", slot: 1, expectedRevision: 0 });
    expect(replay.status).toBe(409);
    expect(fixture.upsert).toHaveBeenCalledTimes(1);
  });
  it("does not accept arbitrary awarded items, invalid bodies, or absent characters", async () => {
    expect((await post({ action: "grant", owned: [{ iid: "forged", kind: "hp", grade: 5 }], expectedRevision: 0 })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    fixture.character = null;
    expect((await post({ action: "equip", iid: "a", slot: 0, expectedRevision: 0 })).status).toBe(404);
    expect(fixture.upsert).not.toHaveBeenCalled();
  });
  it("서로 다른 종류를 합성하면 서버가 만든 번호의 새 문장을 저장하고 응답에 싣는다", async () => {
    fixture.character = { level: 100, emblems: { revision: 4, slots: [null, null, null, null], owned: [{ iid: "a", kind: "hp", grade: 2 }, { iid: "b", kind: "mp", grade: 2 }] } };
    const response = await post({ action: "fuse_mixed", iid: "a", materialIid: "b", expectedRevision: 4 });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(typeof body.success).toBe("boolean");
    expect(body.result.grade).toBe(body.success ? 3 : 2);
    expect(body.result.iid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(body.emblems.owned).toEqual([body.result]);
    expect(fixture.character).toMatchObject({ level: 100, emblems: { owned: [body.result], revision: 5 } });
  });
  it("모두 합성은 요청 한 번으로 묶음을 끝까지 합성해 한 번만 저장하고 시도·성공 횟수를 싣는다", async () => {
    const owned = ["a", "b", "c", "d", "e"].map((iid) => ({ iid, kind: "hp", grade: 1 }));
    fixture.character = { level: 100, emblems: { revision: 2, slots: [null, null, null, null], owned: [...owned, { iid: "m", kind: "mp", grade: 1 }] } };
    const response = await post({ action: "fuse_all", kind: "hp", grade: 1, expectedRevision: 2 });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.batch.attempts).toBeGreaterThanOrEqual(2);
    expect(body.batch.attempts).toBeLessThanOrEqual(4);
    expect(body.batch.successes).toBeLessThanOrEqual(2);
    const hp = (grade: number) => body.emblems.owned.filter((entry: { kind: string; grade: number }) => entry.kind === "hp" && entry.grade === grade).length;
    expect(hp(2)).toBe(body.batch.successes);
    expect(hp(1)).toBe(5 - body.batch.attempts - body.batch.successes);
    expect(hp(1)).toBeLessThan(2);
    expect(body.emblems.owned).toContainEqual({ iid: "m", kind: "mp", grade: 1 });
    expect(fixture.upsert).toHaveBeenCalledTimes(1);
    expect(fixture.character).toMatchObject({ level: 100, emblems: { revision: 3 } });
    expect(fixture.limit).toHaveBeenCalledTimes(1);
  });
  it("모두 합성할 짝이 없으면 저장하지 않고 거절한다", async () => {
    const response = await post({ action: "fuse_all", kind: "mp", grade: 1, expectedRevision: 0 });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("invalid_material");
    expect(fixture.upsert).not.toHaveBeenCalled();
  });
  it("honors rate limits before starting a transaction", async () => {
    fixture.limit.mockReturnValue(Response.json({ error: "rate_limited" }, { status: 429 }));
    expect((await post({ action: "unequip", slot: 0, expectedRevision: 0 })).status).toBe(429);
    expect(fixture.lockSave).not.toHaveBeenCalled();
  });
});
