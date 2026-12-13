// 룬 완성판 측정 확정표를 회귀 시험으로 고정한다. 새 224종만 다룬다(첫 묶음 36종은 skillSecretBalance.test.ts).
//   12-12에 사용자 상위 3명으로 잰 표를, 12-13에 사용자 상위 8명으로 넓혀 다시 잰 값으로 바꿨다(보고서 3.10절).
//   12-13 밤에 오너 결정으로 세 칸 합 한도를 +10%에서 +20%로 올리며 범위를 2배로 늘렸다(보고서 3.11절). gains는 12-13 측정값의 2배(직선 추정)이고,
//   폭이 큰 24종은 늘린 범위로 다시 재 보고서 3.11절에 적었다.
//   측정: scripts/measure-skill-secrets.ts(SECRETS_TOP=8), 보고서 docs/superpowers/reports/2026-12-skill-secrets-complete-measure.md
//   수치를 고치면 측정을 다시 하고 이 표와 보고서를 함께 고친다.
import { describe, expect, it } from "vitest";
import { SKILL_SECRET_GRADES, SKILL_SECRET_KINDS, type SkillSecretGrade } from "./skillSecrets";
import { LEGACY_SKILL_SECRET_KINDS } from "./skillSecretKinds/legacy";

/**
 * gains는 등급마다 가장 좋은 수치에서 잰 [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]의 최댓값(그 스킬 사용자 가운데 전투력 상위 8명 기준).
 * null은 그 지표가 대조(난수만 바꾼) 폭 안이거나 손해라서 상한 판정에 쓰지 않았다는 뜻이다.
 * status:
 *   measured: 상한 안이어야 한다. 토벌·아레나는 잰 네 지점에 직선을 맞춘 값이다.
 *   noEffect: 지금 사용자에게는 세 지표가 모두 대조 폭 안이다. unmeasurable: 사용자가 없거나 시전하지 않는다.
 *   tradeoff: 맞바꿈이라 지금 사용자에게는 손해다(잃는 쪽에 기대는 빌드). 다른 빌드용이라 시작값을 둔다.
 *   offset: 전환형이 없애는 효과가 어떤 빌드에게는 짐이어서, 수치와 무관하게 상한을 넘는 이득이 남는다. 범위로는 줄일 수 없어 예외로 적어 둔다.
 */
