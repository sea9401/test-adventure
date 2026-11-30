"use client";

import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MUSEUN_CASH_ITEMS,
  type MuseunShopItemId,
} from "@/adventure/data/v2/museunCashItems";
import { maxMuseunShopGiftQuantity } from "@/adventure/data/v2/museunShopGift";
import { Button } from "@/components/ui/Button";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { USER_MESSAGE_MAX_LENGTH } from "@/lib/inbox-config";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useModalA11y } from "@/lib/useModalA11y";

// 상점 상품 선물 창 — 받는 사람·수량·한마디를 받아 /api/v2/museun-coin-shop/gift 로 보낸다.
// 모양은 구매 확인 창(MuseunCoinShopView 의 CashItemPurchaseConfirmDialog)을 따른다.

// 구매 확인 창과 같은 오버레이. 그 파일이 이 컴포넌트를 가져다 쓰므로 값을 따로 둔다.
const OVERLAY_CLASS =
  "fixed inset-0 z-[110] flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center";
const FIELD_CLASS =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100";
const STEP_BUTTON_CLASS =
  "ui-game-button flex size-8 items-center justify-center rounded-md border border-zinc-300 bg-white font-bold text-zinc-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200";

const SEND_FAILED = "선물을 보내지 못했습니다.";

export function shopGiftErrorMessage(error: string | undefined): string {
  switch (error) {
    case "recipient_not_found":
      return "그 이름의 모험가를 찾을 수 없습니다.";
    case "self_gift":
      return "자신에게는 선물할 수 없습니다.";
    case "cannot_gift":
      return "이 모험가에게는 선물할 수 없습니다.";
    case "recipient_monthly_limit":
      return "이 모험가는 이번 달 회복약 세트를 모두 받았습니다.";
    case "recipient_already_owned":
      return "이 모험가는 이미 가지고 있는 상품입니다.";
    case "recipient_gift_pending":
      return "이 모험가의 우편함에 같은 선물이 이미 있습니다.";
    case "insufficient_coins":
      return "무슨 코인이 부족합니다.";
    case "trade_suspended":
      return "거래가 제한된 계정이 있어 선물할 수 없습니다.";
    case "ugc consent required":
      return "커뮤니티 운영정책에 동의한 뒤 한마디를 적을 수 있습니다.";
    case "message_too_long":
      return `한마디는 ${USER_MESSAGE_MAX_LENGTH}자까지 적을 수 있습니다.`;
    default:
      return SEND_FAILED;
  }
}

function newPurchaseId(): string {
  return crypto.randomUUID();
}

type GiftResponse = {
  ok?: boolean;
  error?: string;
  coins?: number;
  itemName?: string;
  quantity?: number;
  recipientName?: string;
};

/** 응답 본문은 대개 JSON 이지만 동의 요구처럼 글자만 오는 경우가 있다. */
async function readGiftResponse(res: Response): Promise<GiftResponse> {
  const text = await res.text().catch(() => "");
  try {
    return JSON.parse(text) as GiftResponse;
  } catch {
    return { ok: false, error: text.trim() || undefined };
  }
}

