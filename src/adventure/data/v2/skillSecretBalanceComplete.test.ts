// 비결 완성판 측정 확정표(2026-12-12)를 회귀 시험으로 고정한다. 새 224종만 다룬다(첫 묶음 36종은 skillSecretBalance.test.ts).
//   측정: scripts/measure-skill-secrets.ts, 보고서 docs/superpowers/reports/2026-12-skill-secrets-complete-measure.md
//   수치를 고치면 측정을 다시 하고 이 표와 보고서를 함께 고친다.
import { describe, expect, it } from "vitest";
import { SKILL_SECRET_GRADES, SKILL_SECRET_KINDS, type SkillSecretGrade } from "./skillSecrets";
import { LEGACY_SKILL_SECRET_KINDS } from "./skillSecretKinds/legacy";

/**
 * gains는 등급마다 가장 좋은 수치에서 잰 [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]의 최댓값(사용 상위 빌드 기준).
 * null은 그 지표가 대조(난수만 바꾼) 폭 안이거나 손해라서 상한 판정에 쓰지 않았다는 뜻이다.
 * status:
 *   measured: 상한 안이어야 한다. 토벌·아레나는 잰 네 지점에 직선을 맞춘 값이다.
 *   noEffect: 지금 상위 빌드에서는 세 지표가 모두 대조 폭 안이다. unmeasurable: 사용자가 없거나 시전하지 않는다.
 *   tradeoff: 맞바꿈이라 지금 사용자에게는 손해다(잃는 쪽에 기대는 빌드). 다른 빌드용이라 시작값을 둔다.
 */
