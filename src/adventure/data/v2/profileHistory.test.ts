import { describe, expect, it } from "vitest";
import { TITLES } from "@/adventure/data/titles";
import { EXPLORATION_GRADE_TITLE_IDS } from "@/adventure/data/v2/unexploredGrade";
import {
  buildProfileHistory,
  daysSinceStart,
  formatHistoryDate,
  PROFILE_HISTORY_TITLES,
  reachedMasteryTowerFloor100,
  tier7MilestoneJobId,
  type ProfileHistorySources,
} from "./profileHistory";

const AFTER_OPEN = new Date("2026-08-02T02:38:00Z"); // 2026-08-02 11:38 KST

function sources(over: Partial<ProfileHistorySources> = {}): ProfileHistorySources {
  return {
    userCreatedAt: AFTER_OPEN,
    milestones: [],
    titles: {},
    jobHistory: [],
    towerLifetimeBestFloor: 0,
    trophies: [],
    arena: [],
    ...over,
  };
}

describe("시작일", () => {
  it("가입이 베타 경계보다 이르면 가입 시각을 베타 참여로 쓴다", () => {
    const history = buildProfileHistory(
      sources({
        userCreatedAt: new Date("2026-06-27T04:44:00Z"),
        milestones: [
          { kind: "character_created", ref: "", occurredAt: new Date("2026-08-01T08:00:00Z") },
        ],
      }),
    );
    expect(history.start).toEqual({ at: "2026-06-27T04:44:00.000Z", beta: true });
  });

  it("경계 바로 직전(07-31 23:59 KST) 가입도 베타다", () => {
    const history = buildProfileHistory(
      sources({ userCreatedAt: new Date("2026-07-31T14:59:00Z") }),
    );
    expect(history.start.beta).toBe(true);
  });

  it("경계 이후 가입이면 캐릭터 생성 기록을 먼저 쓴다", () => {
    const history = buildProfileHistory(
      sources({
        milestones: [
          { kind: "character_created", ref: "", occurredAt: new Date("2026-08-03T00:00:00Z") },
        ],
      }),
    );
    expect(history.start).toEqual({ at: "2026-08-03T00:00:00.000Z", beta: false });
  });

  it("캐릭터 생성 기록이 없으면 가입 시각을 쓴다", () => {
    expect(buildProfileHistory(sources()).start).toEqual({
      at: "2026-08-02T02:38:00.000Z",
      beta: false,
    });
  });
});

describe("칭호", () => {
  it("이력 표에 있는 칭호만, 획득 시각이 숫자인 것만 넣는다", () => {
    const history = buildProfileHistory(
      sources({
        titles: {
          winter_finisher: { obtainedAt: Date.parse("2026-12-08T03:00:00Z") },
          level_100: { obtainedAt: Date.parse("2026-12-01T03:00:00Z") },
          v2_unexplored_skyward_crystal_eye: { obtainedAt: "x" },
          v2_unexplored_toxic_blood_lord: { obtainedAt: 0 },
          xmas_waiting: null,
        },
      }),
    );
    expect(history.entries).toEqual([
      {
        at: "2026-12-08T03:00:00.000Z",
        kind: "limited",
        label: "겨울을 완주한 모험가",
        sub: "한정 칭호 · 2026 겨울 이벤트 말판 15바퀴 보상",
      },
    ]);
  });

  it("기록 돌파 칭호는 줄 제목과 칭호 이름을 아랫줄에 쓴다", () => {
    const history = buildProfileHistory(
      sources({
        titles: {
          [EXPLORATION_GRADE_TITLE_IDS[10]]: { obtainedAt: Date.parse("2026-11-24T01:00:00Z") },
        },
      }),
    );
    expect(history.entries[0]).toEqual({
      at: "2026-11-24T01:00:00.000Z",
      kind: "record",
      label: "미개척지 탐사 등급 10",
      sub: "칭호 미개척지 길잡이",
    });
  });
});

describe("아레나와 트로피", () => {
  it("아레나 챔피언십은 1~3위만 메달 색과 함께 넣는다", () => {
    const at = (d: string) => new Date(d);
    const history = buildProfileHistory(
      sources({
        arena: [
          { placement: "1위", completedAt: at("2026-08-30T12:00:00Z") },
          { placement: "2위", completedAt: at("2026-09-30T12:00:00Z") },
          { placement: "3위", completedAt: at("2026-10-30T12:00:00Z") },
          { placement: "4위", completedAt: at("2026-11-30T12:00:00Z") },
        ],
      }),
    );
    expect(history.entries.map((e) => [e.label, e.medal, e.kind, e.sub])).toEqual([
      ["아레나 챔피언십 3위", "bronze", "arena", null],
      ["아레나 챔피언십 준우승", "silver", "arena", null],
      ["아레나 챔피언십 우승", "gold", "arena", null],
    ]);
  });

  it("트로피는 전설 등급 달성만, 정의가 있는 트로피만 넣는다", () => {
    const history = buildProfileHistory(
      sources({
        trophies: [
          { trophyId: "mastery:overall", legendaryAt: "2026-11-10T05:00:00.000Z" },
          { trophyId: "mastery:fish", legendaryAt: null },
          { trophyId: "research:2026-11", legendaryAt: "2026-11-12T05:00:00.000Z" },
        ],
      }),
    );
    expect(history.entries).toEqual([
      {
        at: "2026-11-10T05:00:00.000Z",
        kind: "trophy",
        label: "트로피 모험왕의 대서",
        sub: "전설 등급 달성",
      },
    ]);
  });
});

