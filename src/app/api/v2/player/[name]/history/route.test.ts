import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileHistorySources } from "@/adventure/data/v2/profileHistory";

const mocks = vi.hoisted(() => ({
  viewerId: "viewer" as string | null,
  resolvePublicPlayer: vi.fn(),
  loadProfileHistorySources: vi.fn(),
}));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => mocks.viewerId),
}));
vi.mock("@/lib/server/publicPlayerLookup", () => ({
  resolvePublicPlayer: mocks.resolvePublicPlayer,
}));
vi.mock("@/lib/server/profileHistorySources", () => ({
  loadProfileHistorySources: mocks.loadProfileHistorySources,
}));

import { GET } from "./route";

function call(name: string) {
  return GET(new Request(`http://t/api/v2/player/${encodeURIComponent(name)}/history`), {
    params: Promise.resolve({ name }),
  });
}

const SOURCES: ProfileHistorySources = {
  userCreatedAt: new Date("2026-06-27T04:44:00Z"),
  milestones: [],
  titles: { winter_finisher: { obtainedAt: Date.parse("2026-12-08T03:00:00Z") } },
  jobHistory: ["shadowblade"],
  towerLifetimeBestFloor: 100,
  trophies: [],
  arena: [{ placement: "1위", completedAt: new Date("2026-08-30T12:00:00Z") }],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.viewerId = "viewer";
  mocks.resolvePublicPlayer.mockResolvedValue({
    userId: "target",
    email: null,
    displayName: "청하",
  });
  mocks.loadProfileHistorySources.mockResolvedValue(SOURCES);
});

describe("GET /api/v2/player/[name]/history", () => {
  it("로그인하지 않으면 401", async () => {
    mocks.viewerId = null;
    const res = await call("청하");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "unauthorized" });
  });

  it("이름이 비면 400", async () => {
    const res = await call("  ");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "bad_request" });
  });

  it("찾지 못하거나 차단한 상대면 404", async () => {
    mocks.resolvePublicPlayer.mockResolvedValue(null);
    const res = await call("없는이름");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "not_found" });
    expect(mocks.resolvePublicPlayer).toHaveBeenCalledWith("viewer", "없는이름");
  });

  it("사용자 행이 없으면 404", async () => {
    mocks.loadProfileHistorySources.mockResolvedValue(null);
    expect((await call("청하")).status).toBe(404);
  });

  it("이름 앞뒤 공백을 지우고 찾아서 이력을 돌려준다", async () => {
    const res = await call(" 청하 ");
    expect(res.status).toBe(200);
    expect(mocks.resolvePublicPlayer).toHaveBeenCalledWith("viewer", "청하");
    expect(mocks.loadProfileHistorySources).toHaveBeenCalledWith("target");
    expect(await res.json()).toEqual({
      ok: true,
      start: { at: "2026-06-27T04:44:00.000Z", beta: true },
      entries: [
        {
          at: "2026-12-08T03:00:00.000Z",
          kind: "limited",
          label: "겨울을 완주한 모험가",
          sub: "한정 칭호 · 2026 겨울 이벤트 말판 15바퀴 보상",
        },
        {
          at: "2026-08-30T12:00:00.000Z",
          kind: "arena",
          medal: "gold",
          label: "아레나 챔피언십 우승",
          sub: null,
        },
      ],
      undated: ["7차 무영검신", "숙련의 탑 100층"],
    });
  });
});
