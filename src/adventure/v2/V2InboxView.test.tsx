import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  MUSEUN_ADMIN_GIFT_ITEM_IDS,
  MUSEUN_CASH_ITEMS,
} from "@/adventure/data/v2/museunCashItems";
import {
  inboxActionErrorLabel,
  type InboxItem,
} from "@/adventure/marketplace/api";
import {
  inboxClaimErrorLabel,
  InboxMailCard,
  MailDetailModal,
  shopGiftClaimNotes,
} from "./V2InboxView";

function inboxItem(overrides: Partial<InboxItem> = {}): InboxItem {
  return {
    id: 1,
    kind: "user_message",
    payload: { text: "새 쪽지입니다." },
    message: null,
    listingId: null,
    fromName: "보낸사람",
    recipientName: "받는사람",
    direction: "received",
    createdAt: "2026-08-09T00:00:00.000Z",
    readAt: null,
    claimedAt: null,
    hasReward: false,
    claimState: "none",
    ...overrides,
  };
}

describe("우편 거래 정지 오류", () => {
  it("유저 발송과 제한된 수령에 공통 사유와 기간 안내를 사용한다", () => {
    const message = inboxActionErrorLabel(
      {
        error: "trade_suspended",
        reason: "비정상 거래 조사",
        expiresAt: "2026-08-23T00:00:00.000Z",
        permanent: false,
      },
      403,
    );

    expect(message).toContain("거래 이용 제한");
    expect(message).toContain("비정상 거래 조사");
  });

  it("기존 수령 오류 코드는 발송용 번역 없이 원문을 유지한다", () => {
    expect(inboxClaimErrorLabel({ error: "no_unclaimed" }, 404)).toBe(
      "no_unclaimed",
    );
    expect(inboxClaimErrorLabel({ error: "inventory_full" }, 409)).toBe(
      "inventory_full",
    );
  });

  it("수령 응답이 JSON이 아니면 기존 상태 코드 fallback을 정확히 유지한다", () => {
    expect(inboxClaimErrorLabel(null, 500)).toBe("수령 실패 (500)");
  });
});

