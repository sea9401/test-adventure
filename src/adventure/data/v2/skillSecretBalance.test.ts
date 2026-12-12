// 비결 측정 확정표(2026-12-10)를 회귀 시험으로 고정한다.
//   측정: scripts/measure-skill-secrets.ts, 보고서 docs/superpowers/reports/2026-12-skill-secrets-measure.md
//   수치를 고치면 측정을 다시 하고 이 표와 보고서를 함께 고친다.
import { describe, expect, it } from "vitest";
import {
  SKILL_SECRET_ACTION_GOLD,
  SKILL_SECRET_ACTION_MATERIAL,
  SKILL_SECRET_CRAFT_FRAGMENTS,
  SKILL_SECRET_DISMANTLE_FRAGMENTS,
  SKILL_SECRET_DROP_CHANCE,
  SKILL_SECRET_GRADE_WEIGHTS,
  SKILL_SECRET_MERGE_SUCCESS,
  SKILL_SECRET_GRADES,
  SKILL_SECRET_KINDS,
  type SkillSecretGrade,
} from "./skillSecrets";
import { LEGACY_SKILL_SECRET_KINDS } from "./skillSecretKinds/legacy";

/**
 * 종류별 확정표. gains는 등급별 최고 수치에서 잰 [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]의 최댓값(사용 상위 빌드 기준).
 * null은 그 지표가 대조(난수만 바꾼) 폭 안이라 판정하지 못했다는 뜻이다.
 * status:
 *   measured · estimated: 상한 안이어야 한다(estimated는 측정 지점 사이 보간·기울기 연장).
 *   noEffect: 지금 상위 빌드에는 걸리지 않는다. unmeasurable: 사용자가 없거나 시전하지 않는다. 둘 다 시작값.
 *   pending: 규칙을 바꿔야 해서 오너 결정을 기다린다. artifact: 한 캐릭터 패턴의 고리 때문이라 힘 증가로 보지 않는다.
 */
