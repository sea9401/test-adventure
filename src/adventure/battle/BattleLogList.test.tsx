import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BattleLogEntry } from "../v2/combat/engine";
import {
  battleLogPillColor,
  BattleLogList,
  battleLogGroupFirstTick,
  groupBattleLogActions,
} from "./BattleLogList";

const ACTION_LOG: BattleLogEntry[] = [
  {
    kind: "enemy_attack",
    text: "성전의 심판! 24 피해를 입혔다.",
    turn: "enemy",
    t: 10,
  },
  {
    kind: "info",
    text: "성전의 심판! 동키오 HP 1779 회복했다.",
    turn: "enemy",
    t: 10,
  },
  {
    kind: "info",
    text: "[성전의 심판] 받는 피해 -6% (3행동)",
    turn: "enemy",
    t: 10,
  },
  {
    kind: "info",
    text: "[회피 경감 18.4%] 동키오 피해 -673",
    turn: "enemy",
    t: 10,
  },
  {
    kind: "info",
    text: "[받피감] 동키오 피해 -446",
    turn: "enemy",
    t: 10,
  },
  {
    kind: "player_attack",
    text: "[치명타] 만독개화! 1491 피해를 입혔다.",
    turn: "player",
    t: 10,
  },
  {
    kind: "info",
    text: "[만독개화] 동키오 지속/저주 피해 +28% (3행동)",
    turn: "player",
    t: 10,
  },
  {
    kind: "enemy_attack",
    text: "[수호 반사] Allure에게 101 반사 피해.",
    turn: "enemy",
    t: 10,
  },
];

describe("방어 기제 로그 라벨", () => {
  it("철갑 전열의 누적 방어를 내부 키 없이 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList entries={[{
        kind: "hp_bar", text: "", playerHp: 994, playerMaxHp: 1000,
        enemyHp: 1000, enemyMaxHp: 1000,
        playerSignatureResources: { unexploredIronWall: "철벽 누적 방어 +6" },
      }]} />,
    );
    expect(html).toContain('aria-label="철벽 누적 방어 +6"');
    expect(html).not.toContain("unexploredIronWall");
  });

  it("회피·장벽·방어 라벨을 서로 다른 색상으로 구분한다", () => {
    expect(battleLogPillColor("회피 경감 32.5%")).toContain("teal");
    expect(battleLogPillColor("마나 실드")).toContain("violet");
    expect(battleLogPillColor("마나 실드 파괴")).toContain("violet");
    expect(battleLogPillColor("철벽")).toContain("blue");
  });
});

describe("BattleLogList 표시 기호", () => {
  it("묶음에서 처음 기록된 ATB 틱을 반환한다", () => {
    expect(
      battleLogGroupFirstTick([
        { kind: "info", text: "전투 시작" },
        { kind: "player_attack", text: "공격", t: 420 },
        { kind: "info", text: "효과", t: 425 },
      ]),
    ).toBe(420);
  });

  it("ATB 로그 묶음은 첫 틱을 스크롤 추적 메타데이터로 노출한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          { kind: "info", text: "전투 시작" },
          { kind: "player_attack", text: "공격", t: 420 },
          { kind: "info", text: "효과", t: 425 },
        ]}
      />,
    );

    expect(html).toContain('data-battle-log-group-tick="420"');
  });

  it("ATB 로그는 줄마다 틱을 노출해 묶음 안에서도 현재 시간대를 추적할 수 있다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          { kind: "info", text: "전투 시작" },
          { kind: "player_attack", text: "공격! 10 피해", t: 420 },
          { kind: "enemy_attack", text: "공격! 5 피해", t: 610 },
          { kind: "player_attack", text: "공격! 12 피해", t: 790 },
        ]}
      />,
    );

    expect(html).toContain('data-battle-log-group-tick="420"');
    expect(html).toContain('data-battle-log-item-tick="420"');
    expect(html).toContain('data-battle-log-item-tick="610"');
    expect(html).toContain('data-battle-log-item-tick="790"');
  });

  it("틱이 없는 레거시 묶음은 DOM에 시간대 메타데이터를 노출하지 않는다", () => {
    const entries: BattleLogEntry[] = [{ kind: "info", text: "옛 로그" }];

    expect(battleLogGroupFirstTick(entries)).toBeNull();
    expect(renderToStaticMarkup(<BattleLogList entries={entries} />)).not.toContain(
      "data-battle-log-group-tick",
    );
    expect(renderToStaticMarkup(<BattleLogList entries={entries} />)).not.toContain(
      "data-battle-log-item-tick",
    );
  });

  it("모바일에서는 일반·compact 보조 정보를 12px 이상으로 표시한다", () => {
    const entries: BattleLogEntry[] = [
      { kind: "turn_marker", text: "1턴 · AP 0", turn: "player" },
      {
        kind: "player_attack",
        text: "[치명타] 공격! 220 피해를 입혔다.",
        turn: "player",
      },
      {
        kind: "hp_bar",
        text: "",
        playerHp: 540,
        playerMaxHp: 600,
        enemyHp: 380,
        enemyMaxHp: 600,
      },
    ];

    const normalHtml = renderToStaticMarkup(
      <BattleLogList entries={entries} />,
    );
    const compactHtml = renderToStaticMarkup(
      <BattleLogList entries={entries} compact />,
    );

    expect(normalHtml).toContain(
      'data-battle-log-metadata="turn-marker"',
    );
    expect(normalHtml).toContain('data-battle-log-metadata="hp-bar"');
    expect(normalHtml).toContain("text-xs sm:text-[10px]");
    expect(compactHtml).toContain("text-xs sm:text-[9px]");
    expect(compactHtml).toContain("text-xs sm:text-[10px]");
  });

  it("긴 행동명과 결과를 모바일에서 잘라내지 않는 반응형 행동 카드를 렌더한다", () => {
    // Break caught: the 70%-wide, single-row card lets the nowrap result
    // collapse and truncate a long skill title on narrow phones.
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "player_attack",
            text: "[치명타] 개벽·오원소 회귀! 4557 피해를 입혔다.",
            turn: "player",
            t: 10,
          },
          {
            kind: "info",
            text: "개벽·오원소 회귀! 플루디아 마나 451 회복했다.",
            turn: "player",
            t: 10,
          },
        ]}
        playerName="플루디아"
        enemyName="훈련용 적"
      />,
    );

    expect(html).toContain("개벽·오원소 회귀");
    expect(html).toContain("whitespace-normal break-words");
    expect(html).not.toContain("sm:truncate");
    expect(html.replace(/<[^>]+>/g, "")).toContain("개벽·오원소 회귀 · 총 4,557 피해");
  });

  it("치명타 라벨 앞에 별 아이콘을 붙이지 않는다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "player_attack",
            text: "화염구! [치명타] 432 피해를 입혔다.",
            turn: "player",
          },
        ]}
      />,
    );

    expect(html).toContain("치명타");
    expect(html).not.toContain("★");
  });

  it("효과 행에 진영 방향에 맞는 하위 표기 기호를 붙인다", () => {
    const playerHtml = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "info",
            text: "[망자의 별] 마나 10 환급",
            turn: "player",
          },
        ]}
      />,
    );
    const enemyHtml = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "info",
            text: "[독무 + 중독] +3스택 (5회)",
            turn: "enemy",
          },
        ]}
      />,
    );

    expect(playerHtml).toContain("└");
    expect(playerHtml).not.toContain("┘");
    expect(enemyHtml).toContain("┘");
    expect(enemyHtml).not.toContain("└");
    expect(`${playerHtml}${enemyHtml}`).not.toMatch(/[ㄴ✦]/);
  });
});