type Gains = readonly [number | null, number | null, number | null];
type Confirmed = {
  status: "measured" | "noEffect" | "unmeasurable" | "tradeoff";
  ranges: readonly (readonly [number, number])[];
  gains: readonly Gains[] | null;
  basis: string;
};
const CONFIRMED: Record<string, Confirmed> = {
  manjeon: { status: "noEffect", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.6, 3]], gains: null, basis: "천룡권성 토벌 +2.2%(우연 폭 ±3.6 안)" },
  bangeuk: { status: "noEffect", ranges: [[230, 240], [250, 260], [270, 285], [300, 330]], gains: null, basis: "대조 폭 안" },
  cheongap: { status: "tradeoff", ranges: [[14, 15], [16, 17], [18, 19], [21, 23]], gains: null, basis: "혈천마신 토벌" },
  pyeonsu: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  gyeonsu: { status: "noEffect", ranges: [[0.1, 0.5], [1.1, 1.6], [2.4, 2.9], [4.5, 5.2]], gains: null, basis: "대조 폭 안" },
  wanchung: { status: "measured", ranges: [[2, 2], [3, 3], [4, 4], [5, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.0, null, null]], basis: "수호자 처치 속도" },
  chukgyeok: { status: "noEffect", ranges: [[10, 12], [14, 16], [18, 21], [25, 30]], gains: null, basis: "대조 폭 안" },
  pyeonmu: { status: "noEffect", ranges: [[10.1, 10.6], [11.2, 11.8], [12.7, 13.3], [15.1, 16]], gains: null, basis: "대조 폭 안" },
  howi: { status: "noEffect", ranges: [[1, 1], [2, 2], [3, 4], [6, 7]], gains: null, basis: "대조 폭 안" },
  swaeryeok: { status: "measured", ranges: [[3.2, 3.5], [3.8, 4.2], [4.8, 5.1], [6.2, 6.7]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.4, 3.0, null]], basis: "흑월 토벌" },
  bungi: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.6], [2.5, 3]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [1.8, 3, null]], basis: "용왕기사 토벌" },
  paedo: { status: "noEffect", ranges: [[15, 17], [19, 22], [24, 28], [32, 38]], gains: null, basis: "대조 폭 안" },
  paegi: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.6], [2.5, 3]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [2.4, 3.0, null]], basis: "뇌천제 토벌" },
  cheolpi: { status: "noEffect", ranges: [[6, 7], [8, 9], [10, 11], [13, 15]], gains: null, basis: "대조 폭 안" },
  cheolgol: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "대조 폭 안" },
  hyeolmaeng: { status: "noEffect", ranges: [[7, 7], [8, 8], [9, 9], [10, 11]], gains: null, basis: "대조 폭 안" },
  hyeolbyeok: { status: "noEffect", ranges: [[10, 12], [14, 16], [18, 21], [25, 30]], gains: null, basis: "대조 폭 안" },
  sunhyeol: { status: "noEffect", ranges: [[4, 4], [5, 5], [6, 6], [7, 8]], gains: null, basis: "대조 폭 안" },
  heonsin: { status: "noEffect", ranges: [[1, 1], [2, 2], [3, 4], [6, 7]], gains: null, basis: "대조 폭 안" },
  bakdong: { status: "noEffect", ranges: [[34, 35], [36, 37], [38, 40], [43, 46]], gains: null, basis: "대조 폭 안" },
  hangsim: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "대조 폭 안" },
  apgoe: { status: "noEffect", ranges: [[3, 4], [5, 6], [7, 9], [11, 14]], gains: null, basis: "대조 폭 안" },
  eunggyeol: { status: "tradeoff", ranges: [[26, 28], [30, 32], [34, 37], [40, 45]], gains: null, basis: "속죄주교 처치 속도" },
  simhyung: { status: "measured", ranges: [[160, 164], [167, 171], [176, 180], [190, 195]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.4, null, null]], basis: "홍염술사 처치 속도 · 손해 보는 사용자 있음" },
  eungyeok: { status: "noEffect", ranges: [[7, 7], [8, 8], [9, 9], [10, 11]], gains: null, basis: "대조 폭 안" },
  bulgoe: { status: "noEffect", ranges: [[8, 10], [12, 14], [16, 19], [23, 28]], gains: null, basis: "대조 폭 안" },
  pyeonri: { status: "measured", ranges: [[16, 16.3], [16.6, 17], [17.5, 17.9], [18.9, 19.4]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.6, 3.0, null]], basis: "원시 포식자 토벌" },
  simri: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.6], [2.5, 3]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.6, 3, null]], basis: "원시 포식자 토벌" },
  gwanma: { status: "measured", ranges: [[4, 4.7], [5.4, 6.1], [7.2, 7.9], [10.1, 11.1]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.5, 2.7, null]], basis: "홍염술사 토벌" },
  chimma: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  maryu: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.6, 3]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [1.5, 3.0, null]], basis: "뇌천제 토벌" },
  jaemak: { status: "noEffect", ranges: [[8, 10], [12, 15], [18, 22], [27, 33]], gains: null, basis: "대조 폭 안" },
  geumma: { status: "noEffect", ranges: [[42, 44], [46, 48], [50, 53], [57, 62]], gains: null, basis: "대조 폭 안" },
  jibong: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  sunji: { status: "measured", ranges: [[19, 19], [20, 21], [22, 23], [25, 26]], gains: [[null, null, null], [0.8, null, null], [1.2, null, null], [1.8, 2.9, null]], basis: "역병 군주 토벌" },
  myeongcheol: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "대조 폭 안" },
  jihae: { status: "tradeoff", ranges: [[8, 10], [12, 14], [16, 18], [21, 25]], gains: null, basis: "뇌천제 토벌" },
  chonghye: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.6, 3]], gains: [[null, null, null], [null, null, null], [1.2, null, null], [2.2, 3.0, null]], basis: "뇌천제 토벌" },
  gimak: { status: "tradeoff", ranges: [[8, 9], [10, 12], [14, 16], [19, 23]], gains: null, basis: "천룡권성 토벌" },
  jeongjwa: { status: "measured", ranges: [[1, 3], [5, 7], [11, 13], [21, 25]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, null, null]], basis: "천룡권성 토벌(씨앗 12벌) +1.0 / +1.3 / +2.3 / +2.5%, 우연 폭 ±3.6 안" },
  gakhoe: { status: "tradeoff", ranges: [[8, 8], [9, 9], [10, 11], [13, 14]], gains: null, basis: "패황 토벌" },
  gwiryu: { status: "measured", ranges: [[0.1, 0.5], [0.9, 1.4], [2.1, 2.5], [3.9, 4.6]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.4, null]], basis: "패황 토벌" },
  yeonhwa: { status: "unmeasurable", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: null, basis: "시전 없음" },
  nagyeom: { status: "unmeasurable", ranges: [[3, 4], [5, 7], [9, 11], [14, 17]], gains: null, basis: "사용자 없음" },
  geoppok: { status: "noEffect", ranges: [[34, 35], [36, 37], [38, 39], [42, 43]], gains: null, basis: "대조 폭 안" },
  hwasim: { status: "measured", ranges: [[13.1, 13.6], [14.2, 14.7], [15.6, 16.1], [17.9, 18.7]], gains: [[null, null, null], [null, null, null], [0.7, null, null], [1.7, 3.0, null]], basis: "권룡 토벌" },
  yeosin: { status: "noEffect", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: null, basis: "대조 폭 안" },
  seongchuk: { status: "tradeoff", ranges: [[13, 13], [14, 15], [16, 17], [19, 21]], gains: null, basis: "천룡권성 처치 속도" },
  seonggye: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "대조 폭 안" },
  hwigap: { status: "noEffect", ranges: [[8, 8], [9, 9], [10, 11], [12, 13]], gains: null, basis: "대조 폭 안" },
  hwigwang: { status: "measured", ranges: [[0.1, 0.3], [0.7, 1], [1.5, 1.8], [2.9, 3.3]], gains: [[null, null, null], [null, null, null], [1.5, null, null], [2.7, null, null]], basis: "태초술사 처치 속도" },
  seongyu: { status: "noEffect", ranges: [[15, 16], [17, 18], [19, 21], [23, 26]], gains: null, basis: "대조 폭 안" },
  seongmak: { status: "noEffect", ranges: [[10, 12], [14, 17], [20, 24], [30, 36]], gains: null, basis: "대조 폭 안" },
  jeongjoe: { status: "tradeoff", ranges: [[10, 12], [14, 16], [18, 21], [25, 30]], gains: null, basis: "수호자 처치 속도" },
  jagwang: { status: "measured", ranges: [[20, 24], [28, 33], [38, 45], [55, 65]], gains: [[null, null, null], [null, null, null], [1.6, null, null], [1.9, null, null]], basis: "수호자 처치 속도" },
  seogeom: { status: "measured", ranges: [[20.2, 20.6], [21.1, 21.6], [22.3, 22.8], [24.3, 25]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.5, 3.0, null]], basis: "무패자 토벌" },
  seogwang: { status: "measured", ranges: [[0.1, 0.3], [0.7, 1], [1.6, 1.9], [3, 3.5]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "원소군주 토벌" },
  hosin: { status: "noEffect", ranges: [[6, 7], [9, 10], [11, 12], [15, 16]], gains: null, basis: "대조 폭 안" },
  sosaeng: { status: "noEffect", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: null, basis: "대조 폭 안" },
  seongto: { status: "measured", ranges: [[8, 10], [12, 14], [16, 19], [22, 26]], gains: [[null, null, null], [null, null, null], [0.7, null, null], [1.1, 2.5, null]], basis: "용왕기사 토벌" },
  seonggap: { status: "noEffect", ranges: [[7, 7], [8, 8], [9, 10], [11, 12]], gains: null, basis: "대조 폭 안" },
  cheolmaeng: { status: "noEffect", ranges: [[19, 20], [21, 22], [23, 25], [27, 30]], gains: null, basis: "대조 폭 안" },
  seowon: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  yongyak: { status: "noEffect", ranges: [[12, 12], [13, 13], [14, 15], [16, 18]], gains: null, basis: "대조 폭 안" },
  josik: { status: "measured", ranges: [[1, 1], [3, 4], [6, 7], [11, 13]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [1.6, 3.0, null]], basis: "용왕기사 토벌" },
  jungbo: { status: "noEffect", ranges: [[20, 21], [22, 24], [26, 28], [31, 35]], gains: null, basis: "대조 폭 안" },
  chimgyeong: { status: "measured", ranges: [[4.2, 4.6], [5, 5.4], [6, 6.4], [7.6, 8.2]], gains: [[null, null, null], [1.7, null, null], [2.9, null, null], [3.4, 3.4, null]], basis: "천룡권성 처치 속도" },
  jinpa: { status: "noEffect", ranges: [[0.1, 0.3], [0.5, 0.8], [1.2, 1.5], [2.3, 2.7]], gains: null, basis: "대조 폭 안" },
  naegyeong: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 4], [5, 6]], gains: null, basis: "대조 폭 안" },
  geumsin: { status: "noEffect", ranges: [[1, 1], [2, 2], [3, 4], [6, 7]], gains: null, basis: "대조 폭 안" },
  dapbo: { status: "measured", ranges: [[6, 7], [8, 9], [10, 12], [14, 17]], gains: [[null, null, null], [null, null, null], [1.1, null, null], [1.7, null, null]], basis: "진홍성기사 처치 속도" },
  yusu: { status: "measured", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.0, null, null]], basis: "진홍성기사 처치 속도" },
  geugil: { status: "measured", ranges: [[0.9, 1.4], [1.9, 2.4], [3.2, 3.7], [5.3, 6]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.2, null, null]], basis: "패황 처치 속도" },
  jungyong: { status: "measured", ranges: [[0.1, 0.4], [0.7, 1.1], [1.7, 2], [3.2, 3.7]], gains: [[null, null, null], [null, null, null], [null, null, null], [3.0, null, null]], basis: "용왕기사 처치 속도" },
  ilgeuk: { status: "measured", ranges: [[10.4, 11.1], [11.8, 12.5], [13.5, 14.2], [16.4, 17.4]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.6, null]], basis: "그랜드 챔피언 토벌" },
  yukhap: { status: "measured", ranges: [[1, 1], [2, 4], [5, 7], [10, 11]], gains: [[null, null, null], [0.8, null, null], [1.4, null, null], [2.1, null, null]], basis: "속죄주교 처치 속도" },
  tuhon: { status: "noEffect", ranges: [[6, 7], [8, 10], [12, 14], [17, 20]], gains: null, basis: "대조 폭 안" },
  ingo: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "대조 폭 안" },
  suneung: { status: "noEffect", ranges: [[10, 12], [14, 16], [18, 21], [25, 30]], gains: null, basis: "대조 폭 안" },
  naeseong: { status: "noEffect", ranges: [[0.1, 0.5], [1, 1.5], [2.3, 2.8], [4.3, 5]], gains: null, basis: "대조 폭 안" },
  dawon: { status: "unmeasurable", ranges: [[3, 3], [4, 4], [5, 6], [7, 8]], gains: null, basis: "시전 없음" },
  chungtan: { status: "noEffect", ranges: [[5, 6], [8, 10], [12, 15], [18, 22]], gains: null, basis: "대조 폭 안" },
  janpung: { status: "measured", ranges: [[1, 2], [3, 5], [7, 9], [14, 16]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.1, null, null]], basis: "뇌천제 처치 속도" },
  jeongpung: { status: "tradeoff", ranges: [[10, 12], [14, 16], [18, 21], [25, 30]], gains: null, basis: "대지 마법사 처치 속도 +5.2~5.9%(수치와 무관) · 아레나 −5%p. 오너 결정 필요(3.1)" },
  yeonpung: { status: "measured", ranges: [[10, 12], [15, 18], [22, 26], [32, 38]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.6, null, null]], basis: "태초술사 처치 속도" },
  champung: { status: "measured", ranges: [[0.1, 0.8], [1.6, 2.3], [3.5, 4.3], [6.6, 7.7]], gains: [[null, null, null], [null, null, null], [1.6, null, null], [3.0, null, null]], basis: "뇌천제 처치 속도 · 손해 보는 사용자 있음" },
  seonpung: { status: "noEffect", ranges: [[8, 10], [12, 15], [18, 22], [26, 32]], gains: null, basis: "대조 폭 안" },
  nongnyu: { status: "measured", ranges: [[0.1, 0.4], [0.7, 1.1], [1.6, 2], [3.1, 3.5]], gains: [[null, null, null], [1.0, null, null], [1.5, null, null], [2.7, null, null]], basis: "뇌천제 처치 속도 · 손해 보는 사용자 있음" },
  seollyu: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  pungmak: { status: "measured", ranges: [[7, 7], [8, 8], [9, 10], [11, 13]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.4, null, null]], basis: "원시 포식자 처치 속도 · 손해 보는 사용자 있음" },
  pungsik: { status: "measured", ranges: [[0.1, 0.1], [0.2, 0.2], [0.3, 0.4], [0.6, 0.7]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.3, null]], basis: "원시 포식자 토벌" },
  pogui: { status: "measured", ranges: [[10, 12], [14, 17], [20, 24], [28, 33]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.9, null]], basis: "홍염술사 토벌 · 손해 보는 사용자 있음" },
  pungan: { status: "noEffect", ranges: [[20, 24], [28, 33], [38, 45], [55, 65]], gains: null, basis: "대조 폭 안" },
  sunpung: { status: "measured", ranges: [[16, 17], [18, 20], [22, 24], [27, 31]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.2, null, null]], basis: "에어로맨서 처치 속도" },
  yeokpung: { status: "noEffect", ranges: [[15, 18], [22, 26], [30, 36], [42, 50]], gains: null, basis: "대조 폭 안" },
  gongjin: { status: "noEffect", ranges: [[40, 48], [55, 65], [75, 90], [110, 130]], gains: null, basis: "대조 폭 안" },
  hwanwon: { status: "noEffect", ranges: [[10, 12], [15, 18], [22, 26], [32, 40]], gains: null, basis: "대조 폭 안" },
  jaebak: { status: "unmeasurable", ranges: [[5, 6], [8, 10], [12, 15], [18, 22]], gains: null, basis: "난이도 90에서도 못 이김" },
  simyan: { status: "measured", ranges: [[0.9, 0.9], [1, 1], [1.1, 1.1], [1.2, 1.2]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.6, null]], basis: "용왕기사 토벌 · 손해 보는 사용자 있음" },
  yuseong: { status: "measured", ranges: [[50, 50], [51, 52], [53, 54], [57, 58]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.8, null]], basis: "용왕기사 토벌 · 손해 보는 사용자 있음" },
  jeongjo: { status: "tradeoff", ranges: [[30, 32], [34, 37], [40, 44], [48, 54]], gains: null, basis: "무패자 토벌" },
  eungsi: { status: "noEffect", ranges: [[1, 1], [2, 2], [3, 3], [4, 5]], gains: null, basis: "대조 폭 안" },
  eungan: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  seongyeon: { status: "noEffect", ranges: [[8, 10], [12, 15], [18, 22], [26, 32]], gains: null, basis: "대조 폭 안" },
  gyeongsin: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  gimin: { status: "noEffect", ranges: [[3, 4], [5, 7], [9, 11], [14, 17]], gains: null, basis: "대조 폭 안" },
  geupsa: { status: "unmeasurable", ranges: [[6, 7], [9, 11], [13, 16], [20, 24]], gains: null, basis: "난이도 90에서도 못 이김" },
  cheonsi: { status: "unmeasurable", ranges: [[24, 26], [28, 31], [34, 38], [42, 48]], gains: null, basis: "난이도 90에서도 못 이김" },
  ilsi: { status: "unmeasurable", ranges: [[92, 95], [97, 100], [103, 107], [111, 117]], gains: null, basis: "난이도 90에서도 못 이김" },
  sasi: { status: "unmeasurable", ranges: [[10, 12], [15, 18], [22, 26], [32, 38]], gains: null, basis: "난이도 90에서도 못 이김" },
  chuheun: { status: "measured", ranges: [[3, 3.3], [3.7, 4], [4.5, 4.9], [5.9, 6.4]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "흑월 토벌" },
  pochak: { status: "noEffect", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: null, basis: "대조 폭 안" },
  yohaeng: { status: "noEffect", ranges: [[8, 9], [10, 11], [12, 14], [16, 18]], gains: null, basis: "대조 폭 안" },
  yeonma: { status: "measured", ranges: [[0.1, 0.4], [0.8, 1.2], [1.7, 2.1], [3.3, 3.8]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [2.0, 2.9, null]], basis: "용왕기사 토벌" },
  byeongnyeok: { status: "tradeoff", ranges: [[8, 10], [12, 14], [16, 19], [22, 26]], gains: null, basis: "대마도사 토벌" },
  nujeon: { status: "tradeoff", ranges: [[4, 5], [6, 7], [8, 10], [12, 14]], gains: null, basis: "홍염술사 토벌" },
  imgye: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 8], [10, 12]], gains: null, basis: "대조 폭 안" },
  noemyeong: { status: "tradeoff", ranges: [[5, 6], [7, 8], [10, 12], [14, 17]], gains: null, basis: "에어로맨서 토벌" },
  noehu: { status: "measured", ranges: [[1, 1], [3, 4], [6, 7], [11, 12]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [1.5, null, null]], basis: "에어로맨서 처치 속도" },
  piljung: { status: "measured", ranges: [[4, 5], [6, 8], [10, 11], [15, 17]], gains: [[null, null, null], [null, null, null], [null, null, null], [0.8, null, null]], basis: "에어로맨서 처치 속도" },
  yegam: { status: "noEffect", ranges: [[1, 1], [2, 2], [3, 3], [4, 5]], gains: null, basis: "대조 폭 안" },
  dangak: { status: "measured", ranges: [[15, 15], [16, 17], [18, 19], [21, 22]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [1.8, 2.9, null]], basis: "역병 군주 토벌" },
  gyogak: { status: "measured", ranges: [[1, 1], [2, 3], [4, 5], [8, 9]], gains: [[null, null, null], [1.0, null, null], [1.6, null, null], [2.9, null, null]], basis: "각인술사 처치 속도" },
  gwigeom: { status: "measured", ranges: [[12, 12.5], [13, 13.5], [14.2, 14.7], [16.3, 17]], gains: [[null, null, null], [null, null, null], [1.1, null, null], [1.8, 3.0, null]], basis: "고해사제 토벌" },
  hapgi: { status: "measured", ranges: [[1, 1], [3, 4], [6, 7], [11, 13]], gains: [[null, null, null], [0.8, null, null], [1.5, null, null], [2.6, 2.5, null]], basis: "금강승 처치 속도" },
  yongwi: { status: "measured", ranges: [[15, 16], [17, 18], [19, 20], [23, 23]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [1.3, 2.7, null]], basis: "용왕기사 토벌" },
  yongeum: { status: "measured", ranges: [[0.1, 0.5], [1, 1.5], [2.2, 2.7], [4.2, 4.9]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [1.5, 3.0, null]], basis: "용왕기사 토벌" },
  yongnyeok: { status: "measured", ranges: [[12, 12.5], [13, 13.5], [14.2, 14.8], [16.3, 17]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "고해사제 토벌" },
  yeokhyeol: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "대조 폭 안" },
  yongsim: { status: "measured", ranges: [[30.6, 31.1], [31.7, 32.3], [33.2, 33.8], [35.6, 36.4]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.1, null, null]], basis: "에어로맨서 처치 속도" },
  yongmaek: { status: "measured", ranges: [[0.1, 0.2], [0.5, 0.7], [1.1, 1.3], [2, 2.3]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [1.3, null, null]], basis: "에어로맨서 처치 속도" },
  yonggap: { status: "noEffect", ranges: [[6, 6], [7, 7], [8, 9], [10, 12]], gains: null, basis: "대조 폭 안" },
  ingap: { status: "noEffect", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "대조 폭 안" },
  seubyeong: { status: "noEffect", ranges: [[15, 18], [22, 26], [30, 36], [42, 50]], gains: null, basis: "대조 폭 안" },
  sagwol: { status: "noEffect", ranges: [[30, 32], [34, 37], [40, 44], [48, 54]], gains: null, basis: "대조 폭 안" },
  amseup: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  jeomhyeol: { status: "measured", ranges: [[8, 8], [10, 11], [12, 14], [17, 18]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.3, 2.8, null]], basis: "흑월 토벌" },
  pahyeol: { status: "measured", ranges: [[0.1, 0.3], [0.7, 1], [1.5, 1.8], [2.8, 3.3]], gains: [[null, null, null], [null, null, null], [1.1, null, null], [2.3, 3.0, null]], basis: "원소군주 토벌" },
  sarui: { status: "measured", ranges: [[1, 1], [2, 3], [4, 5], [8, 9]], gains: [[null, null, null], [0.9, null, null], [1.6, null, null], [2.7, null, null]], basis: "겁화술사 처치 속도" },
  gyeolchak: { status: "measured", ranges: [[1, 2], [4, 6], [10, 12], [18, 21]], gains: [[null, null, null], [0.9, null, null], [1.8, null, null], [3.0, null, null]], basis: "겁화술사 처치 속도" },
  girun: { status: "noEffect", ranges: [[16, 17], [18, 20], [22, 24], [27, 31]], gains: null, basis: "대조 폭 안" },
  cheonun: { status: "noEffect", ranges: [[5, 6], [8, 10], [12, 15], [18, 22]], gains: null, basis: "대조 폭 안" },
  pyeongeom: { status: "measured", ranges: [[10, 10.5], [11.1, 11.7], [12.7, 13.3], [15.1, 16]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.1, 2.7, null]], basis: "원소군주 토벌" },
  samjae: { status: "measured", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [2.1, null, null]], basis: "용왕기사 처치 속도" },
  heugyak: { status: "measured", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.2, null, null]], basis: "천룡권성 처치 속도" },
  gamnae: { status: "noEffect", ranges: [[23, 24], [25, 27], [29, 32], [35, 40]], gains: null, basis: "대조 폭 안" },
  nongchim: { status: "tradeoff", ranges: [[125, 130], [135, 142], [150, 160], [170, 185]], gains: null, basis: "각인술사 토벌" },
  geupwa: { status: "tradeoff", ranges: [[10, 12], [14, 17], [20, 24], [28, 34]], gains: null, basis: "원소군주 처치 속도" },
  mugan: { status: "unmeasurable", ranges: [[12, 14], [16, 19], [22, 26], [30, 36]], gains: null, basis: "사용자 없음" },
  geupdok: { status: "measured", ranges: [[46, 47], [49, 50], [53, 54], [59, 60]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.4, 2.9, null]], basis: "원소군주 토벌 · 손해 보는 사용자 있음" },
  chukdok: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.7, 3.1]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.1, 3.1, null]], basis: "원소군주 토벌" },
  jeondok: { status: "measured", ranges: [[24.4, 24.8], [25.1, 25.5], [26.1, 26.5], [27.6, 28.1]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "원소군주 토벌 · 손해 보는 사용자 있음" },
  chimdok: { status: "measured", ranges: [[17.1, 17.3], [17.6, 17.8], [18.2, 18.4], [19.2, 19.5]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [1.1, null, null]], basis: "불굴의 생환자 처치 속도" },
  sansik: { status: "tradeoff", ranges: [[9, 9], [10, 11], [12, 13], [15, 17]], gains: null, basis: "용익기사 토벌" },
  buran: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  dokgi: { status: "noEffect", ranges: [[4, 5], [6, 8], [10, 12], [15, 18]], gains: null, basis: "대조 폭 안" },
  hangche: { status: "noEffect", ranges: [[10, 11], [12, 14], [16, 18], [21, 25]], gains: null, basis: "대조 폭 안" },
  cheonmak: { status: "tradeoff", ranges: [[6, 7], [8, 10], [12, 14], [17, 20]], gains: null, basis: "용익기사 처치 속도" },
  sugyeong: { status: "noEffect", ranges: [[5, 6], [8, 10], [12, 15], [18, 22]], gains: null, basis: "대조 폭 안" },
  geollyang: { status: "tradeoff", ranges: [[8, 8], [9, 10], [11, 12], [14, 16]], gains: null, basis: "혈마 처치 속도" },
  bichuk: { status: "tradeoff", ranges: [[3, 4], [5, 6], [8, 9], [12, 14]], gains: null, basis: "혈마 처치 속도" },
  saengji: { status: "noEffect", ranges: [[8, 9], [10, 12], [14, 16], [19, 22]], gains: null, basis: "대조 폭 안" },
  noryeon: { status: "tradeoff", ranges: [[2, 2], [3, 3], [4, 5], [7, 8]], gains: null, basis: "권황 처치 속도" },
  jihyeol: { status: "unmeasurable", ranges: [[4, 5], [6, 7], [8, 10], [12, 14]], gains: null, basis: "시전 없음" },
  bonghap: { status: "unmeasurable", ranges: [[3, 4], [5, 6], [8, 9], [12, 14]], gains: null, basis: "시전 없음" },
  wanchi: { status: "unmeasurable", ranges: [[5, 6], [7, 8], [10, 12], [14, 17]], gains: null, basis: "시전 없음" },
  myeongui: { status: "unmeasurable", ranges: [[15, 18], [22, 26], [30, 36], [42, 50]], gains: null, basis: "시전 없음" },
  pasang: { status: "unmeasurable", ranges: [[10, 12], [14, 17], [20, 24], [28, 34]], gains: null, basis: "난이도 90에서도 못 이김" },
  poman: { status: "unmeasurable", ranges: [[15, 18], [22, 26], [30, 36], [42, 50]], gains: null, basis: "사용자 없음" },
  hyeolchwi: { status: "measured", ranges: [[3.9, 4], [4.1, 4.1], [4.2, 4.3], [4.5, 4.6]], gains: [[1.6, null, null], [1.7, null, null], [2.0, null, null], [2.6, 3.4, null]], basis: "천궁 토벌" },
  yeoljo: { status: "measured", ranges: [[1, 3], [5, 8], [11, 14], [21, 25]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.6, 3.4, null]], basis: "흑월 토벌 · 손해 보는 사용자 있음" },
  nanjo: { status: "measured", ranges: [[1, 1], [3, 4], [6, 8], [12, 13]], gains: [[0.8, null, null], [1.4, null, null], [2.4, null, null], [3.3, null, null]], basis: "빙결술사 처치 속도" },
  hyeolgam: { status: "measured", ranges: [[15.2, 15.4], [15.6, 15.8], [16, 16.2], [16.8, 17.1]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.9, null]], basis: "포식자 토벌 · 손해 보는 사용자 있음" },
  chuhyeol: { status: "measured", ranges: [[8.2, 8.3], [8.5, 8.6], [8.8, 9], [9.4, 9.6]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.7, null]], basis: "천궁 토벌" },
  yehu: { status: "noEffect", ranges: [[2, 3], [4, 5], [6, 7], [9, 11]], gains: null, basis: "대조 폭 안" },
  tamji: { status: "noEffect", ranges: [[5, 5], [6, 7], [8, 9], [10, 12]], gains: null, basis: "대조 폭 안" },
  georyeok: { status: "measured", ranges: [[19, 19.3], [19.7, 20], [20.5, 20.9], [21.9, 22.4]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.9, 3.3, null]], basis: "용왕기사 토벌" },
  geohyeol: { status: "measured", ranges: [[8, 8.4], [8.7, 9.1], [9.6, 10], [11.1, 11.6]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "흑월 토벌" },
  maengsu: { status: "noEffect", ranges: [[21, 21.6], [22.2, 22.8], [23.7, 24.2], [26, 26.9]], gains: null, basis: "대조 폭 안" },
  janghyeol: { status: "noEffect", ranges: [[31, 31], [32, 34], [35, 36], [40, 41]], gains: null, basis: "대조 폭 안" },
  hyeolmak: { status: "noEffect", ranges: [[3, 4], [5, 6], [7, 8], [10, 12]], gains: null, basis: "대조 폭 안" },
  hyeolsik: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.6], [2.5, 3]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.2, 3, null]], basis: "천궁 토벌" },
  galhyeol: { status: "noEffect", ranges: [[10, 10], [11, 12], [13, 14], [16, 18]], gains: null, basis: "대조 폭 안" },
  daesok: { status: "noEffect", ranges: [[3, 4], [5, 6], [8, 9], [12, 14]], gains: null, basis: "대조 폭 안" },
  tamhyeol: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.6, 3]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.4, 3.0, null]], basis: "포식자 토벌" },
  eunghyeol: { status: "tradeoff", ranges: [[3, 4], [5, 6], [7, 8], [10, 12]], gains: null, basis: "각인술사 토벌" },
  mawi: { status: "measured", ranges: [[25.3, 26], [26.8, 27.5], [28.7, 29.5], [31.8, 32.9]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.0, 2.9, null]], basis: "불굴의 생환자 토벌" },
  masin: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.6], [2.5, 3]], gains: [[null, null, null], [null, null, null], [1.2, null, null], [2.3, 3, null]], basis: "용왕기사 토벌" },
  gyeonin: { status: "noEffect", ranges: [[3, 3], [4, 4], [5, 6], [7, 8]], gains: null, basis: "대조 폭 안" },
  hwalgi: { status: "measured", ranges: [[2, 2], [3, 3], [4, 5], [6, 7]], gains: [[null, null, null], [1.6, null, null], [2.5, null, null], [3.4, null, null]], basis: "냉기 마법사 처치 속도" },
  hanpa: { status: "unmeasurable", ranges: [[6, 8], [10, 12], [15, 18], [22, 27]], gains: null, basis: "시전 없음" },
  yeohan: { status: "noEffect", ranges: [[1, 1], [3, 4], [6, 7], [11, 12]], gains: null, basis: "대조 폭 안" },
  bingwan: { status: "measured", ranges: [[102, 102], [103, 104], [105, 106], [109, 110]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.3, null, null]], basis: "성휘기사 처치 속도" },
  bingsim: { status: "noEffect", ranges: [[16, 17], [18, 20], [22, 24], [27, 31]], gains: null, basis: "대조 폭 안" },
  naengcheol: { status: "noEffect", ranges: [[3, 4], [5, 6], [7, 8], [10, 12]], gains: null, basis: "대조 폭 안" },
  wonjeom: { status: "tradeoff", ranges: [[15, 18], [22, 26], [30, 36], [42, 50]], gains: null, basis: "권룡 토벌" },
  gwiwon: { status: "noEffect", ranges: [[80, 82], [84, 86], [88, 90], [93, 95]], gains: null, basis: "대조 폭 안" },
  geullyu: { status: "measured", ranges: [[16, 16.5], [17, 17.4], [18.2, 18.6], [20.1, 20.7]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [1.5, 3.0, null]], basis: "뇌천제 토벌" },
  myeongdong: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.6, 3]], gains: [[null, null, null], [null, null, null], [0.8, null, null], [1.5, 3.0, null]], basis: "뇌천제 토벌" },
  chobyeon: { status: "measured", ranges: [[47, 47], [49, 50], [51, 52], [56, 57]], gains: [[null, null, null], [null, null, null], [1.2, null, null], [1.5, 2.9, null]], basis: "뇌천제 토벌" },
  chogeuk: { status: "measured", ranges: [[1, 1], [3, 4], [6, 7], [12, 13]], gains: [[null, null, null], [null, null, null], [1.4, null, null], [2.6, null, null]], basis: "태초술사 처치 속도" },
  yaksik: { status: "measured", ranges: [[6.8, 7.2], [7.6, 8], [8.6, 9], [10.1, 10.7]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "홍염술사 토벌 · 손해 보는 사용자 있음" },
  jeongsik: { status: "measured", ranges: [[35.1, 35.5], [36.1, 36.6], [37.4, 37.9], [39.4, 40.2]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.8, null]], basis: "권룡 토벌" },
  jeonnyeom: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.3, 1.6], [2.5, 2.9]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [1.7, 2.9, null]], basis: "뇌천제 토벌" },
  myeollyeo: { status: "noEffect", ranges: [[20, 24], [28, 33], [38, 45], [55, 65]], gains: null, basis: "대조 폭 안" },
  jinwon: { status: "measured", ranges: [[6, 8], [10, 12], [15, 18], [22, 27]], gains: [[null, null, null], [1.2, null, null], [1.6, null, null], [2.3, null, null]], basis: "대지 마법사 처치 속도" },
  banseok: { status: "measured", ranges: [[20, 20.4], [20.9, 21.4], [22.1, 22.6], [24, 24.7]], gains: [[null, null, null], [null, null, null], [1.1, null, null], [1.9, 3.0, null]], basis: "뇌천제 토벌" },
  gwiil: { status: "measured", ranges: [[43.3, 43.7], [44.2, 44.6], [45.3, 45.7], [47, 47.6]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 3.0, null]], basis: "흑월 토벌 · 손해 보는 사용자 있음" },
  munyeom: { status: "tradeoff", ranges: [[6, 6], [7, 8], [9, 10], [13, 14]], gains: null, basis: "무패자 처치 속도" },
  musang: { status: "measured", ranges: [[1, 1], [2, 4], [5, 6], [10, 11]], gains: [[null, null, null], [null, null, null], [null, null, null], [1.3, null, null]], basis: "패황 처치 속도" },
  yegeom: { status: "measured", ranges: [[18.1, 18.5], [18.9, 19.4], [20, 20.5], [21.8, 22.4]], gains: [[null, null, null], [0.8, null, null], [1.3, null, null], [2.3, 3.0, null]], basis: "만법수호자 토벌" },
  yeose: { status: "measured", ranges: [[0.1, 0.5], [1, 1.4], [2.2, 2.7], [4.1, 4.8]], gains: [[null, null, null], [0.8, null, null], [1.5, null, null], [2.4, 3.4, null]], basis: "그랜드 챔피언 토벌" },
  bunchul: { status: "measured", ranges: [[101, 101], [103, 104], [106, 107], [111, 113]], gains: [[null, null, null], [null, null, null], [0.9, null, null], [2.2, 3.0, null]], basis: "뇌천제 토벌" },
  jiban: { status: "noEffect", ranges: [[27, 28], [30, 32], [34, 37], [40, 45]], gains: null, basis: "대조 폭 안" },
  papyeon: { status: "measured", ranges: [[0.1, 0.4], [0.8, 1.2], [1.9, 2.3], [3.5, 4.1]], gains: [[null, null, null], [null, null, null], [null, null, null], [2.3, 3.0, null]], basis: "태초술사 토벌" },
  huam: { status: "noEffect", ranges: [[36, 38], [40, 43], [46, 50], [55, 62]], gains: null, basis: "대조 폭 안" },
  jisim: { status: "measured", ranges: [[22, 22], [23, 24], [25, 26], [29, 29]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.7, null]], basis: "역병 군주 토벌" },
  jigi: { status: "measured", ranges: [[0.1, 0.3], [0.6, 0.9], [1.4, 1.7], [2.6, 3]], gains: [[null, null, null], [null, null, null], [null, null, null], [null, 2.9, null]], basis: "역병 군주 토벌" },
  hoesaeng: { status: "tradeoff", ranges: [[20, 22], [24, 27], [30, 34], [38, 44]], gains: null, basis: "만법수호자 처치 속도" },
  jaegi: { status: "measured", ranges: [[0.1, 0.4], [0.8, 1.2], [1.8, 2.2], [3.3, 3.9]], gains: [[null, null, null], [null, null, null], [1.3, null, null], [2.3, 3.0, null]], basis: "만법수호자 토벌" },
  gumyeong: { status: "unmeasurable", ranges: [[6, 7], [8, 10], [12, 14], [16, 19]], gains: null, basis: "시전 없음" },
  geupgu: { status: "unmeasurable", ranges: [[10, 11], [12, 13], [14, 16], [18, 21]], gains: null, basis: "시전 없음" },
  saryeok: { status: "unmeasurable", ranges: [[12, 14], [16, 19], [22, 26], [30, 36]], gains: null, basis: "시전 없음" },
  baesu: { status: "unmeasurable", ranges: [[3, 4], [5, 6], [7, 8], [10, 12]], gains: null, basis: "시전 없음" },
};