type Gains = readonly [number | null, number | null, number | null];
type Confirmed = {
  status: "measured" | "noEffect" | "unmeasurable" | "tradeoff" | "offset";
  ranges: readonly (readonly [number, number])[];
  gains: readonly Gains[] | null;
  basis: string;
};
const CONFIRMED: Record<string, Confirmed> = {
  manjeon: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 5.2, null]], basis: "흑월(7위) 토벌" },
  bangeuk: { status: "offset", ranges: [[230, 240], [250, 260], [270, 285], [300, 330]], gains: null, basis: "검성(56위) 처치 속도 +9.0~10.8%(수치와 무관). 반사 피해로 잡는 구성이라 받는 피해 감소가 없어지는 쪽이 빠르다. 다른 사용자 일곱은 대조 폭 안" },
  cheongap: { status: "tradeoff", ranges: [[14, 16], [18, 20], [22, 24], [28, 32]], gains: null, basis: "지금 사용자에게는 손해" },
  pyeonsu: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "대조 폭 안" },
  gyeonsu: { status: "noEffect", ranges: [[0.2, 1], [2.2, 3.2], [4.8, 5.8], [9, 10.4]], gains: null, basis: "대조 폭 안" },
  wanchung: { status: "measured", ranges: [[0.2, 0.4], [1, 1.4], [2.2, 2.6], [4, 4.8]], gains: [[null, null, 1.2], [null, null, 2.2], [null, null, 3.6], [null, null, 5.8]], basis: "대주술사(81위) 아레나(864판, 수치 2·6에서 +2.5·+6.7%p)" },
  chukgyeok: { status: "noEffect", ranges: [[10, 14], [18, 22], [26, 32], [40, 50]], gains: null, basis: "대조 폭 안" },
  pyeonmu: { status: "measured", ranges: [[9.3, 9.7], [10.1, 10.5], [11.1, 11.3], [12.5, 13.1]], gains: [[null, null, null], [null, null, null], [null, 3.6, null], [null, 5.6, null]], basis: "진홍성기사(46위) 토벌. 고치기 전 범위에서는 수치 12·16에서 +3.5·+6.1%(씨앗 12벌·토벌 6판). 방어력에 기대는 사용자는 손해" },
  howi: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  swaeryeok: { status: "measured", ranges: [[3.2, 3.8], [4.4, 5.2], [6.4, 7], [9.2, 10.2]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.2, 5.8, null]], basis: "각인술사(20위) 토벌" },
  bungi: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.2, 6, null]], basis: "에어로맨서(1위) 토벌" },
  paedo: { status: "noEffect", ranges: [[15, 19], [23, 29], [33, 41], [49, 61]], gains: null, basis: "대조 폭 안" },
  paegi: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]], gains: [[null, null, null], [null, null, null], [2.6, null, null], [4.4, 6, null]], basis: "에어로맨서(1위) 토벌" },
  cheolpi: { status: "noEffect", ranges: [[6, 8], [10, 12], [14, 16], [20, 24]], gains: null, basis: "대조 폭 안" },
  cheolgol: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  hyeolmaeng: { status: "noEffect", ranges: [[7, 7], [9, 9], [11, 11], [13, 15]], gains: null, basis: "대조 폭 안" },
  hyeolbyeok: { status: "measured", ranges: [[2, 4], [6, 10], [14, 18], [28, 32]], gains: [[null, null, null], [2, null, null], [3.2, null, null], [5.4, null, null]], basis: "광왕(50위) 처치 속도 · 손해 보는 사용자 있음" },
  sunhyeol: { status: "noEffect", ranges: [[4, 4], [6, 6], [8, 8], [10, 12]], gains: null, basis: "대조 폭 안" },
  heonsin: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  bakdong: { status: "noEffect", ranges: [[34, 36], [38, 40], [42, 46], [52, 58]], gains: null, basis: "12-13 밤 다시 잼 · 대조 폭 안" },
  hangsim: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  apgoe: { status: "measured", ranges: [[2, 2], [4, 8], [10, 12], [20, 22]], gains: [[null, null, null], [null, null, null], [2.6, null, null], [5, null, null]], basis: "결투가(92위) 처치 속도" },
  eunggyeol: { status: "tradeoff", ranges: [[26, 30], [34, 38], [42, 48], [54, 64]], gains: null, basis: "12-13 밤 다시 잼 · 지금 사용자에게는 손해" },
  simhyung: { status: "measured", ranges: [[120, 124], [126, 130], [134, 138], [148, 152]], gains: [[1.8, null, null], [2.4, null, null], [3.7, null, null], [6.1, null, null]], basis: "12-13 밤 다시 잼 · 금강나한(8위) 처치 속도 · 손해 보는 사용자 있음" },
  eungyeok: { status: "measured", ranges: [[7, 7], [9, 9], [11, 11], [13, 13]], gains: [[null, null, 2], [null, null, 3.8], [null, null, 4.8], [null, null, 6.2]], basis: "용왕기사(3위) 아레나(864판)" },
  bulgoe: { status: "measured", ranges: [[2, 4], [6, 10], [16, 18], [28, 34]], gains: [[null, null, null], [null, null, null], [null, null, 1.2], [null, null, 6]], basis: "용왕기사(3위) 아레나(864판, 수치 19·28에서 +3.6·+6.4%p)" },
  pyeonri: { status: "measured", ranges: [[16, 16.6], [17.2, 18], [19, 19.8], [21.8, 22.8]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.2, 6, null]], basis: "원시 포식자(17위) 토벌" },
  simri: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [3, 6, null]], basis: "원시 포식자(17위) 토벌" },
  gwanma: { status: "measured", ranges: [[4, 5.1], [6.1, 7.1], [8.8, 9.9], [13.1, 14.6]], gains: [[null, null, null], [null, null, null], [1.4, 3, null], [4.4, 6, null]], basis: "12-13 밤 다시 잼 · 대마도사(74위) 토벌" },
  chimma: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "대조 폭 안" },
  maryu: { status: "offset", ranges: [[0.1, 0.2], [0.3, 0.5], [0.6, 0.8], [1.1, 1.3]], gains: null, basis: "원시 포식자(17위) 처치 속도 +2.4~2.9%(수치와 무관한 +2.4% 포함: 실드 경감률이 절반이 되면 MP가 덜 빠진다). 극의 최댓값도 상한 안이지만 하급·중급이 등급 상한 +2%를 넘는다. 다른 사용자는 토벌 +1.3% 안" },
  jaemak: { status: "noEffect", ranges: [[8, 12], [16, 22], [28, 36], [46, 58]], gains: null, basis: "대조 폭 안" },
  geumma: { status: "noEffect", ranges: [[42, 46], [50, 54], [58, 64], [72, 82]], gains: null, basis: "대조 폭 안" },
  jibong: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "대조 폭 안" },
  sunji: { status: "measured", ranges: [[19, 19], [21, 23], [25, 27], [31, 33]], gains: [[null, null, null], [null, null, null], [3, null, null], [4.6, 5.6, null]], basis: "역병 군주(52위) 토벌" },
  myeongcheol: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  jihae: { status: "tradeoff", ranges: [[8, 12], [16, 20], [24, 28], [34, 42]], gains: null, basis: "지금 사용자에게는 손해" },
  chonghye: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]], gains: [[null, null, null], [null, null, null], [2.8, null, null], [5, 6, null]], basis: "권룡(12위) 토벌" },
  gimak: { status: "tradeoff", ranges: [[8, 10], [12, 16], [20, 24], [30, 38]], gains: null, basis: "지금 사용자에게는 손해" },
  jeongjwa: { status: "measured", ranges: [[1, 1], [3, 3], [5, 5], [7, 9]], gains: [[null, null, null], [null, 0.6, null], [null, 1.4, null], [null, 1.8, null]], basis: "무패자(9위) 토벌. 혼자서는 수치 13에서 +3.1%였지만 성로·조식과 함께 끼우면 토벌 +11.4%(씨앗 12벌 +10.7%)로 세 칸 합을 넘어서 극의 최댓값을 5로 낮췄다(같은 조합 +9.8%, 씨앗 12벌 +8.5%)" },
  gakhoe: { status: "tradeoff", ranges: [[8, 8], [10, 10], [12, 14], [18, 20]], gains: null, basis: "지금 사용자에게는 손해" },
  gwiryu: { status: "measured", ranges: [[0.2, 0.9], [1.6, 2.4], [3.7, 4.4], [6.8, 8]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 6.5, null]], basis: "12-13 밤 다시 잼 · 패황(14위) 토벌" },
  yeonhwa: { status: "unmeasurable", ranges: [[4, 6], [8, 12], [16, 20], [26, 32]], gains: null, basis: "시전 없음" },
  nagyeom: { status: "unmeasurable", ranges: [[3, 5], [7, 11], [15, 19], [25, 31]], gains: null, basis: "사용자 없음" },
  geoppok: { status: "measured", ranges: [[34, 36], [38, 40], [42, 44], [50, 52]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 6.2, null]], basis: "뇌전술사(33위) 토벌" },
  hwasim: { status: "measured", ranges: [[13.1, 13.9], [14.7, 15.5], [16.7, 17.3], [19.7, 20.9]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.4, 5.8, null]], basis: "역병 군주(52위) 토벌" },
  yeosin: { status: "noEffect", ranges: [[4, 6], [8, 12], [16, 20], [26, 32]], gains: null, basis: "대조 폭 안" },
  seongchuk: { status: "tradeoff", ranges: [[13, 13], [15, 17], [19, 21], [25, 29]], gains: null, basis: "지금 사용자에게는 손해" },
  seonggye: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  hwigap: { status: "measured", ranges: [[8, 8], [10, 10], [12, 14], [16, 18]], gains: [[null, null, null], [null, null, null], [2.6, null, null], [3.8, null, null]], basis: "신궁(93위) 처치 속도" },
  hwigwang: { status: "measured", ranges: [[0.2, 0.6], [1.4, 2], [3, 3.6], [5.8, 6.6]], gains: [[null, null, null], [2, null, null], [3.6, 3.6, null], [6.6, 6.6, null]], basis: "12-13 밤 다시 잼 · 천룡권성(6위) 토벌" },
  seongyu: { status: "noEffect", ranges: [[15, 17], [19, 21], [23, 27], [31, 37]], gains: null, basis: "대조 폭 안" },
  seongmak: { status: "noEffect", ranges: [[10, 14], [18, 24], [30, 38], [50, 62]], gains: null, basis: "대조 폭 안" },
  jeongjoe: { status: "tradeoff", ranges: [[10, 14], [18, 22], [26, 32], [40, 50]], gains: null, basis: "지금 사용자에게는 손해" },
  jagwang: { status: "measured", ranges: [[20, 28], [36, 46], [56, 70], [90, 110]], gains: [[null, null, null], [null, null, null], [3.2, null, null], [3.8, null, null]], basis: "수호자(80위) 처치 속도" },
  seogeom: { status: "measured", ranges: [[20.2, 21], [22, 23], [24.4, 25.4], [28.4, 29.8]], gains: [[null, null, null], [null, null, null], [null, null, null], [3, 6, null]], basis: "무패자(9위) 토벌" },
  seogwang: { status: "noEffect", ranges: [[0.2, 0.6], [1.4, 2], [3.2, 3.8], [6, 7]], gains: null, basis: "대조 폭 안" },
  hosin: { status: "noEffect", ranges: [[6, 8], [12, 14], [16, 18], [24, 26]], gains: null, basis: "대조 폭 안" },
  sosaeng: { status: "measured", ranges: [[4, 6], [8, 12], [16, 20], [26, 32]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.6, null, null]], basis: "밤그림자(101위) 처치 속도" },
  seongto: { status: "measured", ranges: [[11, 11], [13, 13], [19, 23], [29, 31]], gains: [[4, null, null], [4, null, null], [4.8, null, null], [5.8, null, null]], basis: "에어로맨서(30위) 처치 속도 · 손해 보는 사용자 있음" },
  seonggap: { status: "tradeoff", ranges: [[7, 7], [9, 9], [11, 13], [15, 17]], gains: null, basis: "지금 사용자에게는 손해" },
  cheolmaeng: { status: "tradeoff", ranges: [[19, 21], [23, 25], [27, 31], [35, 41]], gains: null, basis: "지금 사용자에게는 손해" },
  seowon: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "대조 폭 안" },
  yongyak: { status: "noEffect", ranges: [[12, 12], [14, 14], [16, 18], [20, 24]], gains: null, basis: "대조 폭 안" },
  josik: { status: "measured", ranges: [[2, 2], [6, 8], [12, 14], [22, 26]], gains: [[null, null, null], [1.5, null, null], [2.4, 3.3, null], [4.2, 6.1, null]], basis: "12-13 밤 다시 잼 · 무패자(10위) 토벌" },
  jungbo: { status: "measured", ranges: [[20, 22], [24, 28], [32, 36], [42, 50]], gains: [[null, null, null], [2, null, null], [3.2, null, null], [4.8, null, null]], basis: "불굴의 생환자(19위) 처치 속도" },
  chimgyeong: { status: "measured", ranges: [[0.8, 1.4], [2.2, 3], [4.2, 5], [7.4, 8.6]], gains: [[null, null, null], [0.7, null, null], [3.5, null, null], [6.6, 2.6, null]], basis: "12-13 밤 다시 잼 · 성전사(62위) 처치 속도" },
  jinpa: { status: "noEffect", ranges: [[0.2, 0.6], [1, 1.6], [2.4, 3], [4.6, 5.4]], gains: null, basis: "대조 폭 안" },
  naegyeong: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 6], [8, 10]], gains: null, basis: "대조 폭 안" },
  geumsin: { status: "measured", ranges: [[1, 1], [3, 3], [5, 7], [9, 11]], gains: [[null, null, null], [null, null, null], [null, null, 2.2], [null, null, 5.6]], basis: "권황(70위) 아레나(864판, 수치 7에서 +3.6%p)" },
  dapbo: { status: "tradeoff", ranges: [[6, 8], [10, 12], [14, 18], [22, 28]], gains: null, basis: "지금 사용자에게는 손해" },
  yusu: { status: "measured", ranges: [[4, 6], [8, 12], [16, 20], [26, 32]], gains: [[null, null, null], [2.6, null, null], [4, null, null], [6, null, null]], basis: "신궁(93위) 처치 속도" },
  geugil: { status: "measured", ranges: [[0.9, 1.9], [2.9, 3.9], [5.5, 6.5], [9.7, 11.1]], gains: [[null, null, null], [null, null, null], [null, null, null], [4, 6, null]], basis: "패황(13위) 토벌" },
  jungyong: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]], gains: [[null, null, null], [null, null, null], [2.4, null, null], [4.4, 5.8, null]], basis: "대결계사(36위) 토벌" },
  ilgeuk: { status: "measured", ranges: [[10.4, 11.8], [13.2, 14.6], [16.6, 18], [22.4, 24.4]], gains: [[null, null, null], [1.1, null, null], [1.8, null, null], [3.5, null, null]], basis: "12-13 밤 다시 잼 · 강철골렘(75위) 처치 속도" },
  yukhap: { status: "measured", ranges: [[2, 2], [4, 8], [10, 14], [20, 22]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.8, null, null]], basis: "빙결술사(65위) 처치 속도" },
  tuhon: { status: "noEffect", ranges: [[6, 8], [10, 14], [18, 22], [28, 34]], gains: null, basis: "대조 폭 안" },
  ingo: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  suneung: { status: "measured", ranges: [[2, 2], [6, 8], [12, 14], [20, 24]], gains: [[2.4, null, null], [2.4, null, null], [2.4, null, null], [2.4, null, null]], basis: "검성(56위) 처치 속도 +1.2%(수치와 무관). 수치 14부터 +4.3%로 뛰어서 극의 최댓값을 12로 잡았다. 대결계사(44위)는 토벌 손해" },
  naeseong: { status: "tradeoff", ranges: [[0.2, 1], [2, 3], [4.6, 5.6], [8.6, 10]], gains: null, basis: "지금 사용자에게는 손해" },
  dawon: { status: "unmeasurable", ranges: [[3, 3], [5, 5], [7, 9], [11, 13]], gains: null, basis: "시전 없음" },
  chungtan: { status: "measured", ranges: [[5, 7], [11, 15], [19, 25], [31, 39]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.8, null, null]], basis: "혈흔추적자(42위) 처치 속도" },
  janpung: { status: "measured", ranges: [[2, 2], [6, 8], [12, 14], [22, 26]], gains: [[null, null, null], [2.2, null, null], [2.4, null, null], [3.6, null, null]], basis: "뇌전술사(35위) 처치 속도" },
  jeongpung: { status: "offset", ranges: [[10, 12], [14, 16], [18, 21], [25, 30]], gains: null, basis: "문장술사(28위) 처치 속도 +4.0~5.0%(수치와 무관). 체력이 낮아야 발악이 나가는 구성이라 자기 행동을 앞당기지 않는 쪽이 빠르다. 오너 결정(12-13): 그대로 둔다" },
  yeonpung: { status: "measured", ranges: [[10, 14], [20, 26], [34, 42], [54, 66]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.2, null, null]], basis: "태초술사(14위) 처치 속도" },
  champung: { status: "offset", ranges: [[0.1, 0.8], [1.6, 2.3], [3.5, 4.3], [6.6, 7.7]], gains: null, basis: "문장술사(28위) 처치 속도 +6.6~9.9%(가장 낮은 수치에서도 +6.6%). 정풍과 같은 캐릭터, 같은 까닭. 다른 사용자는 극의 최댓값에서 +3.2% 안" },
  seonpung: { status: "measured", ranges: [[8, 12], [16, 22], [28, 36], [44, 56]], gains: [[null, null, null], [null, null, null], [3.6, null, null], [5, null, null]], basis: "문장술사(28위) 처치 속도" },
  nongnyu: { status: "measured", ranges: [[0.2, 0.8], [1.4, 2.2], [3.2, 4], [6.2, 7]], gains: [[2.7, null, null], [3.1, null, null], [3.6, null, 4.4], [5.3, 5.1, 5.7]], basis: "12-13 밤 다시 잼 · 지맥술사(24위) 아레나 · 손해 보는 사용자 있음" },
  seollyu: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "대조 폭 안" },
  pungmak: { status: "measured", ranges: [[7, 7], [9, 9], [11, 13], [15, 19]], gains: [[null, null, null], [null, null, null], [2, null, null], [2, null, null]], basis: "뇌전술사(35위) 처치 속도 · 손해 보는 사용자 있음" },
  pungsik: { status: "measured", ranges: [[0.2, 0.2], [0.4, 0.4], [0.6, 0.8], [1.2, 1.4]], gains: [[null, null, null], [null, null, null], [null, 3, null], [null, 4.6, null]], basis: "12-13 밤 다시 잼 · 원시 포식자(17위) 토벌" },
  pogui: { status: "measured", ranges: [[10, 14], [18, 24], [30, 38], [46, 56]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 5.8, null]], basis: "홍염술사(4위) 토벌 · 손해 보는 사용자 있음" },
  pungan: { status: "noEffect", ranges: [[20, 28], [36, 46], [56, 70], [90, 100]], gains: null, basis: "대조 폭 안" },
  sunpung: { status: "tradeoff", ranges: [[16, 18], [20, 24], [28, 32], [38, 46]], gains: null, basis: "지금 사용자에게는 손해" },
  yeokpung: { status: "noEffect", ranges: [[15, 21], [29, 37], [45, 57], [69, 85]], gains: null, basis: "대조 폭 안" },
  gongjin: { status: "noEffect", ranges: [[40, 56], [70, 90], [110, 140], [180, 220]], gains: null, basis: "대조 폭 안" },
  hwanwon: { status: "noEffect", ranges: [[10, 14], [20, 26], [34, 42], [54, 70]], gains: null, basis: "대조 폭 안" },
  jaebak: { status: "unmeasurable", ranges: [[5, 7], [11, 15], [19, 25], [31, 39]], gains: null, basis: "난이도 90에서도 못 이김" },
  simyan: { status: "measured", ranges: [[0.9, 0.9], [1.1, 1.1], [1.3, 1.3], [1.5, 1.5]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 5.2, null]], basis: "용왕기사(5위) 토벌 · 손해 보는 사용자 있음" },
  yuseong: { status: "measured", ranges: [[50, 50], [52, 54], [56, 58], [64, 66]], gains: [[null, null, null], [null, null, null], [3.2, null, null], [5, 5.6, null]], basis: "용왕기사(5위) 토벌 · 손해 보는 사용자 있음" },
  jeongjo: { status: "tradeoff", ranges: [[30, 34], [38, 44], [50, 58], [66, 78]], gains: null, basis: "지금 사용자에게는 손해" },
  eungsi: { status: "noEffect", ranges: [[1, 1], [3, 3], [5, 5], [7, 9]], gains: null, basis: "대조 폭 안" },
  eungan: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "대조 폭 안" },
  seongyeon: { status: "noEffect", ranges: [[8, 12], [16, 22], [28, 36], [44, 56]], gains: null, basis: "대조 폭 안" },
  gyeongsin: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "대조 폭 안" },
  gimin: { status: "noEffect", ranges: [[3, 5], [7, 11], [15, 19], [25, 31]], gains: null, basis: "대조 폭 안" },
  geupsa: { status: "unmeasurable", ranges: [[6, 8], [12, 16], [20, 26], [34, 42]], gains: null, basis: "난이도 90에서도 못 이김" },
  cheonsi: { status: "unmeasurable", ranges: [[24, 28], [32, 38], [44, 52], [60, 72]], gains: null, basis: "난이도 90에서도 못 이김" },
  ilsi: { status: "unmeasurable", ranges: [[92, 98], [102, 108], [114, 122], [130, 142]], gains: null, basis: "난이도 90에서도 못 이김" },
  sasi: { status: "unmeasurable", ranges: [[10, 14], [20, 26], [34, 42], [54, 66]], gains: null, basis: "난이도 90에서도 못 이김" },
  chuheun: { status: "measured", ranges: [[3, 3.4], [3.8, 4.2], [4.8, 5.2], [6.4, 7]], gains: [[null, 2, null], [null, 3, null], [null, 3.8, null], [null, 6, null]], basis: "천궁(40위) 토벌(씨앗 12벌·토벌 6판으로 수치 3·4·4.9·6.4에서 +1.0·+1.8·+3.0·+4.0%, 그 사이를 이은 값). 다른 사용자 일곱은 차이 없음" },
  pochak: { status: "noEffect", ranges: [[4, 6], [8, 12], [16, 20], [26, 32]], gains: null, basis: "대조 폭 안" },
  yohaeng: { status: "tradeoff", ranges: [[8, 10], [12, 14], [16, 20], [24, 28]], gains: null, basis: "지금 사용자에게는 손해" },
  yeonma: { status: "measured", ranges: [[0.2, 0.8], [1.6, 2.4], [3.4, 4.2], [6.6, 7.6]], gains: [[null, null, null], [null, null, null], [null, null, null], [4, 5.8, null]], basis: "용왕기사(5위) 토벌" },
  byeongnyeok: { status: "tradeoff", ranges: [[8, 12], [16, 20], [24, 30], [36, 44]], gains: null, basis: "지금 사용자에게는 손해" },
  nujeon: { status: "tradeoff", ranges: [[4, 6], [8, 10], [12, 16], [20, 24]], gains: null, basis: "지금 사용자에게는 손해" },
  imgye: { status: "noEffect", ranges: [[2, 4], [6, 8], [10, 14], [18, 22]], gains: null, basis: "대조 폭 안" },
  noemyeong: { status: "tradeoff", ranges: [[5, 7], [9, 11], [15, 19], [23, 29]], gains: null, basis: "지금 사용자에게는 손해" },
  noehu: { status: "measured", ranges: [[2, 2], [6, 8], [12, 14], [22, 24]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.2, 5.6, null]], basis: "에어로맨서(1위) 토벌" },
  piljung: { status: "measured", ranges: [[4, 6], [8, 12], [16, 18], [26, 30]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.6, null, null]], basis: "에어로맨서(30위) 처치 속도" },
  yegam: { status: "noEffect", ranges: [[1, 1], [3, 3], [5, 5], [7, 9]], gains: null, basis: "대조 폭 안" },
  dangak: { status: "measured", ranges: [[15, 15], [17, 19], [21, 23], [27, 29]], gains: [[null, null, null], [null, null, null], [3, null, null], [4.4, 5.4, null]], basis: "역병 군주(52위) 토벌" },
  gyogak: { status: "measured", ranges: [[2, 2], [4, 6], [8, 10], [16, 18]], gains: [[null, null, null], [null, null, null], [3, null, null], [5.4, null, null]], basis: "각인술사(68위) 처치 속도" },
  gwigeom: { status: "measured", ranges: [[12, 13], [14, 15], [16.4, 17.4], [20.6, 22]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 5.6, null]], basis: "금강승(27위) 토벌 · 손해 보는 사용자 있음" },
  hapgi: { status: "measured", ranges: [[2, 2], [4, 6], [10, 12], [18, 22]], gains: [[null, null, null], [null, null, null], [null, null, null], [5, 6, null]], basis: "용왕기사(3위) 토벌" },
  yongwi: { status: "measured", ranges: [[15, 17], [19, 21], [23, 25], [31, 31]], gains: [[null, null, null], [null, null, null], [2.4, null, null], [3.8, 5.4, null]], basis: "무패자(9위) 토벌" },
  yongeum: { status: "measured", ranges: [[0.2, 1], [2, 3], [4.4, 5.4], [8.4, 9.8]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.4, 6, null]], basis: "무패자(9위) 토벌" },
  yongnyeok: { status: "measured", ranges: [[12, 13], [14, 15], [16.4, 17.6], [20.6, 22]], gains: [[null, null, null], [null, null, null], [null, null, null], [5.2, 5.8, null]], basis: "금강승(27위) 토벌" },
  yeokhyeol: { status: "noEffect", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "대조 폭 안" },
  yongsim: { status: "measured", ranges: [[30.6, 31.6], [32.6, 33.6], [35, 36], [39, 40.4]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.8, 5.8, null]], basis: "무패자(9위) 토벌" },
  yongmaek: { status: "measured", ranges: [[0.2, 0.4], [1, 1.4], [2.2, 2.6], [4, 4.6]], gains: [[null, null, null], [null, null, null], [2.2, null, null], [3.4, 5, null]], basis: "흑월(7위) 토벌" },
  yonggap: { status: "measured", ranges: [[6, 6], [8, 8], [10, 12], [14, 16]], gains: [[null, null, 1.2], [null, null, 2.4], [null, null, 4.4], [null, null, 6]], basis: "권황(70위) 아레나(864판, 수치 12에서 +3.4%p)" },
  ingap: { status: "tradeoff", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "지금 사용자에게는 손해" },
  seubyeong: { status: "tradeoff", ranges: [[15, 21], [29, 37], [45, 57], [69, 85]], gains: null, basis: "지금 사용자에게는 손해" },
  sagwol: { status: "noEffect", ranges: [[30, 34], [38, 44], [50, 58], [66, 78]], gains: null, basis: "대조 폭 안" },
  amseup: { status: "measured", ranges: [[2, 2], [4, 6], [8, 10], [14, 16]], gains: [[null, null, null], [2.4, null, null], [3.8, null, null], [6.2, null, null]], basis: "수호자(80위) 처치 속도" },
  jeomhyeol: { status: "measured", ranges: [[8, 8], [12, 14], [16, 20], [26, 28]], gains: [[null, null, null], [null, null, null], [3.8, null, null], [5.8, null, null]], basis: "각인술사(68위) 처치 속도" },
  pahyeol: { status: "measured", ranges: [[0.2, 0.6], [1.4, 2], [3, 3.6], [5.6, 6.6]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.6, 6, null]], basis: "원소군주(11위) 토벌" },
  sarui: { status: "measured", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: [[null, null, null], [null, null, null], [3.2, null, null], [5.4, null, null]], basis: "신궁(93위) 처치 속도" },
  gyeolchak: { status: "measured", ranges: [[2, 4], [8, 12], [20, 24], [36, 42]], gains: [[null, null, null], [2, null, null], [3.8, null, null], [6.2, null, null]], basis: "신궁(93위) 처치 속도" },
  girun: { status: "measured", ranges: [[10.1, 10.5], [11.1, 11.7], [12.7, 13.3], [15.1, 15.9]], gains: [[null, 0.4, null], [null, 1.4, null], [null, 5.2, null], [null, 5.6, null]], basis: "권황(63위)·혈천마신(67위) 토벌(씨앗 12벌·토벌 6판). 고치기 전 범위 16~31에서는 토벌 +8~31%. 대마도사(54위)는 손해" },
  cheonun: { status: "noEffect", ranges: [[5, 7], [11, 15], [19, 25], [31, 39]], gains: null, basis: "대조 폭 안" },
  pyeongeom: { status: "measured", ranges: [[10, 11], [11.8, 12.8], [14.2, 15], [17.8, 19.2]], gains: [[null, null, null], [null, null, null], [1, 2.6, null], [1.9, 5.7, null]], basis: "12-13 밤 다시 잼 · 패황(14위) 토벌 · 손해 보는 사용자 있음" },
  samjae: { status: "measured", ranges: [[3, 5], [7, 9], [13, 15], [21, 25]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.2, 6, null]], basis: "혈흔추적자(26위) 토벌" },
  heugyak: { status: "measured", ranges: [[4, 6], [8, 12], [16, 20], [26, 32]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.2, null, null]], basis: "천룡권성(6위) 처치 속도" },
  gamnae: { status: "noEffect", ranges: [[23, 25], [27, 31], [35, 41], [47, 57]], gains: null, basis: "대조 폭 안" },
  nongchim: { status: "noEffect", ranges: [[125, 135], [145, 159], [175, 195], [215, 245]], gains: null, basis: "대조 폭 안" },
  geupwa: { status: "tradeoff", ranges: [[10, 14], [18, 24], [30, 38], [46, 58]], gains: null, basis: "지금 사용자에게는 손해" },
  mugan: { status: "unmeasurable", ranges: [[12, 16], [20, 26], [32, 40], [48, 60]], gains: null, basis: "사용자 없음" },
  geupdok: { status: "measured", ranges: [[15, 19], [21, 25], [29, 33], [43, 47]], gains: [[null, null, null], [null, null, null], [2.6, null, null], [4.8, null, null]], basis: "각인술사(68위) 처치 속도 · 손해 보는 사용자 있음" },
  chukdok: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.4, 6.2]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.2, null, null]], basis: "불굴의 생환자(8위) 처치 속도" },
  jeondok: { status: "tradeoff", ranges: [[24.4, 25.2], [25.8, 26.6], [27.8, 28.6], [30.8, 31.8]], gains: null, basis: "광왕(50위) 처치 속도" },
  chimdok: { status: "measured", ranges: [[17.1, 17.5], [18.1, 18.5], [19.3, 19.7], [21.3, 21.9]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.2, null, null]], basis: "불굴의 생환자(8위) 처치 속도" },
  sansik: { status: "tradeoff", ranges: [[9, 9], [11, 13], [15, 17], [21, 25]], gains: null, basis: "지금 사용자에게는 손해" },
  buran: { status: "measured", ranges: [[1, 1], [3, 3], [5, 5], [7, 9]], gains: [[null, null, null], [null, null, null], [3.2, null, null], [5.6, null, null]], basis: "각인술사(68위) 처치 속도" },
  dokgi: { status: "measured", ranges: [[4, 6], [8, 12], [16, 20], [26, 32]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, null, 6.6]], basis: "12-13 밤 다시 잼 · 냉기 마법사(73위) 아레나" },
  hangche: { status: "noEffect", ranges: [[10, 12], [14, 18], [22, 26], [32, 40]], gains: null, basis: "대조 폭 안" },
  cheonmak: { status: "tradeoff", ranges: [[6, 8], [10, 14], [18, 22], [28, 34]], gains: null, basis: "지금 사용자에게는 손해" },
  sugyeong: { status: "tradeoff", ranges: [[5, 7], [11, 15], [19, 25], [31, 39]], gains: null, basis: "지금 사용자에게는 손해" },
  geollyang: { status: "noEffect", ranges: [[8, 8], [10, 12], [14, 16], [20, 24]], gains: null, basis: "대조 폭 안" },
  bichuk: { status: "noEffect", ranges: [[3, 5], [7, 9], [13, 15], [21, 25]], gains: null, basis: "대조 폭 안" },
  saengji: { status: "tradeoff", ranges: [[8, 10], [12, 16], [20, 24], [30, 36]], gains: null, basis: "지금 사용자에게는 손해" },
  noryeon: { status: "tradeoff", ranges: [[2, 2], [4, 4], [6, 8], [12, 14]], gains: null, basis: "지금 사용자에게는 손해" },
  jihyeol: { status: "noEffect", ranges: [[4, 6], [8, 10], [12, 16], [20, 24]], gains: null, basis: "대조 폭 안" },
  bonghap: { status: "noEffect", ranges: [[3, 5], [7, 9], [13, 15], [21, 25]], gains: null, basis: "대조 폭 안" },
  wanchi: { status: "noEffect", ranges: [[5, 7], [9, 11], [15, 19], [23, 29]], gains: null, basis: "대조 폭 안" },
  myeongui: { status: "noEffect", ranges: [[15, 21], [29, 37], [45, 57], [69, 85]], gains: null, basis: "대조 폭 안" },
  pasang: { status: "unmeasurable", ranges: [[10, 14], [18, 24], [30, 38], [46, 58]], gains: null, basis: "난이도 90에서도 못 이김" },
  poman: { status: "unmeasurable", ranges: [[15, 21], [29, 37], [45, 57], [69, 85]], gains: null, basis: "사용자 없음" },
  hyeolchwi: { status: "measured", ranges: [[3.9, 4.1], [4.3, 4.3], [4.5, 4.7], [5.1, 5.3]], gains: [[3.2, null, null], [3.8, null, null], [4.4, null, null], [5.2, null, null]], basis: "밤그림자(37위) 처치 속도" },
  yeoljo: { status: "tradeoff", ranges: [[2, 6], [10, 16], [22, 28], [42, 50]], gains: null, basis: "지금 사용자에게는 손해" },
  nanjo: { status: "measured", ranges: [[2, 2], [4, 6], [8, 10], [14, 16]], gains: [[null, null, null], [null, null, null], [2.4, null, null], [4.4, null, null]], basis: "빙결술사(65위) 처치 속도" },
  hyeolgam: { status: "tradeoff", ranges: [[10.4, 10.8], [11, 11.4], [11.8, 12.2], [13.2, 13.6]], gains: null, basis: "12-13 밤 다시 잼 · 지금 사용자에게는 손해" },
  chuhyeol: { status: "noEffect", ranges: [[8.2, 8.4], [8.8, 9], [9.4, 9.8], [10.6, 11]], gains: null, basis: "대조 폭 안" },
  yehu: { status: "tradeoff", ranges: [[2, 4], [6, 8], [10, 12], [16, 20]], gains: null, basis: "지금 사용자에게는 손해" },
  tamji: { status: "tradeoff", ranges: [[5, 5], [7, 9], [11, 13], [15, 19]], gains: null, basis: "지금 사용자에게는 손해" },
  georyeok: { status: "measured", ranges: [[19, 19.6], [20.4, 21], [22, 22.8], [24.8, 25.8]], gains: [[null, null, null], [1, null, null], [3.1, 3.6, null], [4.9, 6.5, null]], basis: "12-13 밤 다시 잼 · 불굴의 생환자(19위) 토벌" },
  geohyeol: { status: "measured", ranges: [[8, 8.8], [9.4, 10.2], [11.2, 12], [14.2, 15.2]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.2, null, null]], basis: "용왕기사(66위) 처치 속도" },
  maengsu: { status: "measured", ranges: [[12.5, 13.9], [15.3, 16.7], [18.7, 20.1], [24.3, 26.3]], gains: [[null, null, null], [null, null, null], [3.6, null, null], [5.8, null, null]], basis: "용왕기사(66위) 처치 속도 · 손해 보는 사용자 있음" },
  janghyeol: { status: "noEffect", ranges: [[31, 31], [33, 37], [39, 41], [49, 51]], gains: null, basis: "대조 폭 안" },
  hyeolmak: { status: "noEffect", ranges: [[3, 5], [7, 9], [11, 13], [17, 21]], gains: null, basis: "대조 폭 안" },
  hyeolsik: { status: "noEffect", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]], gains: null, basis: "대조 폭 안" },
  galhyeol: { status: "noEffect", ranges: [[10, 10], [12, 14], [16, 18], [22, 26]], gains: null, basis: "대조 폭 안" },
  daesok: { status: "measured", ranges: [[2, 2], [4, 6], [10, 12], [20, 22]], gains: [[null, null, null], [null, null, 1], [null, null, 2.8], [null, null, 5.8]], basis: "혈성군주(29위) 아레나(864판, 수치 14에서 +3.9%p)" },
  tamhyeol: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [4, null, null]], basis: "빙결술사(65위) 처치 속도" },
  eunghyeol: { status: "noEffect", ranges: [[3, 5], [7, 9], [11, 13], [17, 21]], gains: null, basis: "대조 폭 안" },
  mawi: { status: "measured", ranges: [[25.3, 26.7], [28.3, 29.7], [32.1, 33.7], [38.3, 40.5]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.6, 5.6, null]], basis: "용왕기사(5위) 토벌" },
  masin: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.2], [5, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.6, 6, null]], basis: "용왕기사(5위) 토벌" },
  gyeonin: { status: "noEffect", ranges: [[3, 3], [5, 5], [7, 9], [11, 13]], gains: null, basis: "대조 폭 안" },
  hwalgi: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.6], [2.6, 3], [4.8, 5.6]], gains: [[null, null, null], [1.6, null, null], [3, null, null], [5.6, 3.1, null]], basis: "12-13 밤 다시 잼 · 속죄주교(106위) 처치 속도" },
  hanpa: { status: "unmeasurable", ranges: [[6, 10], [14, 18], [24, 30], [38, 48]], gains: null, basis: "시전 없음" },
  yeohan: { status: "measured", ranges: [[2, 2], [6, 8], [12, 14], [22, 24]], gains: [[null, null, null], [null, null, null], [3.6, null, null], [6, null, null]], basis: "속죄주교(64위) 처치 속도" },
  bingwan: { status: "measured", ranges: [[102, 102], [104, 106], [108, 110], [116, 118]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.6, 5.8, null]], basis: "성휘기사(49위) 토벌" },
  bingsim: { status: "noEffect", ranges: [[16, 18], [20, 24], [28, 32], [38, 46]], gains: null, basis: "대조 폭 안" },
  naengcheol: { status: "noEffect", ranges: [[3, 5], [7, 9], [11, 13], [17, 21]], gains: null, basis: "대조 폭 안" },
  wonjeom: { status: "tradeoff", ranges: [[15, 21], [29, 37], [45, 57], [69, 85]], gains: null, basis: "지금 사용자에게는 손해(아레나 −18~−44%p). 무승부율 +4%p는 약해져서 생긴 것" },
  gwiwon: { status: "noEffect", ranges: [[80, 84], [88, 92], [96, 100], [106, 110]], gains: null, basis: "대조 폭 안" },
  geullyu: { status: "measured", ranges: [[16, 16.6], [17.4, 18], [19, 19.8], [21.8, 22.8]], gains: [[null, null, null], [null, null, null], [null, null, null], [4, 5.8, null]], basis: "투승(38위) 토벌" },
  myeongdong: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]], gains: [[null, null, null], [null, null, null], [2.8, null, null], [4.8, 6, null]], basis: "투승(38위) 토벌" },
  chobyeon: { status: "measured", ranges: [[35, 35], [37, 39], [43, 45], [49, 51]], gains: [[null, null, null], [null, null, null], [3.4, null, null], [5.2, 5.6, null]], basis: "혈흔추적자(42위) 토벌 · 손해 보는 사용자 있음" },
  chogeuk: { status: "measured", ranges: [[2, 2], [4, 6], [10, 12], [18, 20]], gains: [[null, null, null], [null, null, null], [2.6, null, null], [4.2, 5.8, null]], basis: "원시 포식자(17위) 토벌" },
  yaksik: { status: "measured", ranges: [[0.2, 0.8], [1.4, 2], [3, 3.6], [5.2, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [5.6, null, null]], basis: "뇌전술사(33위) 처치 속도 · 손해 보는 사용자 있음" },
  jeongsik: { status: "measured", ranges: [[35.1, 35.9], [36.7, 37.5], [38.7, 39.5], [41.9, 43.1]], gains: [[null, null, null], [null, null, null], [null, null, null], [4, 5.6, null]], basis: "혈흔추적자(42위) 토벌" },
  jeonnyeom: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.6, 3.2], [5, 5.8]], gains: [[null, null, null], [null, null, null], [1.4, null, null], [3.4, 5.8, null]], basis: "에어로맨서(1위) 토벌" },
  myeollyeo: { status: "noEffect", ranges: [[20, 28], [36, 46], [56, 70], [90, 100]], gains: null, basis: "대조 폭 안" },
  jinwon: { status: "measured", ranges: [[6, 10], [14, 18], [24, 30], [38, 48]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.8, null, null]], basis: "문장술사(28위) 처치 속도" },
  banseok: { status: "measured", ranges: [[20, 20.6], [21.3, 22], [22.9, 23.6], [25.6, 26.6]], gains: [[1.5, null, null], [2.1, null, null], [2.9, 2.6, null], [4.1, 4.8, null]], basis: "12-13 밤 다시 잼 · 태초술사(15위) 토벌" },
  gwiil: { status: "tradeoff", ranges: [[43.3, 44.1], [45.1, 45.9], [47.3, 48.1], [50.7, 51.9]], gains: null, basis: "지금 사용자에게는 손해" },
  munyeom: { status: "measured", ranges: [[6, 6], [8, 10], [12, 14], [20, 22]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 5.8, null]], basis: "패황(13위) 토벌 · 손해 보는 사용자 있음" },
  musang: { status: "measured", ranges: [[0.2, 0.8], [1.6, 2.4], [3.6, 4.6], [7, 8]], gains: [[null, null, null], [null, null, null], [3.2, null, null], [5.4, null, null]], basis: "권황(97위) 처치 속도" },
  yegeom: { status: "measured", ranges: [[18, 18.6], [19.4, 20.2], [21.4, 22.2], [24.6, 25.6]], gains: [[null, null, null], [null, null, null], [null, null, null], [4, 5.8, null]], basis: "만법수호자(22위) 토벌" },
  yeose: { status: "measured", ranges: [[0.2, 0.8], [1.5, 2.1], [3.3, 4.1], [6.1, 7.2]], gains: [[null, null, null], [1, null, null], [2.2, 2.6, null], [4.2, 5.7, null]], basis: "12-13 밤 다시 잼 · 그랜드 챔피언(26위) 토벌" },
  bunchul: { status: "measured", ranges: [[101, 101], [105, 107], [111, 113], [121, 125]], gains: [[null, null, null], [null, null, null], [1.8, null, null], [4.4, 6, null]], basis: "뇌천제(2위) 토벌 · 손해 보는 사용자 있음" },
  jiban: { status: "noEffect", ranges: [[27, 29], [33, 37], [41, 47], [53, 63]], gains: null, basis: "대조 폭 안" },
  papyeon: { status: "measured", ranges: [[0.2, 0.6], [1.4, 2], [3, 3.8], [5.8, 6.8]], gains: [[null, null, null], [1.2, 1.8, null], [2, 3.4, null], [3.8, 6, null]], basis: "권룡(55위) 토벌이 수치 1당 +0.87%(극의 최댓값 3.4에서 +2.9%). 그 캐릭터는 수치 0.1에서도 +1.1%로 재졌지만 씨앗 3벌로는 +0.1%여서 우연으로 보았다 · 태초술사(15위) 처치 속도 +1.9%" },
  huam: { status: "noEffect", ranges: [[36, 40], [44, 50], [56, 64], [74, 88]], gains: null, basis: "대조 폭 안" },
  jisim: { status: "measured", ranges: [[22, 22], [24, 26], [28, 30], [36, 36]], gains: [[null, null, null], [null, null, null], [3.4, null, null], [5.8, 5.4, null]], basis: "재앙술사(103위) 처치 속도" },
  jigi: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [4.2, 5.8, null]], basis: "역병 군주(52위) 토벌" },
  hoesaeng: { status: "tradeoff", ranges: [[20, 24], [28, 34], [40, 48], [56, 68]], gains: null, basis: "지금 사용자에게는 손해" },
  jaegi: { status: "measured", ranges: [[0.2, 0.6], [1.2, 1.8], [2.8, 3.4], [5.2, 6.2]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.6, 6, null]], basis: "성휘기사(49위) 토벌" },
  gumyeong: { status: "noEffect", ranges: [[6, 8], [10, 14], [18, 22], [26, 32]], gains: null, basis: "대조 폭 안" },
  geupgu: { status: "noEffect", ranges: [[10, 12], [14, 16], [18, 22], [26, 32]], gains: null, basis: "대조 폭 안" },
  saryeok: { status: "tradeoff", ranges: [[12, 16], [20, 26], [32, 40], [48, 60]], gains: null, basis: "지금 사용자에게는 손해" },
  baesu: { status: "measured", ranges: [[3, 5], [7, 9], [11, 13], [17, 21]], gains: [[null, null, null], [null, null, null], [3, null, null], [3.4, null, null]], basis: "광왕(50위) 처치 속도 · 손해 보는 사용자 있음" },
};

