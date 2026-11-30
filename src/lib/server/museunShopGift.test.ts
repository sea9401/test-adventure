import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GROWTH_LEAP_PACKAGE_ITEM_ID,
  GROWTH_LEAP_SAVE_KEY,
  MONTHLY_STAMINA_BUNDLE_ITEM_ID,
} from "@/adventure/data/v2/growthLeap";
import { PROFILE_BADGE_STAND_ITEM_ID } from "@/adventure/profile/profileShowcase";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  spend: vi.fn(),
  getBalance: vi.fn(),
  requireTradeParticipants: vi.fn(),
  findShopGiftLedgerId: vi.fn(),
  findPendingShopGiftItemIds: vi.fn(),
  insertShopGiftMail: vi.fn(),
  lockSaveForUpdate: vi.fn(),
  upsertSave: vi.fn(),
}));

vi.mock("@/lib/server/savesKv", () => ({
  lockSaveForUpdate: mocks.lockSaveForUpdate,
  upsertSave: mocks.upsertSave,
}));
vi.mock("@/lib/server/museunCoinAccount", () => ({
  spendMuseunCoins: mocks.spend,
  getMuseunCoinBalance: mocks.getBalance,
}));
vi.mock("@/lib/server/tradeSuspension", () => ({
  requireTradeParticipants: mocks.requireTradeParticipants,
}));
vi.mock("./museunShopGiftStore", () => ({
  findShopGiftLedgerId: mocks.findShopGiftLedgerId,
  findPendingShopGiftItemIds: mocks.findPendingShopGiftItemIds,
  insertShopGiftMail: mocks.insertShopGiftMail,
}));

import { sendMuseunShopGift } from "./museunShopGift";

const NOW = new Date("2026-11-30T12:00:00+09:00").getTime();
const saves = new Map<string, unknown>();
let senderCoins = 5_000;
const tx = {} as never;

