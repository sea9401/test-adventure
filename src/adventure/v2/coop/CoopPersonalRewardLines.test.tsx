import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoopPersonalRewardLines } from "./CoopPersonalRewardLines";

const FINAL = {
  rewardMode: "unexplored_personal" as const,
  final: true as const,
  riskTier: 3,
  spFruit: 1 as const,
  spFruitMaterialId: "sp_fruit_7",
  spFruitName: "SP 열매 VII",
  fruitPity: 0,
  titleId: "v2_unexplored_unreached_king",
};

describe("개인 토벌 수령 결과", () => {
  it("미답의 왕: 열매를 얻으면 열매 줄을 보인다", () => {
    const html = renderToStaticMarkup(<ul><CoopPersonalRewardLines reward={FINAL} /></ul>);
    expect(html).toContain("위험도 3 처치");
    expect(html).toContain("SP 열매 VII");
    expect(html).toContain("×1");
    expect(html).not.toContain("우두머리 핵");
  });

  it("미답의 왕: 열매를 못 얻으면 천장까지 남은 횟수를 알린다", () => {
    const html = renderToStaticMarkup(
      <ul><CoopPersonalRewardLines reward={{ ...FINAL, riskTier: 0, spFruit: 0, fruitPity: 7 }} /></ul>,
    );
    expect(html).not.toContain("위험도");
    expect(html).toContain("SP 열매 VII: 얻지 못함 (연속 7/25)");
  });

  it("미답의 왕: 위험도를 처음 넘으면 룬 조각과 칭호 줄을 보인다", () => {
    const html = renderToStaticMarkup(
      <ul><CoopPersonalRewardLines reward={{ ...FINAL, riskTier: 10, ladderFragments: 220, ladderTiers: [10], ladderTitleNames: ["왕좌를 흔든 자"] }} /></ul>,
    );
    expect(html).toContain("위험도 10 첫 처치: 룬 조각 ×220");
    expect(html).toContain("왕좌를 흔든 자");
    expect(html).toContain("칭호");
  });

  it("미답의 왕: 예전 수령 기록(사다리 항목 없음)도 그대로 보인다", () => {
    const html = renderToStaticMarkup(<ul><CoopPersonalRewardLines reward={FINAL} /></ul>);
    expect(html).not.toContain("룬 조각");
  });

  it("여섯 우두머리: 핵, 특화 재료, 고유 장비를 보인다", () => {
    const html = renderToStaticMarkup(
      <ul>
        <CoopPersonalRewardLines
          reward={{
            rewardMode: "unexplored_personal",
            riskTier: 2,
            bossCore: 3,
            bossCoreMaterialId: "core",
            poolMaterialId: "pool",
            poolMaterialCount: 1,
            uniqueIds: ["v2_unexplored_tracking_core" as never],
            uniqueNames: ["추적 핵"],
            titleId: "t",
          }}
        />
      </ul>,
    );
    expect(html).toContain("위험도 2 처치");
    expect(html).toContain("우두머리 핵 ×3");
    expect(html).toContain("연결 특화 재료 ×1");
    expect(html).toContain("추적 핵");
  });

  it("여섯 우두머리: 협동 주화를 받았으면 주화 줄을 보인다", () => {
    const html = renderToStaticMarkup(
      <ul>
        <CoopPersonalRewardLines
          reward={{
            rewardMode: "unexplored_personal",
            riskTier: 0,
            bossCore: 1,
            bossCoreMaterialId: "core",
            poolMaterialId: "pool",
            poolMaterialCount: 1,
            coopCoin: 15,
            uniqueIds: [],
            uniqueNames: [],
            titleId: "t",
          }}
        />
      </ul>,
    );
    expect(html).toContain("협동 주화 ×15");
  });

  it("여섯 우두머리: 주화가 없던 때의 수령 기록에는 주화 줄이 없다", () => {
    const html = renderToStaticMarkup(
      <ul>
        <CoopPersonalRewardLines
          reward={{
            rewardMode: "unexplored_personal",
            bossCore: 1,
            bossCoreMaterialId: "core",
            poolMaterialId: "pool",
            poolMaterialCount: 1,
            uniqueIds: [],
            uniqueNames: [],
            titleId: "t",
          }}
        />
      </ul>,
    );
    expect(html).not.toContain("협동 주화");
  });
});
