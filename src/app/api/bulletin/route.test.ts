import { beforeEach, describe, expect, it, vi } from "vitest";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import type { BulletinBuildShare } from "@/lib/bulletinBuildShare";

const mocks = vi.hoisted(() => {
  const state = {
    selectResults: [] as unknown[][],
    inserted: [] as Record<string, unknown>[],
    updated: [] as Record<string, unknown>[],
  };
  // drizzle 연쇄 호출 흉내: 어떤 메서드를 불러도 같은 객체를 돌려주고, await 하면 준비한 결과를 준다.
  function chain(result: () => unknown[]) {
    const self: Record<string, unknown> = {};
    for (const method of ["from", "where", "orderBy", "limit", "leftJoin"]) {
      self[method] = () => self;
    }
    self.returning = () => self;
    self.then = (resolve: (rows: unknown[]) => unknown) => resolve(result());
    return self;
  }
  const db = {
    select: () => chain(() => state.selectResults.shift() ?? []),
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        state.inserted.push(values);
        return chain(() => [{ id: 11, createdAt: new Date(1_000) }]);
      },
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => {
        state.updated.push(values);
        return chain(() => [{ id: 7 }]);
      },
    }),
  };
  return {
    state,
    db,
    ensureUser: vi.fn<() => Promise<string | null>>(),
    isCurrentUserAdmin: vi.fn<() => Promise<boolean>>(),
    capture: vi.fn(),
  };
});

vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: mocks.ensureUser }));
vi.mock("@/lib/server/isAdmin", () => ({
  isCurrentUserAdmin: mocks.isCurrentUserAdmin,
}));
vi.mock("@/lib/server/resolveActor", () => ({
  resolveActor: vi.fn(async () => ({
    name: "글쓴이",
    avatar: "male1",
    className: "방패병",
    cosmetics: { profileBorder: null },
  })),
}));
vi.mock("@/lib/server/bulletinAccess", () => ({
  bulletinListCategoryWhere: vi.fn(),
  getViewerGuild: vi.fn(async () => null),
  visibleBulletinWhere: vi.fn(),
}));
vi.mock("@/lib/server/museunCosmetics", () => ({
  readMuseunCosmeticAppearanceMap: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/server/bulletinActivity", () => ({
  bulletinActivityFromMap: vi.fn(() => null),
  readBulletinActivityMap: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/server/bulletinActivityTitles", () => ({
  syncBulletinActivityTitlesBestEffort: vi.fn(),
}));
vi.mock("@/lib/server/webPush", () => ({ sendWebPushToAll: vi.fn() }));
vi.mock("@/lib/server/ugcSafety", () => ({
  readBlockedUserIds: vi.fn(async () => []),
  requireCurrentUgcConsent: vi.fn(async () => null),
}));
vi.mock("@/lib/server/bulletinBuildShare", () => ({
  captureBulletinBuildShareForUser: mocks.capture,
}));
vi.mock("./preview", () => ({ readNoticePreview: vi.fn() }));

import { PATCH, POST } from "./route";

const attack = Object.values(V2_SKILLS).find((skill) => !skill.passive)!;
const capturedBuild: BulletinBuildShare = {
  v: 1,
  jobName: "방패병",
  level: 77,
  skills: [attack.id],
  pattern: null,
  equipment: {},
};