/** 세 칸 합 한도 +20%(12-13 오너 결정, 예전 +10%)에 맞춰 등급 상한도 2배로 잡았다(범위는 극의 최댓값이 +6%에 오도록). */
const CAP: Record<SkillSecretGrade, number> = { low: 4, mid: 4, high: 6, apex: 6.6 };
/** 잰 값의 오차(4%)까지는 상한 안으로 본다. */
const CAP_TOLERANCE = 1.04;
/** 세 칸 합 한도(%). 12-13 오너 결정으로 10 → 20. */
const THREE_SLOT_LIMIT = 20;
/** 수치로는 줄일 수 없는 예외. 늘어나면 규칙을 다시 봐야 한다(보고서 3.10, 4.1). */
const OFFSET_EXCEPTIONS = ["bangeuk", "champung", "jeongpung", "maryu"];
/**
 * 세 칸 합(12-13 밤 범위 2배 뒤, 전투력 상위 24명, 씨앗 3벌): 첫 묶음과 새 종류를 가리지 않고 저마다 폭이 가장 컸던 셋을 극의 최댓값으로 함께 끼운
 * [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]. 예외 종류는 빼고 골랐다.
 */
const THREE_SLOTS: readonly (readonly number[])[] = [[-1.3, -27.6, 1.4], [10.4, 17.8, -1.4], [7.6, 14.7, 2.8], [-3.4, -30.6, 1.4], [4, -24.1, 2.1], [8.5, 2.6, 2.1], [-19.9, -26.7, 0.7], [12.2, -13.3, 1.4], [11.3, 8.9, 1], [9.3, 15, 8.3], [-13.9, -20.8, -1.4], [8.8, 17.4, -1.4], [-0.5, -25.3, -1.4], [6.2, 20.2, 0], [14, 19.4, 0.7], [-3.3, -23.9, 0], [6.6, 15.3, -0.7], [9.5, 4, 0], [11.5, 11.7, 2.1], [-1.8, -21.6, 1.4], [9.2, 11.3, 7.6], [8, -26.9, 2.1], [1.4, -20.1, 0.7], [6.3, -25.6, 0]];