export function CoinShopGiftDialog({
  itemId,
  coins,
  onSent,
  onClose,
}: {
  itemId: MuseunShopItemId;
  coins: number;
  /** 선물이 끝났을 때 — 보낸 사람의 새 잔액과 알림에 띄울 문구. */
  onSent: (nextCoins: number, message: string) => void;
  onClose: () => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState(false);
  const closeIfIdle = useCallback(() => {
    if (!sending) onClose();
  }, [sending, onClose]);
  useEscapeKey(closeIfIdle);
  useModalA11y(contentRef);

  const item = MUSEUN_CASH_ITEMS[itemId];
  const fixedQuantity = maxMuseunShopGiftQuantity(itemId) === 1;
  const maxQuantity = Math.min(
    maxMuseunShopGiftQuantity(itemId),
    Math.floor(coins / item.coinPrice),
  );

  const [recipient, setRecipient] = useState("");
  const [quantityInput, setQuantityInput] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  // 같은 선물이 두 번 처리되지 않게 요청마다 번호를 붙인다. 응답을 못 받아 다시 누를 때는
  // 같은 번호로 보내고, 서버가 거절한 뒤 내용을 고치면 새 선물이므로 번호를 바꾼다.
  const purchaseIdRef = useRef<string | null>(null);
  const rejectedRef = useRef(false);
  const edited = useCallback(() => {
    if (rejectedRef.current) {
      purchaseIdRef.current = null;
      rejectedRef.current = false;
    }
    setError(null);
  }, []);

  const parsedQuantity = Number(quantityInput);
  const quantity = fixedQuantity
    ? Math.min(1, maxQuantity)
    : Number.isInteger(parsedQuantity) &&
        parsedQuantity >= 1 &&
        parsedQuantity <= maxQuantity
      ? parsedQuantity
      : 0;
  const totalPrice = item.coinPrice * quantity;
  const insufficient = maxQuantity === 0;
  const recipientName = recipient.trim();
  const canSend = !sending && quantity > 0 && recipientName.length > 0;

  const setClampedQuantity = useCallback(
    (next: number) => {
      const upperBound = Math.max(1, maxQuantity);
      setQuantityInput(
        String(Math.min(upperBound, Math.max(1, Math.floor(next) || 1))),
      );
      edited();
    },
    [edited, maxQuantity],
  );

  async function send() {
    if (!canSend) return;
    setSending(true);
    setError(null);
    purchaseIdRef.current ??= newPurchaseId();
    try {
      const res = await fetch("/api/v2/museun-coin-shop/gift", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          itemId,
          quantity,
          recipientName,
          message: note.trim(),
          purchaseId: purchaseIdRef.current,
        }),
      });
      const data = await readGiftResponse(res);
      if (!res.ok || !data.ok) {
        rejectedRef.current = true;
        setError(shopGiftErrorMessage(data.error));
        return;
      }
      const sentName = data.recipientName ?? recipientName;
      const sentItem = data.itemName ?? item.name;
      const sentQuantity = data.quantity ?? quantity;
      onSent(
        data.coins ?? Math.max(0, coins - totalPrice),
        fixedQuantity
          ? `✓ ${sentName} 님에게 ${sentItem}를 선물했습니다.`
          : `✓ ${sentName} 님에게 ${sentItem} ${sentQuantity.toLocaleString()}개를 선물했습니다.`,
      );
    } catch {
      // 응답을 받지 못했다 — 처리됐는지 알 수 없으므로 같은 번호로 다시 보낼 수 있게 둔다.
      setError(`${SEND_FAILED} 잠시 후 다시 시도해 주세요.`);
    } finally {
      setSending(false);
    }
  }

  return createPortal(
    <div
      className={OVERLAY_CLASS}
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) closeIfIdle();
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="coin-shop-gift-title"
        aria-describedby="coin-shop-gift-description"
        className={`${SURFACE_CARD} ui-modal-panel max-h-full w-full max-w-sm overflow-y-auto p-5 shadow-2xl`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
          무슨 코인 상품
        </p>
        <h2 id="coin-shop-gift-title" className="text-lg font-bold">
          {item.name} 선물하기
        </h2>

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="coin-shop-gift-recipient"
              className="text-sm font-semibold"
            >
              받는 사람
            </label>
            <input
              id="coin-shop-gift-recipient"
              type="text"
              autoComplete="off"
              placeholder="모험가 이름"
              value={recipient}
              disabled={sending}
              onChange={(event) => {
                setRecipient(event.target.value);
                edited();
              }}
              className={`${FIELD_CLASS} mt-1`}
            />
          </div>
          <div>
            <label
              htmlFor="coin-shop-gift-note"
              className="text-sm font-semibold"
            >
              한마디 (선택)
            </label>
            <textarea
              id="coin-shop-gift-note"
              rows={2}
              maxLength={USER_MESSAGE_MAX_LENGTH}
              value={note}
              disabled={sending}
              onChange={(event) => {
                setNote(event.target.value);
                edited();
              }}
              className={`${FIELD_CLASS} mt-1 resize-none`}
            />
          </div>
        </div>

        <div className={`${SURFACE_INSET} mt-4 space-y-2 p-3 text-sm`}>
          {!fixedQuantity ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500 dark:text-zinc-400">
                  상품 가격
                </span>
                <strong className="tabular-nums text-amber-700 dark:text-amber-300">
                  {item.coinPrice.toLocaleString()}코인
                </strong>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="coin-shop-gift-quantity"
                  className="text-zinc-500 dark:text-zinc-400"
                >
                  선물 수량
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="선물 수량 1개 줄이기"
                    disabled={sending || quantityInput === "1"}
                    onClick={() => setClampedQuantity((quantity || 1) - 1)}
                    className={STEP_BUTTON_CLASS}
                  >
                    −
                  </button>
                  <input
                    id="coin-shop-gift-quantity"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={Math.max(1, maxQuantity)}
                    step={1}
                    value={quantityInput}
                    disabled={sending}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => {
                      setQuantityInput(event.target.value);
                      edited();
                    }}
                    onBlur={() => setClampedQuantity(parsedQuantity)}
                    className="h-8 w-16 rounded-md border border-zinc-300 bg-white px-2 text-center font-bold tabular-nums text-zinc-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    aria-label="선물 수량 1개 늘리기"
                    disabled={
                      sending || maxQuantity === 0 || quantity >= maxQuantity
                    }
                    onClick={() => setClampedQuantity((quantity || 0) + 1)}
                    className={STEP_BUTTON_CLASS}
                  >
                    +
                  </button>
                </div>
              </div>
            </>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <span className="text-zinc-500 dark:text-zinc-400">총 결제액</span>
            <strong className="tabular-nums text-amber-700 dark:text-amber-300">
              {(fixedQuantity ? item.coinPrice : totalPrice).toLocaleString()}
              코인
            </strong>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-zinc-500 dark:text-zinc-400">현재 보유</span>
            <span className="font-medium tabular-nums">
              {coins.toLocaleString()}코인
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-2 dark:border-zinc-700">
            <span className="font-semibold">선물 후 잔액</span>
            <strong className="tabular-nums">
              {Math.max(0, coins - totalPrice).toLocaleString()}코인
            </strong>
          </div>
        </div>

        <p
          id="coin-shop-gift-description"
          className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400"
        >
          선물은 받는 분의 우편함으로 도착합니다. 보낸 선물은 취소하거나 되돌릴
          수 없습니다.
        </p>
        {error ? (
          <p
            role="alert"
            className="mt-2 text-sm font-semibold text-rose-600 dark:text-rose-400"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button size="md" disabled={sending} onClick={onClose}>
            취소
          </Button>
          <Button
            size="md"
            variant="warning"
            disabled={!canSend}
            onClick={() => void send()}
          >
            {sending ? "보내는 중…" : insufficient ? "코인 부족" : "선물 보내기"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
