import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  HuntResultCard,
  type HuntResult,
} from "@/adventure/v2/HuntResultCard";
import {
  BatchSummaryCard,
  type BatchSummary,
} from "@/adventure/v2/BatchSummaryCard";

const BASE_RESULT: HuntResult = {
  floor: 2,
  enemyName: "슬라임",
  won: false,
  expGained: 0,
  goldGained: 0,
  levelsGained: 0,
  turns: 3,
  hpBefore: 100,
  hpAfter: 0,
  maxHp: 100,
};

describe("HuntResultCard 패배 골드 안내", () => {
  it("손실액과 차감 전후 보유 골드를 경고 영역에 표시한다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{ ...BASE_RESULT, lossTax: 1_234, goldAfter: 8_766 }}
      />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain("패배 페널티 · 골드 −1,234 G");
    expect(html).toContain("보유 골드 10,000 G");
    expect(html).toContain("8,766 G");
  });

  it("차감액이 0이면 골드를 잃지 않았다고 명시한다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{ ...BASE_RESULT, lossTax: 0, goldAfter: 8_766 }}
      />,
    );

    expect(html).toContain("이번 패배로 잃은 골드는 없습니다.");
  });
});

describe("HuntResultCard 경험치 음식 안내", () => {
  it("경험치 버프 비율과 실제 추가 EXP를 표시한다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{
          ...BASE_RESULT,
          won: true,
          expGained: 160,
          hpAfter: 100,
          foodExpBuff: {
            name: "깨달음의 허브차",
            expPct: 60,
            expBonus: 60,
          },
        }}
      />,
    );

    expect(html).toContain("깨달음의 허브차");
    expect(html).toContain("사냥 경험치 +60%");
    expect(html).toContain("EXP +60");
  });

  it("요리와 길드 식당 효과가 함께 걸리면 사냥 결과에 둘 다 적는다 (건의 #906)", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{
          ...BASE_RESULT,
          won: true,
          expGained: 1768,
          hpAfter: 100,
          foodExpBuff: {
            name: "뱃사람의 맑은 생선탕",
            expPct: 10.5,
            expBonus: 105,
          },
          diningExpBuff: {
            name: "길드 대연회",
            expPct: 60,
            expBonus: 663,
          },
        }}
      />,
    );

    expect(html).toContain("뱃사람의 맑은 생선탕 · 사냥 경험치 +10.5%");
    expect(html).toContain("EXP +105");
    expect(html).toContain("길드 대연회 · 사냥 경험치 +60%");
    expect(html).toContain("EXP +663");
  });

  it("길드 식당 효과분이 없으면 식당 줄을 적지 않는다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{ ...BASE_RESULT, won: true, expGained: 100, hpAfter: 100 }}
      />,
    );

    expect(html).not.toContain("사냥 경험치 +");
  });
});

describe("BatchSummaryCard 패배 골드 안내", () => {
  it("일괄 사냥의 획득 골드와 패배 손실 골드를 함께 표시한다", () => {
    const summary: BatchSummary = {
      attempted: 5,
      completed: 3,
      wins: 2,
      losses: 1,
      totalExp: 100,
      totalProficiency: 4,
      totalMastery: 2,
      totalGold: 300,
      totalLossTax: 120,
      finalGoldAfter: 1_180,
      levelsGained: 0,
      statGains: {},
      drops: {},
      droppedEquipments: [],
      droppedUniques: [],
      stoppedReason: "defeat",
    };

    const html = renderToStaticMarkup(
      <BatchSummaryCard summary={summary} remainingStamina={37} />,
    );

    expect(html).toContain("패배 페널티 · 골드 −120 G");
    expect(html).toContain("+300");
    expect(html).toContain("−120");
    expect(html).toContain("전투 종료 · 남은 스태미너 37");
    expect(html).toContain("예정보다 일찍 중단 · 전투에서 패배했습니다.");
  });
});