describe("BattleLogList 행동 묶음", () => {
  const MULTI_HIT_LOG: BattleLogEntry[] = [
    {
      kind: "player_attack",
      text: "천궁궤적! 100 피해를 입혔다.",
      turn: "player",
      t: 120,
    },
    {
      kind: "player_attack",
      text: "천궁궤적! 200 피해를 입혔다.",
      turn: "player",
      t: 120,
    },
    {
      kind: "player_attack",
      text: "천궁궤적! 300 피해를 입혔다.",
      turn: "player",
      t: 120,
    },
    {
      kind: "info",
      text: "[천궁궤적] 받는 피해 +18% (3행동)",
      turn: "player",
      t: 120,
    },
  ];

  it("같은 시각에 이어진 동일 기술의 연타를 한 행동으로 묶는다", () => {
    const items = groupBattleLogActions(MULTI_HIT_LOG);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "action",
      main: { text: "천궁궤적! 100 피해를 입혔다." },
      hits: [
        { text: "천궁궤적! 100 피해를 입혔다." },
        { text: "천궁궤적! 200 피해를 입혔다." },
        { text: "천궁궤적! 300 피해를 입혔다." },
      ],
      effects: [{ text: "[천궁궤적] 받는 피해 +18% (3행동)" }],
    });
  });

  it("행동 시작 지속 피해가 있어도 동일 기술의 연타를 한 행동으로 묶는다", () => {
    const items = groupBattleLogActions([
      {
        kind: "info",
        text: "[중독] 춘삼이(가) 중독으로 92 피해를 입었다.",
        turn: "player",
        effect: "status_damage",
        t: 800,
      },
      {
        kind: "info",
        text: "[회피 경감 28.1%] 레히인 피해 -3979",
        turn: "player",
        t: 800,
      },
      {
        kind: "info",
        text: "[받피감] 레히인 피해 -1322",
        turn: "player",
        t: 800,
      },
      {
        kind: "player_attack",
        text: "월식! 1088 피해를 입혔다.",
        turn: "player",
        t: 800,
      },
      {
        kind: "player_attack",
        text: "월식! 0 피해를 입혔다.",
        turn: "player",
        t: 800,
      },
    ]);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "action",
      main: { text: "월식! 1088 피해를 입혔다." },
      hits: [
        { text: "월식! 1088 피해를 입혔다." },
        { text: "월식! 0 피해를 입혔다." },
      ],
      effects: [
        { text: "[중독] 춘삼이(가) 중독으로 92 피해를 입었다." },
      ],
      calculations: [
        { text: "[회피 경감 28.1%] 레히인 피해 -3979" },
        { text: "[받피감] 레히인 피해 -1322" },
      ],
    });
  });

  it("연타 카드에 총피해를 표시하고 각 타격 피해는 상세에 보존한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList entries={MULTI_HIT_LOG} playerName="궁수" />,
    );

    expect(html).toContain("3타");
    expect(html.replace(/<[^>]+>/g, "")).toContain("총 600 피해");
    expect(html).toContain("타격별 기록 보기");
    expect(html).toContain("1타 100");
    expect(html).toContain("2타 200");
    expect(html).toContain("3타 300");
  });

  it("다른 시각에 시전한 동일 기술은 별도 행동으로 유지한다", () => {
    const items = groupBattleLogActions([
      MULTI_HIT_LOG[0],
      { ...MULTI_HIT_LOG[1], t: 121 },
    ]);

    expect(items).toHaveLength(2);
    expect(items).toMatchObject([
      { kind: "action", main: { t: 120 } },
      { kind: "action", main: { t: 121 } },
    ]);
  });

  it("같은 시각의 기본 공격은 연속되어도 각각의 행동으로 유지한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "player_attack",
        text: "공격! 100 피해를 입혔다.",
        turn: "player",
        t: 120,
      },
      {
        kind: "player_attack",
        text: "공격! 120 피해를 입혔다.",
        turn: "player",
        t: 120,
      },
    ]);

    expect(items).toHaveLength(2);
  });

  it("행동 시작 상태 피해를 직전 공격이 아니라 피해자의 다음 행동에 연결한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "player_attack",
        text: "공격! 120 피해를 입혔다.",
        turn: "player",
      },
      {
        kind: "info",
        effect: "status_damage",
        text: "뇌정 성역지기이(가) 중독으로 2145 피해를 입었다.",
        turn: "enemy",
      },
      {
        kind: "enemy_attack",
        text: "공격! 50 피해를 입혔다.",
        turn: "enemy",
      },
    ]);

    expect(items).toMatchObject([
      { kind: "action", effects: [] },
      {
        kind: "action",
        main: { turn: "enemy" },
        effects: [{ effect: "status_damage", turn: "enemy" }],
      },
    ]);
  });

  it("상태 피해로 행동 전에 쓰러지면 상태 피해와 사망을 독립 로그로 남긴다", () => {
    const items = groupBattleLogActions([
      {
        kind: "player_attack",
        text: "공격! 120 피해를 입혔다.",
        turn: "player",
      },
      {
        kind: "info",
        effect: "status_damage",
        text: "뇌정 성역지기이(가) 중독으로 2145 피해를 입었다.",
        turn: "enemy",
      },
      {
        kind: "info",
        text: "뇌정 성역지기을(를) 쓰러뜨렸다!",
        turn: "enemy",
      },
    ]);

    expect(items).toMatchObject([
      { kind: "action", effects: [] },
      { kind: "entry", entry: { effect: "status_damage" } },
      {
        kind: "entry",
        entry: { text: "뇌정 성역지기을(를) 쓰러뜨렸다!" },
      },
    ]);
  });

  it("옛 치명타 기본 공격을 다음 사람 행동의 효과로 합치지 않는다", () => {
    const entries: BattleLogEntry[] = [
      {
        kind: "enemy_attack",
        text: "[치명타] 738 피해를 입혔다.",
        turn: "enemy",
        t: 10,
      },
      {
        kind: "info",
        text: "[칼바람 낙인] 혈향에게 표식을 남겼다. (방어 18% 감소, 2행동)",
        turn: "enemy",
        t: 10,
      },
      {
        kind: "player_attack",
        text: "공격! 85 피해를 입혔다.",
        turn: "player",
        t: 10,
      },
    ];

    const items = groupBattleLogActions(entries);

    expect(items).toMatchObject([
      {
        kind: "action",
        main: { text: "[치명타] 738 피해를 입혔다." },
        effects: [
          {
            text: "[칼바람 낙인] 혈향에게 표식을 남겼다. (방어 18% 감소, 2행동)",
          },
        ],
      },
      {
        kind: "action",
        main: { text: "공격! 85 피해를 입혔다." },
        effects: [],
      },
    ]);
  });

  it("옛 그림자 도약 효과 로그도 다음 공격과 분리된 행동으로 복원한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "info",
        text: "[그림자 도약] Soo이(가) 다음 공격 1회를 반드시 회피한다.",
        turn: "enemy",
        t: 10,
      },
      {
        kind: "player_attack",
        text: "공격! 85 피해를 입혔다.",
        turn: "player",
        t: 10,
      },
    ]);

    expect(items).toMatchObject([
      {
        kind: "action",
        main: {
          kind: "enemy_attack",
          text: "그림자 도약! 확정 회피를 준비했다.",
        },
        effects: [
          {
            text: "[그림자 도약] Soo이(가) 다음 공격 1회를 반드시 회피한다.",
          },
        ],
      },
      {
        kind: "action",
        main: { text: "공격! 85 피해를 입혔다." },
      },
    ]);
  });

  it("새 그림자 도약 행동과 효과 로그는 하나의 행동 카드로 묶는다", () => {
    const items = groupBattleLogActions([
      {
        kind: "enemy_attack",
        text: "그림자 도약! 확정 회피를 준비했다.",
        turn: "enemy",
        t: 10,
      },
      {
        kind: "info",
        text: "[그림자 도약] Soo이(가) 다음 공격 1회를 반드시 회피한다.",
        turn: "enemy",
        t: 10,
      },
    ]);

    expect(items).toMatchObject([
      {
        kind: "action",
        main: { text: "그림자 도약! 확정 회피를 준비했다." },
        effects: [
          {
            text: "[그림자 도약] Soo이(가) 다음 공격 1회를 반드시 회피한다.",
          },
        ],
      },
    ]);
    expect(items).toHaveLength(1);
  });

  it("상대의 그림자 도약으로 회피된 내 공격은 내 행동 카드로 분리한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "enemy_attack",
        text: "그림자 도약! 확정 회피를 준비했다.",
        turn: "enemy",
        t: 10,
      },
      {
        kind: "info",
        text: "[그림자 도약] 춘삼이(가) 다음 공격 1회를 반드시 회피한다.",
        turn: "enemy",
        t: 10,
      },
      {
        kind: "info",
        text: "[회피 강화] 춘삼이(가) 공격을 회피했다.",
        turn: "player",
        t: 20,
      },
      {
        kind: "info",
        text: "[흑월지배] 춘삼의 다음 직접 피해 스킬 치명타 준비.",
        turn: "enemy",
        t: 20,
      },
      {
        kind: "enemy_attack",
        text: "월식! 120 피해를 입혔다.",
        turn: "enemy",
        t: 30,
      },
    ]);

    expect(items).toMatchObject([
      {
        kind: "action",
        main: { kind: "enemy_attack", text: "그림자 도약! 확정 회피를 준비했다." },
        effects: [
          { text: "[그림자 도약] 춘삼이(가) 다음 공격 1회를 반드시 회피한다." },
        ],
      },
      {
        kind: "action",
        main: {
          kind: "player_attack",
          text: "[회피 강화] 춘삼이(가) 공격을 회피했다.",
        },
        effects: [
          { text: "[흑월지배] 춘삼의 다음 직접 피해 스킬 치명타 준비." },
        ],
      },
      {
        kind: "action",
        main: { kind: "enemy_attack", text: "월식! 120 피해를 입혔다." },
      },
    ]);
  });

  it("다음 공격 전에 기록된 방어 계산을 그 공격에 연결한다", () => {
    const items = groupBattleLogActions(ACTION_LOG);

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      kind: "action",
      main: { text: "성전의 심판! 24 피해를 입혔다." },
      calculations: [],
      effects: [
        { text: "성전의 심판! 동키오 HP 1779 회복했다." },
        { text: "[성전의 심판] 받는 피해 -6% (3행동)" },
      ],
    });
    expect(items[1]).toMatchObject({
      kind: "action",
      main: { text: "[치명타] 만독개화! 1491 피해를 입혔다." },
      calculations: [
        { text: "[회피 경감 18.4%] 동키오 피해 -673" },
        { text: "[받피감] 동키오 피해 -446" },
      ],
      effects: [
        { text: "[만독개화] 동키오 지속/저주 피해 +28% (3행동)" },
        { text: "[수호 반사] Allure에게 101 반사 피해." },
      ],
    });
  });

  it("행동 시작 회복을 직전 상대 공격이 아니라 다음 소유자 행동에 연결한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "player_attack",
        text: "공격! 300 피해를 입혔다.",
        turn: "player",
      },
      {
        kind: "info",
        text: "[해연] 동키오의 HP +39",
        turn: "enemy",
      },
      {
        kind: "enemy_attack",
        text: "성전의 심판! 24 피해를 입혔다.",
        turn: "enemy",
      },
    ]);

    expect(items).toMatchObject([
      { kind: "action", effects: [] },
      {
        kind: "action",
        main: { text: "성전의 심판! 24 피해를 입혔다." },
        effects: [{ text: "[해연] 동키오의 HP +39" }],
      },
    ]);
  });

  it("혈마군림 HP 소모를 직전 적 공격이 아니라 다음 사용자 공격에 연결한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "enemy_attack",
        text: "기본 공격! 579 피해를 입혔다.",
        turn: "enemy",
      },
      {
        kind: "info",
        text: "혈마군림! 생명력 696 소모",
        turn: "player",
      },
      {
        kind: "player_attack",
        text: "혈마군림! 3090 피해를 입혔다.",
        turn: "player",
      },
    ]);

    expect(items).toMatchObject([
      { kind: "action", effects: [] },
      {
        kind: "action",
        main: { text: "혈마군림! 3090 피해를 입혔다." },
        effects: [{ text: "혈마군림! 생명력 696 소모" }],
      },
    ]);
  });

  it("방어 계산과 본 공격 사이의 보호막 흡수도 같은 행동에 연결한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "info",
        text: "[회피 경감 18.4%] 동키오 피해 -673",
        turn: "enemy",
      },
      {
        kind: "info",
        text: "[철벽] 동키오 보호막이 300 흡수 (남은 100)",
        turn: "enemy",
      },
      {
        kind: "player_attack",
        text: "만독개화! 1191 피해를 입혔다.",
        turn: "player",
      },
    ]);

    expect(items).toMatchObject([
      {
        kind: "action",
        calculations: [
          { text: "[회피 경감 18.4%] 동키오 피해 -673" },
        ],
        effects: [
          { text: "[철벽] 동키오 보호막이 300 흡수 (남은 100)" },
        ],
        main: { text: "만독개화! 1191 피해를 입혔다." },
      },
    ]);
  });

  it("선행 계산 로그가 없어도 철벽 흡수를 암월난무 행동에 연결한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "info",
        text: "[철벽] 상대 보호막이 300 흡수 (남은 100)",
        turn: "player",
      },
      {
        kind: "player_attack",
        text: "암월난무! 296 피해를 입혔다.",
        turn: "player",
        t: 10,
      },
      {
        kind: "player_attack",
        text: "암월난무! 266 피해를 입혔다.",
        turn: "player",
        t: 10,
      },
    ]);

    expect(items).toMatchObject([
      {
        kind: "action",
        main: { text: "암월난무! 296 피해를 입혔다." },
        hits: [
          { text: "암월난무! 296 피해를 입혔다." },
          { text: "암월난무! 266 피해를 입혔다." },
        ],
        effects: [
          { text: "[철벽] 상대 보호막이 300 흡수 (남은 100)" },
        ],
      },
    ]);
  });

  it("마나 실드 전개와 차단을 암월난무 행동에 연결한다", () => {
    const items = groupBattleLogActions([
      {
        kind: "info",
        text: "[마나 실드] 상대 내구도 500 전개",
        turn: "enemy",
      },
      {
        kind: "info",
        text: "[마나 실드] 피해 450 차단 (내구도 50/500)",
        turn: "player",
      },
      {
        kind: "player_attack",
        text: "암월난무! 296 피해를 입혔다.",
        turn: "player",
      },
    ]);

    expect(items).toMatchObject([
      {
        kind: "action",
        main: { text: "암월난무! 296 피해를 입혔다." },
        effects: [
          { text: "[마나 실드] 상대 내구도 500 전개" },
          { text: "[마나 실드] 피해 450 차단 (내구도 50/500)" },
        ],
      },
    ]);
  });

  it("해연 회복은 장비 전체 이름으로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "info",
            text: "[해연] 동키오의 HP +39",
            turn: "enemy",
            t: 10,
          },
          {
            kind: "enemy_attack",
            text: "성전의 심판! 24 피해를 입혔다.",
            turn: "enemy",
            t: 10,
          },
        ]}
        playerName="Allure"
        enemyName="동키오"
      />,
    );

    expect(html).toContain("해연추적");
  });

  it("행동 카드에는 주체·최종 결과·효과를 보이고 방어 계산은 상세로 접는다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={ACTION_LOG}
        playerName="Allure"
        enemyName="동키오"
      />,
    );
    const text = html.replace(/<[^>]+>/g, "");

    expect(html.match(/data-battle-action=/g)).toHaveLength(2);
    expect(text).toContain("Allure");
    expect(text).toContain("동키오");
    expect(text).toContain("내 행동");
    expect(text).toContain("상대 행동");
    expect(text).toContain("상대가 받음");
    expect(text).toContain("내가 받음");
    expect(text).toContain("만독개화");
    expect(text).toContain("1,491 피해");
    expect(text).toContain("지속/저주 피해 +28%");
    expect(text).toContain("동키오의 수호 반사");
    expect(text).toContain("계산 상세");
    expect(html).not.toContain("└");
    expect(html).not.toContain("┘");
  });

  it("효과만 있는 보호막 스킬 시전을 독립 행동 카드로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "info",
            text: "",
            turn: "player",
            t: 12,
            skillCast: {
              skillId: "v2c_ironman_brace",
              skillName: "버티기",
            },
          },
          {
            kind: "info",
            text: "[버티기] 보호막 +1501",
            turn: "player",
            t: 12,
          },
        ]}
        playerName="Allure"
      />,
    );

    expect(html.match(/data-battle-action=/g)).toHaveLength(1);
    expect(html.replace(/<[^>]+>/g, "")).toContain(
      "내 행동Allure버티기보호막 +1501",
    );
  });

  it("시전 표식이 없는 기존 영겁 순환 로그도 직전 상대 행동과 분리한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "enemy_attack",
            text: "공격! 321 피해를 입혔다.",
            turn: "enemy",
            t: 10,
          },
          {
            kind: "info",
            text: "[영겁 순환] 행동마다 HP +10% (4행동)",
            turn: "player",
            t: 12,
          },
          {
            kind: "info",
            text: "[영겁 순환] 활력 +18% (4행동)",
            turn: "player",
            t: 12,
          },
        ]}
        playerName="천년이두번지나도"
        enemyName="상대"
      />,
    );

    expect(html.match(/data-battle-action=/g)).toHaveLength(2);
    expect(html).toContain('data-battle-action="left"');
    expect(html.replace(/<[^>]+>/g, "")).toContain(
      "내 행동천년이두번지나도영겁 순환행동마다 HP +10% · 4행동활력 +18% · 4행동",
    );
  });

  it("같은 ATB 묶음의 명상과 후속 보호막 시전을 서로 다른 행동으로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "player_attack",
            text: "명상! 마나 125 회복했다.",
            turn: "player",
            t: 10,
          },
          {
            kind: "info",
            text: "",
            turn: "player",
            t: 14,
            skillCast: {
              skillId: "v2c_ironman_brace",
              skillName: "버티기",
            },
          },
          {
            kind: "info",
            text: "[버티기] 보호막 +1501",
            turn: "player",
            t: 14,
          },
        ]}
        playerName="Allure"
      />,
    );

    expect(html.match(/data-battle-action=/g)).toHaveLength(2);
    expect(html.replace(/<[^>]+>/g, "")).toContain(
      "명상 · 마나 125 회복했다.",
    );
    expect(html.replace(/<[^>]+>/g, "")).toContain(
      "버티기보호막 +1501",
    );
  });

  it("시전 표식 뒤의 일반 피해 로그는 중복 카드 없이 실제 결과로 합친다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "info",
            text: "",
            turn: "player",
            t: 20,
            skillCast: {
              skillId: "v2c_mage_fireball",
              skillName: "화염구",
            },
          },
          {
            kind: "info",
            text: "[화염구 + 연소] +2스택 (3회)",
            turn: "player",
            t: 20,
          },
          {
            kind: "player_attack",
            text: "화염구! 432 피해를 입혔다.",
            turn: "player",
            t: 20,
          },
        ]}
        playerName="Allure"
      />,
    );

    expect(html.match(/data-battle-action=/g)).toHaveLength(1);
    const text = html.replace(/<[^>]+>/g, "");
    expect(text).toContain("화염구");
    expect(text).toContain("432 피해");
    expect(text).toContain("연소");
  });

  it("시전 표식과 피해 결과 사이의 방어 계산도 같은 스킬 행동에 유지한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "info",
            text: "",
            turn: "player",
            t: 30,
            skillCast: {
              skillId: "v2c_mage_fireball",
              skillName: "화염구",
            },
          },
          {
            kind: "info",
            text: "[회피 경감 20.0%] 훈련용 허수아비 피해 -108",
            turn: "player",
            t: 30,
          },
          {
            kind: "player_attack",
            text: "화염구! 432 피해를 입혔다.",
            turn: "player",
            t: 30,
          },
        ]}
      />,
    );

    expect(html.match(/data-battle-action=/g)).toHaveLength(1);
    expect(html).toContain("계산 상세");
    expect(html.replace(/<[^>]+>/g, "")).toContain("432 피해");
  });

  it("시전 표식 뒤 확정 회피 결과는 빈 스킬 카드와 별도 행동으로 갈라지지 않는다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "info",
            text: "",
            turn: "player",
            t: 40,
            skillCast: {
              skillId: "v2c_mage_fireball",
              skillName: "화염구",
            },
          },
          {
            kind: "info",
            text: "[회피 강화] 훈련용 허수아비가 Allure의 화염구을(를) 회피했다.",
            turn: "player",
            t: 40,
          },
        ]}
        playerName="Allure"
      />,
    );

    expect(html.match(/data-battle-action=/g)).toHaveLength(1);
    const text = html.replace(/<[^>]+>/g, "");
    expect(text).toContain("화염구");
    expect(text).toContain("회피했다");
  });

  it("중간 HP 표시를 접어도 연속된 서로 다른 행동을 독립 카드로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "player_attack",
            text: "그림자 도약! 확정 회피를 준비했다.",
            turn: "player",
            t: 0,
          },
          {
            kind: "info",
            text: "[그림자 도약] 다음 공격 1회를 반드시 회피한다.",
            turn: "player",
            t: 0,
          },
          {
            kind: "hp_bar",
            text: "",
            playerHp: 1_000,
            playerMaxHp: 1_000,
            enemyHp: 1_000,
            enemyMaxHp: 1_000,
            t: 0,
          },
          {
            kind: "enemy_attack",
            text: "철벽 태세! 철벽 반사 3회 준비",
            turn: "enemy",
            t: 0,
          },
          {
            kind: "hp_bar",
            text: "",
            playerHp: 1_000,
            playerMaxHp: 1_000,
            enemyHp: 1_000,
            enemyMaxHp: 1_000,
            t: 0,
          },
        ]}
        playerName="혈향"
        enemyName="상대"
      />,
    );

    expect(html.match(/data-battle-action=/g)).toHaveLength(2);
    expect(html).toContain("그림자 도약");
    expect(html).toContain("철벽 태세");
  });

  it("양쪽 모두 행동명 다음 결과를 읽고 상대 카드 내용은 오른쪽 정렬한다", () => {
    const playerHtml = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "player_attack",
            text: "기본 공격! 12 피해를 입혔다.",
            turn: "player",
          },
        ]}
        playerName="플루디아"
        enemyName="풍력핵 골렘"
      />,
    );
    const enemyHtml = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "enemy_attack",
            text: "[치명타] 기본 공격! 12 피해를 입혔다.",
            turn: "enemy",
          },
        ]}
        playerName="플루디아"
        enemyName="풍력핵 골렘"
      />,
    );

    expect(playerHtml.indexOf("기본 공격")).toBeLessThan(
      playerHtml.indexOf("12 피해"),
    );
    expect(enemyHtml.indexOf("기본 공격")).toBeLessThan(
      enemyHtml.indexOf("12 피해"),
    );
    expect(enemyHtml).toContain("text-right");
    expect(enemyHtml).toContain("justify-end");
  });

  it("방어 계산이 없는 행동에는 상세 펼침을 만들지 않는다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "player_attack",
            text: "공격! 220 피해를 입혔다.",
            turn: "player",
          },
        ]}
        playerName="Allure"
        enemyName="동키오"
      />,
    );

    expect(html).toContain("기본 공격");
    expect(html).not.toContain("계산 상세");
  });

  it("스킬로 강제된 기본 공격은 원인 스킬을 행동명에 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "player_attack",
            text: "공격! 3 피해를 입혔다.",
            turn: "player",
            forcedBySkill: "수호의 도발",
          },
        ]}
        playerName="또또미"
        enemyName="IVE유진"
      />,
    );

    expect(html).toContain("수호의 도발 강제 공격");
    expect(html).not.toContain("기본 공격");
  });

  it("HP 스냅샷에 6T 시그니처 자원을 양쪽 관점으로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "hp_bar",
            text: "",
            playerHp: 900,
            playerMaxHp: 1_000,
            enemyHp: 800,
            enemyMaxHp: 1_000,
            playerSignatureResources: {
              gravityReprisal: 105,
              pursuitMarks: 4,
              dominant: "pursuit",
            },
            enemySignatureResources: { arcaneOverload: 75 },
          },
        ]}
      />,
    );

    expect(html).toContain("중력 105");
    expect(html).toContain("추적 4");
    expect(html).toContain("지배 추적");
    expect(html).toContain("과부하 75");
  });

  it("법칙 각인 스냅샷이 있을 때만 총합과 종류별 개수를 한 줄로 표시한다", () => {
    const withInscription = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "hp_bar",
            text: "",
            playerHp: 900,
            playerMaxHp: 1_000,
            enemyHp: 800,
            enemyMaxHp: 1_000,
            playerSignatureResources: {
              lawInscriptions: "4/8 · 공격 2 · 환류 2",
              holyPower: "40/100",
              sanctuary: "2행동",
            },
          },
        ]}
      />,
    );
    expect(withInscription).toContain("각인 4/8 · 공격 2 · 환류 2");
    expect(withInscription).toContain("성력 40/100");
    expect(withInscription).toContain("성역 2행동");

    const legacy = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "hp_bar",
            text: "",
            playerHp: 900,
            playerMaxHp: 1_000,
            enemyHp: 800,
            enemyMaxHp: 1_000,
          },
        ]}
      />,
    );
    expect(legacy).not.toContain("각인 ");
  });

  it("대상의 한기 스냅샷을 중복 표기 없이 표시하고 예전 로그는 그대로 읽는다", () => {
    const chilled = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "hp_bar",
            text: "",
            playerHp: 900,
            playerMaxHp: 1_000,
            enemyHp: 800,
            enemyMaxHp: 1_000,
            enemySignatureResources: { frostChill: "한기 3/5" },
          },
        ]}
      />,
    );
    expect(chilled.match(/한기 3\/5/g)).toHaveLength(2);
    expect(chilled).not.toContain("한기 한기");

    const legacy = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "hp_bar",
            text: "",
            playerHp: 900,
            playerMaxHp: 1_000,
            enemyHp: 800,
            enemyMaxHp: 1_000,
          },
        ]}
      />,
    );
    expect(legacy).not.toContain("한기");
  });

  it("적 자원 스냅샷의 추적 위협을 한글 라벨로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[{
          kind: "hp_bar",
          text: "",
          playerHp: 900,
          playerMaxHp: 1_000,
          enemyHp: 800,
          enemyMaxHp: 1_000,
          enemySignatureResources: { trackingThreat: "73/100" },
        }]}
      />,
    );

    expect(html).toContain("추적 위협 73/100");
    expect(html).not.toContain("trackingThreat");
  });

  it("적 자원 스냅샷의 독혈과 회복 억제를 한글 라벨로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[{
          kind: "hp_bar",
          text: "",
          playerHp: 900,
          playerMaxHp: 1_000,
          enemyHp: 800,
          enemyMaxHp: 1_000,
          enemySignatureResources: {
            toxicBlood: "7/10",
            toxicRecoveryLock: "2/2",
          },
        }]}
      />,
    );

    expect(html).toContain("독혈 7/10");
    expect(html).toContain("회복 억제 2/2");
    expect(html).not.toContain("toxicBlood");
    expect(html).not.toContain("toxicRecoveryLock");
  });

  it("빙하 거수의 한기와 빙결 자원을 한글 라벨로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "hp_bar",
            text: "",
            playerHp: 900,
            playerMaxHp: 1_000,
            enemyHp: 800,
            enemyMaxHp: 1_000,
            enemySignatureResources: {
              glacialChill: "7/10",
              glacialFreeze: "1/1",
            },
          },
        ]}
      />,
    );

    expect(html).toContain("한기 7/10");
    expect(html).toContain("빙결 1/1");
    expect(html).not.toContain("glacialChill");
    expect(html).not.toContain("glacialFreeze");
  });

  it("불괴의 성채 방벽 시험 자원을 한글 라벨로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[{
          kind: "hp_bar",
          text: "",
          playerHp: 900,
          playerMaxHp: 1_000,
          enemyHp: 800,
          enemyMaxHp: 1_000,
          enemySignatureResources: {
            fortressTrial: "2/4 · 240틱",
            fortressDamage: "18,200 / 32,400",
            fortressEnrage: "예상 3단계",
          },
        }]}
      />,
    );

    expect(html).toContain("방벽 시험 2/4 · 240틱");
    expect(html).toContain("방벽 피해 18,200 / 32,400");
    expect(html).toContain("성채 광폭 예상 3단계");
    expect(html).not.toContain("fortressTrial");
  });

  it("불멸의 광전왕 생명과 재생 자원을 한글 라벨로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[{
          kind: "hp_bar",
          text: "",
          playerHp: 900,
          playerMaxHp: 1_000,
          enemyHp: 7_000_000,
          enemyMaxHp: 10_800_000,
          enemySignatureResources: {
            immortalLife: "2/3",
            immortalLifeHp: "3,328,000 / 3,564,000",
            immortalRegeneration: "2행동 · 1회",
            immortalEnrage: "공격 +12% · 속도 +6%",
          },
        }]}
      />,
    );

    expect(html).toContain("불멸 생명 2/3");
    expect(html).toContain("현재 생명 3,328,000 / 3,564,000");
    expect(html).toContain("재생 2행동 · 1회");
    expect(html).toContain("광폭 공격 +12% · 속도 +6%");
    expect(html).not.toContain("immortalLife");
  });

  it("천공의 수정안 기믹 자원을 한글 라벨로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[{
          kind: "hp_bar",
          text: "",
          playerHp: 900,
          playerMaxHp: 1_000,
          enemyHp: 7_000_000,
          enemyMaxHp: 10_800_000,
          enemySignatureResources: {
            crystalEyeAim: "225틱",
            crystalEyeArtillery: "50%",
            crystalEyeDisruption: "40 / 40",
            crystalEyeCore: "노출 180틱 · 받는 피해 +25%",
            crystalEyeLastArtillery: "40중첩 · 50% · 31 피해",
          },
        }]}
      />,
    );

    expect(html).toContain("천공 포격까지 225틱");
    expect(html).toContain("현재 예상 위력 50%");
    expect(html).toContain("조준 붕괴 40 / 40");
    expect(html).toContain("수정 핵 노출 180틱 · 받는 피해 +25%");
    expect(html).toContain("직전 포격 40중첩 · 50% · 31 피해");
    expect(html).not.toContain("crystalEye");
  });

  it("HP 스냅샷에 삼중 결계 잔량과 영역 안정을 밝음·소모 상태로 표시한다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          {
            kind: "hp_bar",
            text: "",
            playerHp: 900,
            playerMaxHp: 1_000,
            enemyHp: 800,
            enemyMaxHp: 1_000,
            playerSignatureResources: {
              physicalWard: 2,
              magicWard: 1,
              purificationWard: 0,
              domainStability: 3,
            },
          },
        ]}
      />,
    );

    expect(html).toContain('aria-label="금강결계 2"');
    expect(html).toContain('aria-label="봉마결계 1"');
    expect(html).toContain('aria-label="정화결계 0"');
    expect(html).toContain('aria-label="영역 안정 3"');
    expect(html).toContain('data-active="true"');
    expect(html).toContain('data-active="false"');
  });
});