type Gains = readonly [number, number | null, number];
type Confirmed = {
  status: "measured" | "estimated" | "noEffect" | "unmeasurable" | "pending" | "artifact";
  ranges: readonly (readonly [number, number])[];
  gains: readonly Gains[] | null;
  basis: string;
};
type LegacyKindId = (typeof LEGACY_SKILL_SECRET_KINDS)[number]["id"];
const CONFIRMED: Record<LegacyKindId, Confirmed> = {
  gyeolsa: { status: "measured", ranges: [[45, 45], [50, 50], [55, 58], [63, 66]], gains: [[0, 0, 0], [0, 0.8, 0], [0, 0.9, 0], [0, 1.1, 0]], basis: "확인 측정" },
  cheolong: { status: "measured", ranges: [[8, 10], [13, 15], [20, 22], [42, 48]], gains: [[1.6, null, 0.7], [1.8, null, 0.7], [2.9, null, 0.7], [4.8, null, 0]], basis: "바뀐 규칙(걸 때 확률로 4번) 지점 10·15·22·48 확인 측정 · 토벌은 대조 폭(바람 마법사 +6.1%) 안" },
  ganpa: { status: "noEffect", ranges: [[3, 3], [4, 4], [5, 6], [7, 8]], gains: null, basis: "상위 사용자가 물리 빌드라 마법 공격이 없음" },
  bungnak: { status: "estimated", ranges: [[13, 14], [15, 16], [17, 18], [20, 22]], gains: [[0.1, 1, 0], [0.2, 2, 0], [0.3, 3, 0], [0.5, 5, 0]], basis: "토벌은 대조 폭 ±10%라 관통 1당 +0.5%(세 번 잰 기울기)로 잡음" },
  jaerim: { status: "measured", ranges: [[30, 34], [40, 44], [50, 55], [65, 70]], gains: [[0, 1.9, 0], [0, 1.6, 0], [0, 1.4, 0], [0, 1.8, 0]], basis: "확인 측정 · 검성은 두 번째 시전 행동만큼 속도 −1.6%" },
  heungeum: { status: "noEffect", ranges: [[1, 1], [2, 2], [3, 3], [4, 5]], gains: null, basis: "상위 사용자에게 지속 피해가 없음" },
  geobyeom: { status: "unmeasurable", ranges: [[65, 70], [75, 80], [85, 90], [100, 110]], gains: null, basis: "사용자가 홍련술을 시전하지 않음" },
  hwaheun: { status: "unmeasurable", ranges: [[16, 17], [18, 19], [20, 22], [24, 26]], gains: null, basis: "사용자 없음" },
  janbul: { status: "noEffect", ranges: [[40, 45], [55, 60], [70, 75], [90, 100]], gains: null, basis: "사용자가 겁화의 심장을 이미 장착" },
  yeongnin: { status: "measured", ranges: [[2, 2], [3, 3], [6, 7], [13, 15]], gains: [[0, 1.7, 0], [0, 1.9, 0], [0, 2.7, 0], [0.5, 4.3, 0]], basis: "탐색 지점 0·5·10·18 보간 · 지연에 기대는 각인술사·용왕기사는 속도 손해" },
  sayeon: { status: "measured", ranges: [[24, 25], [26, 28], [29, 31], [34, 36]], gains: [[0.4, 0.7, 0], [1.1, 1.9, 0.7], [1.7, 2.8, 0], [2.6, 4.4, 0]], basis: "확인 측정" },
  heobo: { status: "measured", ranges: [[6, 8], [10, 12], [14, 16], [20, 24]], gains: [[0.2, 0, 0], [0.4, 0, 0], [0.5, 0, 0], [0.7, 0, 0.7]], basis: "확인 측정" },
  ohaeng: { status: "unmeasurable", ranges: [[80, 82], [84, 86], [88, 90], [93, 95]], gains: null, basis: "사용자가 오원소 폭주를 시전하지 않음" },
  ssangtan: { status: "measured", ranges: [[52, 53], [54, 55], [56, 58], [60, 63]], gains: [[0.1, 0.1, 0.7], [0.2, 0.2, 0.7], [0.2, 0.3, 0.7], [0.4, 0.5, 1.4]], basis: "확인 측정 · 패턴 맨 앞 빌드는 지금 빌드보다 약해 제외" },
  eungchuk: { status: "measured", ranges: [[22, 23], [24, 24], [25, 25], [26, 27]], gains: [[1.4, 1.3, 0], [1.8, 0, 0], [2.9, 2.7, 0], [4.4, 4.1, 0]], basis: "확인 측정·탐색 · 토벌은 대조 폭 ±10%" },
  gyeolbak: { status: "unmeasurable", ranges: [[14, 14], [15, 16], [17, 18], [20, 21]], gains: null, basis: "사용자 없음" },
  cheonyang: { status: "measured", ranges: [[47, 48], [50, 52], [55, 57], [62, 66]], gains: [[0.4, 0.7, 0.7], [0.9, 1.6, 0], [1.5, 2.8, 0.7], [2.5, 4.9, 0.7]], basis: "바뀐 규칙(전환 비율) 확인 측정 · 하급 최댓값 48은 47·52 사이 보간" },
  seongno: { status: "measured", ranges: [[6, 8], [11, 13], [18, 21], [30, 34]], gains: [[0.5, 0.9, 0.7], [0.9, 1.4, 0.7], [1.4, 2.3, 1.4], [2.2, 3.7, 1.4]], basis: "바뀐 규칙(치명타 아닌 타격 피해) 확인 측정 · 하급 최댓값 8은 6·13 사이 보간" },
  yeonroe: { status: "measured", ranges: [[20, 25], [30, 35], [40, 45], [55, 60]], gains: [[1, null, 0], [1.1, null, 0], [1.1, null, 0], [1.2, null, 0]], basis: "확인 측정 · 토벌 +3.3%는 등급과 무관하게 같아 대조 폭(±17.7%) 안으로 봄" },
  bangjeon: { status: "measured", ranges: [[5, 6], [7, 8], [9, 10], [12, 13]], gains: [[0.2, 0.5, 0], [0.4, 0.8, 0], [0.4, 1, 0], [0.6, 1.3, 0]], basis: "확인 측정" },
  gwajeon: { status: "measured", ranges: [[6, 7], [8, 8], [9, 9], [11, 12]], gains: [[0.4, 0.7, 0], [1.4, 2, 0], [1.9, 2.7, 0.7], [3.3, 4.7, 0.7]], basis: "확인 측정" },
  bunyeong: { status: "estimated", ranges: [[2, 3], [4, 5], [9, 11], [22, 25]], gains: [[0.3, null, 1.3], [0.4, null, 1.9], [0.4, null, 3], [0.4, null, 4.9]], basis: "바뀐 규칙(확정 회피 한 번 더) 아레나 16판 지점 4·6·11·25 측정 · 하급 3·중급 5는 보간 · 토벌은 대조 폭 안" },
  wolyeong: { status: "measured", ranges: [[6, 8], [10, 12], [14, 16], [20, 24]], gains: [[0.1, 0, 0], [0.1, 0, 0.6], [0.1, 0, 0.6], [0.2, 0, 0.6]], basis: "첫 측정" },
  jamyeong: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 4], [5, 6]], gains: null, basis: "상위 사용자의 회피가 적음" },
  samchim: { status: "measured", ranges: [[25, 30], [40, 48], [60, 70], [90, 100]], gains: [[-0.3, -1, -2.1], [-0.2, -0.6, -2.1], [0.1, 0, -2.1], [0.3, 0.4, -2.1]], basis: "확인 측정 · 1명" },
  baldok: { status: "measured", ranges: [[3, 5], [7, 9], [12, 14], [20, 24]], gains: [[0.7, 0.5, 0.7], [1.9, 1.6, 0.7], [2.8, 2.5, 0.7], [4.8, 4.2, 1.4]], basis: "확인 측정" },
  dokryu: { status: "unmeasurable", ranges: [[1, 1], [2, 2], [3, 3], [4, 4]], gains: null, basis: "사용자 없음" },
  yeolsang: { status: "unmeasurable", ranges: [[25, 30], [40, 48], [60, 70], [90, 100]], gains: null, basis: "장착 2명, 사냥 조건 미달" },
  tamsik: { status: "estimated", ranges: [[100, 102], [104, 106], [108, 110], [112, 116]], gains: [[0, 0.5, 0], [0, 1.4, 0], [0, 2.3, 0], [0, 3.7, 0]], basis: "탐색 지점 90·95·100·106 · 106 위는 관통 1%당 +0.23% 연장" },
  hyeolhyang: { status: "measured", ranges: [[0.6, 0.6], [0.8, 0.8], [1, 1.1], [1.3, 1.5]], gains: [[0.2, 0, 0], [0.2, 0, 0], [0.3, 1, 0], [0.5, 1.2, 0]], basis: "확인 측정" },
  binswae: { status: "unmeasurable", ranges: [[82, 84], [86, 88], [90, 92], [96, 98]], gains: null, basis: "사용자가 빙하진을 시전하지 않음" },
  donggyeol: { status: "measured", ranges: [[68, 72], [78, 82], [90, 94], [108, 114]], gains: [[1.2, 0, 0], [2, 0, 0.7], [2.8, 0, 1.4], [4.2, 0, 1.4]], basis: "확인 측정" },
  yeongok: { status: "measured", ranges: [[5, 6], [8, 10], [12, 13], [18, 20]], gains: [[0, 0.7, 0], [0, 1.8, 0], [0, 2.7, 0], [0.1, 4.4, 0]], basis: "탐색·확인 측정 보간 · 빙결에 기대는 속죄주교는 토벌 −36% 이상 손해" },
  ambyeok: { status: "artifact", ranges: [[9, 9], [10, 11], [12, 13], [15, 16]], gains: null, basis: "한 캐릭터의 패턴이 지연 때문에 지각진만 반복하는 고리를 비결이 끊음(+19.6%·토벌 +182%), 다른 사용자는 지각진을 시전하지 않음" },
  budong: { status: "measured", ranges: [[20, 21], [22, 23], [24, 24], [26, 27]], gains: [[0.3, 0.6, 1], [1.1, 1.9, 0.7], [1.2, 2.5, 1], [2.1, 4.4, 2.1]], basis: "탐색·확인 측정" },
  ilseom: { status: "noEffect", ranges: [[10, 12], [14, 16], [19, 21], [25, 28]], gains: null, basis: "상위 사용자에게 두 번 때리는 물리 스킬이 없음" },
};

