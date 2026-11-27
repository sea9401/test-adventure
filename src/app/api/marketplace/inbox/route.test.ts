import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const mocks = vi.hoisted(() => ({
  results: [] as unknown[][],
  conditions: [] as unknown[],
}));

const cosmeticMocks = vi.hoisted(() => ({
  avatarIds: [] as string[][],
}));

vi.mock("@/lib/server/museunCosmetics", () => ({
  readProfileAvatarMap: vi.fn(async (ids: string[]) => {
    cosmeticMocks.avatarIds.push([...ids]);
    return new Map(ids.map((id) => [id, `avatar-of-${id}`]));
  }),
  readMuseunCosmeticAppearanceMap: vi.fn(async () => new Map()),
}));

vi.mock("@/lib/server/ensureUser", () => ({
  ensureUser: vi.fn(async () => "u1"),
}));

vi.mock("@/db", () => {
  const chain = (rows: unknown[]) => {
    const query: Record<string, unknown> = {};
    for (const method of ["from", "leftJoin", "orderBy", "limit"]) {
      query[method] = () => query;
    }
    query.where = (condition: unknown) => {
      mocks.conditions.push(condition);
      return query;
    };
    query.then = (
      resolve: (value: unknown[]) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(rows).then(resolve, reject);
    return query;
  };

  return {
    db: {
      select: (projection: Record<string, unknown>) =>
        Object.keys(projection).length === 1 && "one" in projection
          ? chain([])
          : chain(mocks.results.shift() ?? []),
    },
  };
});

import { GET } from "./route";

const pendingMessage = {
  id: 1,
  kind: "user_message",
  payload: { text: "안 읽은 쪽지" },
  message: null,
  listingId: null,
  fromName: "모험가",
  fromUserId: "u2",
  recipientName: null,
  createdAt: new Date("2026-08-12T01:00:00.000Z"),
  readAt: null,
  claimedAt: null,
};

const pendingReward = {
  id: 2,
  kind: "admin_gift",
  payload: { gold: 500 },
  message: "선물",
  listingId: null,
  fromName: null,
  fromUserId: null,
  recipientName: null,
  createdAt: new Date("2026-08-12T02:00:00.000Z"),
  readAt: new Date("2026-08-12T02:01:00.000Z"),
  claimedAt: null,
};

const completedMessage = {
  ...pendingMessage,
  id: 3,
  payload: { text: "확인한 쪽지" },
  createdAt: new Date("2026-08-12T03:00:00.000Z"),
  readAt: new Date("2026-08-12T03:01:00.000Z"),
  claimedAt: new Date("2026-08-12T03:01:00.000Z"),
};

beforeEach(() => {
  mocks.results.length = 0;
  mocks.conditions.length = 0;
  cosmeticMocks.avatarIds.length = 0;
});

function compiledConditions(): string[] {
  const dialect = new PgDialect();
  return mocks.conditions.map(
    (condition) => dialect.sqlToQuery(condition as SQL).sql,
  );
}

describe("GET /api/marketplace/inbox", () => {
  it("미완료와 최근 완료 우편을 하나의 받은 우편 목록으로 최신순 반환한다", async () => {
    mocks.results.push([pendingMessage, pendingReward], [completedMessage]);

    const response = await GET(new Request("http://t/api/marketplace/inbox"));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.items.map((item: { id: number }) => item.id)).toEqual([3, 2, 1]);
    expect(json.unreadCount).toBe(1);
    expect(json.items[0]).toMatchObject({
      readAt: "2026-08-12T03:01:00.000Z",
      claimState: "none",
      hasReward: false,
    });
    expect(json.items[1]).toMatchObject({
      claimedAt: null,
      claimState: "claimable",
      hasReward: true,
    });
    expect(
      compiledConditions().filter((sql) =>
        sql.includes('"marketplace_inbox"."recipient_deleted_at" is null'),
      ),
    ).toHaveLength(2);
  });

  it("미확인 개수에서도 수신자가 삭제한 우편을 제외한다", async () => {
    const response = await GET(
      new Request("http://t/api/marketplace/inbox?count=1"),
    );

    expect(response.status).toBe(200);
    expect(compiledConditions()).toContainEqual(
      expect.stringContaining(
        '"marketplace_inbox"."recipient_deleted_at" is null',
      ),
    );
  });

  it("사람이 보낸 우편에만 보낸 사람의 프사를 붙인다", async () => {
    const anonymousSale = {
      ...pendingReward,
      id: 9,
      kind: "sale_proceeds",
      fromName: "구매자",
      fromUserId: "u-buyer",
    };
    mocks.results.push([pendingMessage, pendingReward, anonymousSale], []);

    const response = await GET(new Request("http://t/api/marketplace/inbox"));
    const json = await response.json();
    const byId = new Map(
      json.items.map((item: { id: number; person: unknown }) => [
        item.id,
        item.person,
      ]),
    );

    expect(byId.get(1)).toEqual({
      name: "모험가",
      avatar: "avatar-of-u2",
      profileBorder: null,
    });
    expect(byId.get(2)).toBeNull();
    // 거래소 체결 상대는 익명이라 프사도 붙이지 않는다.
    expect(byId.get(9)).toBeNull();
    expect(cosmeticMocks.avatarIds).toEqual([["u2"]]);
  });

  it("거래소 체결 우편은 이름뿐 아니라 보낸 계정 식별자도 내려 주지 않는다", async () => {
    const anonymousSale = {
      ...pendingReward,
      id: 9,
      kind: "sale_proceeds",
      fromName: "구매자",
      fromUserId: "u-buyer",
    };
    mocks.results.push([pendingMessage, anonymousSale], []);

    const response = await GET(new Request("http://t/api/marketplace/inbox"));
    const json = await response.json();
    const sale = json.items.find((item: { id: number }) => item.id === 9);
    const message = json.items.find((item: { id: number }) => item.id === 1);

    expect(sale.fromName).toBeNull();
    expect(sale.fromUserId).toBeNull();
    expect(JSON.stringify(sale)).not.toContain("u-buyer");
    // 사람이 보낸 쪽지는 차단·답장에 쓰이므로 그대로 둔다.
    expect(message.fromUserId).toBe("u2");
  });

  it("보낸 우편에는 받는 사람의 프사를 붙인다", async () => {
    mocks.results.push([
      {
        ...pendingMessage,
        id: 4,
        fromUserId: "u1",
        recipientUserId: "u-friend",
        recipientName: "받는이",
      },
    ]);

    const response = await GET(
      new Request("http://t/api/marketplace/inbox?sent=1"),
    );
    const json = await response.json();

    expect(json.items[0].person).toEqual({
      name: "받는이",
      avatar: "avatar-of-u-friend",
      profileBorder: null,
    });
  });

  it("수신자의 삭제 여부와 무관하게 발신자의 보낸 우편 기록을 유지한다", async () => {
    mocks.results.push([]);

    const response = await GET(
      new Request("http://t/api/marketplace/inbox?sent=1"),
    );

    expect(response.status).toBe(200);
    expect(compiledConditions()).not.toContainEqual(
      expect.stringContaining("recipient_deleted_at"),
    );
  });

  it("손상된 우편은 자동 수령할 수 없는 invalid 상태로 노출한다", async () => {
    mocks.results.push(
      [
        {
          ...pendingReward,
          id: 4,
          kind: "season_reward",
          payload: { season: "broken", coins: 100 },
          readAt: null,
        },
      ],
      [],
    );

    const response = await GET(new Request("http://t/api/marketplace/inbox"));
    const json = await response.json();

    expect(json.items[0]).toMatchObject({
      id: 4,
      claimState: "invalid",
      hasReward: false,
    });
    expect(json.unreadCount).toBe(1);
  });
});