it("고통 유예는 이전 행동이 아닌 해당 피격 카드에 표시한다", () => {
  const items = groupBattleLogActions([
    { kind: "player_attack", text: "고통의 기도! 100 피해를 입혔다.", turn: "player", t: 100 },
    { kind: "info", text: "[고통 유예] 20 유예 (고통 20)", turn: "enemy", t: 200, painEvent: { kind: "defer", amount: 20, remaining: 20 } },
    { kind: "enemy_attack", text: "기본 공격! 80 피해를 입혔다.", turn: "enemy", t: 200 },
  ]);
  expect(items).toHaveLength(2);
  expect(items[1]).toMatchObject({ kind: "action", effects: [{ painEvent: { kind: "defer", amount: 20 } }] });
});

describe("다음 공격을 강화하는 고유 효과 표시", () => {
  const boostedCast = (text: string): BattleLogEntry[] => [
    { kind: "player_attack", text: "원시 포식! 180033 피해를 입혔다.", turn: "player", t: 100 },
    { kind: "hp_bar", text: "", playerHp: 1, playerMaxHp: 1, enemyHp: 1, enemyMaxHp: 1, turn: "player", t: 100 },
    { kind: "info", text, turn: "player", t: 150 },
    { kind: "player_attack", text: "원시 포식! 225041 피해를 입혔다.", turn: "player", t: 150 },
  ];

  it.each([
    "[보정 사격] 피해 +25%",
    "[별궤 조준] 피해 +15%",
    "[빙결 일격] 빙결된 적에게 피해 +30%",
    "[궤도 절단] 방어·마법방어 50% 무시, 피해 +100%",
    "[수정 집속] 피해 +25%",
  ])("%s 는 앞 행동 아래가 아니라 강화된 행동 카드에 표시한다", (text) => {
    const items = groupBattleLogActions(boostedCast(text)).filter(
      (item) => item.kind !== "entry" || item.entry.kind !== "hp_bar",
    );

    expect(items).toMatchObject([
      { kind: "action", main: { text: "원시 포식! 180033 피해를 입혔다." }, effects: [] },
      { kind: "action", main: { text: "원시 포식! 225041 피해를 입혔다." }, effects: [{ text }] },
    ]);
  });

  it("수정 집속 줄은 뒤따르는 스킬 시전 카드에 붙는다", () => {
    const items = groupBattleLogActions([
      { kind: "player_attack", text: "만뢰 강림! 1200 피해를 입혔다.", turn: "player", t: 100 },
      { kind: "info", text: "[수정 집속] 피해 +25%", turn: "player", t: 200 },
      { kind: "info", text: "", turn: "player", t: 200, skillCast: { skillId: "v2c_x", skillName: "만뢰 강림" } },
      { kind: "player_attack", text: "만뢰 강림! 1500 피해를 입혔다.", turn: "player", t: 200 },
    ]);

    expect(items).toMatchObject([
      { kind: "action", main: { text: "만뢰 강림! 1200 피해를 입혔다." }, effects: [] },
      { kind: "action", main: { text: "만뢰 강림! 1500 피해를 입혔다." }, effects: [{ text: "[수정 집속] 피해 +25%" }] },
    ]);
  });

  // 건의 #982: 응징은 맞힌 뒤에 소모되므로 강화된 공격 뒤에 기록된다. 다음 행동으로 옮기지 않는다.
  it("응징을 얻은 줄은 적 공격 카드에, 쓴 줄은 강화된 공격 카드에 붙는다", () => {
    const items = groupBattleLogActions([
      { kind: "enemy_attack", text: "공격! 100 피해를 입혔다.", turn: "enemy", t: 30 },
      { kind: "info", text: "[응징] 다음 공격 피해 +20%", turn: "enemy", t: 30 },
      { kind: "info", text: "", turn: "player", t: 100, skillCast: { skillId: "v2c_martial_combo", skillName: "연환 난타" } },
      { kind: "player_attack", text: "연환 난타! 31 피해를 입혔다.", turn: "player", t: 100 },
      { kind: "player_attack", text: "연환 난타! 31 피해를 입혔다.", turn: "player", t: 100 },
      { kind: "info", text: "[응징] 피해 +20%", turn: "player", t: 100 },
      { kind: "player_attack", text: "공격! 50 피해를 입혔다.", turn: "player", t: 200 },
    ]);

    expect(items).toMatchObject([
      { kind: "action", main: { text: "공격! 100 피해를 입혔다." }, effects: [{ text: "[응징] 다음 공격 피해 +20%" }] },
      { kind: "action", main: { text: "연환 난타! 31 피해를 입혔다." }, effects: [{ text: "[응징] 피해 +20%" }] },
      { kind: "action", main: { text: "공격! 50 피해를 입혔다." }, effects: [] },
    ]);
  });

  it("앞 행동이 아직 열려 있어도 강화 효과를 그 행동에 붙이지 않는다", () => {
    const items = groupBattleLogActions(
      boostedCast("[보정 사격] 피해 +25%").filter((entry) => entry.kind !== "hp_bar"),
    );

    expect(items).toMatchObject([
      { kind: "action", main: { text: "원시 포식! 180033 피해를 입혔다." }, effects: [] },
      { kind: "action", main: { text: "원시 포식! 225041 피해를 입혔다." }, effects: [{ text: "[보정 사격] 피해 +25%" }] },
    ]);
  });

  it("같은 이름의 라벨이어도 피해 강화 문구가 아니면 앞 행동의 효과로 둔다", () => {
    const text = "[궤도 절단] 대상의 방어가 흔들렸다";
    const items = groupBattleLogActions([
      { kind: "enemy_attack", text: "궤도 절단! 100 피해를 입혔다.", turn: "enemy", t: 100 },
      { kind: "info", text, turn: "enemy", t: 100 },
    ]);

    expect(items).toMatchObject([{ kind: "action", effects: [{ text }] }]);
  });
});