describe("희귀맵 발견 바로가기", () => {
  const map = {
    iid: "rm-new",
    kind: "worn_map" as const,
    depth: 12,
    runsLeft: 30,
    foundAt: 1,
  };

  it("단판 결과에 새 지도 바로가기 버튼을 표시한다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{
          ...BASE_RESULT,
          won: true,
          hpAfter: 100,
          rareMapDrop: map.kind,
          rareMapDropInstance: map,
        }}
        onEnterRareMap={vi.fn()}
      />,
    );

    expect(html).toContain("낡은 탐사로");
    expect(html).toContain(">바로가기</button>");
    expect(html).toContain("30분 동안 개방");
    expect(html).toContain("남은 시간 30:00");
  });

  it("일괄 결과에 발견한 각 지도 바로가기 버튼을 표시한다", () => {
    const summary: BatchSummary = {
      attempted: 50,
      completed: 1,
      wins: 1,
      losses: 0,
      totalExp: 100,
      totalProficiency: 2,
      totalGold: 100,
      levelsGained: 0,
      statGains: {},
      drops: {},
      droppedEquipments: [],
      droppedUniques: [],
      rareMapDrops: [map.kind],
      rareMapDropInstances: [map],
    };
    const html = renderToStaticMarkup(
      <BatchSummaryCard summary={summary} onEnterRareMap={vi.fn()} />,
    );

    expect(html).toContain("낡은 탐사로");
    expect(html.match(/>바로가기<\/button>/g)).toHaveLength(1);
    expect(html).toContain("30분 동안 개방");
    expect(html).toContain("남은 시간 30:00");
  });

  it("일괄 결과에서 여러 희귀 탐사 지도를 알림 하나로 묶는다", () => {
    const maps = [
      map,
      { ...map, iid: "rm-second", kind: "relic_map" as const, foundAt: 2 },
      { ...map, iid: "rm-third", foundAt: 3 },
    ];
    const summary: BatchSummary = {
      attempted: 50,
      completed: 50,
      wins: 50,
      losses: 0,
      totalExp: 100,
      totalProficiency: 2,
      totalGold: 100,
      levelsGained: 0,
      statGains: {},
      drops: {},
      droppedEquipments: [],
      droppedUniques: [],
      rareMapDrops: maps.map((item) => item.kind),
      rareMapDropInstances: maps,
    };

    const html = renderToStaticMarkup(
      <BatchSummaryCard summary={summary} onEnterRareMap={vi.fn()} />,
    );

    expect(html).toContain("희귀 탐사 3개 발견!");
    expect(html).toContain("낡은 탐사로");
    expect(html).toContain("빛바랜 유적 탐사");
    expect(html.match(/30분 동안 개방/g)).toHaveLength(1);
    expect(html.match(/>바로가기<\/button>/g)).toHaveLength(1);
  });
});

