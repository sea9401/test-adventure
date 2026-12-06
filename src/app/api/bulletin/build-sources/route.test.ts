import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ensureUser: vi.fn<() => Promise<string | null>>(),
  readRows: vi.fn(),
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: mocks.ensureUser }));
vi.mock("@/lib/server/bulletinBuildShare", () => ({
  readBulletinBuildSourceRows: mocks.readRows,
}));

import { GET } from "./route";

describe("GET /api/bulletin/build-sources", () => {
  beforeEach(() => {
    mocks.ensureUser.mockReset();
    mocks.readRows.mockReset();
  });

  it("로그인하지 않으면 401이다", async () => {
    mocks.ensureUser.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(mocks.readRows).not.toHaveBeenCalled();
  });

  it("내 세팅 목록을 준다", async () => {
    const rows = [
      {
        source: { source: "current" },
        label: "현재 세팅",
        skillCount: 3,
        patternCount: 2,
        equipmentCount: 6,
        empty: false,
      },
    ];
    mocks.ensureUser.mockResolvedValue("user-1");
    mocks.readRows.mockResolvedValue(rows);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ rows });
    expect(mocks.readRows).toHaveBeenCalledWith({}, "user-1");
  });
});