/** 3.1절 상한: 하급·중급 +2%, 상급 +3%, 극의 +5%(아레나는 %p). */
const CAP: Record<SkillSecretGrade, number> = { low: 2, mid: 2, high: 3, apex: 5 };
/** 세 칸 합 측정: 전투력 상위 5명에게 쓰는 스킬의 극의 최댓값 셋을 함께 끼움. [속도, 토벌, 아레나]. */
const THREE_SLOTS: readonly Gains[] = [
  [4.5, -0.1, -4.2],
  [4.6, 7.5, -2.1],
  [1.5, 9.1, -2.8],
  [2.9, 2.3, 2.8],
  [4.1, 4.4, -0.7],
  // 규칙을 바꾼 4종(철옹·분영·성로·천양)을 먼저 고르게 해 상위 8명을 다시 잼(2026-12-10).
  [4.2, 8.2, 1.4],
  [4.5, 7.7, 0.7],
  [-0.8, -0.4, 8.3],
  [3.3, 7, 1.4],
  [1.4, 1.2, 0.3],
  [1.4, 1.7, 0.7],
  [3.9, -0.1, 0.7],
  [-1.2, 1, 0],
];

describe("비결 확정표: 종류별 범위", () => {
  it("확정표의 범위가 종류표와 같다(범위를 고치면 다시 재고 이 표를 고친다)", () => {
    // 12-10 첫 묶음 36종의 확정표다. 완성판에서 더한 종류는 측정 뒤 이 표에 더한다.
    const measured = SKILL_SECRET_KINDS.slice(0, 36);
    expect(Object.keys(CONFIRMED).sort()).toEqual(measured.map((kind) => kind.id).sort());
    for (const kind of measured) {
      expect(SKILL_SECRET_GRADES.map((grade) => kind.ranges[grade]), kind.id).toEqual(CONFIRMED[kind.id as LegacyKindId].ranges);
    }
  });

  it("잰 종류는 등급마다 상한 안이다", () => {
    for (const [kindId, entry] of Object.entries(CONFIRMED)) {
      if (entry.status !== "measured" && entry.status !== "estimated") continue;
      expect(entry.gains, kindId).not.toBeNull();
      SKILL_SECRET_GRADES.forEach((grade, index) => {
        for (const value of entry.gains![index]) {
          if (value !== null) expect(value, `${kindId} ${grade}`).toBeLessThanOrEqual(CAP[grade]);
        }
      });
    }
  });

  it("세 칸을 합쳐도 +10% 안이다", () => {
    for (const row of THREE_SLOTS) for (const value of row) expect(value ?? 0).toBeLessThanOrEqual(10);
  });
});