function request(method: "POST" | "PATCH", body: Record<string, unknown>) {
  return new Request("http://localhost/api/bulletin", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const newPost = { category: "guide", title: "제목", content: "본문" };
const editPost = { id: 7, title: "제목", content: "본문" };

beforeEach(() => {
  mocks.state.selectResults = [];
  mocks.state.inserted = [];
  mocks.state.updated = [];
  mocks.ensureUser.mockReset();
  mocks.ensureUser.mockResolvedValue("user-1");
  mocks.isCurrentUserAdmin.mockReset();
  mocks.isCurrentUserAdmin.mockResolvedValue(false);
  mocks.capture.mockReset();
  mocks.capture.mockResolvedValue({ ok: true, build: capturedBuild });
});

describe("POST /api/bulletin 세팅 첨부", () => {
  it("build가 없으면 세팅 없이 저장한다", async () => {
    const response = await POST(request("POST", newPost));

    expect(response.status).toBe(200);
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.state.inserted[0].buildShare).toBeNull();
    expect((await response.json()).build).toBeNull();
  });

  it("build가 있으면 복사본을 저장하고 보기 형식을 돌려준다", async () => {
    const response = await POST(
      request("POST", { ...newPost, build: { source: "preset", slot: 2 } }),
    );

    expect(response.status).toBe(200);
    expect(mocks.capture).toHaveBeenCalledWith(
      mocks.db,
      "user-1",
      { source: "preset", slot: 2 },
      "방패병",
    );
    expect(mocks.state.inserted[0].buildShare).toEqual(capturedBuild);
    const body = await response.json();
    expect(body.build.jobName).toBe("방패병");
    expect(body.build.skills).toEqual([
      { id: attack.id, name: attack.name, passive: false },
    ]);
  });

  it("형식이 틀린 build는 400이다", async () => {
    const response = await POST(
      request("POST", { ...newPost, build: { source: "preset", slot: -1 } }),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("invalid build");
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.state.inserted).toHaveLength(0);
  });

  it("공지사항에는 관리자여도 세팅을 붙일 수 없다", async () => {
    mocks.isCurrentUserAdmin.mockResolvedValue(true);

    const response = await POST(
      request("POST", {
        ...newPost,
        category: "notice",
        build: { source: "current" },
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("build not allowed");
    expect(mocks.state.inserted).toHaveLength(0);
  });

  it("복사할 것이 없으면 400이고 글을 넣지 않는다", async () => {
    mocks.capture.mockResolvedValue({ ok: false, error: "empty_build" });

    const response = await POST(
      request("POST", { ...newPost, build: { source: "current" } }),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("empty build");
    expect(mocks.state.inserted).toHaveLength(0);
  });

  it("빈 프리셋 칸은 400 empty preset이다", async () => {
    mocks.capture.mockResolvedValue({ ok: false, error: "empty_preset" });

    const response = await POST(
      request("POST", { ...newPost, build: { source: "preset", slot: 0 } }),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("empty preset");
  });
});

describe("PATCH /api/bulletin 세팅 첨부", () => {
  beforeEach(() => {
    mocks.state.selectResults = [[{ category: "guide" }]];
  });

  it("build 키가 없으면 붙어 있는 세팅을 건드리지 않는다", async () => {
    const response = await PATCH(request("PATCH", editPost));

    expect(response.status).toBe(200);
    expect(mocks.state.updated[0]).not.toHaveProperty("buildShare");
    expect(await response.json()).not.toHaveProperty("build");
  });

  it("build가 null이면 세팅을 뗀다", async () => {
    const response = await PATCH(request("PATCH", { ...editPost, build: null }));

    expect(response.status).toBe(200);
    expect(mocks.state.updated[0].buildShare).toBeNull();
    expect((await response.json()).build).toBeNull();
  });

  it("build가 있으면 새로 복사한다", async () => {
    const response = await PATCH(
      request("PATCH", { ...editPost, build: { source: "current" } }),
    );

    expect(response.status).toBe(200);
    expect(mocks.state.updated[0].buildShare).toEqual(capturedBuild);
    expect((await response.json()).build.level).toBe(77);
  });

  it("공지사항 글에는 세팅을 붙일 수 없다", async () => {
    mocks.state.selectResults = [[{ category: "notice" }]];

    const response = await PATCH(
      request("PATCH", { ...editPost, build: { source: "current" } }),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("build not allowed");
    expect(mocks.state.updated).toHaveLength(0);
  });

  it("복사할 것이 없으면 400이고 글을 고치지 않는다", async () => {
    mocks.capture.mockResolvedValue({ ok: false, error: "empty_build" });

    const response = await PATCH(
      request("PATCH", { ...editPost, build: { source: "current" } }),
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("empty build");
    expect(mocks.state.updated).toHaveLength(0);
  });
});
