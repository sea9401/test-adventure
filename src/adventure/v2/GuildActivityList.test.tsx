import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GuildActivityList, type GuildActivity } from "./GuildActivityList";

it("미접속 길드장에게서 승계한 사람과 전임자를 표시한다", () => {
  const html = renderToStaticMarkup(<GuildActivityList activity={[{
    id: 100, type: "leadership_claim", actorName: "노스페라투", targetName: "전임자",
    meta: null, createdAt: new Date().toISOString(),
  }]} />);
  expect(html).toContain("노스페라투 님이 장기 미접속 중인 전임자 님의 길드장 자리를 승계했어요");
});

it("행상에서 보탠 길드 명성과 쓴 증표를 표시한다", () => {
  const html = renderToStaticMarkup(<GuildActivityList activity={[{
    id: 101, type: "peddler_fame_purchase", actorName: "노스페라투", targetName: null,
    meta: { itemName: "길드 명성 100", rewardFame: 100, tokenCost: 150 }, createdAt: new Date().toISOString(),
  }]} />);
  expect(html).toContain("노스페라투 님이 행상 증표 150개로 길드 명성 +100을 보탰어요");
});

describe("길드 시설 지원 물자 활동 로그", () => {
  it("지원 시설과 통나무·철광석 적용량을 표시한다", () => {
    const activity: GuildActivity = {
      id: 1,
      type: "trade_shop_purchase",
      actorName: "춘삼",
      targetName: null,
      meta: {
        itemName: "길드 시설 지원 물자",
        tokenCost: 120,
        remainingTokens: 380,
        facilitySupport: {
          buildingId: "guild_smithy",
          buildingName: "제작소",
          targetLevel: 2,
          crop: 100,
          ore: 100,
        },
      },
      createdAt: new Date().toISOString(),
    };

    const html = renderToStaticMarkup(
      <GuildActivityList activity={[activity]} />,
    );

    expect(html).toContain(
      "제작소 Lv.2에 통나무 100개·철광석 100개를 지원했어요",
    );
    expect(html).not.toContain("길드 공용 보상으로 적용했어요");
  });
});

describe("상위 시설 지원 물자 활동 로그", () => {
  it("편백나무·아다만타이트 적용량을 표시한다", () => {
    const html = renderToStaticMarkup(
      <GuildActivityList
        activity={[
          {
            id: 3,
            type: "trade_shop_purchase",
            actorName: "춘삼",
            targetName: null,
            meta: {
              itemName: "상위 시설 지원 물자",
              tokenCost: 300,
              remainingTokens: 700,
              facilitySupport: {
                buildingId: "dining_hall",
                buildingName: "길드 식당",
                targetLevel: 6,
                supportKind: "advanced",
                crop: 50,
                ore: 150,
              },
            },
            createdAt: new Date().toISOString(),
          },
        ]}
      />,
    );
    expect(html).toContain("길드 식당 Lv.6에 편백나무 50개·아다만타이트 150개를 지원했어요");
  });
});

describe("길드 전투보급 운용비 활동 로그", () => {
  it("새 운용 단계와 실제 길드 자금 지출을 표시한다", () => {
    const activity: GuildActivity = {
      id: 2,
      type: "combat_supply_funding",
      actorName: "무뭄",
      targetName: null,
      meta: { operationsTier: 2, goldCost: 50_000_000 },
      createdAt: new Date().toISOString(),
    };

    const html = renderToStaticMarkup(
      <GuildActivityList activity={[activity]} />,
    );

    expect(html).toContain(
      "무뭄 님이 주간 전투보급 운용을 Lv 2로 강화했어요 · 길드 자금 -50,000,000 G",
    );
  });

  it("명성으로 결제한 운용 단계는 명성 지출을 표시한다", () => {
    const activity: GuildActivity = {
      id: 3,
      type: "combat_supply_funding",
      actorName: "무뭄",
      targetName: null,
      meta: { operationsTier: 4, fameCost: 25_000 },
      createdAt: new Date().toISOString(),
    };

    const html = renderToStaticMarkup(
      <GuildActivityList activity={[activity]} />,
    );

    expect(html).toContain(
      "무뭄 님이 주간 전투보급 운용을 Lv 4로 강화했어요 · 명성 -25,000",
    );
    expect(html).not.toContain("길드 자금 -0");
  });
});

describe("반복 길드 활동 로그", () => {
  it("연속된 동일 활동을 횟수와 함께 한 줄로 표시한다", () => {
    const repeated = [1, 2, 3].map<GuildActivity>((id) => ({
      id,
      type: "workshop_craft_only",
      actorName: "플루디아",
      targetName: null,
      meta: { itemName: "오로라 관장식" },
      createdAt: new Date(2026, 8, 1, 19, 37, id).toISOString(),
    }));
    const different: GuildActivity = {
      id: 4,
      type: "member_join",
      actorName: null,
      targetName: "새길드원",
      meta: null,
      createdAt: new Date(2026, 8, 1, 19, 36).toISOString(),
    };

    const html = renderToStaticMarkup(
      <GuildActivityList activity={[...repeated, different]} />,
    );

    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toContain(
      "플루디아 님이 오로라 관장식 제작에 성공했어요 · 3회",
    );
    expect(html).toContain("새길드원 님이 길드에 합류했어요");
  });
});

describe("원정대 회수 활동 로그", () => {
  it("길드원 전원 보상을 함께 표시한다", () => {
    const html = renderToStaticMarkup(<GuildActivityList activity={[{
      id: 200, type: "exploration_expedition_claim", actorName: "쿠키", targetName: null,
      meta: { questTitle: "얼어붙은 봉우리", mapFragments: 110, memberRewardName: "스태미나 회복약 1개" },
      createdAt: new Date().toISOString(),
    }]} />);
    expect(html).toContain(
      "쿠키 님이 얼어붙은 봉우리 보상을 회수했어요 · 지도 조각 +110 · 길드원 전원 스태미나 회복약 1개",
    );
  });
});

describe("활동 내역 줄 머리 프사", () => {
  const base: GuildActivity = {
    id: 200,
    type: "gold_deposit",
    actorName: "금고지기",
    targetName: null,
    meta: { amount: 1000 },
    createdAt: new Date().toISOString(),
  };

  it("활동한 사람의 프사를 줄 맨 앞에 보여 준다", () => {
    const html = renderToStaticMarkup(
      <GuildActivityList
        activity={[
          {
            ...base,
            person: { name: "금고지기", avatar: "female2", profileBorder: null },
          },
        ]}
      />,
    );

    expect(html).toContain("ui-row-thumb");
    expect(html.indexOf("ui-row-thumb")).toBeLessThan(
      html.indexOf("금고지기 님이 금고에"),
    );
  });

  it("프사 정보가 없는 예전 응답은 점 표시로 남는다", () => {
    const html = renderToStaticMarkup(<GuildActivityList activity={[base]} />);

    expect(html).not.toContain("ui-row-thumb");
    expect(html).toContain("bg-yellow-500");
  });
});
