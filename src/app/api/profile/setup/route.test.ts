import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  existingGameName: null as string | null,
  recordCharacterMilestone: vi.fn(async () => undefined),
  tx: null as unknown,
}));

function selectChain(rows: unknown[]) {
  return {
    from: () => ({ where: () => ({ limit: async () => rows }) }),
  };
}

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: unknown) => unknown) => {
      let selectCall = 0;
      const tx = {
        select: () => {
          selectCall += 1;
          // 1: users.gameName, 2: 프로필 저장, 3: 같은 이름의 옛 프로필
          if (selectCall === 1) {
            return selectChain(
              mocks.existingGameName ? [{ gameName: mocks.existingGameName }] : [],
            );
          }
          return selectChain([]);
        },
        update: () => ({ set: () => ({ where: async () => undefined }) }),
      };
      mocks.tx = tx;
      return callback(tx);
    }),
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, delete: () => undefined }),
}));
vi.mock("@/lib/server/ensureUser", () => ({
  ensureOriginalUser: vi.fn(async () => "u-new"),
}));
vi.mock("@/lib/server/checkSession", () => ({
  requireActiveDeviceSession: vi.fn(async () => null),
}));
vi.mock("@/lib/server/ugcSafety", () => ({
  requireCurrentUgcConsent: vi.fn(async () => null),
}));
vi.mock("@/lib/server/savesKv", () => ({ upsertSave: vi.fn(async () => undefined) }));
vi.mock("@/lib/server/serverFeed", () => ({ insertFeedEntry: vi.fn(async () => undefined) }));
vi.mock("@/lib/server/v2Skills", () => ({
  reconcileV2EquippedSkills: vi.fn(async () => undefined),
}));
vi.mock("@/lib/server/referrals", () => ({
  REFERRAL_COOKIE: "ref",
  attributeReferral: vi.fn(async () => ({ attributed: false })),
}));
vi.mock("@/lib/server/characterMilestones", () => ({
  recordCharacterMilestone: mocks.recordCharacterMilestone,
}));

import { POST } from "./route";

function request() {
  return new Request("http://localhost/api/profile/setup", {
    method: "POST",
    body: JSON.stringify({ name: "새싹모험가", gender: "male1" }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.existingGameName = null;
});

describe("캐릭터 생성 기록", () => {
  it("새 캐릭터를 만들면 같은 트랜잭션에서 캐릭터 생성을 기록한다", async () => {
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(mocks.recordCharacterMilestone).toHaveBeenCalledTimes(1);
    expect(mocks.recordCharacterMilestone).toHaveBeenCalledWith(
      mocks.tx,
      "u-new",
      "character_created",
    );
  });

  it("이미 캐릭터가 있으면 기록하지 않는다", async () => {
    mocks.existingGameName = "고참";
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(mocks.recordCharacterMilestone).not.toHaveBeenCalled();
  });
});