describe("룬 완성판 확정표", () => {
  const legacy = new Set<string>(LEGACY_SKILL_SECRET_KINDS.map((kind) => kind.id));
  const added = SKILL_SECRET_KINDS.filter((kind) => !legacy.has(kind.id));

  it("새 종류 224개의 등급 범위가 확정표와 같다", () => {
    expect(added).toHaveLength(224);
    expect(Object.keys(CONFIRMED).sort()).toEqual(added.map((kind) => kind.id).sort());
    for (const kind of added) {
      expect(SKILL_SECRET_GRADES.map((grade) => kind.ranges[grade]), kind.id).toEqual(CONFIRMED[kind.id].ranges);
    }
  });

  it("등급이 오르면 수치가 겹치지 않고 커진다", () => {
    for (const kind of added) {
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

  it("수치로 줄일 수 없는 예외는 적어 둔 것뿐이다", () => {
    const offsets = Object.entries(CONFIRMED).filter(([, entry]) => entry.status === "offset").map(([kindId]) => kindId).sort();
    expect(offsets).toEqual(OFFSET_EXCEPTIONS);
  });

  it("세 칸을 합쳐도 +20% 안이다(오차 4% 포함)", () => {
    expect(THREE_SLOTS.length).toBeGreaterThanOrEqual(24);
    for (const row of THREE_SLOTS) for (const value of row) expect(value).toBeLessThanOrEqual(THREE_SLOT_LIMIT * CAP_TOLERANCE);
  });
});