describe("사냥 장비 획득 분류", () => {
  it("단판에서 정규 세트 장비를 전용 문구로 표시한다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{
          ...BASE_RESULT,
          won: true,
          hpAfter: 100,
          droppedEquipment: "v2_canyon_set_armor",
        }}
      />,
    );

    expect(html).toContain("세트 「황토 흉갑」 획득!");
    expect(html).not.toContain("황토 흉갑을(를) 획득했다!");
  });

  it("유니크 세트는 유니크 분류를 우선한다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{
          ...BASE_RESULT,
          won: true,
          hpAfter: 100,
          droppedUnique: "v2_sanctum_sig_priest_armor",
        }}
      />,
    );

    expect(html).toContain("유니크 세트 「");
    expect(html).toContain("잊힌 사제의 성갑");
  });

  it("일괄 사냥에서도 일반 장비와 세트 장비를 분리한다", () => {
    const summary: BatchSummary = {
      attempted: 50,
      completed: 50,
      wins: 50,
      losses: 0,
      totalExp: 100,
      totalProficiency: 2,
      totalGold: 100,
      levelsGained: 0,
      statGains: {},
      drops: {},
      droppedEquipments: [
        "v2_canyon_greatsword",
        "v2_canyon_set_armor",
      ],
      droppedUniques: [],
    };
    const html = renderToStaticMarkup(<BatchSummaryCard summary={summary} />);

    expect(html).toContain("세트");
    expect(html).toContain("황토 흉갑");
    expect(html).toContain("협곡의 단판을(를) 획득했다!");
  });

  it("압축 희귀 탐사에서 여러 장비와 유니크를 모두 표시한다", () => {
    // Break caught: the compatibility aliases hide every compressed drop after the first.
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{
          ...BASE_RESULT,
          won: true,
          hpAfter: 100,
          rewardRolls: 30,
          droppedEquipments: [
            "v2_canyon_greatsword",
            "v2_canyon_set_armor",
          ],
          droppedUniques: ["v2_sanctum_sig_priest_armor"],
        }}
      />,
    );

    expect(html).toContain("보상 30회분 일괄 정산");
    expect(html).toContain("협곡의 단판");
    expect(html).toContain("황토 흉갑");
    expect(html).toContain("잊힌 사제의 성갑");
  });
});

describe("HuntResultCard 방금 전투 머리가 있을 때", () => {
  const won: HuntResult = {
    ...BASE_RESULT,
    won: true,
    expGained: 30,
    expAfter: 0,
    goldGained: 15,
    goldAfter: 80,
    proficiencyGained: 2,
    proficiencyPointsAfter: 4,
    masteryGained: 0,
    levelsGained: 1,
    statGains: { spi: 1 },
    hpGain: 10,
    mpGain: 3,
  };

  function render() {
    return renderToStaticMarkup(
      <HuntResultCard
        result={won}
        hpCharges={99_857}
        mpCharges={100_000}
        hasMp
        encounter={<div data-testid="encounter">방금 전투 승리</div>}
      />,
    );
  }

  it("보상은 보유량 칸 대신 이번에 얻은 양만 칩으로 보여 준다", () => {
    const html = render();

    expect(html).toContain("방금 전투 승리");
    expect(html).toContain('aria-label="이번 전투에서 얻은 것"');
    expect(html).toMatch(/골드\s*<b[^>]*>\+15<\/b>/);
    expect(html).toMatch(/경험치\s*<b[^>]*>\+30<\/b>/);
    expect(html).toMatch(/숙달 포인트\s*<b[^>]*>\+2<\/b>/);
    // 얻은 양의 숫자는 종류마다 색이 다르다.
    expect(html).toMatch(/골드\s*<b class="[^"]*text-yellow-700[^"]*">\+15<\/b>/);
    expect(html).toMatch(/숙달 포인트\s*<b class="[^"]*text-violet-700[^"]*">\+2<\/b>/);
    expect(html).toMatch(/경험치\s*<b class="[^"]*text-emerald-700[^"]*">\+30<\/b>/);
    // 얻은 것이 없는 항목과 예전의 큰 보유량 칸은 그리지 않는다.
    expect(html).not.toMatch(/직업 숙련도\s*<b/);
    expect(html).not.toContain("전투 후 보유량과 이번 변동");
    expect(html).not.toContain("전투 결과");
  });

  it("얻은 양 아래에 보유량을 칸으로 나눠 보여 준다 (건의 #884)", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{ ...won, goldAfter: 206_583_481, masteryAfter: 48_200, proficiencyPointsAfter: 3_352_784, expAfter: 212_400 }}
        encounter={<div>방금 전투 승리</div>}
      />,
    );

    expect(html).toContain('aria-label="전투 후 보유량"');
    expect(html).toMatch(/보유 골드<\/dt><dd[^>]*>206,583,481<\/dd>/);
    expect(html).toMatch(/보유 직업 숙련도<\/dt><dd[^>]*>48,200<\/dd>/);
    expect(html).toMatch(/보유 숙달 포인트<\/dt><dd[^>]*>3,352,784<\/dd>/);
    // 숫자가 길어져도 줄이 밀리지 않게 항목 수만큼 같은 너비의 칸으로 나눈다.
    expect(html).toContain("grid-template-columns:repeat(3, minmax(0, 1fr))");
    // 경험치는 막대가 따로 있어 보유량에 넣지 않는다.
    expect(html).not.toContain("보유 경험치");
  });

  it("직업이 없는 모험가는 직업 숙련도 칸 없이 두 칸만 보여 준다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard
        result={{ ...won, goldAfter: 58, masteryAfter: null, proficiencyPointsAfter: 12 }}
        encounter={<div>방금 전투 승리</div>}
      />,
    );

    expect(html).toContain("보유 골드");
    expect(html).toContain("보유 숙달 포인트");
    expect(html).not.toContain("보유 직업 숙련도");
    expect(html).toContain("grid-template-columns:repeat(2, minmax(0, 1fr))");
  });

  it("머리가 없는 카드는 예전처럼 큰 보유량 칸만 쓴다", () => {
    const html = renderToStaticMarkup(<HuntResultCard result={{ ...won, goldAfter: 500 }} />);
    expect(html).toContain("전투 후 보유량과 이번 변동");
    expect(html).not.toContain('aria-label="전투 후 보유량"');
  });

  it("레벨 업은 칩과 오른 능력치 한 줄로 줄인다", () => {
    const html = render();

    expect(html).toContain("레벨 업 +1");
    expect(html).toContain("HP +10");
    expect(html).toContain("MP +3");
    expect(html).not.toContain("레벨 업!");
  });

  it("충전약 줄은 능력치 줄에 맡기고, 전투 기록 보기는 카드 밖 아래쪽 버튼에 둔다", () => {
    const html = render();

    expect(html).not.toContain("HP 충전약");
    expect(html).not.toContain("전투 기록 보기");
  });
});

