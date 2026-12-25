import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DANGEROUS_BAITS } from "@/adventure/data/v2/dangerousFishing";
import { V2_JOB_LIST } from "@/adventure/data/v2/v2JobCatalog";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import {
  DANGEROUS_REALTIME_BALANCE_REVISION,
  DANGEROUS_REALTIME_RETAINED_DURATION_PERMILLE,
  dangerousRealtimeEffectiveModifierProjection,
} from "@/adventure/v2/dangerousFishingRealtime";
import { dangerousRealtimeModifiers } from "@/adventure/v2/dangerousFishingRealtimeModifiers";
import { dangerousBaitRealtimeEffectCopy } from "@/adventure/v2/dangerousFishingBaitCopy";
import { ArenaContent } from "./content/arena";
import { CombatContent } from "./content/combat";
import { CombatFormulasContent } from "./content/combat-formulas";
import { ControlsContent } from "./content/controls";
import { EconomyContent } from "./content/economy";
import { EnhanceContent } from "./content/enhance";
import { EquipmentContent } from "./content/equipment";
import { GuildContent } from "./content/guild";
import { HuntingContent } from "./content/hunting";
import { JobsContent } from "./content/jobs";
import { LevelingContent } from "./content/leveling";
import { PastimesContent } from "./content/pastimes";
import { BATTLE_PREP_ITEMS } from "@/adventure/data/v2/battlePrep";
import { PlazaContent } from "./content/plaza";
import { QuestsContent } from "./content/quests";
import { SkillsContent } from "./content/skills";
import { StatsContent } from "./content/stats";
import { TownContent } from "./content/town";
import { CompendiumContent } from "./content/compendium";
import { CoopContent } from "./content/coop";
import { OverviewContent } from "./content/overview";
import { MANUAL_CONTENT } from "./content";

