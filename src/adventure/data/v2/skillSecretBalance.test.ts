// 비결 측정 확정표를 회귀 시험으로 고정한다. 첫 묶음 36종만 다룬다(새 224종은 skillSecretBalanceComplete.test.ts).
//   12-10에 확정한 범위를 12-13에 새 종류와 같은 기준(극의 최댓값 +3%, 세 칸 합 +10% 안)으로 다시 잡았다(오너 결정).
//   측정: scripts/measure-skill-secrets.ts(SECRETS_TOP=8), 보고서 docs/superpowers/reports/2026-12-skill-secrets-complete-measure.md 3.9절
//   (12-10의 첫 확정표는 2026-12-skill-secrets-measure.md). 수치를 고치면 측정을 다시 하고 이 표와 보고서를 함께 고친다.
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
 * 종류별 확정표. gains는 등급마다 가장 좋은 수치에서 잰 [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]의 최댓값(그 스킬 사용자 가운데 전투력 상위 8명 기준).
 * null은 그 지표가 대조(난수만 바꾼) 폭 안이거나 손해라서 상한 판정에 쓰지 않았다는 뜻이다.
 * status:
 *   measured: 상한 안이어야 한다. 토벌·아레나는 잰 네 지점에 직선을 맞춘 값이다.
 *   noEffect: 지금 사용자에게는 세 지표가 모두 대조 폭 안이다. unmeasurable: 사용자가 없거나 시전하지 않는다.
 *   tradeoff: 맞바꿈이라 지금 사용자에게는 손해다. artifact: 스킬을 장착에서 빼도 같은 결과라 비결이 준 힘으로 보지 않는다.
 */
