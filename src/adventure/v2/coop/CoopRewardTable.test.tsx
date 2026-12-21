import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COOP_BOSSES } from "@/adventure/data/v2/coopBosses";
import { CoopRewardTable } from "./CoopRewardTable";

describe("개인 보스 보상 안내", () => {
  it("확정 재료와 세 고유의 독립 확률을 표시한다", () => {
    const html = renderToStaticMarkup(
      <CoopRewardTable kind={COOP_BOSSES.tracking_weapon} />,
    );

    expect(html).toContain("우두머리 핵");
    expect(html).toContain("연결 특화 재료");
    expect(html).toContain("협동 주화 ×15 확정");
    expect(html).toContain("각각 독립적으로 등장");
    expect(html).toContain("30%");
    expect(html).toContain("10%");
    expect(html).toContain("0.5%");
  });

  it("미답의 왕은 SP 열매 VII 확률, 천장, HP 성장 단계를 표시한다", () => {
    const html = renderToStaticMarkup(
      <CoopRewardTable kind={COOP_BOSSES.unreached_king} />,
    );

    expect(html).toContain("SP 열매 VII 4% (위험도 10까지 1마다 +0.4%p, 그 위는 +0.2%p, 위험도 30에서 12%)");
    expect(html).toContain("위험도를 처음 넘을 때마다 룬 조각 30개 (5단계마다 220개)");
    expect(html).toContain("25번 연속으로 못 얻으면 다음 처치에서 확정");
    expect(html).toContain("첫 처치: HP 성장 단계");
    expect(html).not.toContain("우두머리 핵");
  });
});
