import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saves: new Map<string, unknown>(),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => callback({})),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u-rare-map"),
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: vi.fn(() => null),
}));
vi.mock("@/lib/server/savesKv", () => ({
  readSave: vi.fn(
    async (_db: object, _userId: string, key: string, fallback: unknown) =>
      mocks.saves.get(key) ?? fallback,
  ),
  lockSaveForUpdate: vi.fn(
    async (_tx: object, _userId: string, key: string, fallback: unknown) =>
      mocks.saves.get(key) ?? fallback,
  ),
  upsertSave: vi.fn(
    async (_tx: object, _userId: string, key: string, value: unknown) => {
      mocks.saves.set(key, value);
    },
  ),
}));

import { DELETE, GET } from "./route";
import { V2_CORE_LOOP_V2 } from "@/adventure/data/v2/coreLoopConfig";
import { newRareMapInstance } from "@/adventure/data/v2/rareMaps";
import { TORN_MAP_FRAGMENT_MATERIAL_ID } from "@/adventure/data/v2/scavengedCrafting";

function request(iid: unknown) {
  return new Request("http://localhost/api/v2/me/rare-maps", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ iid }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saves.clear();
});

describe("GET /api/v2/me/rare-maps", () => {
  it("만료 필터링에 사용한 서버 시각을 지도 목록과 함께 반환한다", async () => {
    const now = 1_800_000_000_000;
    const fresh = newRareMapInstance("worn_map", 12, now - 10 * 60_000, "rm-fresh");
    mocks.saves.set("character.v2", { rareMaps: [fresh] });
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(now);

    try {
      const response = await GET();
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json).toMatchObject({
        ok: true,
        serverNow: now,
        rareMaps: [fresh],
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("사냥 화면에서 지도를 조합할 수 있게 지도 조각 수와 조합비로 쓸 골드를 함께 반환한다", async () => {
    // Break caught: 사냥 화면이 조각 수를 몰라 조합 단추를 띄우지 못하거나, 은행 골드를 빼고 세어 조합을 막는다.
    mocks.saves.set("character.v2", {
      gold: 400_000,
      bankedGold: 900_000,
      materials: { [TORN_MAP_FRAGMENT_MATERIAL_ID]: 37 },
    });

    const json = await (await GET()).json();

    expect(json.combine).toEqual({
      fragments: 37,
      spendableGold: V2_CORE_LOOP_V2 ? 1_300_000 : 400_000,
    });
  });

  it("지도 조각이 없는 모험가에게는 0으로 반환한다", async () => {
    mocks.saves.set("character.v2", {});
    const json = await (await GET()).json();
    expect(json.combine).toEqual({ fragments: 0, spendableGold: 0 });
  });
});

describe("DELETE /api/v2/me/rare-maps", () => {
  it("보유 지도를 iid로 한 장만 삭제한다", async () => {
    const now = Date.now();
    const kept = newRareMapInstance("gilded_map", 10, now, "rm-kept");
    const discarded = newRareMapInstance("worn_map", 20, now, "rm-discarded");
    mocks.saves.set("character.v2", {
      gold: 123,
      rareMaps: [kept, discarded],
    });

    const response = await DELETE(request(discarded.iid));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true, rareMaps: [kept] });
    expect(mocks.saves.get("character.v2")).toEqual({
      gold: 123,
      rareMaps: [kept],
    });
  });

  it("보유하지 않은 iid와 빈 iid는 저장값을 바꾸지 않는다", async () => {
    const held = newRareMapInstance("worn_map", 10, Date.now(), "rm-held");
    mocks.saves.set("character.v2", { rareMaps: [held] });

    const notOwned = await DELETE(request("rm-missing"));
    const invalid = await DELETE(request(""));

    expect(notOwned.status).toBe(404);
    expect((await notOwned.json()).error).toBe("not_owned");
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error).toBe("invalid_iid");
    expect(mocks.saves.get("character.v2")).toEqual({ rareMaps: [held] });
  });
});
