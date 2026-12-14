import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ADVENTURE_COIN_FIXED_GOODS,
  ADVENTURE_COIN_RANDOM_POOL,
  ADVENTURE_COIN_SHOP_REFRESH_COSTS,
} from "@/adventure/data/v2/adventureCoinShop";
import {
  WEEKLY_COIN_CONTENTS,
  WEEKLY_PARTICIPATION_GOALS,
} from "@/adventure/data/v2/adventureCoinWeekly";
import {
  ADVENTURE_COIN_PRODUCT_IDS,
  MUSEUN_CASH_ITEMS,
  SEASON_PASS_PREMIUM_PRICE,
} from "@/adventure/data/v2/museunCashItems";
import {
  SEASON_PASS_MAX_LEVEL,
  SEASON_PASS_QUEST_XP,
  seasonPassRewards,
} from "@/adventure/data/v2/seasonPass";
import { EconomyContent } from "./content/economy";
import { QuestsContent } from "./content/quests";

const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("안내서: 모험 주화와 주화 상점", () => {
  const html = text(renderToStaticMarkup(<EconomyContent />));

  it("주간 콘텐츠의 참여 기준과 순위 보너스를 실제 값으로 적는다", () => {
    expect(html).toContain("모험 주화와 주화 상점");
    for (const content of WEEKLY_COIN_CONTENTS) {
      const [first, second] = WEEKLY_PARTICIPATION_GOALS[content];
      expect(html).toMatch(new RegExp(`${first}(회|판|층)`));
      expect(html).toMatch(new RegExp(`${second}(회|판|층)`));
    }
    expect(html).toContain("1위 250, 2~3위 150, 4~10위 100");
    expect(html).toContain("1위 150, 2~3위 100, 4~10위 50");
    expect(html).toContain("11~30위 50");
    expect(html).toContain("월요일 0시");
  });

  it("숙련의 탑 순위는 같은 층이면 전투 시간이 짧은 순이라고 적는다", () => {
    expect(html).toContain("층이 같으면 그 층을 가장 짧은 전투 시간(틱)에 깬 기록이 앞섭니다");
  });

  it("고정 상품의 값과 재고, 새로고침 값을 실제 값으로 적는다", () => {
    for (const good of ADVENTURE_COIN_FIXED_GOODS) {
      expect(html).toContain(good.name);
      expect(html).toContain(`${good.price.toLocaleString("ko-KR")}주화`);
    }
    expect(html).toContain("시즌 한정 칭호");
    expect(html).toContain(
      ADVENTURE_COIN_SHOP_REFRESH_COSTS.filter((cost) => cost > 0).join(", "),
    );
    expect(html).toContain("협동 주화만은 일반 재료라 거래할 수 있습니다");
  });

  it("오늘의 상품 후보 전부와 뽑히는 확률을 적는다", () => {
    expect(ADVENTURE_COIN_RANDOM_POOL).toHaveLength(14);
    for (const good of ADVENTURE_COIN_RANDOM_POOL) {
      expect(html).toContain(good.name);
    }
    expect(html).toContain("후보 14종 가운데 서로 다른 3종이 같은 확률로");
    // 한 후보가 한 진열에 나올 확률 3/14
    expect(html).toContain("21.4%");
  });

  it("품질 재굴림권의 규칙을 적는다", () => {
    expect(html).toContain("품질 재굴림권");
    expect(html).toContain("지금 품질 이상에서만");
    expect(html).toContain("품질 100%인 장비에는 쓸 수 없습니다");
    expect(html).toContain("강화 단계와 마법부여는 그대로");
  });

  it("무슨 코인 상점의 주화 상품과 선물할 수 없는 상품, 성장 도약 판매 종료를 적는다", () => {
    for (const id of ADVENTURE_COIN_PRODUCT_IDS) {
      expect(html).toContain(MUSEUN_CASH_ITEMS[id].name);
    }
    expect(html).toContain("시즌 패스 프리미엄과 모험 주화 상품은 선물할 수 없습니다");
    expect(html).toContain("2027년 1월 4일부터 판매하지 않습니다");
  });
});

describe("안내서: 시즌 패스", () => {
  const html = text(renderToStaticMarkup(<QuestsContent />));

  it("기간, 경험치, 단계 수를 실제 값으로 적는다", () => {
    expect(html).toContain("시즌 패스");
    expect(html).toContain("첫 시즌은 2026년 12월 14일 0시에 시작해 시작 주를 여유 주로 더한 9주 동안");
    expect(html).toContain("그 뒤 시즌은 8주마다");
    expect(html).toContain(`경험치 ${SEASON_PASS_QUEST_XP.daily}`);
    expect(html).toContain(`경험치 ${SEASON_PASS_QUEST_XP.weekly}`);
    expect(html).toContain(`${SEASON_PASS_MAX_LEVEL}단계`);
  });

  it("줄마다 단계 보상과 프리미엄 값을 적는다", () => {
    expect(html).toContain(`주화 ${seasonPassRewards("basic", 1).coins}`);
    expect(html).toContain(`주화 ${seasonPassRewards("premium", 1).coins}`);
    expect(html).toContain(`주화 ${seasonPassRewards("basic", 51).coins}`);
    expect(html).toContain(`주화 ${seasonPassRewards("premium", 51).coins}`);
    expect(html).toContain("품질 재굴림권 1장");
    expect(html).toContain("월간 모험 지원 7일");
    expect(html).toContain(`${SEASON_PASS_PREMIUM_PRICE.toLocaleString("ko-KR")} 무슨 코인`);
    expect(html).toContain("지나온 단계의 프리미엄 보상");
  });

  it("신규 모험가 줄의 대상과 보상, 수령 기한을 적는다", () => {
    expect(html).toContain("6차 직업을 아직 열지 않은 계정");
    expect(html).toContain("귀속 스태미나 회복약 2개");
    expect(html).toContain("숙련 증서 500개");
    expect(html).toContain("7일 안에");
  });
});