describe("MailDetailModal 장문 가독성", () => {
  it("넓은 모달과 분리된 스크롤 본문에 여유 있는 줄간격을 사용한다", () => {
    const item = inboxItem({
      payload: { text: "첫 문단입니다.\n\n두 번째 문단도 충분히 길게 표시합니다." },
      readAt: "2026-08-09T00:01:00.000Z",
      claimedAt: "2026-08-09T00:01:00.000Z",
    });

    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item,
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("max-w-2xl");
    expect(html).toContain("max-h-[calc(100dvh-2rem)]");
    expect(html).toContain("overflow-y-auto");
    expect(html).toContain("leading-7");
    expect(html).toContain("첫 문단입니다");
    expect(html).toContain("두 번째 문단도 충분히 길게 표시합니다.");
    expect(html).toContain("우편 삭제");
  });

  it("길드 쪽지는 길드 이름과 본문, 신고 메뉴를 함께 표시한다", () => {
    const item = inboxItem({
      kind: "guild_message",
      payload: { text: "오늘 밤 토벌전 모여요", guild_id: 7, guild_name: "새벽별" },
      fromName: "길마",
    });

    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item,
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("길드 쪽지 · 새벽별");
    expect(html).toContain("오늘 밤 토벌전 모여요");
    expect(html).toContain("길마 신고 및 차단 메뉴");
  });

  it("상점 선물은 보낸 사람의 한마디와 상품, 신고 메뉴를 함께 표시한다", () => {
    const item = inboxItem({
      kind: "shop_gift",
      payload: { item_id: "rename_permit", quantity: 2 },
      message: "잘 쓰세요",
      fromName: "보내는이",
      hasReward: true,
      claimState: "claimable",
    });

    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item,
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("잘 쓰세요");
    expect(html).toContain("개명 허가증 x2");
    expect(html).toContain("보내는이 신고 및 차단 메뉴");
  });

  it("한마디가 없는 상점 선물은 누가 보냈는지 알리고 신고 메뉴를 두지 않는다", () => {
    const item = inboxItem({
      kind: "shop_gift",
      payload: { item_id: "growth_leap_package", quantity: 1 },
      message: null,
      fromName: "보내는이",
      hasReward: true,
      claimState: "claimable",
    });

    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item,
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("보내는이 님이 선물을 보냈습니다.");
    expect(html).toContain("성장 도약 패키지 x1");
    expect(html).not.toContain("신고 및 차단 메뉴");
  });

  it("내가 보낸 상점 선물은 받는 사람을 알려 준다", () => {
    const item = inboxItem({
      kind: "shop_gift",
      payload: { item_id: "rename_permit", quantity: 1 },
      message: null,
      fromName: "나",
      recipientName: "또바기",
      direction: "sent",
    });

    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item,
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("또바기 님에게 선물을 보냈습니다.");
  });

  it("읽음 처리 실패를 상세 모달 안에서 안내한다", () => {
    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item: inboxItem(),
        busy: false,
        readError: "읽음 처리 실패 (503)",
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("읽음 처리 실패 (503)");
  });

  it("운영자 우편의 요리 재료 이름과 수량을 표시한다", () => {
    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item: inboxItem({
          kind: "admin_gift",
          payload: {
            cookingIngredients: [
              { ingredientId: "farm:wheat", count: 4 },
              { ingredientId: "fishing:catch_legendary", count: 1 },
              { ingredientId: "pantry:salt", count: 2 },
              { ingredientId: "processed:flour", count: 3 },
            ],
          },
          hasReward: true,
          claimState: "claimable",
        }),
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("밀 x4");
    expect(html).toContain("전설의 어획물 x1");
    expect(html).toContain("소금 x2");
    expect(html).toContain("밀가루 x3");
  });

  it("운영자 우편의 숙련 증서 수량을 표시한다", () => {
    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item: inboxItem({
          kind: "admin_gift",
          payload: { masteryCertificates: 750 },
          hasReward: true,
          claimState: "claimable",
        }),
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("숙련 증서 x750");
  });

  it("생활 축제 순위 보상을 축제 증표로 표시한다", () => {
    const html = renderToStaticMarkup(
      createElement(MailDetailModal, {
        item: inboxItem({
          kind: "season_reward",
          payload: { season: "life_festival", coins: 30, rank: 5 },
          hasReward: true,
          claimState: "claimable",
        }),
        busy: false,
        onClose: vi.fn(),
        onClaim: vi.fn(),
        onRespondInvite: vi.fn(),
        onBlocked: vi.fn(),
        onDelete: vi.fn(),
      }),
    );

    expect(html).toContain("축제 증표 x30");
  });
});

