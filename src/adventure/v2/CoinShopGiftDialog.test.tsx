// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoinShopGiftDialog, shopGiftErrorMessage } from "./CoinShopGiftDialog";

const onSent = vi.fn();
const onClose = vi.fn();

function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse((call[1] as RequestInit).body as string) as Record<
    string,
    unknown
  >;
}

function fillRecipient(name = "또바기") {
  fireEvent.change(screen.getByLabelText("받는 사람"), {
    target: { value: name },
  });
}

function sendButton() {
  return screen.getByRole("button", { name: /선물 보내기|보내는 중|코인 부족/ });
}

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CoinShopGiftDialog", () => {
  it("상품 이름으로 제목을 달고 취소·회수 불가를 알린다", () => {
    render(
      <CoinShopGiftDialog
        itemId="rename_permit"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "개명 허가증 선물하기" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "선물은 받는 분의 우편함으로 도착합니다. 보낸 선물은 취소하거나 되돌릴 수 없습니다.",
      ),
    ).toBeTruthy();
  });

  it("받는 사람을 적기 전에는 보낼 수 없다", () => {
    render(
      <CoinShopGiftDialog
        itemId="rename_permit"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );

    expect((sendButton() as HTMLButtonElement).disabled).toBe(true);
    fillRecipient();
    expect((sendButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("가방 상품은 보유 코인으로 살 수 있는 만큼만 수량을 받는다", () => {
    render(
      <CoinShopGiftDialog
        itemId="rename_permit"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );

    const quantity = screen.getByLabelText("선물 수량") as HTMLInputElement;
    expect(quantity.max).toBe("2");
    fillRecipient();
    fireEvent.change(quantity, { target: { value: "3" } });
    expect((sendButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(quantity, { target: { value: "2" } });
    expect((sendButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("한 번짜리 상품과 한도 상품은 수량 칸이 없다", () => {
    render(
      <CoinShopGiftDialog
        itemId="growth_leap_package"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );

    expect(screen.queryByLabelText("선물 수량")).toBeNull();
  });

  it("코인이 모자라면 보내기 단추가 코인 부족으로 막힌다", () => {
    render(
      <CoinShopGiftDialog
        itemId="growth_leap_package"
        coins={700}
        onSent={onSent}
        onClose={onClose}
      />,
    );
    fillRecipient();

    const button = screen.getByRole("button", { name: "코인 부족" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("보내면 요청을 한 번 하고 새 잔액과 알림 문구를 넘긴다", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        ok: true,
        coins: 200,
        itemId: "rename_permit",
        itemName: "개명 허가증",
        quantity: 2,
        totalPrice: 800,
        recipientName: "또바기",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <CoinShopGiftDialog
        itemId="rename_permit"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );
    fillRecipient("  또바기 ");
    fireEvent.change(screen.getByLabelText("선물 수량"), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByLabelText("한마디 (선택)"), {
      target: { value: "잘 쓰세요" },
    });

    fireEvent.click(sendButton());

    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(onSent).toHaveBeenCalledWith(
      200,
      "✓ 또바기 님에게 개명 허가증 2개를 선물했습니다.",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(call[0]).toBe("/api/v2/museun-coin-shop/gift");
    expect(bodyOf(call)).toMatchObject({
      itemId: "rename_permit",
      quantity: 2,
      recipientName: "또바기",
      message: "잘 쓰세요",
    });
    expect(String(bodyOf(call).purchaseId)).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
  });

  it("수량이 1로 고정된 상품의 알림에는 개수를 적지 않는다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          ok: true,
          coins: 200,
          itemName: "성장 도약 패키지",
          quantity: 1,
          recipientName: "또바기",
        }),
      ),
    );
    render(
      <CoinShopGiftDialog
        itemId="growth_leap_package"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );
    fillRecipient();

    fireEvent.click(sendButton());

    await waitFor(() =>
      expect(onSent).toHaveBeenCalledWith(
        200,
        "✓ 또바기 님에게 성장 도약 패키지를 선물했습니다.",
      ),
    );
  });

  it("거절되면 사유를 보여 주고 창을 닫지 않는다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { ok: false, error: "recipient_gift_pending" },
          { status: 409 },
        ),
      ),
    );
    render(
      <CoinShopGiftDialog
        itemId="growth_leap_package"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );
    fillRecipient();

    fireEvent.click(sendButton());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "이 모험가의 우편함에 같은 선물이 이미 있습니다.",
    );
    expect(onSent).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("응답을 받지 못해 다시 보낼 때는 같은 요청 번호를 쓴다", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(
        Response.json({
          ok: true,
          coins: 600,
          itemName: "개명 허가증",
          quantity: 1,
          recipientName: "또바기",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <CoinShopGiftDialog
        itemId="rename_permit"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );
    fillRecipient();

    fireEvent.click(sendButton());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "선물을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.",
    );
    fireEvent.click(sendButton());
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));

    expect(bodyOf(fetchMock.mock.calls[0]).purchaseId).toBe(
      bodyOf(fetchMock.mock.calls[1]).purchaseId,
    );
  });

  it("거절된 뒤 내용을 고쳐 보내면 새 요청 번호를 쓴다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { ok: false, error: "recipient_not_found" },
          { status: 404 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({
          ok: true,
          coins: 600,
          itemName: "개명 허가증",
          quantity: 1,
          recipientName: "또바기",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <CoinShopGiftDialog
        itemId="rename_permit"
        coins={1_000}
        onSent={onSent}
        onClose={onClose}
      />,
    );
    fillRecipient("또바끼");

    fireEvent.click(sendButton());
    await screen.findByRole("alert");
    fillRecipient("또바기");
    fireEvent.click(sendButton());
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));

    expect(bodyOf(fetchMock.mock.calls[0]).purchaseId).not.toBe(
      bodyOf(fetchMock.mock.calls[1]).purchaseId,
    );
  });
});

describe("shopGiftErrorMessage", () => {
  it.each([
    ["recipient_not_found", "그 이름의 모험가를 찾을 수 없습니다."],
    ["self_gift", "자신에게는 선물할 수 없습니다."],
    ["cannot_gift", "이 모험가에게는 선물할 수 없습니다."],
    [
      "recipient_monthly_limit",
      "이 모험가는 이번 달 회복약 세트를 모두 받았습니다.",
    ],
    ["recipient_already_owned", "이 모험가는 이미 가지고 있는 상품입니다."],
    [
      "recipient_gift_pending",
      "이 모험가의 우편함에 같은 선물이 이미 있습니다.",
    ],
    ["insufficient_coins", "무슨 코인이 부족합니다."],
    ["trade_suspended", "거래가 제한된 계정이 있어 선물할 수 없습니다."],
    [
      "ugc consent required",
      "커뮤니티 운영정책에 동의한 뒤 한마디를 적을 수 있습니다.",
    ],
    ["message_too_long", "한마디는 200자까지 적을 수 있습니다."],
    ["something_else", "선물을 보내지 못했습니다."],
    [undefined, "선물을 보내지 못했습니다."],
  ])("%s", (error, message) => {
    expect(shopGiftErrorMessage(error)).toBe(message);
  });
});