describe("비결 확정표: 얻는 속도", () => {
  it("드롭 확률과 등급 가중치는 측정으로 정한 값이다", () => {
    // 극의 5 → 3(12-10): 서버 극의가 드롭 월 2.1개에서 1.25개로.
    // 극의 3 → 2(12-13): 가지를 다 찍으면 가중치 3은 월 3.6개라 목표(월 1~2개)를 넘는다. 2면 처음 월 0.7개, 다 찍은 뒤 월 2.4개.
    expect(SKILL_SECRET_DROP_CHANCE).toBe(1 / 1500);
    expect(SKILL_SECRET_GRADE_WEIGHTS).toEqual({ low: 7600, mid: 2000, high: 400, apex: 2 });
    expect(SKILL_SECRET_MERGE_SUCCESS).toEqual({ low: 0.2, mid: 0.05, high: 0.01 });
  });

  it("조각과 비용은 측정으로 정한 값이다", () => {
    // 상급 제작 280 → 220: 중앙 고참이 세 칸을 원하는 상급으로 채우는 날이 138일에서 114일로(목표 3~4달).
    expect(SKILL_SECRET_DISMANTLE_FRAGMENTS).toEqual({ low: 1, mid: 5, high: 80, apex: 400 });
    // 극의 제작 8,000 → 24,000(12-13): 회수를 다 찍은 중앙 고참이 하루 조각 30개라 8,000이면 9달에 하나였다. 24,000이면 약 2년 2개월.
    expect(SKILL_SECRET_CRAFT_FRAGMENTS).toEqual({ low: 40, mid: 150, high: 220, apex: 24000 });
    expect(SKILL_SECRET_ACTION_GOLD).toBe(1_000_000);
    expect(SKILL_SECRET_ACTION_MATERIAL).toBe(10);
  });
});
