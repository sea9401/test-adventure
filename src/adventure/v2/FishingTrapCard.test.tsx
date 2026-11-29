import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishingTrapCard, type FishingTrapResultView } from "./FishingTrapCard";
import { FISHING_TRAP_DURATION_MS, FISHING_TRAP_MS_PER_FISH } from "./fishingTrap";

const NOW = new Date("2026-11-29T12:00:00+09:00").getTime();
const noop = vi.fn(async () => {});

function trapPlacedAgo(ms: number) {
  return {
    spotId: "village_pier" as const,
    spotName: "마을 선착장",
    placedAt: NOW - ms,
    fullAt: NOW - ms + FISHING_TRAP_DURATION_MS,
  };
}

function render(props: Partial<Parameters<typeof FishingTrapCard>[0]>) {
  return renderToStaticMarkup(
    <FishingTrapCard
      trap={null}
      result={null}
      loading={false}
      defaultSpotId="village_pier"
      onPlace={noop}
      onCollect={noop}
      {...props}
    />,
  );
}

const RESULT: FishingTrapResultView = {
  spotId: "village_pier",
  spotName: "마을 선착장",
  fishCount: 90,
  species: [
    { fishId: "crucian_carp", name: "붕어", count: 52, bestSize: 31.5, isNewSpecies: false },
    { fishId: "carp", name: "잉어", count: 38, bestSize: 71.4, isNewSpecies: true },
  ],
  coinsGained: 180,
  coinsLostToCap: 0,
  xpGained: 215,
  levelBefore: 34,
  levelAfter: 34,
  levelRewardCoins: 0,
  catchItems: [
    { id: "catch_common", name: "일반 어획물", quantity: 8 },
    { id: "catch_fresh", name: "신선한 어획물", quantity: 5 },
  ],
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("FishingTrapCard", () => {
  it("통발이 없으면 낚시터 여섯 곳과 놓기 버튼을 보인다", () => {
    const html = render({ defaultSpotId: "mist_lake" });
    expect(html).toContain('aria-label="통발을 놓을 낚시터"');
    for (const name of ["선착장", "습지", "해안", "호수"]) expect(html).toContain(name);
    expect(html.match(/aria-pressed="/g)).toHaveLength(6);
    expect(html).toMatch(/aria-pressed="true"[^>]*>호수/);
    expect(html).toContain("안개 호수에 통발 놓기");
    expect(html).toContain("8시간 동안 90마리");
    expect(html).toContain("통발이 놓여 있는 동안에는 손낚시와 위험 해역 낚시를 할 수 없습니다");
    expect(html).not.toContain("따로");
  });

  it("담기는 중에는 남은 시간과 담긴 수를 보이고 걷을 수 있다", () => {
    const html = render({ trap: trapPlacedAgo(30 * FISHING_TRAP_MS_PER_FISH) });
    expect(html).toContain("마을 선착장");
    expect(html).toContain("남은 시간 5:20:00");
    expect(html).toContain("지금까지 담긴 물고기 30마리 · 다 차면 90마리");
    expect(html).toContain("통발 걷기");
    expect(html).not.toContain("다시 놓기");
    expect(html).not.toContain("걷기만");
    expect(html).not.toContain('disabled=""');
  });

  it("아직 한 마리도 없어도 걷는 버튼이 켜져 있다", () => {
    // Break caught: 잘못 놓은 통발을 첫 물고기가 담길 때까지 치울 수 없다.
    const html = render({ trap: trapPlacedAgo(10_000) });
    expect(html).toContain("지금까지 담긴 물고기 0마리 · 다 차면 90마리");
    expect(html).toContain("통발 걷기");
    expect(html).not.toContain('disabled=""');
  });

  it("가득 차면 알리고 걷기를 권한다", () => {
    const html = render({ trap: trapPlacedAgo(FISHING_TRAP_DURATION_MS + 60_000) });
    expect(html).toContain("통발이 가득 찼습니다");
    expect(html).toContain("물고기 90마리");
    expect(html).toContain("통발 걷기");
    expect(html).not.toContain("다시 놓기");
    expect(html).not.toContain("남은 시간");
  });

  it("걷은 결과에 코인, 경험치, 어획물, 새 어종을 보인다", () => {
    const html = render({ result: RESULT });
    expect(html).toContain("마을 선착장 통발에서 물고기 90마리");
    expect(html).toContain("낚시 코인 +180");
    expect(html).toContain("낚시 경험치 +215");
    expect(html).toContain("일반 어획물 +8 · 신선한 어획물 +5");
    expect(html).toContain("어보에 새로 등록: 잉어");
    expect(html).toContain("붕어 52마리");
    expect(html).toContain("잉어 38마리");
    expect(html).not.toContain("받지 못했습니다");
    expect(html).not.toContain("낚시 레벨");
  });

  it("한도에 닿아 받지 못한 코인과 레벨 보상을 알린다", () => {
    const html = render({
      result: {
        ...RESULT,
        coinsGained: 10,
        coinsLostToCap: 170,
        levelBefore: 3,
        levelAfter: 5,
        levelRewardCoins: 180,
      },
    });
    expect(html).toContain("오늘 낚시 코인 한도에 닿아 170코인은 받지 못했습니다.");
    expect(html).toContain("낚시 레벨 3 → 5 · 레벨 보상 코인 +180");
  });

  it("통발에 담기는 것과 손낚시로만 얻는 것을 적는다", () => {
    const html = render({});
    expect(html).toContain("통발에 담기는 것");
    expect(html).toContain("흔함·보통 등급 어종, 낚시 코인, 낚시 경험치, 일반·신선한 어획물");
    expect(html).toContain("손낚시로만 얻는 것");
    expect(html).toContain("희귀 등급 이상 어종과 어획물, 물때 특별 손님, 주간 최대어 기록");
  });

  it("12px보다 작은 글씨를 쓰지 않는다", () => {
    const html = [
      render({}),
      render({ trap: trapPlacedAgo(1_000) }),
      render({ result: RESULT }),
    ].join("");
    expect(html).not.toMatch(/text-\[(?:9|10|11)px\]/);
  });
});