describe("행동마다 맞은 쪽 남은 HP", () => {
  const hpBar = (t: number, playerHp: number, enemyHp: number): BattleLogEntry => ({
    kind: "hp_bar", text: "", t, playerHp, playerMaxHp: 500, enemyHp, enemyMaxHp: 1000,
  });
  const remaining = (html: string) =>
    [...html.matchAll(/data-battle-hp-after="[^"]*"[^>]*>(.*?)<\/div>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));

  it("각 피해 행동 카드에 그 행동 뒤 맞은 쪽의 남은 HP를 보여 준다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        playerName="나"
        enemyName="표적"
        entries={[
          { kind: "player_attack", text: "화염구! 300 피해를 입혔다.", turn: "player", t: 100 },
          hpBar(150, 500, 700),
          { kind: "enemy_attack", text: "할퀴기! 120 피해를 입혔다.", turn: "enemy", t: 150 },
          hpBar(200, 380, 700),
          { kind: "player_attack", text: "화염구! 250 피해를 입혔다.", turn: "player", t: 200 },
          hpBar(300, 380, 450),
        ]}
      />,
    );

    expect(remaining(html)).toEqual([
      "표적 남은 HP 700 / 1,000 (70%)",
      "나 남은 HP 380 / 500 (76%)",
      "표적 남은 HP 450 / 1,000 (45%)",
    ]);
  });

  it("다음 행동의 틱이 찍힌 HP 기록이 다음 묶음으로 넘어가도 앞 행동에 붙인다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        enemyName="표적"
        entries={[
          { kind: "player_attack", text: "화염구! 300 피해를 입혔다.", turn: "player", t: 390 },
          hpBar(410, 500, 700),
          { kind: "player_attack", text: "화염구! 300 피해를 입혔다.", turn: "player", t: 410 },
          hpBar(430, 500, 400),
        ]}
      />,
    );

    expect(remaining(html)).toEqual([
      "표적 남은 HP 700 / 1,000 (70%)",
      "표적 남은 HP 400 / 1,000 (40%)",
    ]);
  });

  it("틱이 없는 옛 기록과 피해가 없는 행동에는 남은 HP를 붙이지 않는다", () => {
    const html = renderToStaticMarkup(
      <BattleLogList
        entries={[
          { kind: "player_attack", text: "공격! 300 피해를 입혔다.", turn: "player" },
          { kind: "enemy_attack", text: "공격! 100 피해를 입혔다.", turn: "enemy" },
          { kind: "hp_bar", text: "", playerHp: 400, playerMaxHp: 500, enemyHp: 700, enemyMaxHp: 1000 },
          { kind: "info", text: "", turn: "player", t: 500, skillCast: { skillId: "v2c_x", skillName: "명상" } },
          { kind: "info", text: "[명상] MP +100", turn: "player", t: 500 },
          hpBar(600, 400, 700),
        ]}
      />,
    );

    expect(remaining(html)).toEqual([]);
  });
});
