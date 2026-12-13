import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  txRejected: false,
  ensureUser: vi.fn(),
  canAccess: vi.fn(),
  rateLimit: vi.fn(),
  findUserByGameName: vi.fn(),
  readUserGameName: vi.fn(),
  requireConsent: vi.fn(),
  usersCannotInteract: vi.fn(),
  send: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (callback: (tx: object) => unknown) => {
      try {
        return await callback({});
      } catch (error) {
        mocks.txRejected = true;
        throw error;
      }
    }),
  },
}));
vi.mock("@/lib/server/ensureUser", () => ({ ensureUser: mocks.ensureUser }));
vi.mock("@/lib/server/museunCoinShopAccess", () => ({
  canAccessMuseunCoinShop: mocks.canAccess,
}));
vi.mock("@/lib/server/userRateLimit", () => ({
  enforceUserAndIpRateLimit: mocks.rateLimit,
}));
vi.mock("@/lib/server/findUserByGameName", () => ({
  findUserByGameName: mocks.findUserByGameName,
  readUserGameName: mocks.readUserGameName,
}));
vi.mock("@/lib/server/ugcSafety", () => ({
  requireCurrentUgcConsent: mocks.requireConsent,
  usersCannotInteract: mocks.usersCannotInteract,
}));
vi.mock("@/lib/server/tradeSuspension", () => {
  class TradeSuspendedError extends Error {
    restriction: unknown;
    constructor(restriction: unknown) {
      super("trade_suspended");
      this.restriction = restriction;
    }
  }
  return {
    TradeSuspendedError,
    tradeSuspendedResponse: () =>
      Response.json({ ok: false, error: "trade_suspended" }, { status: 403 }),
  };
});
vi.mock("@/lib/server/museunShopGift", () => ({
  sendMuseunShopGift: mocks.send,
}));

import { TradeSuspendedError } from "@/lib/server/tradeSuspension";
import { POST } from "./route";