describe("사냥 결과의 룬 줄", () => {
  const drops = [
    { kindId: "dokryu", grade: "apex" as const, value: 4 },
    { kindId: "sayeon", grade: "low" as const, value: 24 },
  ];

  it("한 번 사냥: 극의는 희귀 획득 줄, 나머지는 보상 알림 한 줄로 보여 준다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard result={{ ...BASE_RESULT, won: true }} skillSecretDrops={drops} />,
    );
    expect(html).toContain("극의 「독류 룬」 획득!");
    expect(html).toContain("룬 획득 · 사연 룬(하급)");
    // 극의 50 + 하급 1.
    expect(html).toContain("탐색 숙련 +51");
  });

  it("여러 번 사냥 요약에도 판마다 얻은 룬을 모두 보여 준다", () => {
    const summary: BatchSummary = {
      attempted: 2, completed: 2, wins: 2, losses: 0, totalExp: 0, totalProficiency: 0, totalGold: 0,
      levelsGained: 0, statGains: {}, drops: {}, droppedEquipments: [], droppedUniques: [],
      skillSecretDrops: drops,
    };
    const html = renderToStaticMarkup(<BatchSummaryCard summary={summary} />);
    expect(html).toContain("극의 「독류 룬」 획득!");
    expect(html).toContain("룬 획득 · 사연 룬(하급)");
  });

  it("탐색 포인트를 얻은 사냥에서만 얻은 포인트를 따로 알린다", () => {
    const html = renderToStaticMarkup(
      <HuntResultCard result={{ ...BASE_RESULT, won: true }} skillSecretDrops={[{ ...drops[0], pointsGained: 2 }, drops[1]]} />,
    );
    expect(html).toContain("탐색 포인트 +2");
    expect(renderToStaticMarkup(
      <HuntResultCard result={{ ...BASE_RESULT, won: true }} skillSecretDrops={drops} />,
    )).not.toContain("탐색 포인트");
  });
});