describe("최신 게임 안내서 내용", () => {
  it("무슨 코인 상점 선물의 방법과 상품별 규칙을 안내한다", () => {
    const html = renderToStaticMarkup(<EconomyContent />);

    expect(html).toContain("무슨 코인 상점 선물");
    expect(html).toContain("우편함에서 수령해야 적용되며");
    expect(html).toContain("보낸 선물은 취소하거나 되돌릴 수 없습니다");
    expect(html).toContain("코인 자체는 선물할 수 없습니다");
    expect(html).toContain("받는 모험가의 이번 달 3회에서 1회가 빠집니다");
    expect(html).toContain("이미 구매한 모험가에게는 보낼 수 없습니다");
    expect(html).toContain("이미 가진 모험가에게는 보낼 수 없습니다");
  });

  it("월간 회복약 세트와 성장 도약 패키지의 제한·보상을 정확히 안내한다", () => {
    const html = renderToStaticMarkup(<EconomyContent />);

    expect(html).toContain("월간 스태미나 회복약 세트");
    expect(html).toContain("귀속 회복약 20개");
    expect(html).toContain("귀속 회복약 60개");
    expect(html).toContain("숙련 증서 300개 · 귀속 회복약 10개");
    expect(html).toContain("숙련 증서 600개 · 귀속 회복약 10개");
    expect(html).toContain("월 3회");
    expect(html).toContain("800 무슨 코인");
    expect(html).toContain("계정당 평생 1회");
    expect(html).toContain("30일 진행 + 7일 수령 유예");
    expect(html).toContain("누적 50,000");
    expect(html).toContain("숙련 증서 총 5,000개");
    expect(html).toContain("모험 지원권이나 장비는 포함되지 않습니다");
    expect(html).not.toContain("성장 도약 패키지 보상: 모험 지원권");
    expect(html).not.toContain("성장 도약 패키지 보상: 장비");
  });

  it("힘·지능의 공격 환산과 힘·활력의 최대 HP 환산을 안내한다", () => {
    const stats = renderToStaticMarkup(<StatsContent />);
    const combat = renderToStaticMarkup(<CombatContent />);

    expect(stats).toContain("힘 1당 공격력 0.7");
    expect(stats).toContain("힘 1당 최대 HP 1");
    expect(stats).toContain("활력 1당 최대 HP 3");
    expect(stats).toContain("지능 1당 마법 공격력 0.7");
    expect(combat).toContain("힘 1당 공격력 0.7");
    expect(combat).toContain("지능 1당 마법 공격력 0.7");
  });

  it("최대 HP·MP 계산 순서와 정신의 역할을 구분해 안내한다", () => {
    const formulas = renderToStaticMarkup(<CombatFormulasContent />);

    expect(formulas).toContain("최대 HP 계산 순서");
    expect(formulas).toContain("기초값과 레벨·힘·활력");
    expect(formulas).toContain("마지막에 장비의 고정 HP");
    expect(formulas).toContain("최대 MP 계산 순서");
    expect(formulas).toContain("추가 MP와 장비 MP");
    expect(formulas).not.toContain("정신은 최대 MP를 직접 올리지 않습니다");
    for (const html of [formulas, renderToStaticMarkup(<StatsContent />)]) {
      expect(html).toContain("기본 정신 − 15");
      expect(html).toContain("2 + 내림(S × 0.4)");
      expect(html).toContain("생애 시작 정신이 65");
      expect(html).toContain("이전 성장 방식");
    }
    expect(formulas).toContain("회복 배율");
  });

  it("PvP 치명타 저항과 회복·보호막의 서로 다른 배율을 안내한다", () => {
    const text = renderToStaticMarkup(<CombatFormulasContent />).replace(/<[^>]*>/g, "");
    expect(text).toContain("치명타 저항을 먼저 빼고");
    expect(text).toContain("원본 치명타 확률의 최대 75%");
    expect(text).toContain("회복량을 50%로, 새 보호막을 65%로");
  });

  it("협동 보스 공격 비용과 단방향 전체 공개 규칙을 안내한다", () => {
    const html = renderToStaticMarkup(<CoopContent />);

    expect(html).toContain("스태미나");
    expect(html).toContain(">20<");
    expect(html).toContain("10초");
    expect(html).toContain("나만");
    expect(html).toContain("전체 공개한 뒤에는 다시 범위를 줄일 수 없습니다");
    expect(html).not.toContain("공격에는 별도 비용이 들지 않습니다");
  });

  it("공개된 7차 전직 4종의 최초 해금 조건과 영구 해금을 안내한다", () => {
    const html = renderToStaticMarkup(<JobsContent />);

    expect(html).toContain("7차 전직");
    expect(html).toContain("무영검신");
    expect(html).toContain("멸검제");
    expect(html).toContain("비천무신");
    expect(html).toContain("태초현자");
    expect(html).toContain("100,000");
    expect(html).toContain("폭풍 기원의 파편");
    expect(html).toContain("30개");
    expect(html).toContain("영구 해금");
  });

  it("모험가로 시작해 레벨 100에 첫 직업을 고른다고 안내한다", () => {
    const jobs = renderToStaticMarkup(<JobsContent />);
    expect(jobs).toContain("모험가로 시작");
    expect(jobs).toContain("첫 직업");
    expect(jobs).not.toContain("시작 직업은");

    const overview = renderToStaticMarkup(<OverviewContent />);
    expect(overview).toContain("모험가로 시작");

    const quests = renderToStaticMarkup(<QuestsContent />);
    expect(quests).not.toContain("첫 직업·첫 전투");
    expect(quests).toContain("레벨 100에 첫 직업");
    expect(quests).toContain("사냥 결과 아래에 지금 단계가");
  });

  it("홈 화면 구성 안내가 기본 위젯 순서와 같다", () => {
    const html = renderToStaticMarkup(<ControlsContent />);
    expect(html).toContain("캐릭터·스태미나·퀘스트·오늘의 모험 체크");
  });

  it("이벤트 절에서 겨울 이벤트의 주사위 얻는 법과 기간을 안내한다", () => {
    const html = renderToStaticMarkup(<ControlsContent />);

    expect(html).toContain("겨울 이벤트");
    expect(html).toContain("하루 최대 5개");
    expect(html).toContain("주사위 굴리기는 12월 10일까지");
    expect(html).toContain("교환소는 12월 14일까지");
    expect(html).toContain("겨울 주화 4·10·20개");
    expect(html).toContain("출발 칸을 지날 때마다 겨울 주화 20개");
    expect(html).toContain("하루 전투 30회에 10개, 300회에 10개, 3,000회에 20개");
    expect(html).toContain("하루 최대 40개");
    expect(html).toContain("제한 없음");
    expect(html).toContain("겨울을 완주한 모험가");
  });

  it("전직 이력이 있는 전투 직업을 골라 수행할 수 있다고 안내한다", () => {
    const html = renderToStaticMarkup(<JobsContent />);

    expect(html).toContain("전직 이력이 있는 전투 직업");
    expect(html).toContain("현재 직업과 달라도");
    expect(html).toContain("수행 성장 직업");
  });

  it("직업 성장 안내에서 전체 직업 목록을 분리한다", () => {
    const html = renderToStaticMarkup(<JobsContent />);

    expect(html).toContain("직군과 직업 사다리");
    expect(html).toContain("숙련의 탑");
    expect(html).not.toContain("전체 직업 도감");
    expect(html).not.toContain(`${V2_JOB_LIST.length}개 중 ${V2_JOB_LIST.length}개`);
  });

  it("독립된 전체 직업 도감 문서에서 검색 가능한 전체 목록을 제공한다", () => {
    const JobCodexContent = MANUAL_CONTENT["job-codex"];

    expect(JobCodexContent).toBeTypeOf("function");
    const html = renderToStaticMarkup(<>{JobCodexContent?.()}</>);
    expect(html).toContain("전체 직업 도감");
    expect(html).toContain(`${V2_JOB_LIST.length}개 중 ${V2_JOB_LIST.length}개`);
  });

  it("어유의 칸·효과·재료·제작 조건을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("낚시 어획물로 어유를 만듭니다");
    expect(html).toContain("무기 손질·방어구 손질·기력 보충에 하나씩");
    for (const text of [
      "초급 어유",
      "기력 보충",
      "최대 MP +250",
      "최대 MP +1,100",
      "일반 어획물 3, 신선한 어획물 1",
      "고급 어획물 4, 특급 어획물 1, 위험 해역 희귀 이상 어획물 2",
      "특급 어획물 2, 전설의 어획물 1, 위험 해역 영웅 이상 어획물 2, 명장 어획 1",
      "낚시 Lv.15",
      "낚시 Lv.25",
      "낚시 주전공 명장 3단계",
    ]) {
      expect(html, text).toContain(text);
    }
    expect(html).toContain("희귀·영웅·전설 등급 어획물을 어종과 상관없이 합쳐서 냅니다");
    expect(html).toContain("어유는 낚시 주전공");
    expect(html).toContain("상급 어유와 명장의 어유의 재료로도 씁니다");
  });

  it("전투 준비물의 칸·효과·재료·제작 조건을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("전투 준비물");
    for (const item of BATTLE_PREP_ITEMS) expect(html).toContain(item.name);
    expect(html).toContain("공격력·마법공격력 +130");
    expect(html).toContain("방어력·마법방어력 +90 · 최대 HP +1,400");
    expect(html).toContain("마력 합금 20");
    expect(html).toContain("채광 Lv.35");
    expect(html).toContain("벌목 주전공 명장 3단계");
    expect(html).toContain("음식 효과는 무기 손질·방어구 손질·기력 보충과 함께 적용됩니다.");
    expect(html).toContain("준비물은 거래소에서 거래할 수 있습니다.");
    expect(html).not.toMatch(/v2_prep_/);
  });

  it("명장 요리와 단련 촉매의 제작 조건·재료·효과를 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("명장 요리");
    expect(html).toContain("24시간");
    expect(html).toContain("단련 촉매");
    expect(html).toContain("명장 합금 2개와 명장 목재 1개");
    expect(html).toContain("하락 확률을 최대 10%p");
    expect(html).toContain("명장 3단계");
    expect(html).toContain("부전공으로는 만들 수 없습니다");
  });

  it("생활 전공의 지정 조건·변경 주기·명장 단계·산물을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("생활 전공과 명장 단계");
    expect(html).toContain("주전공");
    expect(html).toContain("부전공");
    expect(html).toContain("1일 동안 다시 바꿀 수 없습니다");
    expect(html).toContain("전공 고르기 버튼");
    expect(html).toContain("명장 10단계");
    expect(html).toContain("거장 등급");
    expect(html).toContain("주전공과 부전공 모두 경험치가 계속 쌓여");
    expect(html).toContain("10분의 1입니다");
    expect(html).toContain("거장 등급 합계 50에서");
    expect(html).toContain("생활 명성");
    for (const perk of ["정산하고 다시 시작", "수확하고 다시 심기", "대량 처리", "생활 한 번에 정산"]) {
      expect(html).toContain(perk);
    }
    expect(html).toContain("한 번에 300회");
    expect(html).toContain("캐릭터 &gt; 내 정보 &gt; 생활 기록");
    expect(html).toContain("Lv.100 생활이 하나만 있어도 주전공을 정할 수 있습니다");
    for (const name of ["명장 작물", "명장 목재", "명장 합금", "명장 어획"]) {
      expect(html).toContain(name);
    }
  });

  it("목장 혈통의 등급·교배 확률·비용·희귀 산물을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);
    expect(html).toContain("목장 혈통");
    for (const name of ["보통", "우량", "특급", "명품", "명장 혈통"]) {
      expect(html).toContain(name);
    }
    expect(html).toContain("달걀 60, 배합 사료 20");
    expect(html).toContain("돼지고기 20, 배합 사료 20");
    for (const name of ["황금 달걀", "진한 우유", "흑돼지고기"]) {
      expect(html).toContain(name);
    }
    expect(html).toContain("+0.5%p");
    expect(html).toContain("명장 작물 2개가 더 듭니다");
  });

  it("행상의 교역로·적재 점수·증표·교역 등급·교환 품목을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);
    expect(html).toContain("행상");
    for (const name of ["강나루 장터", "산마루 광산촌", "남쪽 항구"]) {
      expect(html).toContain(name);
    }
    expect(html).toContain("강나루 장터 교역 3등급");
    expect(html).toContain("교역 등급 합계 10");
    expect(html).toContain("철광석 2");
    expect(html).toContain("카카오 90");
    expect(html).toContain("전설의 어획물 400");
    expect(html).toContain("티어 1~5: 200, 400, 800, 1,400, 1,700");
    // 건의 #952 — 요리 품질별 증표 배율.
    expect(html).toContain("정성작 1.1배, 걸작 1.2배, 명장 1.35배");
    expect(html).toContain("적재 2,000점당 행상 증표");
    expect(html).toContain("600,000");
    expect(html).toContain("4,000");
    expect(html).toContain("배합 사료 10개");
    expect(html).toContain("단골 행상");
    expect(html).toContain("대상인");
    // 건의 #983 — 교역로 등급에 묶인 교환 품목.
    const cells = html.replace(/<\/td><td[^>]*>/g, " | ");
    expect(cells).toContain("완벽한 보석 | 400 | 3 | 강나루 장터 10등급");
    expect(cells).toContain("길드 명성 100 | 150 | 1 (산마루 광산촌 교역 7등급부터 3) | 산마루 광산촌 5등급");
    expect(cells).toContain("미스릴 조각 | 80 | 2 (남쪽 항구 교역 7등급부터 5) | 남쪽 항구 5등급");
    expect(cells).toContain("스태미나 회복약 | 50 | 4 | 남쪽 항구 10등급");
    expect(cells).toContain("배합 사료 10개 | 10 | 없음 | 처음부터");
    expect(html).toContain("길드에 속해 있어야");
    // 건의 #1014 — 등급별 증표 보너스와 늘어나는 한도.
    expect(cells).toContain("10 | 600,000 | 4,000 | +30%");
    expect(cells).toContain("(교역 등급 합계 15부터 10)");
  });

  it("보석 세공의 확률·조건과 마법부여 줄 고정을 안내한다", () => {
    const pastimes = renderToStaticMarkup(<PastimesContent />);
    expect(pastimes).toContain("보석 세공");
    expect(pastimes).toContain("원석 보석 60개로");
    for (const name of ["다듬은 보석", "정교한 보석", "완벽한 보석"]) {
      expect(pastimes).toContain(name);
    }
    expect(pastimes).toContain("70%");
    expect(pastimes).toContain("12%");
    expect(pastimes).toContain("1·2·3단계");
    expect(pastimes).toContain("5,000,000 G");

    const enhance = renderToStaticMarkup(<EnhanceContent />);
    expect(enhance).toContain("남길 줄을 고정");
    expect(enhance).toContain("3줄 장비는 2줄");
    expect(enhance).toContain("3단계는 완벽한 보석");
  });

  it("채집지 정비의 보상·비용·명장 정비·칭호를 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("채집지 정비");
    expect(html).toContain("느긋한 자동 작업 시간");
    expect(html).toContain("2시간 30분");
    expect(html).toContain("4시간 30분");
    expect(html).toContain("6시간");
    expect(html).toContain("단단한 돌 200");
    expect(html).toContain("원석 보석 600");
    // 철 광맥 1단계와 편백나무숲 6단계의 원자재 수량.
    expect(html).toContain("1,920");
    expect(html).toContain("17,600");
    expect(html).toContain("채광, 숲이면 벌목 주전공");
    expect(html).toContain("개척자");
    expect(html).toContain("산과 숲의 주인");
  });

  it("생활 축제의 주간 테마·반복 납품 체감·순위 보상·증표 유지를 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("생활 축제");
    for (const theme of ["수확제", "숲의 축제", "광맥제", "풍어제", "미식제"]) {
      expect(html).toContain(theme);
    }
    expect(html).toContain("수확량 +10% · 농사 경험치 +25%");
    expect(html).toContain("6번째부터 50%");
    expect(html).toContain("16번째부터 20%");
    expect(html).toContain("1위 100개");
    expect(html).toContain("11~30위 10개");
    expect(html).toContain("주가 바뀌어도 사라지지 않습니다");
    expect(html).not.toContain("v2");
  });

  it("도감 숙련의 6분야와 발견부터 전설까지의 장기 수집 단계를 안내한다", () => {
    const html = renderToStaticMarkup(<CompendiumContent />);

    expect(html).toContain("도감 숙련");
    for (const label of ["장비 연구", "어류 연구", "생태 연구", "미식 연구", "현장 연구", "직업 연구"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("발견 → 동 → 은 → 금 → 백금 → 다이아 → 전설");
    expect(html).toContain("SP·스탯·드랍률");
    expect(html).toContain("종합·분야별 영구 랭킹");
  });

  it("월간 연구의 2만점 구성과 잠정·확정 순위를 구분해 안내한다", () => {
    const html = renderToStaticMarkup(<CompendiumContent />);

    expect(html).toContain("월간 연구");
    expect(html).toContain("20,000점");
    expect(html).toContain("연구 목표 12,000");
    expect(html).toContain("다양성 5,000");
    expect(html).toContain("기록 3,000");
    expect(html).toContain("잠정 순위");
    expect(html).toContain("명예의 전당");
  });

  it("도감·월간 트로피의 6단계와 대표 3종 전시를 안내한다", () => {
    const quests = renderToStaticMarkup(<QuestsContent />);
    const plaza = renderToStaticMarkup(<PlazaContent />);

    expect(quests).toContain("도감 숙련");
    expect(quests).toContain("월간 연구");
    expect(quests).toContain("동·은·금·백금·다이아·전설");
    expect(quests).toContain("대표 트로피 3종");
    expect(quests).toContain("업적 점수에는 더하지 않습니다");
    expect(plaza).toContain("도감 숙련");
    expect(plaza).toContain("월간 연구");
    expect(plaza).toContain("명예의 전당");
  });

  it("폭풍 원정의 일괄 진행 계획·위험·중단과 재개 규칙을 안내한다", () => {
    const html = renderToStaticMarkup(<HuntingContent />);

    expect(html).toContain("직접 진행과 일괄 진행");
    expect(html).toContain("외곽·중층·수호자");
    expect(html).toContain("공격·생존·자원");
    expect(html).toContain("위험 이벤트는 자동으로 지나칩니다");
    expect(html).toContain("자동 귀환하지 않습니다");
    expect(html).toContain("일괄 진행 재개");
    expect(html).toContain("현재 요청이 끝난 뒤");
  });

  it("게시판 활동 점수·일일 인정 한도와 Lv.20 칭호를 안내한다", () => {
    const html = renderToStaticMarkup(<PlazaContent />);

    expect(html).toContain("게시글 3점");
    expect(html).toContain("댓글 1점");
    expect(html).toContain("받은 좋아요 4점");
    expect(html).toContain("게시글 2개·댓글 5개");
    expect(html).toContain("Lv.15");
    expect(html).toContain("광장 원로");
    expect(html).toContain("Lv.20");
    expect(html).toContain("광장의 전설");
  });

  it("거래 이용 제한 중 가능한 조회·취소·정산과 제한 행위를 안내한다", () => {
    const html = renderToStaticMarkup(<PlazaContent />);

    expect(html).toContain("거래 이용 제한");
    expect(html).toContain("거래 정보 조회");
    expect(html).toContain("신규 등록·입찰·선물");
    expect(html).toContain("취소·정산·환불");
  });

  it("장비 등록 상태와 공용 스킬 상세, 전투 기록 틱 표시를 안내한다", () => {
    const compendium = renderToStaticMarkup(<CompendiumContent />);
    const skills = renderToStaticMarkup(<SkillsContent />);
    const combat = renderToStaticMarkup(<CombatContent />);

    expect(compendium).toContain("등록·미등록");
    expect(skills).toContain("스킬 상세 보기");
    expect(skills).toContain("스킬 학습·장착");
    expect(skills).toContain("전직 로드맵");
    expect(skills).toContain("SP·MP·발동 확률·재사용 대기");
    expect(combat).toContain("현재 틱 / 전체 틱");
    expect(combat).toContain("같은 틱 안의 사건 순서");
    expect(combat).toContain("6,000틱");
    expect(combat).toContain("남은 HP 비율로 승부를 가립니다");
  });

  it("게임 개요에서 도감 숙련과 월간 연구를 장기 목표로 안내한다", () => {
    const html = renderToStaticMarkup(<OverviewContent />);

    expect(html).toContain("도감 숙련");
    expect(html).toContain("월간 연구");
    expect(html).toContain("스탯 합계 보상 없이");
  });

  it("정신의 마법 공격 보조와 초과 정신 추가 전환을 안내한다", () => {
    const stats = renderToStaticMarkup(<StatsContent />);
    const combat = renderToStaticMarkup(<CombatContent />);

    expect(stats).toContain("마법 공격 보조");
    expect(stats).toContain("지능을 초과한 정신");
    expect(combat).toContain("마법 공격력은 지능이 주축이고 정신이 보조");
  });

  it("무기 종류에 따른 물리·마법 공격력 분기를 안내한다", () => {
    const combat = renderToStaticMarkup(<CombatContent />);
    const equipment = renderToStaticMarkup(<EquipmentContent />);

    expect(combat).toContain("비지팡이 무기 위력");
    expect(combat).toContain("지팡이 위력");
    expect(equipment).toContain("비지팡이: 물리 공격력 / 지팡이: 마법 공격력");
    expect(equipment).not.toContain("물리 공격력 + 마법 공격력 (양쪽 모두)");
  });

  it("네 가지 화면 모드의 표시 방식과 저장 동작을 안내한다", () => {
    const html = renderToStaticMarkup(<ControlsContent />);

    expect(html).toContain("트로피 전시대");
    expect(html).toContain("기본 모드");
    expect(html).toContain("배경 숨김");
    expect(html).toContain("사냥터 그림");
    expect(html).toContain("은신 모드");
    expect(html).toContain("터미널 모드");
    expect(html).toContain("검은 배경");
    expect(html).toContain("장면 배경만 끄고");
    expect(html).toContain("그대로 유지");
    expect(html).toContain("스프레드시트");
    expect(html).toContain("현재 브라우저에 저장");
    expect(html).toContain("메뉴(☰) → 환경 설정");
  });

  it("알림·출석 혜택·계정 관리의 현재 위치를 안내한다", () => {
    const html = renderToStaticMarkup(<ControlsContent />);

    expect(html).toContain("일반 알림");
    expect(html).toContain("월간 모험 지원권");
    expect(html).toContain("월별 출석판");
    expect(html).not.toContain("지원권 보상이 표시된 날");
    expect(html).toContain("마법부여서");
    expect(html).toContain("1등급 89%, 2등급 10%, 3등급 1%");
    expect(html).not.toContain("꾸미기 상자가 포함된 보상");
    expect(html).not.toContain("14·21일차");
    expect(html).toContain("빨간");
    expect(html).toContain("프로필 이미지");
    expect(html).toContain("회원 탈퇴");
    expect(html).toContain("영구 삭제");
  });

  it("게임 홍보의 여섯 단계 튜토리얼 보상을 안내한다", () => {
    const html = renderToStaticMarkup(<ControlsContent />);

    expect(html).toContain("사냥터 깊이 24·36");
    expect(html).toContain("길드 가입 또는 창단");
    expect(html).toContain("최고 생활 레벨 5·10");
    expect(html).toContain("단계마다 양쪽에 스태미나 회복약 2개");
    expect(html).toContain("각자 최대 12개");
    expect(html).toContain("가입 후에도");
    expect(html).toContain("한 번만");
    expect(html).toContain("이미 완료한 단계");
    expect(html).not.toContain("지정된 사냥터의 최심부");
  });

  it("사냥 항목이 개인 보스 위험도의 강화와 보상을 적는다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);

    expect(hunting).toContain("개인 보스 위험도");
    expect(hunting).toContain("보스 체력이 50%");
    expect(hunting).toContain("8%씩");
    expect(hunting).toContain("위험도 10");
    expect(hunting).toContain("11개");
    expect(hunting).toContain("1.5%");
    expect(hunting).toContain("위험을 좇는 자");
  });

  it("사냥 항목이 개인 보스의 협동 주화를 적는다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);

    expect(hunting).toContain("협동 주화 15개");
    expect(hunting).toContain("위험도로는 늘지 않습니다");
  });

  it("협동 보스 항목이 개인 보스 주화와 미개척지 재료 교환을 적는다", () => {
    const text = renderToStaticMarkup(<CoopContent />).replace(/<[^>]+>/g, "");

    expect(text).toContain("미개척지 개인 보스 여섯 종도 처치할 때마다 협동 주화 15개를 줍니다");
    expect(text).toContain("기본 재료는 100개, 희귀 재료는 1개를 보스 소환서 1장으로");
    expect(text).toContain("재료마다 주 10장");
    expect(text).toContain("성해 갑각");
    expect(text).toContain("성해의 핵");
  });

  it("사냥 항목이 미답의 왕의 위험도 한도를 적는다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);

    expect(hunting).toContain("미답의 왕은 위험도 30까지 고를 수 있습니다");
  });

  it("사냥 항목이 미답의 왕 위험도 사다리 보상과 열매 확률을 적는다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);

    expect(hunting).toContain("룬 조각 30개");
    expect(hunting).toContain("5단계마다는 220개");
    expect(hunting).toContain("위험도 10, 20, 30을 처음 넘으면 칭호");
    expect(hunting).toContain("위험도 30에서 12%");
  });

  it("스킬 항목이 SP 열매 VII 사용 한도를 5회로 적는다", () => {
    const skills = renderToStaticMarkup(<SkillsContent />);

    expect(skills).toContain("VI와 VII는 5회");
  });

  it("사냥 항목이 던전 심층 단계와 심층 교환소를 적는다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);

    expect(hunting).toContain("심층 단계");
    expect(hunting).toContain("단계마다 8");
    expect(hunting).toContain("10 + 2 × 단계");
    expect(hunting).toContain("심층 교환소");
    expect(hunting).toContain("완벽한 보석");
    expect(hunting).toContain("5,000,000 G");
    expect(hunting).toContain("폭풍 심층 항해자");
    // 재련 기능이 꺼져 있어 교환소 표에는 재련석이 없다.
    expect(hunting).not.toMatch(/재련석 \d+개<\/td>/);
  });

  it("사냥 항목이 미개척지 탐사 등급의 조건과 보상을 적는다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);

    expect(hunting).toContain("탐사 등급");
    expect(hunting).toContain("15,000");
    expect(hunting).toContain("5 · 15 · 30 · 50 · 75");
    expect(hunting).toContain("10등급 · 40등급");
    expect(hunting).toContain("3,500개");
    expect(hunting).toContain("5,000개");
    expect(hunting).toContain("미개척지 길잡이");
  });

  it("사냥 패배 위험 골드와 지역 세금 폐지를 모순 없이 안내한다", () => {
    const combat = renderToStaticMarkup(<CombatContent />);
    const hunting = renderToStaticMarkup(<HuntingContent />);
    const economy = renderToStaticMarkup(<EconomyContent />);

    expect(combat).toContain("위험 골드");
    expect(combat).toContain("50%");
    expect(combat).toContain("시간초과는 골드 페널티에서");
    expect(hunting).toContain("은행 예치금");
    expect(hunting).toContain("골드 페널티 계산에서 무승부");
    expect(economy).toContain("지역 세금은 붙지 않습니다");
    expect(economy).toContain("사냥터에서 스태미나가 바닥나면 그 자리에 뜨는 버튼");
    expect(combat).not.toContain("패배해도 페널티는 없습니다");
    expect(hunting).not.toContain("추가 손실은 없습니다");
  });

  it("최소 피해 하한과 반사의 실제 적용 순서를 안내한다", () => {
    const html = renderToStaticMarkup(<CombatContent />);

    expect(html).toContain("유효 공격력의 15%");
    expect(html).toContain("85% × 방어력 ÷ (방어력 + 500)");
    expect(html).toContain("공격력 − 방어력");
    expect(html).toContain("최종 HP 피해는");
    expect(html).toContain("최소 데미지");
    expect(html).toContain("물리 스킬은");
    expect(html).toContain("힘·활력");
    expect(html).toContain("마법 스킬은");
    expect(html).toContain("지능·정신");
    expect(html).toContain("전투 시작 방어력");
    expect(html).toContain("가드 등으로 최종 HP 피해가 0이어도 반사가 발생");
    expect(html).toContain("보호막이 공격을 전부 흡수하면 반사와 피격 반격은 발동하지 않습니다");
    expect(html).toContain("반사 피해 +N%");
    expect(html).toContain("새 반사를 만드는 효과가 아닙니다");
    expect(html).not.toContain("어느 쪽이든 방어가 아무리");
  });

  it("독립 주방과 거래 가능한 개인 요리를 안내한다", () => {
    const town = renderToStaticMarkup(<TownContent />);
    const pastimes = renderToStaticMarkup(<PastimesContent />);

    expect(town).toContain("농장과 별도의 생활 메뉴");
    expect(town).toContain("공개 발견 탭");
    expect(town).toContain("이미지·이름·최초 발견자만");
    expect(town).toContain("재료 조합은 직접 발견하기 전까지 공개되지 않습니다");
    expect(pastimes).toContain("총 <strong");
    expect(pastimes).toContain("정확히 <strong");
    expect(pastimes).toContain("성능 +10%");
    expect(pastimes).toContain("주 전문 분야를 고를 수 있습니다. 분야는 바꿀 수");
    expect(pastimes).not.toContain("영구 선택");
  });

  it("농장 후반 교환소의 해금과 반복 상품을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("농장주의 교환소");
    expect(html).toContain("10개 부지");
    expect(html).toContain("밭 8칸과 목장 부지 1~5");
    expect(html).toContain("재건축 비용은 닭장 500개");
    expect(html).toContain("배합 사료 5개");
    expect(html).toContain("유기질 거름 3개");
  });

  it("벌목에서 전직 단계보다 높은 농장 씨앗도 발견할 수 있다고 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("수동 벌목에 성공하면");
    expect(html).toContain("자동 벌목도 정산할 때");
    expect(html).toContain("완료한 작업 수와 재료 효율에 따라");
    expect(html).toContain("현재 농부 계열 전직 단계와 무관하게");
    expect(html).toContain("상위 작물 씨앗도 먼저 발견");
    expect(html).toContain("농부 계열 패시브를 배운 뒤 심을 수 있습니다");
    expect(html).toContain("고등급 작물일수록 발견 확률이 낮습니다");
  });

  it("생활에서 생활 의뢰·조합 작업장으로 바로 이동할 수 있다고 안내한다", () => {
    const html = renderToStaticMarkup(<TownContent />);

    expect(html).toContain("생활 의뢰·조합 작업장");
    expect(html).toContain("생활 탭의 독립된 시설 카드에서 바로 이동");
  });

  it("최신 낚시 코인과 소비품 구매 한도를 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("기본 챔질 코인");
    expect(html).toContain("8코인");
    expect(html).toContain("15코인");
    expect(html).toContain("농장 씨앗 주머니");
    expect(html).toContain("같은 날 살 때마다 가격이 오릅니다");
  });

  it("위험 해역의 하루 어획 한도와 초기화 시각을 안내한다", () => {
    const text = renderToStaticMarkup(<PastimesContent />).replace(/<[^>]+>/g, "");

    expect(text).toContain("하루에 150마리까지 낚을");
    expect(text).toContain("매일 자정에 초기화");
    expect(text).toContain("진행 중인 항해의 귀환만 할 수 있습니다");
    expect(text).toContain("거대어 제압은 이 한도에 들어가지 않습니다");
  });

  it("통발의 수치와 손낚시로만 얻는 것을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("통발");
    expect(html).toContain("8시간");
    expect(html).toContain("90마리");
    expect(html).toContain("마리당 2코인");
    expect(html).toContain("손낚시의 70%");
    expect(html).toContain("15%");
    expect(html).toContain("하루 한도는 손낚시와 같이 씁니다");
    expect(html).toContain("통발이 놓여 있는 동안에는 손낚시와 위험 해역 낚시를 할 수 없습니다");
    expect(html).not.toContain("통발과 관계없이");
    expect(html).toContain("이미 나간 항해의 귀환");
    expect(html).toContain("주간 최대어 기록");
  });

  it("일반 낚시와 위험 해역 실시간 조작을 구분해 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("일반 낚시는 기존 방식");
    expect(html).toContain("찌 던지기 → 입질 기다리기 → 챔질");
    expect(html).toContain("위험 해역 낚시");
    expect(html).toContain("Lv.15");
    expect(html).toContain("누르고 감아올리기");
    expect(html).toContain("놓아서 줄 풀기");
    expect(html).toContain("2초 동안");
    expect(html).toContain("50ms");
    expect(html).toContain("파쇄 암초");
    expect(html).toContain("폭풍 해구");
    expect(html).toContain("심연 균열");
    expect(html).toContain("표층·중층·심층");
    expect(html).toContain("어체력과 거리");
    expect(html).toContain("안전 귀환");
    expect(html).toContain("위험도 3");
    expect(html).toContain("12%");
    expect(html).toContain("위험도 5");
    expect(html).toContain("32%");
    expect(html).toContain("전용 낚싯대·릴·낚싯줄");
    expect(html).toContain("포획 확보");
    expect(html).toContain("최소 연출 시간까지 자동으로 인양");
    const retainedDurationPct =
      DANGEROUS_REALTIME_RETAINED_DURATION_PERMILLE / 10;
    expect(retainedDurationPct).toBe(65);
    expect(html).toContain(`최소 ${retainedDurationPct}%`);
    expect(html).not.toContain("어체력과 거리를 모두 0으로 만들면 포획합니다");
  });

  it("위험 해역의 레벨·장비·미끼 성장 효과를 정확히 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("낚시 레벨은 최대 100");
    expect(html).toContain("감기 효율 최대 12%");
    expect(html).toContain("장력 제어 최대 8%");
    expect(html).toContain("최대 +3");
    expect(html).toContain("일반 등급 위험 해역 어획물 6개 + 희귀 등급 위험 해역 어획물 4개 + 낚시 코인 1,000");
    expect(html).toContain("희귀 등급 위험 해역 어획물 8개 + 영웅 등급 위험 해역 어획물 5개 + 낚시 코인 3,000");
    expect(html).toContain("영웅 등급 위험 해역 어획물 8개 + 전설 등급 위험 해역 어획물 3개 + 낚시 코인 8,000");
    expect(html).toContain("낚싯대 · 레벨당 어체력 피해 +6%");
    expect(html).toContain("릴 · 레벨당 거리 회수량 +5%");
    expect(html).toContain("낚싯줄 · 레벨당 안전 구간 폭 +3%p, 화물 보호 +2%p");
    expect(html).toContain("선호 수심 100%");
    expect(html).toContain("한 단계 차이 22%");
    expect(html).toContain("두 단계 차이 5%");
    expect(html).toContain("일반·희귀 어종 출현 가중치 +25%");
    expect(html).toContain("희귀·영웅 어종 출현 가중치 +40%");
    expect(html).toContain("영웅·전설 어종 출현 가중치 +65%");
    expect(html).toContain("전설 어종(거대어 제외) 출현 가중치 +100%");
    expect(html).toContain("급선회 중 거리 회복·장력 충격 20% 감소");
    expect(html).toContain("돌진·몸부림 중 어체력 피해 20% 증가");
    expect(html).toContain("다음 행동 1개 예고·잠수 속도 15% 감소");
    expect(html).toContain("시작 어체력 10%·모든 행동 장력 충격 12% 감소");
  });

  it("현재 문서와 미끼 UI는 current engine이 실제 적용하는 카탈로그 퍼센트와 일치한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);
    const level100 = dangerousRealtimeEffectiveModifierProjection(
      dangerousRealtimeModifiers({ fishingLevel: 100, baitId: "basic_bait" }),
      DANGEROUS_REALTIME_BALANCE_REVISION,
    );
    const rodPlusOne = dangerousRealtimeEffectiveModifierProjection(
      dangerousRealtimeModifiers({
        fishingLevel: 50,
        baitId: "basic_bait",
        rodEnhancementLevel: 1,
      }),
      DANGEROUS_REALTIME_BALANCE_REVISION,
    );
    const reelPlusOne = dangerousRealtimeEffectiveModifierProjection(
      dangerousRealtimeModifiers({
        fishingLevel: 50,
        baitId: "basic_bait",
        reelEnhancementLevel: 1,
      }),
      DANGEROUS_REALTIME_BALANCE_REVISION,
    );
    const linePlusOne = dangerousRealtimeEffectiveModifierProjection(
      dangerousRealtimeModifiers({
        fishingLevel: 50,
        baitId: "basic_bait",
        lineEnhancementLevel: 1,
      }),
      DANGEROUS_REALTIME_BALANCE_REVISION,
    );

    expect(DANGEROUS_REALTIME_BALANCE_REVISION).toBe(5);
    expect(html).toContain(`감기 효율 최대 ${level100.reelEfficiencyPct}%`);
    expect(html).toContain(`장력 제어 최대 ${level100.tensionControlPct}%`);
    expect(html).toContain(
      `낚싯대 · 레벨당 어체력 피해 +${rodPlusOne.staminaDamagePct}%`,
    );
    expect(html).toContain(
      `릴 · 레벨당 거리 회수량 +${reelPlusOne.distanceRecoveryPct}%`,
    );
    expect(html).toContain(
      `낚싯줄 · 레벨당 안전 구간 폭 +${linePlusOne.safeZoneBonusPct}%p, 화물 보호 +${linePlusOne.cargoProtectionPct}%p`,
    );

    for (const baitId of [
      "reef_bait",
      "blood_bait",
      "luminous_bait",
      "abyss_bait",
    ] as const) {
      const bait = DANGEROUS_BAITS[baitId];
      const effective = dangerousRealtimeEffectiveModifierProjection(
        dangerousRealtimeModifiers({ fishingLevel: 50, baitId }),
        DANGEROUS_REALTIME_BALANCE_REVISION,
      );
      expect(effective.baitEffect).toMatchObject({
        turnDistanceRecoveryReductionPct:
          bait.realtimeEffect.turnDistanceRecoveryReductionPct,
        turnTensionImpactReductionPct:
          bait.realtimeEffect.turnTensionImpactReductionPct,
        chargeAndThrashStaminaDamagePct:
          bait.realtimeEffect.chargeAndThrashStaminaDamagePct,
        telegraphCount: bait.realtimeEffect.telegraphCount,
        diveSpeedReductionPct: bait.realtimeEffect.diveSpeedReductionPct,
        startingStaminaReductionPct:
          bait.realtimeEffect.startingStaminaReductionPct,
        tensionImpulseReductionPct:
          bait.realtimeEffect.tensionImpulseReductionPct,
      });
      const uiCopy = dangerousBaitRealtimeEffectCopy(bait);
      for (const pct of [
        effective.baitEffect.turnDistanceRecoveryReductionPct,
        effective.baitEffect.chargeAndThrashStaminaDamagePct,
        effective.baitEffect.diveSpeedReductionPct,
        effective.baitEffect.startingStaminaReductionPct,
        effective.baitEffect.tensionImpulseReductionPct,
      ].filter((value) => value > 0)) {
        expect(uiCopy).toContain(`${pct}%`);
        expect(html).toContain(`${pct}%`);
      }
    }
  });

  it("귀환 보상·판매·영구 보존과 기존 조우 호환을 안내한다", () => {
    const html = renderToStaticMarkup(<PastimesContent />);

    expect(html).toContain("남은 화물 가치 × 위험도 × 1%");
    expect(html).not.toContain("남은 화물 가치 × 위험도 × 2%");
    expect(html).toContain("사고 후 남은 화물 가치");
    expect(html).toContain("화물 가치의 10배");
    expect(html).toContain("은행 예치금");
    expect(html).toContain("거래소에서도 계속 거래");
    expect(html).toContain("거대어 증표 교환 경로는 그대로");
    expect(html).toContain("10%마다 증표 1개·낚시 코인 20");
    expect(html).toContain("태양석은 두 증표를 합쳐 주마다 5개까지");
    expect(html).toContain("일간·주간·월간 단위로 초기화되지 않습니다");
    expect(html).toContain("기존 세 가지 조작으로 완료");
    expect(html).toContain("제한 시간이 지나면 정상적으로 만료");
    expect(html).toContain("위험 해역 교환");
    expect(html).toContain("일반 등급 위험 해역 어획물 4개");
    expect(html).toContain("레비아탄 낚싯대");
    expect(html).toContain("심해의 지배자");
    expect(html).toContain("서로 다른 어종을 섞어");
    expect(html).not.toContain("거래소에서 거래할 수 있지만 NPC에게 판매할 수는 없습니다");
  });

  it("어종 표본의 등록 권리 이전과 어획 기록 보존을 안내한다", () => {
    const pastimes = renderToStaticMarkup(<PastimesContent />);
    const plaza = renderToStaticMarkup(<PlazaContent />);

    expect(pastimes).toContain("어종 표본");
    expect(pastimes).toContain("등록 권리");
    expect(pastimes).toContain("어획 기록은 유지");
    expect(pastimes).toContain("장착 스킬");
    expect(plaza).toContain("어종 표본");
    expect(plaza).toContain("다시 추출해 판매");
  });

  it("생활 튜토리얼과 SP 수집 보너스를 안내한다", () => {
    const quests = renderToStaticMarkup(<QuestsContent />);
    const skills = renderToStaticMarkup(<SkillsContent />);

    expect(quests).toContain("농장·벌목·채광·");
    expect(quests).toContain("낚시·요리");
    expect(quests).toContain("대표 배지 전시대");
    expect(quests).toContain("모두 받기");
    expect(quests).toContain("수령 후 공개되는");
    expect(skills).toContain("장비 도감·어보 수집 단계");
  });

  it("스킬 패턴의 독립 확률 폴백·중복 공유와 전투 프리셋 범위를 안내한다", () => {
    const html = renderToStaticMarkup(<SkillsContent />);

    expect(html).toContain("AND (모두 만족)");
    expect(html).toContain("내 HP 50% 이상");
    expect(html).toContain("혈전 준비 없음");
    expect(html).toContain("혈전 준비 있음");
    expect(html).toContain("발동 확률");
    expect(html).toContain("1순위가 확률 판정에 실패하면 2순위");
    expect(html).toContain("서로 다른 스킬은 각각 독립적으로 발동 확률을 판정");
    expect(html).toContain("독립된 재도전 횟수가 늘어나지 않습니다");
    expect(html).toContain("기본 10개 슬롯");
    expect(html).toContain("월간 모험 지원권 적용 중에는 슬롯이 10개 더");
    expect(html).toContain("장착 스킬·전투 패턴·장비");
    expect(html).toContain("교대 사용");
    expect(html).toContain("A → B → A → B");
    expect(html).toContain("실제로 발동한 뒤에만 다음 순서");
    expect(html).toContain("현재 A/B 차례를 유지");
  });

  it("마나 실드의 성장식·피해 순서·예외와 복합 스킬 규칙을 안내한다", () => {
    const combat = renderToStaticMarkup(<CombatContent />);
    const skills = renderToStaticMarkup(<SkillsContent />);

    expect(combat).toContain("최대 MP의 60% + (지능 − 15) × 2");
    expect(combat).toContain("45% × (지능 − 15) ÷ ((지능 − 15) + 250)");
    expect(combat).toContain("30% × 최대 내구도 ÷ (최대 내구도 + 1,500)");
    expect(combat).toContain("방어·마법 방어·회피보다 먼저");
    expect(combat).toContain("지속 피해·반사·반격·일반 상태 피해");
    expect(combat).toContain("고정·처형·보호막 무시·자해·HP 비용");
    expect(combat).toContain("현재 MP는 소모하지");
    expect(combat).toContain("전투 시작 시점");

    expect(skills).toContain("복합 스킬 효과 읽는 법");
    expect(skills).toContain("중첩과 상한");
    expect(skills).toContain("반사와 반격");
    expect(skills).toContain("전투당 1회 생존");
    expect(skills).toContain("HP 비용과 보호막 우회");
    expect(skills).toContain("PvE·PvP 차이");
    const shadowCore = V2_SKILLS.v2c_shadowblade_swordshadow.tier7Mechanic;
    if (shadowCore?.kind !== "shadowCore") throw new Error("검영 기믹 데이터가 없습니다.");
    expect(skills).toContain(`계승 공격은 ${shadowCore.inheritedRecordPct}%`);
    expect(skills).toContain("검의가 정확히 3개");
    expect(skills).toContain("다음 행동 기회에 자동 해방");
  });

  it("미개척지 개인 보스 고유 장비 18종의 효과를 장비 데이터 그대로 안내한다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);
    expect(hunting).toContain("미개척지 개인 보스 고유 장비");
    expect(hunting).toContain("장비 하나만 착용해도 효과가 발동");
    expect(hunting).toContain("영겁의 생명핵");
    expect(hunting).toContain("쓰러질 피해를 받으면 쓰러지지 않고 최대 HP 35%");
    expect(hunting).toContain("직접 공격 적중 시 대상 혹한 +3");
    const section = hunting.slice(hunting.indexOf("미개척지 개인 보스 고유 장비"));
    for (const name of ["추적날 단검", "부패하지 않는 심장", "불괴의 성채갑", "무한초점 수정안", "맥동 광전완갑"]) {
      expect(section).toContain(name);
    }
  });

  it("태초의 성소 일괄 진행 규칙을 안내한다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);
    expect(hunting).toContain("일괄 진행은 진행 중인 탐험과 남은 입장을 끝까지 자동으로 진행합니다");
    expect(hunting).toContain("중간에 귀환하지 않습니다");
    expect(hunting).toContain("1회만 자동 진행을 고르면 탐험 한 번만 진행하고 남은 입장은 그대로 두어");
  });

  it("천공 균열·별의 무덤 장비 풀과 폭풍 원정 연습 모드를 안내한다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);
    const equipment = renderToStaticMarkup(<EquipmentContent />);
    const compendium = renderToStaticMarkup(<CompendiumContent />);

    expect(hunting).toContain("연습 모드");
    expect(hunting).toContain("일일 입장 횟수를 소모하지 않고");
    expect(hunting).toContain("연결된 다음 노드");
    expect(hunting).toContain("미리보기 후 이동을 확정");
    expect(hunting).toContain("공용 보급과 폭풍 제단");
    expect(hunting).toContain("지나온 노드로 돌아갈 수 없습니다");
    expect(hunting).toContain("천공 균열의 입구·심부·최심부");
    expect(hunting).toContain("같은 6티어 전역 후보 풀");
    expect(hunting).toContain("시그니처 유니크 12종도 전 구간");
    expect(hunting).toContain("별의 무덤의 입구·심부·최심부");
    expect(hunting).toContain("총 0.0035%");
    expect(hunting).toContain("경험치와 골드");
    expect(hunting).toContain("천공 균열 최심부와 동일");
    const equipmentGuide = hunting.split("미개척지 특화 사냥")[0];
    expect(equipmentGuide).not.toContain("73~78단계");
    expect(equipmentGuide).not.toContain("79~84단계");
    expect(hunting).toContain("특화 몬스터군 노드를 활성화하고 미개척지에서 사냥");
    expect(hunting).toContain("미개척지 입장");
    expect(hunting).toContain("100레벨만으로는 열리지 않습니다");
    expect(hunting).toContain("가운데의 탐사 시작 노드");
    expect(hunting).toContain("탐사 포인트 1이 자동으로 지급");
    expect(equipment).toContain("난이도와 관계없이 같은 6티어");
    expect(equipment).toContain("천공 균열의 입구·심부·최심부");
    expect(compendium).toContain("난이도에 따라 후보가 바뀌지 않고");
    expect(compendium).toContain("천공 균열 최심부 전용 무기");
    expect(compendium).toContain("시그니처 유니크 12종은 천공 균열 전");
    expect(compendium).toContain("별의 무덤");
    expect(compendium).toContain("0.0035%");
  });

  it("폭풍 원정 장비와 전용 유니크의 획득 위치·기본 확률을 안내한다", () => {
    const hunting = renderToStaticMarkup(<HuntingContent />);

    expect(hunting).toContain("원정 장비와 획득 위치");
    expect(hunting).toContain("잔해 항로의 모든 전투");
    expect(hunting).toContain("요새핵 반지");
    expect(hunting).toContain("칼바람 항로의 모든 전투");
    expect(hunting).toContain("질풍눈 반지");
    expect(hunting).toContain("뇌운 항로의 모든 전투");
    expect(hunting).toContain("낙뢰점 반지");
    expect(hunting).toContain("부유성채의 동력갑");
    expect(hunting).toContain("해당 항로 수호자 3.00% · 폭풍의 심장 7.00%");
    expect(hunting).toContain("삼상 접속장갑");
    expect(hunting).toContain("폭풍의 심장 4.00%");
    expect(hunting).toContain("맥동하는 폭풍심장");
    expect(hunting).toContain("폭풍의 심장 1.00%");
  });

  it("숙련의 탑 150층 도전과 50층 보상 상한을 함께 안내한다", () => {
    const html = renderToStaticMarkup(<JobsContent />);

    expect(html).toContain("하루 첫 실제 전투에만 스태미나");
    expect(html).toContain(">200<");
    expect(html).toContain(">30초<");
    expect(html).toContain("50층까지만");
    expect(html).toContain("51~150층은 도전 구간");
    expect(html).toContain("150층 수호자에게 연습 재도전");
    expect(html).toContain("추가 스태미나도 들지");
  });

  it("현재 우편함의 통합 받은 우편과 전체 수령 동작을 안내한다", () => {
    const html = renderToStaticMarkup(<PlazaContent />);

    expect(html).toContain("미확인·미수령·수령 완료 우편이 한 목록");
    expect(html).toContain("전체 수령");
    expect(html).not.toContain("지난 우편");
  });

  it("전직 로드맵에서 생산직과 생존자 전투 직업을 구분한다", () => {
    const html = renderToStaticMarkup(<JobsContent />);

    expect(html).toContain("manual-job-production");
    expect(html).toContain("생산직 · 전투 Lv 제한 없음");
    expect(html).toContain("초록색으로 강조된 생산직");
    expect(html).toContain("헬스 트레이너처럼");
  });

  it("길드 훈련과 원정의 전체 성장 단계를 안내한다", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).toContain("전술 모의전");
    expect(html).toContain("별빛 성채 대원정");
    expect(html).toContain("총 <strong");
    expect(html).toContain("별표로 즐겨찾기에 저장");
    expect(html).toContain("즐겨찾기 필터");
    expect(html).toContain("세트 이름을 넣으면 티어와 관계없이 찾을 수 있습니다");
  });

  it("주간 전투보급 운용의 명성 결제 단계를 안내한다", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).toContain("최대 5단계까지");
    expect(html).toContain("명성 25,000");
    expect(html).toContain("70,000,000 G + 명성 75,000");
    expect(html).toContain("추가 숙달 확률 +25%p");
    expect(html).not.toContain("[object Object]");
  });

  it("길드 토벌전 연습의 무소모·비기록 규칙을 안내한다", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).toContain("연습 전투");
    expect(html).toContain("토벌전이 끝난 뒤에도");
    expect(html).toContain("공격 횟수");
    expect(html).toContain("기여도");
    expect(html).toContain("보상");
    expect(html).toContain("기록되지 않습니다");
  });

  it("강화 매뉴얼이 단련 촉매 사용 규칙을 안내한다", () => {
    const html = renderToStaticMarkup(<EnhanceContent />);

    expect(html).toContain("단련 촉매");
    expect(html).toContain("하락 확률을 최대 10%p");
    expect(html).toContain("하락이 없는 구간에서는 쓸 수 없습니다");
  });

  it("탐사 본부 원정 표가 동시 파견 규칙과 길드원 전원 보상을 안내한다", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).not.toContain("원정대는 한 번에 하나만 파견할 수 있으며");
    expect(html).toContain("Lv.8부터는 서로 다른 원정 두 곳");
    expect(html).toContain("길드원 전원 스태미나 회복약 1개");
    expect(html).toContain("길드원 전원 보스 소환서 1장");
  });

  it("길드 토벌전 보스 선택과 보스별 순위·보상을 안내한다", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).toContain("길드장 또는 관리자가 매주 토벌 보스를 선택");
    expect(html).toContain("고르기 전에는 공격할 수 없고");
    expect(html).toContain("같은 보스를 고른 길드끼리");
    expect(html).toContain("재앙의 스콜피온 킹은 보상이 2배");
    expect(html).toContain("순위와 관계없이 50만 골드·숙련 증서 50개");
  });

  it("대장장이 영구 전문화와 전문 제작의 핵심 단계를 안내한다", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).toContain("Lv.13 영구 전문 분야");
    expect(html).toContain("촉매");
    expect(html).toContain("Lv.30 최종 검수");
    expect(html).toContain("같은 총 옵션량");
    expect(html).toContain("변경하거나 초기화할 수 없습니다");
  });

  it("협회 식당의 개인 기여 식권과 무제한 주간 납품을 안내한다", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).toContain("협회 식당은 개인이 식재료");
    expect(html).toContain(">20점</strong>");
    expect(html).toContain("을 기여할 때마다 식권 1장");
    expect(html).toContain("주간 개인 납품 한도는 없습니다");
  });

  it("식당과 요리의 사냥 경험치 효과가 함께 적용된다고 안내한다 (건의 #906)", () => {
    const html = renderToStaticMarkup(<GuildContent />);

    expect(html).toContain("먹는 순서에 상관없이 함께 적용");
    expect(html).toContain("요리와 식당 효과분이 한 줄씩 따로 표시");
  });

  it("제작소 장비는 발동형 효과가 있어도 유니크가 아니라고 안내한다", () => {
    const html = renderToStaticMarkup(<EquipmentContent />);

    expect(html).toContain("사냥과 보스 보상으로만");
    expect(html).toContain("발동형 효과가 있다고 모두 유니크는 아닙니다");
    expect(html).toContain("길드 제작소에서 만든 장비");
    expect(html).toContain("제작소 장비는 청록에서 남색으로 이어지는 색");
    expect(html).not.toContain("일반 장비엔 없는");
  });

  it("폭풍 개량의 대상·비용·되돌릴 수 없는 제한을 안내한다", () => {
    const html = renderToStaticMarkup(<EnhanceContent />);

    expect(html).toContain("비세트 특화 유니크");
    expect(html).toContain("세트 효과가 전혀 없는 장비");
    expect(html).toContain("발동형 효과가 있어도 유니크가");
    expect(html).toContain("10,000,000 G");
    expect(html).toContain("폭풍 심장 조각");
    expect(html).toContain("재련은 할 수 없습니다");
    expect(html).toContain("되돌릴 수 없습니다");
    expect(html).toContain("폭풍 기원의 파편은 개량 재료로 사용하지 않습니다");
  });

  it("공개 화면에서 접속자 정보를 제공하지 않는다고 안내한다", () => {
    const html = renderToStaticMarkup(<PlazaContent />);

    expect(html).toContain("일반 이용자에게 공개되지 않습니다");
  });

  it("거래소의 6시간 묶음 전체 경매와 연장·정산 흐름을 안내한다", () => {
    const html = renderToStaticMarkup(<PlazaContent />);

    expect(html).toContain("6시간 공개 경매");
    expect(html).toContain("즉시구매와 구매 주문은 이용하지 않습니다");
    expect(html).toContain("묶음 전체");
    expect(html).toContain("나누어 여러 매물을 등록");
    expect(html).toContain("별표 즐겨찾기");
    expect(html).toContain("장비 도감</strong>에서 별표를 달아 두면");
    expect(html).toContain("최근 30일 체결가 추이");
    expect(html).toContain("목표 개당 가격 이하");
    expect(html).toContain("시작 입찰가 이상");
    expect(html).toContain("10분 미만");
    expect(html).toContain("10분");
    expect(html).toContain("연장 횟수에는 제한이 없습니다");
    expect(html).toContain("최고 입찰자에게 전체 매물이 낙찰");
    expect(html).toContain("판매자가 취소할 수 없습니다");
    expect(html).toContain("이미 최고 입찰자인 사람이 금액을 올리면 차액만 더 보관됩니다");
    expect(html).toContain("올린 매물에는 입찰할 수 없습니다");
  });

  it("현재 홈·메인 탭 구조와 홈 위젯·콘텐츠 알림 설정을 안내한다", () => {
    const html = renderToStaticMarkup(<ControlsContent />);

    expect(html).toContain("홈 아이콘과 메인 탭 5개");
    for (const label of ["전투", "마을", "생활", "캐릭터", "길드"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("홈 화면 구성");
    expect(html).toContain("오늘의 모험 체크");
    expect(html).toContain("콘텐츠 알림 표시");
  });

  it("마을의 모험가 협회·통합 교환소와 생활 메뉴 분리를 안내한다", () => {
    const html = renderToStaticMarkup(<TownContent />);

    expect(html).toContain("모험가 협회");
    expect(html).toContain("길드에 가입하지 않은 모험가");
    expect(html).toContain("통합 교환소");
    expect(html).toContain("수량을 입력");
    expect(html).toContain("마을과 생활");
  });

  it("생활 현장의 일일 환경·현장 기록·흔적 조사 규칙을 안내한다", () => {
    const pastimes = renderToStaticMarkup(<PastimesContent />);
    const compendium = renderToStaticMarkup(<CompendiumContent />);

    expect(pastimes).toContain("오늘의 현장");
    expect(pastimes).toContain("매일 00:00 KST");
    expect(pastimes).toContain("현장 기록");
    expect(pastimes).toContain("같은 지역에서 3회 성공");
    expect(pastimes).toContain("확정 발견");
    expect(compendium).toContain("현장 기록");
  });

  it("현재 레벨 성장량·누적 EXP·신참 기준을 안내한다", () => {
    const html = renderToStaticMarkup(<LevelingContent />);

    expect(html).toContain("각각 독립적으로 성장");
    expect(html).toContain("관련 숙련도");
    expect(html).not.toContain("최대 HP가 10");
    expect(html).not.toContain("최대 MP가 3");
    expect(html).toContain("2,275,428 EXP");
    expect(html).toContain("30,000회 이하");
  });

  it("폐지된 무기 속성 안내를 제거하고 한기·빙결·스킬 봉인을 설명한다", () => {
    const equipment = renderToStaticMarkup(<EquipmentContent />);
    const combat = renderToStaticMarkup(<CombatContent />);
    const formulas = renderToStaticMarkup(<CombatFormulasContent />);

    expect(equipment).toContain("무기 속성과 속성 상성은 현재 사용하지 않습니다");
    expect(equipment).not.toContain("기본 공격의 속성을 정합니다");
    expect(combat).toContain("한기·빙결");
    expect(combat).toContain("스킬 봉인");
    expect(formulas).toContain("한기 5중첩");
    expect(formulas).toContain("지능 × 0.7 + 최대 MP × 0.04 + 180");
  });

  it("지원권 거래소 혜택과 스태미나 포션 비축 상한을 안내한다", () => {
    const controls = renderToStaticMarkup(<ControlsContent />);
    const economy = renderToStaticMarkup(<EconomyContent />);

    expect(controls).toContain("거래소 등록 +10개");
    expect(controls).toContain("판매세 5%");
    expect(economy).toContain("10,000");
    expect(economy).toContain("시간 회복은 최대치까지만");
  });
  it("투기장 선공 확률 계산식과 35~65% 제한을 안내한다", () => {
    const text = renderToStaticMarkup(<ArenaContent />).replace(/<[^>]*>/g, "");

    expect(text).toContain("선공 규칙");
    expect(text).toContain(
      "내 선공 확률 = (100 + 내 행동 속도 점수) ÷ (200 + 내 행동 속도 점수 + 상대 행동 속도 점수)",
    );
    expect(text).toContain("최소 35%, 최대 65%");
    expect(text).toContain("속도 200은 160점");
    expect(text).toContain("56.6%");
    expect(text).toContain("첫 행동 순서만 정합니다");
  });

  it("대련장 스킬 설정 탭에서 스킬 장착과 스킬 패턴을 바로 고칠 수 있다고 안내한다", () => {
    const text = renderToStaticMarkup(<ArenaContent />).replace(/<[^>]*>/g, "");

    expect(text).toContain(
      "대련장의 스킬 설정 탭에서 스킬 장착과 스킬 패턴을 바로 고칠 수 있습니다.",
    );
    expect(text).toContain("다음 대련부터 적용");
  });

  it("턴 제한 콘텐츠의 턴이 틱이 아니라 내 행동 횟수라고 안내한다", () => {
    const jobs = renderToStaticMarkup(<JobsContent />).replace(/<[^>]*>/g, "");
    const combat = renderToStaticMarkup(<CombatContent />).replace(/<[^>]*>/g, "");

    expect(jobs).toContain("각 층 전투는 80턴 제한이 있습니다.");
    expect(jobs).toContain("턴은 틱이 아니라 내 캐릭터가 행동한 횟수");
    expect(jobs).toContain("80턴과 전투 틱 상한(6,000틱) 중 먼저 닿을 때까지");
    expect(combat).toContain("숙련의 탑(80턴), 태초의 성소(100턴), 폭풍 원정(100턴)은");
    expect(combat).toContain("틱 상한과 턴 제한 중 먼저 닿는 쪽에서 끝납니다.");
  });
});