describe("7차 전직과 탑 100층", () => {
  it("기록된 7차는 날짜와 함께, 나머지 7차 이력은 날짜 기록 전으로 간다", () => {
    const history = buildProfileHistory(
      sources({
        jobHistory: ["swordsaint", "shadowblade", "aegis"],
        milestones: [
          { kind: "tier7_job", ref: "aegis", occurredAt: new Date("2026-12-21T01:00:00Z") },
        ],
      }),
    );
    expect(history.entries).toEqual([
      { at: "2026-12-21T01:00:00.000Z", kind: "job", label: "7차 이지스 전직", sub: null },
    ]);
    expect(history.undated).toEqual(["7차 무영검신"]);
  });

  it("탑 100층은 기록이 있으면 날짜와, 없고 최고층이 100이면 날짜 기록 전, 99면 넣지 않는다", () => {
    const recorded = buildProfileHistory(
      sources({
        towerLifetimeBestFloor: 100,
        milestones: [
          { kind: "mastery_tower_100", ref: "", occurredAt: new Date("2026-12-22T01:00:00Z") },
        ],
      }),
    );
    expect(recorded.entries).toEqual([
      { at: "2026-12-22T01:00:00.000Z", kind: "record", label: "숙련의 탑 100층", sub: null },
    ]);
    expect(recorded.undated).toEqual([]);

    const past = buildProfileHistory(
      sources({ towerLifetimeBestFloor: 100, jobHistory: ["shadowblade"] }),
    );
    expect(past.entries).toEqual([]);
    expect(past.undated).toEqual(["7차 무영검신", "숙련의 탑 100층"]);

    expect(buildProfileHistory(sources({ towerLifetimeBestFloor: 99 })).undated).toEqual([]);
  });

  it("탑이 150층으로 늘어도 기록은 100층 그대로다", () => {
    expect(buildProfileHistory(sources({ towerLifetimeBestFloor: 120 })).undated).toEqual([
      "숙련의 탑 100층",
    ]);
  });
});

it("이력은 최신순으로 정렬한다", () => {
  const history = buildProfileHistory(
    sources({
      titles: { winter_finisher: { obtainedAt: Date.parse("2026-12-08T03:00:00Z") } },
      arena: [{ placement: "1위", completedAt: new Date("2026-08-30T12:00:00Z") }],
      milestones: [
        { kind: "tier7_job", ref: "aegis", occurredAt: new Date("2026-12-21T01:00:00Z") },
      ],
    }),
  );
  expect(history.entries.map((e) => e.label)).toEqual([
    "7차 이지스 전직",
    "겨울을 완주한 모험가",
    "아레나 챔피언십 우승",
  ]);
});

describe("기록 판정", () => {
  it("7차 직업으로 처음 전직할 때만 기록 대상이다", () => {
    expect(tier7MilestoneJobId("aegis", [])).toBe("aegis");
    expect(tier7MilestoneJobId("aegis", ["swordsaint", "aegis"])).toBeNull();
    expect(tier7MilestoneJobId("swordsaint", [])).toBeNull();
    expect(tier7MilestoneJobId("no_such_job", [])).toBeNull();
  });

  it("탑 최고층이 100 미만에서 100이 될 때만 기록 대상이다", () => {
    expect(reachedMasteryTowerFloor100(99, 100)).toBe(true);
    expect(reachedMasteryTowerFloor100(100, 100)).toBe(false);
    expect(reachedMasteryTowerFloor100(98, 99)).toBe(false);
    expect(reachedMasteryTowerFloor100(100, 101)).toBe(false);
    expect(reachedMasteryTowerFloor100(149, 150)).toBe(false);
  });
});

describe("날짜 표시", () => {
  it("KST 날짜로 점을 찍어 적는다", () => {
    expect(formatHistoryDate("2026-12-20T15:30:00Z")).toBe("2026.12.21");
  });

  it("며칠째는 KST 날짜로 오늘 - 시작일 + 1", () => {
    expect(
      daysSinceStart("2026-08-01T15:00:00Z", new Date("2026-12-27T15:30:00Z")),
    ).toBe(149);
    expect(
      daysSinceStart("2026-12-27T15:00:00Z", new Date("2026-12-27T15:30:00Z")),
    ).toBe(1);
  });
});

describe("칭호 표", () => {
  it("표의 칭호는 모두 실제 칭호다", () => {
    for (const id of Object.keys(PROFILE_HISTORY_TITLES)) {
      expect(TITLES[id], id).toBeDefined();
    }
  });

  it("조건이 연도로 시작하는 이벤트 칭호는 모두 한정 칭호로 들어 있다", () => {
    const eventTitles = Object.values(TITLES)
      .filter((title) => /^\d{4} /.test(title.condition))
      .map((title) => title.id);
    expect(eventTitles.length).toBeGreaterThan(0);
    for (const id of eventTitles) {
      expect(PROFILE_HISTORY_TITLES[id]?.kind, id).toBe("limited");
    }
  });
});
