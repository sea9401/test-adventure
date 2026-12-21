// 룬 측정 확정표를 회귀 시험으로 고정한다. 첫 묶음 36종만 다룬다(새 224종은 skillSecretBalanceComplete.test.ts).
//   12-10에 확정한 범위를 12-13에 새 종류와 같은 기준(극의 최댓값 +3%, 세 칸 합 +10% 안)으로 다시 잡았다(오너 결정).
//   12-13 밤에 오너 결정으로 세 칸 합 한도를 +20%로 올리며 범위를 2배로 늘렸다(보고서 3.11절). gains는 그 전 측정값의 2배(직선 추정)다.
//   12-22에 오너 결정으로 하급·중급·상급의 자리를 위로 옮겼다(25~35·45~55·65~75, 극의는 그대로. 보고서 3.12절). 그 세 등급의 gains는 그 전 측정 지점 사이를 이은 추정이다.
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
 *   tradeoff: 맞바꿈이라 지금 사용자에게는 손해다. artifact: 스킬을 장착에서 빼도 같은 결과라 룬이 준 힘으로 보지 않는다.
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
  gyeolsa: { status: "noEffect", ranges: [[56, 60], [64, 68], [72, 76], [81, 87]], gains: null, basis: "대조 폭 안" },
  cheolong: { status: "measured", ranges: [[12, 17], [22, 27], [32, 37], [42, 49]], gains: [[3.2, null, null], [4.1, null, null], [5.1, null, null], [6.3, 2.7, null]], basis: "12-13 밤 다시 잼 · 원소군주(18위) 처치 속도" },
  ganpa: { status: "noEffect", ranges: [[4, 5], [6, 7], [10, 10], [11, 13]], gains: null, basis: "대조 폭 안" },
  bungnak: { status: "tradeoff", ranges: [[14, 15], [16, 16], [18, 18], [19, 19]], gains: null, basis: "사용자 여덟 가운데 셋은 손해이고 나머지는 대조 폭 안이다(토벌 +2% 안팎, 수치와 거의 무관). 씨앗 3벌 측정에서 역병 군주(52위) 토벌이 수치 18에서 +3.9%로 곧게 올라 극의 최댓값을 16으로 낮췄다" },
  jaerim: { status: "tradeoff", ranges: [[30, 38], [59, 61], [81, 82], [100, 110]], gains: null, basis: "12-13 밤 다시 잼 · 지금 사용자에게는 손해" },
  heungeum: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 6], [7, 9]], gains: null, basis: "대조 폭 안" },
  geobyeom: { status: "unmeasurable", ranges: [[88, 96], [106, 114], [124, 132], [135, 155]], gains: null, basis: "시전 없음" },
  hwaheun: { status: "unmeasurable", ranges: [[21, 23], [25, 27], [29, 31], [32, 36]], gains: null, basis: "사용자 없음" },
  janbul: { status: "noEffect", ranges: [[51, 56], [81, 88], [111, 120], [140, 160]], gains: null, basis: "대조 폭 안" },
  yeongnin: { status: "measured", ranges: [[8, 10], [14, 16], [20, 22], [26, 30]], gains: [[null, null, null], [null, 3.8, null], [null, 4.8, null], [2.6, 6.1, null]], basis: "12-13 밤 다시 잼 · 원소군주(12위) 토벌 · 손해 보는 사용자 있음" },
  sayeon: { status: "measured", ranges: [[26, 28], [30, 32], [34, 36], [38, 40]], gains: [[1.6, 2.2, null], [2.6, 3.9, null], [3.3, 5.5, null], [5.1, 6, null]], basis: "12-13 밤 다시 잼 · 용왕기사(3위) 토벌 · 12-22 다시 잼(6위 · 충왕 토벌). 극의 최댓값은 토벌 +7.2%로 상한을 넘는다(극의 범위는 이번에 바꾸지 않음, 보고서 3.12절)." },
  heobo: { status: "noEffect", ranges: [[11, 15], [19, 23], [27, 32], [34, 42]], gains: null, basis: "대조 폭 안" },
  ohaeng: { status: "unmeasurable", ranges: [[88, 90], [94, 96], [101, 102], [106, 110]], gains: null, basis: "시전 없음" },
  ssangtan: { status: "measured", ranges: [[46, 48], [50, 52], [55, 56], [60, 62]], gains: [[null, null, null], [null, null, null], [3.3, null, null], [5, 5.8, null]], basis: "혈흔추적자(42위) 토벌" },
  eungchuk: { status: "measured", ranges: [[22.6, 23.4], [24.2, 25], [25.8, 26.6], [27.3, 28.5]], gains: [[2.8, null, null], [3.9, null, null], [4.8, null, null], [6, null, null]], basis: "태초술사(14위) 처치 속도 · 손해 보는 사용자 있음" },
  gyeolbak: { status: "unmeasurable", ranges: [[18, 19], [20, 22], [23, 24], [26, 28]], gains: null, basis: "난이도 90에서도 못 이김" },
  cheonyang: { status: "measured", ranges: [[48.2, 49.4], [50.7, 51.9], [53.2, 54.4], [55.7, 57.5]], gains: [[null, null, null], [3.2, null, null], [4.5, null, null], [6, null, null]], basis: "불굴의 생환자(19위) 처치 속도" },
  seongno: { status: "measured", ranges: [[13, 19], [20, 26], [33, 39], [48, 56]], gains: [[1.4, 3, null], [1.9, 4.1, null], [2.7, 6.1, null], [4.9, 6.3, null]], basis: "12-13 밤 다시 잼 · 무패자(10위) 토벌 · 12-22 다시 잼(5위 · 전설의 나무꾼 토벌). 하급·중급·상급은 등급 상한에 닿는 수치까지만 올렸다. 극의 최댓값은 토벌 +8.8%로 상한을 넘는다(극의 범위는 이번에 바꾸지 않음, 보고서 3.12절)." },
  yeonroe: { status: "noEffect", ranges: [[31, 35], [51, 55], [71, 75], [90, 100]], gains: null, basis: "대조 폭 안" },
  bangjeon: { status: "noEffect", ranges: [[5, 7], [12, 12], [16, 16], [19, 21]], gains: null, basis: "대조 폭 안" },
  gwajeon: { status: "measured", ranges: [[7.5, 8.3], [9, 9.8], [10.5, 11.3], [12, 13.2]], gains: [[1.9, 2.7, null], [2.6, 3.6, null], [3.7, 4.7, null], [5.2, 6, null]], basis: "대마도사 토벌(그 캐릭터의 우연 폭은 크지만 수치에 비례해 오른다) · 재앙술사 처치 속도" },
  bunyeong: { status: "measured", ranges: [[3, 3], [4, 6], [14, 16], [20, 22]], gains: [[null, 4.1, null], [null, null, null], [null, 5.8, null], [null, null, 5.4]], basis: "용왕기사(3위) 아레나(864판, 고친 범위에서 +1.5~2.7%p. 고치기 전에는 수치 25에서 +4.9%p) · 12-22 다시 잼(1위 · 전설의 농부 토벌). 하급은 등급 상한에 닿는 수치까지만 올렸다. 중급은 더 올리면 상한을 넘어 그대로 뒀다(지금은 그 범위도 상한을 넘는다)." },
  wolyeong: { status: "noEffect", ranges: [[11, 15], [19, 23], [27, 32], [34, 42]], gains: null, basis: "대조 폭 안" },
  jamyeong: { status: "noEffect", ranges: [[3, 3], [5, 5], [7, 7], [8, 10]], gains: null, basis: "대조 폭 안" },
  samchim: { status: "noEffect", ranges: [[31, 35], [49, 55], [71, 75], [90, 100]], gains: null, basis: "대조 폭 안" },
  baldok: { status: "measured", ranges: [[2, 3], [4, 5], [6, 7], [9, 9]], gains: [[null, null, null], [null, null, null], [null, null, null], [5, null, null]], basis: "철벽기사(108위) 처치 속도" },
  dokryu: { status: "unmeasurable", ranges: [[2, 2], [4, 4], [5, 5], [7, 7]], gains: null, basis: "사용자 없음" },
  yeolsang: { status: "unmeasurable", ranges: [[31, 35], [49, 55], [71, 75], [90, 100]], gains: null, basis: "난이도 90에서도 못 이김" },
  tamsik: { status: "unmeasurable", ranges: [[106, 109], [112, 114], [117, 120], [122, 126]], gains: null, basis: "사용자 없음 · 12-10에 잰 관통 1%당 +0.23%로 극의 최댓값 113이 +3.0%" },
  hyeolhyang: { status: "measured", ranges: [[0.4, 0.6], [0.8, 1], [1.2, 1.4], [1.6, 1.8]], gains: [[null, null, null], [3.2, null, null], [4.6, null, null], [6, null, null]], basis: "빙결술사(65위) 처치 속도" },
  binswae: { status: "unmeasurable", ranges: [[90, 93], [96, 100], [103, 106], [110, 114]], gains: null, basis: "시전 없음" },
  donggyeol: { status: "measured", ranges: [[74, 82], [92, 100], [110, 118], [129, 141]], gains: [[null, null, null], [null, null, null], [4.3, null, null], [5.8, null, null]], basis: "속죄주교(64위) 처치 속도" },
  yeongok: { status: "measured", ranges: [[6, 8], [11, 13], [16, 18], [20, 24]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 6, null]], basis: "성휘기사 토벌(수치 1당 +0.29%, 극의 최댓값은 우연 폭 ±3.1 바로 아래) · 빙결에 기대는 속죄주교는 손해" },
  ambyeok: { status: "artifact", ranges: [[12, 14], [15, 17], [18, 20], [21, 23]], gains: null, basis: "문장술사(28위)가 지각진을 장착에서 빼기만 해도 같은 속도가 나온다(15 → 11행동, 체력이 낮아야 발악이 나가는 구성이라 적 행동 지연이 손해). 룬이 준 힘이 아니라 이미 고를 수 있던 선택" },
  budong: { status: "measured", ranges: [[22.4, 23.3], [24.2, 25.2], [26.1, 27], [28.2, 29.4]], gains: [[2.1, null, null], [3.2, 3.8, null], [4.3, 5.1, null], [5.7, 6.8, null]], basis: "12-13 밤 다시 잼 · 태초술사(15위) 토벌" },
  ilseom: { status: "noEffect", ranges: [[15, 16], [23, 25], [33, 34], [40, 46]], gains: null, basis: "대조 폭 안" },
};