type Gains = readonly [number | null, number | null, number | null];
type Confirmed = {
  status: "measured" | "noEffect" | "unmeasurable" | "tradeoff" | "artifact";
  ranges: readonly (readonly [number, number])[];
  gains: readonly Gains[] | null;
  basis: string;
};
type LegacyKindId = (typeof LEGACY_SKILL_SECRET_KINDS)[number]["id"];
const CONFIRMED: Record<LegacyKindId, Confirmed> = {
  gyeolsa: { status: "noEffect", ranges: [[45, 45], [50, 50], [55, 58], [63, 66]], gains: null, basis: "대조 폭 안" },
  cheolong: { status: "measured", ranges: [[1, 4], [8, 12], [19, 23], [35, 41]], gains: [[null, null, null], [null, null, null], [1.6, null, null], [3.0, 3.0, null]], basis: "원소군주 처치 속도·토벌(씨앗 12벌·토벌 6판, 수치 41에서 +3.05%·+3.1%) · 아레나와 무승부율은 864판 재확인에서 우연 폭 안" },
  ganpa: { status: "noEffect", ranges: [[3, 3], [4, 4], [5, 6], [7, 8]], gains: null, basis: "대조 폭 안" },
  bungnak: { status: "tradeoff", ranges: [[13, 13], [14, 14], [15, 15], [16, 16]], gains: null, basis: "사용자 여덟 가운데 셋은 손해이고 나머지는 대조 폭 안이다(토벌 +2% 안팎, 수치와 거의 무관). 씨앗 3벌 측정에서 역병 군주(52위) 토벌이 수치 18에서 +3.9%로 곧게 올라 극의 최댓값을 16으로 낮췄다" },
  jaerim: { status: "tradeoff", ranges: [[30, 34], [40, 44], [50, 55], [65, 70]], gains: null, basis: "지금 사용자에게는 손해" },
  heungeum: { status: "noEffect", ranges: [[1, 1], [2, 2], [3, 3], [4, 5]], gains: null, basis: "대조 폭 안" },
  geobyeom: { status: "unmeasurable", ranges: [[65, 70], [75, 80], [85, 90], [100, 110]], gains: null, basis: "시전 없음" },
  hwaheun: { status: "unmeasurable", ranges: [[16, 17], [18, 19], [20, 22], [24, 26]], gains: null, basis: "사용자 없음" },
  janbul: { status: "noEffect", ranges: [[40, 45], [55, 60], [70, 75], [90, 100]], gains: null, basis: "대조 폭 안" },
  yeongnin: { status: "measured", ranges: [[2, 2], [3, 3], [6, 7], [13, 15]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.2, null]], basis: "원소군주 토벌 · 지연에 기대는 빌드(에어로맨서, 용왕기사, 무패자, 수호자)는 손해" },
  sayeon: { status: "measured", ranges: [[22, 23], [24, 25], [26, 27], [30, 31]], gains: [[null, null, null], [null, null, null], [1.1, null, null], [2.6, 3.2, null]], basis: "흑월(7위) 토벌" },
  heobo: { status: "noEffect", ranges: [[6, 8], [10, 12], [14, 16], [20, 24]], gains: null, basis: "대조 폭 안" },
  ohaeng: { status: "unmeasurable", ranges: [[80, 82], [84, 86], [88, 90], [93, 95]], gains: null, basis: "시전 없음" },
  ssangtan: { status: "measured", ranges: [[40, 41], [42, 44], [45, 47], [50, 51]], gains: [[null, null, null], [null, null, null], [1.4, null, null], [2.5, 2.9, null]], basis: "혈흔추적자(42위) 토벌" },
  eungchuk: { status: "measured", ranges: [[20.7, 21], [21.4, 21.8], [22.4, 22.8], [24, 24.6]], gains: [[null, null, null], [1.2, null, null], [1.9, null, null], [3.0, null, null]], basis: "태초술사(14위) 처치 속도 · 손해 보는 사용자 있음" },
  gyeolbak: { status: "unmeasurable", ranges: [[14, 14], [15, 16], [17, 18], [20, 21]], gains: null, basis: "난이도 90에서도 못 이김" },
  cheonyang: { status: "measured", ranges: [[45.1, 45.6], [46.3, 46.9], [47.8, 48.5], [50.4, 51.3]], gains: [[null, null, null], [null, null, null], [1.6, null, null], [3.0, null, null]], basis: "불굴의 생환자(19위) 처치 속도" },
  seongno: { status: "measured", ranges: [[1, 3], [6, 9], [13, 16], [24, 28]], gains: [[null, null, null], [null, null, null], [1.2, null, null], [2.4, 3.1, null]], basis: "무패자(9위) 토벌" },
  yeonroe: { status: "noEffect", ranges: [[20, 25], [30, 35], [40, 45], [55, 60]], gains: null, basis: "대조 폭 안" },
  bangjeon: { status: "noEffect", ranges: [[5, 6], [7, 8], [9, 10], [12, 13]], gains: null, basis: "대조 폭 안" },
  gwajeon: { status: "measured", ranges: [[5.6, 6], [6.4, 6.7], [7.3, 7.7], [8.8, 9.4]], gains: [[null, null, null], [0.8, 1.2, null], [1.3, 1.8, null], [2.6, 3.0, null]], basis: "대마도사 토벌(그 캐릭터의 우연 폭은 크지만 수치에 비례해 오른다) · 재앙술사 처치 속도" },
  bunyeong: { status: "measured", ranges: [[1, 1], [2, 3], [5, 6], [10, 11]], gains: [[null, null, null], [null, null, null], [null, null, 2.2], [null, null, 2.7]], basis: "용왕기사(3위) 아레나(864판, 고친 범위에서 +1.5~2.7%p. 고치기 전에는 수치 25에서 +4.9%p)" },
  wolyeong: { status: "noEffect", ranges: [[6, 8], [10, 12], [14, 16], [20, 24]], gains: null, basis: "대조 폭 안" },
  jamyeong: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 4], [5, 6]], gains: null, basis: "대조 폭 안" },
  samchim: { status: "noEffect", ranges: [[25, 30], [40, 48], [60, 70], [90, 100]], gains: null, basis: "대조 폭 안" },
  baldok: { status: "measured", ranges: [[1, 1], [2, 2], [3, 3], [5, 5]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.5, null, null]], basis: "철벽기사(108위) 처치 속도" },
  dokryu: { status: "unmeasurable", ranges: [[1, 1], [2, 2], [3, 3], [4, 4]], gains: null, basis: "사용자 없음" },
  yeolsang: { status: "unmeasurable", ranges: [[25, 30], [40, 48], [60, 70], [90, 100]], gains: null, basis: "난이도 90에서도 못 이김" },
  tamsik: { status: "unmeasurable", ranges: [[100, 101], [103, 104], [106, 107], [111, 113]], gains: null, basis: "사용자 없음 · 12-10에 잰 관통 1%당 +0.23%로 극의 최댓값 113이 +3.0%" },
  hyeolhyang: { status: "measured", ranges: [[0.1, 0.1], [0.2, 0.3], [0.4, 0.5], [0.8, 0.9]], gains: [[null, null, null], [null, null, null], [1.6, null, null], [3.0, null, null]], basis: "빙결술사(65위) 처치 속도" },
  binswae: { status: "unmeasurable", ranges: [[82, 84], [86, 88], [90, 92], [96, 98]], gains: null, basis: "시전 없음" },
  donggyeol: { status: "measured", ranges: [[51, 55], [60, 65], [71, 76], [90, 96]], gains: [[null, null, null], [null, null, null], [1.6, null, null], [2.9, null, null]], basis: "속죄주교(64위) 처치 속도" },
  yeongok: { status: "measured", ranges: [[1, 1], [2, 4], [5, 7], [10, 12]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "성휘기사 토벌(수치 1당 +0.29%, 극의 최댓값은 우연 폭 ±3.1 바로 아래) · 빙결에 기대는 속죄주교는 손해" },
  ambyeok: { status: "artifact", ranges: [[9, 9], [10, 11], [12, 13], [15, 16]], gains: null, basis: "문장술사(28위)가 지각진을 장착에서 빼기만 해도 같은 속도가 나온다(15 → 11행동, 체력이 낮아야 발악이 나가는 구성이라 적 행동 지연이 손해). 비결이 준 힘이 아니라 이미 고를 수 있던 선택" },
  budong: { status: "measured", ranges: [[20, 20.5], [21, 21.4], [22.2, 22.6], [24.1, 24.7]], gains: [[null, null, null], [null, null, null], [1.6, null, null], [2.8, 3.4, null]], basis: "태초술사(14위) 토벌" },
  ilseom: { status: "noEffect", ranges: [[10, 12], [14, 16], [19, 21], [25, 28]], gains: null, basis: "대조 폭 안" },
};