/** 설계 상한은 극의 +5%지만, 세 칸 합 +10%를 지키려고 새 종류는 극의 +3.3% 안으로 잡았다(범위는 극의 최댓값이 +3.0%에 오도록). */
const CAP: Record<SkillSecretGrade, number> = { low: 2, mid: 2, high: 3, apex: 3.3 };
/** 잰 값의 오차(4%)까지는 상한 안으로 본다. */
const CAP_TOLERANCE = 1.04;
/** 전투력 상위 24명에게 저마다 단일 측정에서 폭이 가장 컸던 새 종류 셋을 극의 최댓값으로 함께 끼운 [처치 속도 %, 토벌 피해 %, 아레나 승률 %p]. */
const THREE_SLOTS: readonly (readonly number[])[] = [[4.8, 9.2, -2.1], [5.3, 9.0, -1.4], [6.5, 4.1, -0.3], [0.2, 7.6, 3.1], [4.5, 9.5, -0.3], [3.4, 7.6, 1.7], [4.7, 7.2, -0.7], [2.9, 4.5, -1.7], [4.5, 7.4, -2.8], [7.2, -8.6, -9.0], [3.4, 7.9, -0.7], [3.8, 8.6, 0], [0.2, 5.5, -4.9], [6.8, -6.6, -9.7], [7.5, 9.5, -1.7], [-2.5, -20.1, 3.0], [1.2, 6.5, -1.7], [2.8, 2.3, -1.0], [6.6, 6.5, 1.0], [0.3, -14.6, 0.3], [3.4, 2.7, 4.2], [4.2, 6.9, -0.3], [8.8, -21.6, 2.8], [5.4, -21.9, 0]];

describe("비결 완성판 확정표", () => {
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

  it("세 칸을 합쳐도 +10% 안이다", () => {
    expect(THREE_SLOTS.length).toBeGreaterThanOrEqual(12);
    for (const row of THREE_SLOTS) for (const value of row) expect(value).toBeLessThanOrEqual(10);
  });
});