function request(body: Record<string, unknown>) {
  return new Request("http://localhost/api/v2/museun-coin-shop/gift", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const VALID = {
  itemId: "rename_permit",
  quantity: 2,
  recipientName: "또바기",
  purchaseId: "purchase-0001",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T12:00:00+09:00"));
  vi.stubEnv("NEXT_PUBLIC_MUSEUN_COIN_SHOP_OPEN", "true");
  vi.clearAllMocks();
  mocks.txRejected = false;
  mocks.ensureUser.mockResolvedValue("u-sender");
  mocks.canAccess.mockResolvedValue(true);
  mocks.rateLimit.mockReturnValue(null);
  mocks.findUserByGameName.mockResolvedValue({
    id: "u-recipient",
    name: "또바기",
  });
  mocks.readUserGameName.mockResolvedValue("보내는이");
  mocks.requireConsent.mockResolvedValue(null);
  mocks.usersCannotInteract.mockResolvedValue(false);
  mocks.send.mockResolvedValue({
    ok: true,
    coins: 4_200,
    totalPrice: 800,
    duplicate: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("POST /api/v2/museun-coin-shop/gift", () => {
  it("선물을 보내고 보낸 사람의 새 잔액과 받는 사람 이름을 돌려준다", async () => {
    const res = await POST(request({ ...VALID, message: "  잘 쓰세요 " }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      coins: 4_200,
      itemId: "rename_permit",
      itemName: "개명 허가증",
      quantity: 2,
      totalPrice: 800,
      recipientName: "또바기",
    });
    expect(mocks.send).toHaveBeenCalledWith(
      {},
      {
        senderId: "u-sender",
        senderName: "보내는이",
        recipientId: "u-recipient",
        itemId: "rename_permit",
        quantity: 2,
        message: "잘 쓰세요",
        purchaseId: "purchase-0001",
        now: new Date("2026-11-30T12:00:00+09:00").getTime(),
      },
    );
  });

  it("한마디가 없으면 동의를 묻지 않고 빈 값으로 보낸다", async () => {
    const res = await POST(request({ ...VALID, message: "   " }));

    expect(res.status).toBe(200);
    expect(mocks.requireConsent).not.toHaveBeenCalled();
    expect(mocks.send.mock.calls[0][1].message).toBeNull();
  });

  it("한마디가 있는데 동의가 없으면 거절한다", async () => {
    mocks.requireConsent.mockResolvedValue(
      new Response("ugc consent required", { status: 403 }),
    );

    const res = await POST(request({ ...VALID, message: "안녕" }));

    expect(res.status).toBe(403);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("받는 사람 이름의 앞뒤 공백을 떼고 찾는다", async () => {
    await POST(request({ ...VALID, recipientName: "  또바기 " }));

    expect(mocks.findUserByGameName).toHaveBeenCalledWith("또바기");
  });

  it("같은 요청이 다시 오면 중복 표시와 함께 성공으로 답한다", async () => {
    mocks.send.mockResolvedValue({
      ok: true,
      coins: 4_200,
      totalPrice: 800,
      duplicate: true,
    });

    const res = await POST(request(VALID));

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, duplicate: true });
  });

  it.each([
    [{ itemId: "no_such_item" }, "invalid_item"],
    [{ itemId: "enchant_scroll" }, "invalid_item"],
    [{ quantity: 100 }, "invalid_quantity"],
    [{ quantity: 0 }, "invalid_quantity"],
    [{ itemId: "growth_leap_package", quantity: 2 }, "invalid_quantity"],
    [{ purchaseId: undefined }, "invalid_purchase_id"],
    [{ purchaseId: "short" }, "invalid_purchase_id"],
    [{ recipientName: "   " }, "recipient_not_found"],
    [{ message: "가".repeat(201) }, "message_too_long"],
  ])("잘못된 요청 %j 은 %s 로 거절한다", async (patch, error) => {
    const res = await POST(request({ ...VALID, ...patch }));

    expect(res.status).toBe(error === "recipient_not_found" ? 404 : 400);
    expect(await res.json()).toEqual({ ok: false, error });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("없는 이름이면 404 로 답한다", async () => {
    mocks.findUserByGameName.mockResolvedValue(null);

    const res = await POST(request(VALID));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "recipient_not_found" });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("자기 자신에게는 선물할 수 없다", async () => {
    mocks.findUserByGameName.mockResolvedValue({ id: "u-sender", name: "나" });

    const res = await POST(request(VALID));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "self_gift" });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("서로 차단한 사이면 누가 막았는지 밝히지 않고 거절한다", async () => {
    mocks.usersCannotInteract.mockResolvedValue(true);

    const res = await POST(request(VALID));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "cannot_gift" });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("거래 정지 계정이 끼면 거래 정지 응답을 돌려준다", async () => {
    mocks.send.mockRejectedValue(new TradeSuspendedError({} as never));

    const res = await POST(request(VALID));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "trade_suspended" });
  });

  it.each([
    ["recipient_monthly_limit", 409],
    ["recipient_already_owned", 409],
    ["recipient_gift_pending", 409],
    ["recipient_not_found", 404],
  ] as const)("받는 쪽 사유 %s 는 %i 로 답한다", async (error, status) => {
    mocks.send.mockResolvedValue({ ok: false, error });

    const res = await POST(request(VALID));

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ ok: false, error });
  });

  it("코인이 부족하면 잔액과 필요한 코인을 알려 주고 트랜잭션을 되돌린다", async () => {
    mocks.send.mockResolvedValue({
      ok: false,
      error: "insufficient_coins",
      coins: 100,
      requiredCoins: 800,
    });

    const res = await POST(request(VALID));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: "insufficient_coins",
      coins: 100,
      requiredCoins: 800,
    });
    expect(mocks.txRejected).toBe(true);
  });

  it("상점에 들어올 수 없는 계정은 404 다", async () => {
    mocks.canAccess.mockResolvedValue(false);

    const res = await POST(request(VALID));

    expect(res.status).toBe(404);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("로그인하지 않았으면 401 이다", async () => {
    mocks.ensureUser.mockResolvedValue(null);

    const res = await POST(request(VALID));

    expect(res.status).toBe(401);
  });

  it("보낸 사람 이름이 없으면 보내지 않는다", async () => {
    mocks.readUserGameName.mockResolvedValue(null);

    const res = await POST(request(VALID));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "no_sender_name" });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("모험 주화와 시즌 패스 프리미엄은 선물할 수 없다", async () => {
    for (const itemId of ["adventure_coin_500", "adventure_coin_5000", "season_pass_premium"]) {
      const response = await POST(request({ ...VALID, itemId, quantity: 1 }));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: "not_giftable" });
    }
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("성장 도약 패키지는 2027년 1월 4일부터 선물로도 살 수 없다", async () => {
    const gift = { ...VALID, itemId: "growth_leap_package", quantity: 1 };
    expect((await POST(request(gift))).status).toBe(200);

    vi.setSystemTime(new Date("2027-01-04T00:00:00+09:00"));
    const response = await POST(request(gift));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "closed" });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
});