/** 새 종류와 같은 상한: 하급·중급 +2%, 상급 +3%, 극의 +3.3%(아레나는 %p). 범위는 극의 최댓값이 +3.0%에 오도록 잡았다. */
const CAP: Record<SkillSecretGrade, number> = { low: 2, mid: 2, high: 3, apex: 3.3 };
/** 잰 값의 오차(4%)까지는 상한 안으로 본다. */
const CAP_TOLERANCE = 1.04;
/**
 * 세 칸 합(12-13, 전투력 상위 24명, 씨앗 6벌): 그 캐릭터가 쓰는 첫 묶음 종류를 먼저 골라 셋을 극의 최댓값으로 함께 끼운
 * [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]. 첫 묶음 종류가 하나도 걸리지 않는 캐릭터는 뺐다(그쪽은 skillSecretBalanceComplete.test.ts).
 */
const THREE_SLOTS: readonly (readonly number[])[] = [[4.2, 7.2, 3.1], [2.9, 4.9, -0.7], [3.0, 7.0, 2.1], [3.1, -3.5, -1.7], [4.3, 4.9, 0], [4.8, 6.2, 1.9], [4.5, 7.1, 2.4], [0.4, 1.8, 0.9], [5.0, 7.4, 3.1], [2.3, -4.9, -2.8], [4.7, 7.7, -0.7], [3.4, 5.8, 1.0], [1.1, 5.2, -8.0], [6.6, -5.5, -5.6], [5.5, 6.5, 0], [3.4, 6.9, 1.0], [0.6, -9.5, -1.4], [4.7, -0.3, -0.3], [6.4, 4.9, 0.3], [1.7, 6.5, 0.7], [-7.1, -10.0, 0], [4.6, 5.5, 1.7], [2.2, 5.4, 0]];

describe("비결 확정표: 종류별 범위", () => {
  it("확정표의 범위가 종류표와 같다(범위를 고치면 다시 재고 이 표를 고친다)", () => {
    const measured = SKILL_SECRET_KINDS.slice(0, 36);
    expect(Object.keys(CONFIRMED).sort()).toEqual(measured.map((kind) => kind.id).sort());
    for (const kind of measured) {
      expect(SKILL_SECRET_GRADES.map((grade) => kind.ranges[grade]), kind.id).toEqual(CONFIRMED[kind.id as LegacyKindId].ranges);
    }
  });

  it("등급이 오르면 수치가 겹치지 않고 커진다", () => {
    for (const kind of LEGACY_SKILL_SECRET_KINDS) {
      const flat = SKILL_SECRET_GRADES.flatMap((grade) => kind.ranges[grade]);
      for (let index = 1; index < flat.length; index += 1) {
        const gradeChanged = index % 2 === 0;
        if (gradeChanged) expect(flat[index], kind.id).toBeGreaterThan(flat[index - 1]);
        else expect(flat[index], kind.id).toBeGreaterThanOrEqual(flat[index - 1]);
      }
    }
  });

  it("잰 종류는 등급마다 상한 안이다", () => {
    for (const [kindId, entry] of Object.entries(CONFIRMED)) {
      if (entry.status !== "measured") continue;
      expect(entry.gains, kindId).not.toBeNull();
      SKILL_SECRET_GRADES.forEach((grade, index) => {
        for (const value of entry.gains![index]) {
          if (value !== null) expect(value, `${kindId} ${grade}`).toBeLessThanOrEqual(CAP[grade] * CAP_TOLERANCE);
        }
      });
    }
  });

  it("세 칸을 합쳐도 +10% 안이다", () => {
    expect(THREE_SLOTS.length).toBeGreaterThanOrEqual(8);
    for (const row of THREE_SLOTS) for (const value of row) expect(value).toBeLessThanOrEqual(10);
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
