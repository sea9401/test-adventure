import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CASH_ITEM_ART_PATHS,
  CASH_ITEM_DETAIL_BODY_CLASS,
  CASH_ITEM_DETAIL_HEADER_CLASS,
  CASH_ITEM_DETAIL_OVERLAY_CLASS,
  CASH_ITEM_DETAIL_PANEL_CLASS,
  CASH_ITEM_PURCHASE_CONFIRM_OVERLAY_CLASS,
  COSMETIC_RARITY_DISPLAY_ORDER,
  SHOP_ITEM_GROUPS,
  bundlePurchaseUsesFixedQuantity,
  limitedBundlePurchaseState,
  seasonPassPremiumSummary,
  supportBenefitsForItem,
  sortCosmeticPreviewEntries,
  visibleShopItemIds,
  MuseunCoinShopView,
} from "./MuseunCoinShopView";
import { MUSEUN_COIN_PACKAGES } from "@/adventure/data/v2/adventureSupport";
import { MUSEUN_SHOP_ITEM_IDS } from "@/adventure/data/v2/museunCashItems";

describe("무슨 코인 상점 상품 그룹", () => {
  it("충전 패키지는 서버 카탈로그의 원화 가격을 표시한다", () => {
    expect(MUSEUN_COIN_PACKAGES.map((item) => item.priceKrw)).toEqual([
      10_000,
      20_000,
      30_000,
      50_000,
    ]);
  });
  it("상점에 열여섯 상품을 노출하고 모두 그림이 있다", () => {
    const shopItemIds = SHOP_ITEM_GROUPS.flatMap((group) => group.itemIds);

    expect(shopItemIds).toHaveLength(16);
    expect([...shopItemIds].sort()).toEqual([...MUSEUN_SHOP_ITEM_IDS].sort());
    expect(shopItemIds).toContain("monthly_stamina_potion_bundle");
    expect(shopItemIds).toContain("growth_leap_package");
    expect(shopItemIds).toContain("profile_badge_display_stand");
    for (const itemId of shopItemIds) {
      // 모험 주화 상품 넷은 주화 그림 하나를 같이 쓴다.
      expect(CASH_ITEM_ART_PATHS[itemId]).toBe(
        itemId.startsWith("adventure_coin_")
          ? "/images/items/cash/adventure_coin.svg"
          : `/images/items/cash/${itemId}.svg`,
      );
    }
  });

  it("상품을 모험 지원·꾸미기·프로필·계정·모험 주화 네 탭으로 나눈다", () => {
    expect(
      SHOP_ITEM_GROUPS.map((group) => ({
        id: group.id,
        title: group.title,
        itemIds: [...group.itemIds],
      })),
    ).toEqual([
      {
        id: "support",
        title: "모험 지원",
        itemIds: [
          "adventure_support_premium_30d",
          "adventure_support_30d",
          "season_pass_premium",
          "monthly_stamina_potion_bundle",
          "growth_leap_package",
        ],
      },
      {
        id: "cosmetic",
        title: "꾸미기",
        itemIds: [
          "chroma_name_box",
          "profile_border_box",
          "chat_badge_box",
          "cosmetic_extension_30d",
        ],
      },
      {
        id: "profile",
        title: "프로필·계정",
        itemIds: [
          "profile_badge_display_stand",
          "rename_permit",
          "profile_image_permit",
        ],
      },
      {
        id: "adventure_coin",
        title: "모험 주화",
        itemIds: [
          "adventure_coin_500",
          "adventure_coin_1000",
          "adventure_coin_3000",
          "adventure_coin_5000",
        ],
      },
    ]);
  });

  it("시즌이 없으면 프리미엄 패스를, 첫 시즌이 시작하면 성장 도약 패키지를 숨긴다", () => {
    const support = SHOP_ITEM_GROUPS[0].itemIds;

    expect(
      visibleShopItemIds(support, { seasonActive: false, growthLeapClosed: false }),
    ).toEqual([
      "adventure_support_premium_30d",
      "adventure_support_30d",
      "monthly_stamina_potion_bundle",
      "growth_leap_package",
    ]);
    expect(
      visibleShopItemIds(support, { seasonActive: true, growthLeapClosed: true }),
    ).toEqual([
      "adventure_support_premium_30d",
      "adventure_support_30d",
      "season_pass_premium",
      "monthly_stamina_potion_bundle",
    ]);
  });

  it("모든 상품은 한 탭에만 속한다", () => {
    const shopItemIds = SHOP_ITEM_GROUPS.flatMap((group) => group.itemIds);

    expect(new Set(shopItemIds).size).toBe(shopItemIds.length);
  });

  it("월간 한도와 평생 구매 여부를 구매 차단 상태로 바꾼다", () => {
    const base = {
      monthlyStaminaBundle: { purchases: 0, remaining: 3, limit: 3 },
      growthLeapPackage: { owned: false },
      seasonPassPremium: { owned: false },
    };
    expect(
      limitedBundlePurchaseState("monthly_stamina_potion_bundle", {
        ...base,
        monthlyStaminaBundle: { purchases: 2, remaining: 1, limit: 3 },
      }),
    ).toEqual({ label: "이번 달 2/3회 구매", blocked: false });
    expect(
      limitedBundlePurchaseState("monthly_stamina_potion_bundle", {
        ...base,
        monthlyStaminaBundle: { purchases: 3, remaining: 0, limit: 3 },
      }),
    ).toEqual({ label: "이번 달 구매 완료 (3/3)", blocked: true });
    expect(
      limitedBundlePurchaseState("growth_leap_package", {
        ...base,
        growthLeapPackage: { owned: true },
      }),
    ).toEqual({ label: "계정 구매 완료", blocked: true });
  });

  it("시즌 패스 프리미엄은 시즌마다 한 번만 살 수 있다", () => {
    const base = {
      monthlyStaminaBundle: { purchases: 0, remaining: 3, limit: 3 },
      growthLeapPackage: { owned: false },
      seasonPassPremium: { owned: false },
    };
    expect(limitedBundlePurchaseState("season_pass_premium", base)).toEqual({
      label: "시즌마다 1회",
      blocked: false,
    });
    expect(
      limitedBundlePurchaseState("season_pass_premium", {
        ...base,
        seasonPassPremium: { owned: true },
      }),
    ).toEqual({ label: "이번 시즌 구매 완료", blocked: true });
    expect(limitedBundlePurchaseState("adventure_coin_500", base)).toBeNull();
  });

  it("패키지·모험 주화·시즌 패스는 구매 확인에서 수량을 1개로 고정한다", () => {
    expect(bundlePurchaseUsesFixedQuantity("monthly_stamina_potion_bundle")).toBe(true);
    expect(bundlePurchaseUsesFixedQuantity("growth_leap_package")).toBe(true);
    expect(bundlePurchaseUsesFixedQuantity("adventure_coin_500")).toBe(true);
    expect(bundlePurchaseUsesFixedQuantity("season_pass_premium")).toBe(true);
    expect(bundlePurchaseUsesFixedQuantity("rename_permit")).toBe(false);
  });

  it("프리미엄 패스 상세에 한 시즌에 받는 것을 보상표에서 계산해 적는다", () => {
    expect(seasonPassPremiumSummary()).toEqual([
      "모험 주화 2,000",
      "마법부여서 10장",
      "귀속 스태미나 회복약 30개",
      "숙련 증서 500개",
      "룬 조각 100개",
      "문장 상자 8개",
      "품질 재굴림권 2장",
      "월간 모험 지원 14일",
    ]);
  });

  it("프리미엄 상세에는 합산하지 않은 전용 혜택과 연장권 지급을 표시한다", () => {
    const labels = supportBenefitsForItem(
      "adventure_support_premium_30d",
    ).map((benefit) => benefit.label);

    expect(labels).toEqual([
      "최대 에너지 4,000 증가 (기본 2,000 → 6,000)",
      "에너지 회복량 30% 증가",
      "거래소 등록 20개 추가",
      "거래소 수수료 5%로 감소",
      "일괄 전투 최대 100회",
      "자동 채집 다음 작업 예약 1건",
      "전투 프리셋 10칸 추가",
      "숙련의 탑 입장 스태미나 200 면제 (하루 한 번 내는 비용)",
      "꾸미기 30일 연장권 2개 지급",
    ]);
  });

  it("일반 지원권 상세에는 숙련의 탑 면제와 연장권이 없다", () => {
    const labels = supportBenefitsForItem("adventure_support_30d").map(
      (benefit) => benefit.label,
    );

    expect(labels).toEqual([
      "최대 에너지 1,000 증가 (기본 2,000 → 3,000)",
      "에너지 회복량 20% 증가",
      "거래소 등록 10개 추가",
      "거래소 수수료 5%로 감소",
      "일괄 전투 최대 50회",
      "자동 채집 다음 작업 예약 1건",
      "전투 프리셋 10칸 추가",
    ]);
  });

  it("꾸미기 획득 목록을 전설부터 일반까지 등급순으로 정렬한다", () => {
    const entries = [
      { name: "일반", rarity: "common" as const },
      { name: "희귀", rarity: "rare" as const },
      { name: "전설", rarity: "legendary" as const },
      { name: "영웅", rarity: "epic" as const },
    ];

    expect(COSMETIC_RARITY_DISPLAY_ORDER).toEqual([
      "legendary",
      "epic",
      "rare",
      "common",
    ]);
    expect(
      sortCosmeticPreviewEntries(entries).map((entry) => entry.rarity),
    ).toEqual(["legendary", "epic", "rare", "common"]);
    expect(entries.map((entry) => entry.rarity)).toEqual([
      "common",
      "rare",
      "legendary",
      "epic",
    ]);
  });

  it("모바일 상품 상세는 화면 안에 머물고 헤더를 고정한 채 본문만 스크롤한다", () => {
    expect(CASH_ITEM_DETAIL_OVERLAY_CLASS).toContain("items-start");
    expect(CASH_ITEM_DETAIL_OVERLAY_CLASS).toContain("overflow-y-auto");
    expect(CASH_ITEM_DETAIL_PANEL_CLASS).toContain("100dvh");
    expect(CASH_ITEM_DETAIL_PANEL_CLASS).toContain("overflow-hidden");
    expect(CASH_ITEM_DETAIL_HEADER_CLASS).toContain("shrink-0");
    expect(CASH_ITEM_DETAIL_BODY_CLASS).toContain("overflow-y-auto");
  });

  it("구매 확인 창은 모바일 바텀시트로 표시하고 상품 상세보다 위에 둔다", () => {
    expect(CASH_ITEM_PURCHASE_CONFIRM_OVERLAY_CLASS).toContain("items-end");
    expect(CASH_ITEM_PURCHASE_CONFIRM_OVERLAY_CLASS).toContain("sm:items-center");
    expect(CASH_ITEM_PURCHASE_CONFIRM_OVERLAY_CLASS).toContain("z-[110]");
  });
});

describe("무슨 코인 상점 화면 문구", () => {
  it("결제 심사와 실제 판매 화면에 미리보기 안내를 표시하지 않는다", () => {
    const html = renderToStaticMarkup(createElement(MuseunCoinShopView));

    expect(html).toContain("무슨 코인 상점");
    expect(html).not.toContain("미리보기");
    expect(html).not.toContain("관리자 전용");
  });
});