function gift(
  overrides: Partial<Parameters<typeof sendMuseunShopGift>[1]> = {},
) {
  return sendMuseunShopGift(tx, {
    senderId: "u-sender",
    senderName: "보내는이",
    recipientId: "u-recipient",
    itemId: "rename_permit",
    quantity: 1,
    message: null,
    purchaseId: "purchase-0001",
    now: NOW,
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  saves.clear();
  senderCoins = 5_000;
  saves.set("u-recipient:character.v2", { cashItems: {} });
  mocks.requireTradeParticipants.mockImplementation(async () => {
    mocks.calls.push("trade");
  });
  mocks.lockSaveForUpdate.mockImplementation(
    async (_tx: unknown, userId: string, key: string, fallback: unknown) => {
      mocks.calls.push(`lock:${userId}:${key}`);
      return saves.get(`${userId}:${key}`) ?? fallback;
    },
  );
  mocks.upsertSave.mockImplementation(
    async (_tx: unknown, userId: string, key: string, value: unknown) => {
      saves.set(`${userId}:${key}`, value);
    },
  );
  mocks.findShopGiftLedgerId.mockResolvedValue(null);
  mocks.findPendingShopGiftItemIds.mockResolvedValue([]);
  mocks.insertShopGiftMail.mockResolvedValue(undefined);
  mocks.getBalance.mockImplementation(async () => ({
    coins: senderCoins,
    freeCoins: 0,
    paidCoins: senderCoins,
  }));
  mocks.spend.mockImplementation(
    async (_tx: unknown, input: { coins: number }) => {
      mocks.calls.push("spend");
      if (input.coins > senderCoins) {
        return { ok: false as const, coins: senderCoins };
      }
      senderCoins -= input.coins;
      return { ok: true as const, coins: senderCoins };
    },
  );
});

describe("sendMuseunShopGift", () => {
  it("가방 상품은 보낸 사람 코인을 차감하고 받는 사람 우편함에 선물을 넣는다", async () => {
    const result = await gift({ quantity: 3, message: "잘 쓰세요" });

    expect(result).toEqual({
      ok: true,
      coins: 3_800,
      totalPrice: 1_200,
      duplicate: false,
    });
    expect(mocks.spend).toHaveBeenCalledTimes(1);
    expect(mocks.spend).toHaveBeenCalledWith(tx, {
      userId: "u-sender",
      coins: 1_200,
      eventKey: "shop-gift:purchase-0001",
      kind: "shop_gift",
      sourceId: "rename_permit",
      detail: { quantity: 3, recipientUserId: "u-recipient" },
    });
    expect(mocks.insertShopGiftMail).toHaveBeenCalledTimes(1);
    expect(mocks.insertShopGiftMail).toHaveBeenCalledWith(tx, {
      recipientId: "u-recipient",
      senderId: "u-sender",
      senderName: "보내는이",
      itemId: "rename_permit",
      quantity: 3,
      message: "잘 쓰세요",
    });
  });

  it("거래 정지 확인(계정 행 잠금)을 받는 사람 저장 잠금보다 먼저 한다", async () => {
    await gift();

    expect(mocks.requireTradeParticipants).toHaveBeenCalledWith(
      tx,
      ["u-sender", "u-recipient"],
      new Date(NOW),
    );
    expect(mocks.calls.indexOf("trade")).toBe(0);
    expect(mocks.calls.indexOf("lock:u-recipient:character.v2")).toBe(1);
    expect(mocks.calls.at(-1)).toBe("spend");
  });

  it("받는 사람이 캐릭터를 만들지 않았으면 보내지 않는다", async () => {
    saves.delete("u-recipient:character.v2");

    expect(await gift()).toEqual({ ok: false, error: "recipient_not_found" });
    expect(mocks.spend).not.toHaveBeenCalled();
    expect(mocks.insertShopGiftMail).not.toHaveBeenCalled();
  });

  it("회복약 세트는 받는 사람의 이번 달 횟수에서 뺀다", async () => {
    saves.set(`u-recipient:${GROWTH_LEAP_SAVE_KEY}`, {
      monthlyPeriod: "2026-11",
      monthlyPurchases: 2,
    });

    const result = await gift({ itemId: MONTHLY_STAMINA_BUNDLE_ITEM_ID });

    expect(result).toMatchObject({ ok: true, totalPrice: 300 });
    expect(saves.get(`u-recipient:${GROWTH_LEAP_SAVE_KEY}`)).toMatchObject({
      monthlyPeriod: "2026-11",
      monthlyPurchases: 3,
    });
    expect(mocks.insertShopGiftMail).toHaveBeenCalledTimes(1);
  });

  it("받는 사람이 이번 달 회복약 세트를 다 받았으면 보내지 않는다", async () => {
    saves.set(`u-recipient:${GROWTH_LEAP_SAVE_KEY}`, {
      monthlyPeriod: "2026-11",
      monthlyPurchases: 3,
    });

    expect(await gift({ itemId: MONTHLY_STAMINA_BUNDLE_ITEM_ID })).toEqual({
      ok: false,
      error: "recipient_monthly_limit",
    });
    expect(mocks.spend).not.toHaveBeenCalled();
    expect(mocks.insertShopGiftMail).not.toHaveBeenCalled();
  });

  it("지난달에 다 받은 사람은 이번 달에 다시 받을 수 있다", async () => {
    saves.set(`u-recipient:${GROWTH_LEAP_SAVE_KEY}`, {
      monthlyPeriod: "2026-10",
      monthlyPurchases: 3,
    });

    expect(
      await gift({ itemId: MONTHLY_STAMINA_BUNDLE_ITEM_ID }),
    ).toMatchObject({ ok: true });
    expect(saves.get(`u-recipient:${GROWTH_LEAP_SAVE_KEY}`)).toMatchObject({
      monthlyPeriod: "2026-11",
      monthlyPurchases: 1,
    });
  });

  it("코인이 부족하면 받는 사람의 회복약 세트 횟수를 건드리지 않는다", async () => {
    senderCoins = 100;

    expect(await gift({ itemId: MONTHLY_STAMINA_BUNDLE_ITEM_ID })).toEqual({
      ok: false,
      error: "insufficient_coins",
      coins: 100,
      requiredCoins: 300,
    });
    expect(mocks.upsertSave).not.toHaveBeenCalled();
    expect(mocks.insertShopGiftMail).not.toHaveBeenCalled();
  });

  it("성장 도약을 이미 산 사람에게는 보내지 않는다", async () => {
    saves.set(`u-recipient:${GROWTH_LEAP_SAVE_KEY}`, {
      mission: {
        purchasedAt: NOW - 1_000,
        progressUntil: NOW + 1_000,
        claimUntil: NOW + 2_000,
        staminaSpent: 0,
        claimedMilestoneIds: [],
      },
    });

    expect(await gift({ itemId: GROWTH_LEAP_PACKAGE_ITEM_ID })).toEqual({
      ok: false,
      error: "recipient_already_owned",
    });
    expect(mocks.spend).not.toHaveBeenCalled();
  });

  it("성장 도약 선물이 우편함에 미수령으로 있으면 또 보내지 않는다", async () => {
    mocks.findPendingShopGiftItemIds.mockResolvedValue([
      GROWTH_LEAP_PACKAGE_ITEM_ID,
    ]);

    expect(await gift({ itemId: GROWTH_LEAP_PACKAGE_ITEM_ID })).toEqual({
      ok: false,
      error: "recipient_gift_pending",
    });
    expect(mocks.spend).not.toHaveBeenCalled();
  });

  it("성장 도약은 보낼 때 받는 사람의 의뢰를 시작하지 않는다", async () => {
    expect(
      await gift({ itemId: GROWTH_LEAP_PACKAGE_ITEM_ID }),
    ).toMatchObject({ ok: true, totalPrice: 800 });
    expect(mocks.upsertSave).not.toHaveBeenCalled();
    expect(mocks.insertShopGiftMail).toHaveBeenCalledTimes(1);
  });

  it("전시대를 가진 사람에게는 보내지 않는다", async () => {
    saves.set("u-recipient:character.v2", { profileBadgeStandOwned: true });

    expect(await gift({ itemId: PROFILE_BADGE_STAND_ITEM_ID })).toEqual({
      ok: false,
      error: "recipient_already_owned",
    });
  });

  it("전시대 선물이 미수령으로 있으면 또 보내지 않는다", async () => {
    mocks.findPendingShopGiftItemIds.mockResolvedValue([
      PROFILE_BADGE_STAND_ITEM_ID,
    ]);

    expect(await gift({ itemId: PROFILE_BADGE_STAND_ITEM_ID })).toEqual({
      ok: false,
      error: "recipient_gift_pending",
    });
  });

  it("다른 한 번짜리 선물이 미수령이어도 가방 상품은 보낼 수 있다", async () => {
    mocks.findPendingShopGiftItemIds.mockResolvedValue([
      GROWTH_LEAP_PACKAGE_ITEM_ID,
    ]);

    expect(await gift()).toMatchObject({ ok: true });
  });

  it("같은 요청이 다시 오면 차감도 우편도 다시 하지 않는다", async () => {
    mocks.findShopGiftLedgerId.mockResolvedValue(77);
    saves.set(`u-recipient:${GROWTH_LEAP_SAVE_KEY}`, {
      monthlyPeriod: "2026-11",
      monthlyPurchases: 3,
    });

    expect(await gift({ itemId: MONTHLY_STAMINA_BUNDLE_ITEM_ID })).toEqual({
      ok: true,
      coins: 5_000,
      totalPrice: 300,
      duplicate: true,
    });
    expect(mocks.findShopGiftLedgerId).toHaveBeenCalledWith(
      tx,
      "u-sender",
      "shop-gift:purchase-0001",
    );
    expect(mocks.spend).not.toHaveBeenCalled();
    expect(mocks.upsertSave).not.toHaveBeenCalled();
    expect(mocks.insertShopGiftMail).not.toHaveBeenCalled();
  });

  it("차감 단계에서 중복으로 판정돼도 우편을 다시 넣지 않는다", async () => {
    mocks.spend.mockResolvedValue({ ok: true, coins: 4_600, duplicate: true });

    expect(await gift()).toEqual({
      ok: true,
      coins: 4_600,
      totalPrice: 400,
      duplicate: true,
    });
    expect(mocks.insertShopGiftMail).not.toHaveBeenCalled();
  });
});