/** 새 종류와 같은 상한: 하급·중급 +4%, 상급 +6%, 극의 +6.6%(아레나는 %p). 범위는 극의 최댓값이 +6%에 오도록 잡았다(12-13 밤 2배). */
const CAP: Record<SkillSecretGrade, number> = { low: 4, mid: 4, high: 6, apex: 6.6 };
/** 잰 값의 오차(4%)까지는 상한 안으로 본다. */
const CAP_TOLERANCE = 1.04;
/** 세 칸 합 한도(%). 12-13 오너 결정으로 10 → 20. */
const THREE_SLOT_LIMIT = 20;
/**
 * 세 칸 합(12-13 밤 범위 2배 뒤, 전투력 상위 24명, 씨앗 3벌): 그 캐릭터가 쓰는 첫 묶음 종류를 먼저 골라 셋을 극의 최댓값으로 함께 끼운
 * [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]. 첫 묶음 종류가 하나도 걸리지 않는 캐릭터는 뺐다(그쪽은 skillSecretBalanceComplete.test.ts).
 */
const THREE_SLOTS: readonly (readonly number[])[] = [[5, 9.2, -2.1], [8.8, 17.5, 1.4], [5.3, 3.1, 2.4], [9.7, 14.3, 9], [8.8, 17.4, -1.4], [5.3, 8.1, -4.2], [14, 19.4, 0.7], [3.6, -4.5, -0.7], [8.1, 2.6, 0], [11.5, 11.7, 2.1], [9.3, 11.1, 6.2]];

describe("룬 확정표: 종류별 범위", () => {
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

  it("세 칸을 합쳐도 +20% 안이다(오차 4% 포함)", () => {
    expect(THREE_SLOTS.length).toBeGreaterThanOrEqual(8);
    for (const row of THREE_SLOTS) for (const value of row) expect(value).toBeLessThanOrEqual(THREE_SLOT_LIMIT * CAP_TOLERANCE);
  });
});

describe("룬 확정표: 얻는 속도", () => {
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