describe("InboxMailCard 상태 표시", () => {
  it("길드 자금으로 보낸 지원품은 운영자 우편이 아닌 길드 지원품으로 표시한다", () => {
    const html = renderToStaticMarkup(createElement(InboxMailCard, {
      ...handlers,
      item: inboxItem({ kind: "admin_gift", payload: { source: "guild_weekly_supplies", staminaPotions: 3 }, message: "길드 지원품", hasReward: true, claimState: "claimable" }),
    }));
    expect(html).toContain("길드 지원품");
    expect(html).not.toContain("운영자 우편");
  });
  const handlers = {
    busy: false,
    onOpen: vi.fn(),
    onClaim: vi.fn(),
    onRespondInvite: vi.fn(),
    onDelete: vi.fn(),
  };

  it("사람이 보낸 우편은 카드 맨 앞에 보낸 사람의 프사를 보여 준다", () => {
    const html = renderToStaticMarkup(
      createElement(InboxMailCard, {
        ...handlers,
        item: inboxItem({
          person: { name: "모험가", avatar: "female2", profileBorder: null },
        }),
      }),
    );

    expect(html).toContain("ui-row-thumb");
  });

  it("보낸 사람 정보가 없는 우편에는 프사 자리를 만들지 않는다", () => {
    const html = renderToStaticMarkup(
      createElement(InboxMailCard, { ...handlers, item: inboxItem() }),
    );

    expect(html).not.toContain("ui-row-thumb");
  });

  it("미확인 받은 우편을 중립 다크 강조 표면과 굵은 글씨로 표시한다", () => {
    const html = renderToStaticMarkup(
      createElement(InboxMailCard, {
        ...handlers,
        item: inboxItem(),
      }),
    );

    expect(html).toContain("bg-amber-50");
    expect(html).toContain("dark:bg-zinc-800");
    expect(html).not.toContain("dark:bg-amber-950");
    expect(html).toContain("font-semibold");
  });

  it("읽었지만 받지 않은 보상 우편에 미수령 상태와 수령 버튼을 남긴다", () => {
    const html = renderToStaticMarkup(
      createElement(InboxMailCard, {
        ...handlers,
        item: inboxItem({
          kind: "admin_gift",
          payload: { gold: 500 },
          message: "선물",
          readAt: "2026-08-09T00:01:00.000Z",
          hasReward: true,
          claimState: "claimable",
        }),
      }),
    );

    expect(html).toContain("미수령");
    expect(html).toContain(">수령<");
    expect(html).not.toContain("font-semibold text-zinc-800");
  });

  it("수령을 마친 우편에는 미수령 표시와 수령 버튼이 없다", () => {
    const html = renderToStaticMarkup(
      createElement(InboxMailCard, {
        ...handlers,
        item: inboxItem({
          kind: "admin_gift",
          payload: { gold: 500 },
          message: "선물",
          readAt: "2026-08-09T00:01:00.000Z",
          claimedAt: "2026-08-09T00:02:00.000Z",
          hasReward: true,
          claimState: "claimable",
        }),
      }),
    );

    expect(html).not.toContain("미수령");
    expect(html).not.toContain(">수령<");
    expect(html).toContain('aria-label="보낸사람님의 운영자 우편 삭제"');
  });

  it("미완료 받은 우편과 보낸 우편에는 삭제 버튼을 표시하지 않는다", () => {
    const pending = renderToStaticMarkup(
      createElement(InboxMailCard, {
        ...handlers,
        item: inboxItem({
          kind: "admin_gift",
          payload: { gold: 500 },
          message: "선물",
          readAt: "2026-08-09T00:01:00.000Z",
          claimedAt: null,
          hasReward: true,
          claimState: "claimable",
        }),
      }),
    );
    const sent = renderToStaticMarkup(
      createElement(InboxMailCard, {
        ...handlers,
        item: inboxItem({
          direction: "sent",
          readAt: "2026-08-09T00:01:00.000Z",
          claimedAt: "2026-08-09T00:01:00.000Z",
        }),
      }),
    );

    expect(pending).not.toContain("우편 삭제");
    expect(sent).not.toContain("우편 삭제");
  });
});

describe("상점 선물 수령 안내", () => {
  it("가방에 들어가지 않는 선물은 따로 알린다", () => {
    expect(
      shopGiftClaimNotes({ growthLeapActivated: true, badgeStandGranted: true }),
    ).toEqual({
      parts: ["+성장 도약 패키지 성장 의뢰 시작", "+대표 배지 전시대"],
      skippedNotice: null,
    });
  });

  it("이미 가진 선물이 남았으면 우편함에 남겼다고 알린다", () => {
    expect(shopGiftClaimNotes({ skippedIds: [3] })).toEqual({
      parts: [],
      skippedNotice:
        "이미 가지고 있는 상품의 선물은 우편함에 남겨 두었습니다. 문의로 알려 주세요.",
    });
  });

  it("상점 선물이 없는 수령에는 아무것도 더하지 않는다", () => {
    expect(shopGiftClaimNotes({})).toEqual({ parts: [], skippedNotice: null });
  });
});

describe("우편 보상 품목 이름", () => {
  it("상점에서 팔지 않는 품목도 ID가 아니라 이름으로 보인다", () => {
    const unnamed = MUSEUN_ADMIN_GIFT_ITEM_IDS.filter((itemId) => {
      const html = renderToStaticMarkup(
        createElement(InboxMailCard, {
          item: inboxItem({
            kind: "admin_gift",
            payload: { cashItems: [{ itemId, count: 1 }] },
            hasReward: true,
            claimState: "claimable",
          }),
          busy: false,
          onOpen: vi.fn(),
          onClaim: vi.fn(),
          onRespondInvite: vi.fn(),
          onDelete: vi.fn(),
        }),
      );
      return !html.includes(MUSEUN_CASH_ITEMS[itemId].name) || html.includes(itemId);
    });
    expect(unnamed).toEqual([]);
  });
});
