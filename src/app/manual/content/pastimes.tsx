import {
  FISH,
  FISH_TIER_ORDER,
  FISH_TIERS,
} from "@/adventure/data/v2/fish";
import {
  MULTTAE_CONDITIONS,
  MULTTAE_WINDOW_MS,
} from "@/adventure/data/v2/multtae";
import {
  FISHING_CONTRACTS_PER_DAY,
  FISHING_DAILY_CHALLENGES,
} from "@/adventure/data/v2/fishingDailyChallenges";
import {
  FISHING_COLLECTION_GOALS,
  FISHING_LEVEL_CAP,
  FISHING_LURES,
  FISHING_RODS,
} from "@/adventure/v2/fishingProgression";
import {
  FISHING_SEED_POUCH_DAILY_LIMIT,
  FISHING_STAMINA_POTION_WEEKLY_LIMIT,
} from "@/adventure/v2/fishingShop";
import {
  FISHING_CATCH_COIN_BY_TIER,
  FISHING_CATCH_COIN_DAILY_CAP,
} from "@/lib/server/fishing/coins";
import { DANGEROUS_DAILY_CATCH_CAP } from "@/adventure/data/v2/dangerousFishing";
import { DANGEROUS_FISHING_UNLOCK_LEVEL } from "@/adventure/v2/dangerousFishingHeritage";
import { DANGEROUS_REALTIME_TICK_MS } from "@/adventure/v2/dangerousFishingRealtime";
import {
  FARM_CROP_LIST,
  FARM_DAILY_DELIVERY_LIMIT,
  FARM_WEEKLY_DELIVERY_LIMIT,
  FARM_MAX_PLOT_COUNT,
  FARM_PLOT_COUNT,
  FARM_RARE_PITY_HARVESTS,
} from "@/adventure/v2/farm";
import {
  RANCH_ANIMAL_DEFINITIONS,
  RANCH_SLOT_DEFINITIONS,
} from "@/adventure/v2/ranch";
import {
  AUTO_GATHERING_PLANS,
} from "@/adventure/v2/autoGathering";
import { WOODCUTTING_SPOT_IDS } from "@/adventure/data/v2/woodcuttingSpots";
import { MINING_SPOT_IDS } from "@/adventure/data/v2/miningSpots";
import {
  LIFE_FIELD_BASIC_RECORD_TOTAL,
  LIFE_FIELD_DISCOVERY_BALANCE,
  LIFE_FIELD_RARE_RECORD_TOTAL,
  LIFE_FIELD_TRACE_REQUIRED_SUCCESSES,
} from "@/adventure/v2/lifeFieldRecords";
import { COOKING_PUBLIC_RECIPES } from "@/adventure/v2/cooking/catalog";
import { COOKING_BUFF_DURATION_MS } from "@/adventure/v2/cooking/food";
import { COOKING_DAILY_REQUEST_COUNT, COOKING_STANDING_DELIVERY_DAILY_LIMIT } from "@/adventure/v2/cooking/state";
import { COOKING_SPECIALTY_CHANGE_COOLDOWN_MS } from "@/adventure/v2/cooking/specialty";
import {
  LIFE_FESTIVAL_DELIVERY_TIMES_MAX,
  LIFE_FESTIVAL_RANK_REWARDS,
  LIFE_FESTIVAL_RANKING_SIZE,
  LIFE_FESTIVAL_THEMES,
} from "@/adventure/data/v2/lifeFestival";
import {
  LIFE_FESTIVAL_GENERAL_ORDER_COUNT,
  LIFE_FESTIVAL_THEME_ORDER_COUNT,
} from "@/adventure/v2/lifeFestival";
import { ENHANCE_CATALYST_DEMOTE_SHIFT } from "@/adventure/data/v2/v2Enhance";
import { TEMPERING_CATALYST_MAX_BATCH } from "@/adventure/v2/lifeMajorProducts";
import { COOKING_SIGNATURE_DURATION_MULTIPLIER } from "@/adventure/v2/cooking/foodShared";
import { CookingBranchManualSection } from "./pastimes-cooking-branch";
import { FishingTrapManualSection } from "./pastimes-fishing-trap";
import { GatheringUpkeepManualSection } from "./pastimes-gathering-upkeep";
import { GemCuttingManualSection } from "./pastimes-gem-cutting";
import { PeddlerManualSection } from "./pastimes-peddler";
import { RanchLineageManualSection } from "./pastimes-ranch-lineage";
import {
  LIFE_MAJOR_CHANGE_COOLDOWN_MS,
  LIFE_MAJOR_CRAFT_MIN_STAGE,
  LIFE_MAJOR_GRAND_GRADES_PER_MASTERY,
  LIFE_MAJOR_GRAND_TITLE_GRADE,
  LIFE_MAJOR_GRAND_TOTAL_TITLE_GRADE,
  LIFE_MAJOR_MAJOR_BONUS_PER_STAGE,
  LIFE_MAJOR_MAX_STAGE,
  LIFE_MAJOR_PRODUCT_BASE_PCT,
  LIFE_MAJOR_PRODUCT_PER_STAGE_PCT,
  LIFE_MAJOR_PRODUCTS,
} from "@/adventure/v2/lifeMajor";
import { LIFE_PERKS, LIFE_RECORD_PATH } from "@/adventure/v2/lifeMajorRules";
import {
  FARM_BREEDING_BASE_MAX_STAGE,
  FARM_BREEDING_MASTER_STAGE,
  FARM_BREEDING_STAGE_COSTS,
  FARM_BREEDING_TITLE_TOTAL_STAGE,
  farmBreedingRareChancePct,
} from "@/adventure/v2/farmBreeding";
import {
  FARM_BREED_MASTER_TITLE_ID,
  FARM_BREEDER_TITLE_ID,
  TITLES,
} from "@/adventure/data/titles";
import {
  BATTLE_PREP_ITEMS,
  BATTLE_PREP_SLOT_NAME,
  battlePrepEffectText,
  dangerCatchCostName,
  type BattlePrepItem,
} from "@/adventure/data/v2/battlePrep";
import { FISHING_CATCH_ITEM_LIST } from "@/adventure/v2/fishingStock";
import { V2_MATERIALS } from "@/adventure/data/v2/dungeonDrops";
import { H2, P, UL, Em, Note, Table } from "./primitives";
import { LIFE_CRAFTING_RECIPE_BY_ID } from "@/adventure/v2/lifeCrafting";

const LEFTOVER_DISH_COMPOST_COST =
  LIFE_CRAFTING_RECIPE_BY_ID.get("leftover_dish_compost")?.normalDishCost ?? 3;

const TIDE_HOURS = MULTTAE_WINDOW_MS / 3_600_000;
const BATTLE_PREP_MASTER_HOURS =
  Math.max(...BATTLE_PREP_ITEMS.map((item) => item.durationMs)) / 3_600_000;

function battlePrepCostText(item: BattlePrepItem): string {
  return [
    ...FISHING_CATCH_ITEM_LIST.flatMap((entry) => {
      const amount = item.catchCosts?.[entry.id];
      return amount ? [`${entry.name} ${amount}`] : [];
    }),
    ...(item.dangerCatchCost
      ? [`${dangerCatchCostName(item.dangerCatchCost.minRarity)} ${item.dangerCatchCost.amount}`]
      : []),
    ...Object.entries(item.costs).map(([id, amount]) => `${V2_MATERIALS[id]?.name ?? id} ${amount}`),
  ].join(", ");
}

const BATTLE_PREP_ACTIVITY_NAME: Record<BattlePrepItem["activity"], string> = {
  mining: "채광",
  woodcutting: "벌목",
  fishing: "낚시",
};

function battlePrepConditionText(item: BattlePrepItem): string {
  const activity = BATTLE_PREP_ACTIVITY_NAME[item.activity];
  return item.requiresMajor
    ? `${activity} 주전공 명장 ${LIFE_MAJOR_CRAFT_MIN_STAGE}단계`
    : `${activity} Lv.${item.requiredLevel}`;
}
const FARM_BREEDING_BASE_COSTS = FARM_BREEDING_STAGE_COSTS.slice(
  0,
  FARM_BREEDING_BASE_MAX_STAGE,
);
const FARM_BREEDING_MASTER_COST =
  FARM_BREEDING_STAGE_COSTS[FARM_BREEDING_MASTER_STAGE - 1];
const fishList = Object.values(FISH);
const normalFishCount = fishList.filter((fish) => !fish.condition).length;
const specialFishCount = fishList.length - normalFishCount;

function fishName(id: string | undefined) {
  return id && id in FISH ? FISH[id as keyof typeof FISH].name : "없음";
}

function chanceText(value: number) {
  return `${(value * 100).toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

function rankRewardText(): string {
  let previous = 0;
  return LIFE_FESTIVAL_RANK_REWARDS.map((tier) => {
    const label =
      tier.maxRank === previous + 1 ? `${tier.maxRank}위` : `${previous + 1}~${tier.maxRank}위`;
    previous = tier.maxRank;
    return `${label} ${tier.tokens}개`;
  }).join(", ");
}

export function PastimesContent() {
  return (
    <>
      <H2>생활 콘텐츠 한눈에 보기</H2>
      <P>
        생활 콘텐츠에는 <Em>농장·요리·벌목·채광·낚시</Em>와 매주 열리는 <Em>생활 축제</Em>가 있습니다. 각 콘텐츠는
        별도의 레벨과 기록을 쌓으며, 얻은 작물·원목·광석은 길드 시설과 제작,
        거래소에서 사용합니다. 낚시는 별도 코인과 어보, 주간 최대어 기록을
        중심으로 진행됩니다.
      </P>

      <H2>오늘의 현장과 현장 기록</H2>
      <P>
        낚시터·벌목지·채광지에는 각각 <Em>오늘의 현장</Em> 효과가 배정됩니다.
        희귀 어종 가중치, 경험치, 작업 시간, 추가 주 재료나 부산물 확률처럼 지역마다
        다른 보너스가 적용되며 <Em>매일 00:00 KST</Em>에 다음 환경으로 바뀝니다. 생활
        지도와 각 작업 화면에서 현재 효과와 다음 환경을 확인할 수 있습니다.
      </P>
      <UL>
        <li>
          정상적으로 낚시·벌목·채광에 성공하면 해당 지역과 현장 환경이 모험의 서 →
          <Em>현장 기록</Em>에 기록됩니다. 같은 기록을 1·3·10회 관찰하면 동·은·금
          메달로 올라갑니다.
        </li>
        <li>
          현장 기록은 일반 {LIFE_FIELD_BASIC_RECORD_TOTAL}개와 희귀{" "}
          {LIFE_FIELD_RARE_RECORD_TOTAL}개로 구성됩니다. 아직 발견하지 않은 희귀
          기록은 이름과 조건이 가려집니다.
        </li>
        <li>
          생활 성공 때 활동별 일일 한도 안에서 <Em>발견 흔적</Em>을 찾습니다.
          흔적이 나오면 발견한 같은 지역에서 {LIFE_FIELD_TRACE_REQUIRED_SUCCESSES}회
          성공해야 기록이 완성됩니다. 다른 지역의 성공은 흔적 진행도를 올리지
          않습니다.
        </li>
        <li>
          낚시·벌목·채광은 서로 별도의 흔적과 누적 실패 횟수를 가집니다. 흔적을
          조사 중이거나 그날 흔적을 이미 찾은 활동은 새 흔적 탐색이 일시 정지됩니다.
          흔적을 포기할 수 있지만 포기 전 누적 수치는 복구되지 않습니다.
        </li>
      </UL>
      <Table
        head={["활동", "기본 발견 확률", "일일 판정", "확률 상승 / 확정 발견"]}
        rows={([
          ["낚시", LIFE_FIELD_DISCOVERY_BALANCE.fishing],
          ["벌목", LIFE_FIELD_DISCOVERY_BALANCE.woodcutting],
          ["채광", LIFE_FIELD_DISCOVERY_BALANCE.mining],
        ] as const).map(([label, rule]) => [
          label,
          chanceText(rule.baseChance),
          `${rule.dailyEvaluations}회`,
          `${rule.softPity}회부터 상승 / ${rule.hardPity}회에 확정 발견`,
        ])}
        caption="흔적 후보와 어울리는 오늘의 현장에서 작업하면 해당 판정의 발견 확률이 1.5배가 됩니다. 누적 실패 횟수는 날짜가 바뀌어도 유지되고, 흔적을 찾으면 0으로 초기화됩니다."
      />

      <H2>생활 축제</H2>
      <P>
        생활 탭의 <Em>생활 축제</Em>에서는 매주 월요일 00:00 KST에 테마가 바뀝니다.
        테마 활동에는 아래 보너스가 붙고, 해당 작업 화면 위쪽에 축제 진행 중
        표시가 나타납니다.
      </P>
      <Table
        head={["테마", "활동", "효과"]}
        rows={LIFE_FESTIVAL_THEMES.map((theme) => [
          theme.name,
          theme.activityName,
          theme.effectText,
        ])}
        caption="벌목·채광의 추가 재료 확률은 작업을 시작할 때 정해집니다."
      />
      <UL>
        <li>
          매주 축제 주문 {LIFE_FESTIVAL_THEME_ORDER_COUNT + LIFE_FESTIVAL_GENERAL_ORDER_COUNT}건이
          열립니다. 요리, 다듬은 목재·금속괴 같은 가공재, 달걀·우유·돼지고기,
          생활 보조품을 받습니다.
        </li>
        <li>
          같은 주문은 횟수 제한 없이 반복해서 납품할 수 있습니다. 그 주의
          6번째부터 50%, 16번째부터 20%의 증표와 점수를 받습니다.
        </li>
        <li>
          요리 주문은 <Em>요리 고르기</Em>에서 1회분 구성을 정한 뒤 납품 횟수를 고르면
          같은 구성으로 한 번에 최대 {LIFE_FESTIVAL_DELIVERY_TIMES_MAX}회까지 납품합니다.
        </li>
        <li>
          주간 점수 상위 {LIFE_FESTIVAL_RANKING_SIZE}명은 다음 주 월요일에 우편으로
          축제 증표를 받습니다: {rankRewardText()}.
        </li>
        <li>
          축제 증표는 주가 바뀌어도 사라지지 않습니다. 축제 상점에서 생활 보조품,
          배합 사료, 숙련 증서, 스태미나 포션, 미스릴 조각, 축제 칭호로 교환합니다.
        </li>
      </UL>

      <H2>생활 전공과 명장 단계</H2>
      <P>
        Lv.100을 달성한 생활 중 <Em>주전공 1개</Em>와 <Em>부전공 1개</Em>를{" "}
        <Em>{LIFE_RECORD_PATH}</Em>에서 고를 수 있습니다. 생활 기록은 레벨과 상관없이 언제든
        열 수 있고, Lv.100 생활이 하나만 있어도 주전공을 정할 수 있습니다. 전공 칸이 비어 있으면
        Lv.100 생활 화면 위쪽의 전공 고르기 버튼으로도 갈 수 있습니다. 고르지 않은 생활은
        지금과 똑같이 이용할 수 있습니다.
      </P>
      <UL>
        <li>
          전공 생활에서 Lv.100을 넘겨 쌓이지 못하던 경험치가 명장 경험치로 쌓여
          명장 {LIFE_MAJOR_MAX_STAGE}단계까지 오릅니다. 생활 의뢰 보상과 목장 수거로 받는 경험치도 같습니다.
        </li>
        <li>
          명장 {LIFE_MAJOR_MAX_STAGE}단계 뒤에도 주전공과 부전공 모두 경험치가 계속 쌓여{" "}
          <Em>거장 등급</Em>이 상한 없이 오릅니다. 한 등급에 드는 경험치는 명장 {LIFE_MAJOR_MAX_STAGE}단계까지 든 양의{" "}
          {LIFE_MAJOR_GRAND_GRADES_PER_MASTERY}분의 1입니다. 생활별 거장{" "}
          {LIFE_MAJOR_GRAND_TITLE_GRADE}등급과 거장 등급 합계 {LIFE_MAJOR_GRAND_TOTAL_TITLE_GRADE}에서
          칭호를 받고, 생활 숙련도 랭킹에서 합계가 같을 때 거장 등급 합계가 높은 쪽이 앞섭니다. 등급이
          오르면 알림으로 알려 드립니다.
        </li>
        <li>
          다섯 생활의 명장 단계와 거장 등급을 모두 더한 값이 <Em>생활 명성</Em>입니다. 전공에서 뺀
          생활의 단계도 셉니다. 명성이 오르면 반복 조작을 줄이는 편의가 열리고, 생활 기록의 전공
          카드에서 명성과 열린 편의를 확인합니다. 생산량과 전투 수치는 바뀌지 않습니다.
        </li>
        <li>
          명장 단계마다 주전공은 그 생활의 주력 수치가 {LIFE_MAJOR_MAJOR_BONUS_PER_STAGE}%p(농사
          수확량은 {LIFE_MAJOR_MAJOR_BONUS_PER_STAGE}%)씩 오르고, 부전공은 절반만 오릅니다. 주력
          수치는 농사 수확량, 벌목 추가 원목 확률, 채광 추가 광석 확률, 낚시 특수 어종 가중치,
          요리 걸작 확률입니다.
        </li>
        <li>
          농사·벌목·채광·낚시 전공은 작업에 성공할 때 일정 확률로 명장 산물을 얻습니다:{" "}
          {Object.values(LIFE_MAJOR_PRODUCTS).map((product) => product.name).join(", ")}.
          확률은 주전공 {LIFE_MAJOR_PRODUCT_BASE_PCT}%에서 단계마다{" "}
          {LIFE_MAJOR_PRODUCT_PER_STAGE_PCT}%씩 오르며 부전공은 절반입니다. 명장 산물은
          거래소에서 거래할 수 있고, 얻으면 그 작업의 결과에 함께 표시됩니다. 지금까지 얻은 수는
          생활 기록의 생활 전공 카드에서 볼 수 있습니다.
        </li>
        <li>
          처음 지정은 언제든 할 수 있습니다. 지정한 전공을 바꾸거나 비우면{" "}
          {LIFE_MAJOR_CHANGE_COOLDOWN_MS / 86_400_000}일 동안 다시 바꿀 수 없습니다. 쌓은
          명장 단계는 생활별로 남지만, 전공일 때만 오르고 효과가 붙습니다.
        </li>
      </UL>
      <Table
        head={["생활 명성", "열리는 편의", "내용"]}
        rows={LIFE_PERKS.map((perk) => [`${perk.renown}`, perk.name, perk.description])}
      />
      <UL>
        <li>
          <Em>명장 요리</Em>: 요리 주전공 명장 {LIFE_MAJOR_CRAFT_MIN_STAGE}단계부터 주방의 명장
          요리 탭에서 만듭니다. 부전공으로는 만들 수 없습니다. 보유한 걸작 요리 1개와 명장 작물 1개(해산물 요리는 명장 어획)를
          쓰며, 효과가 걸작보다 크고{" "}
          {(COOKING_BUFF_DURATION_MS * COOKING_SIGNATURE_DURATION_MULTIPLIER) / 3_600_000}시간
          지속됩니다. 만들기 전에 명장 요리 탭에서 바뀌는 효과를 볼 수 있습니다. 납품에서도 걸작 이상 조건을 채웁니다.
        </li>
        <li>
          <Em>단련 촉매</Em>: 채광 주전공 명장 {LIFE_MAJOR_CRAFT_MIN_STAGE}단계부터 생활 기록의
          생활 전공 카드에서 한 번에 {TEMPERING_CATALYST_MAX_BATCH}개까지 만듭니다. 1개에 명장 합금
          2개와 명장 목재 1개가 들고, 장비 강화 1회에 쓰면 하락 확률을 최대 {ENHANCE_CATALYST_DEMOTE_SHIFT}%p 유지로 바꿉니다.
          강화석과 함께 쓸 수 있고, 하락하지 않는 단계에서는 쓸 수 없습니다.
        </li>
        <li>
          <Em>명장의 숫돌·명장의 보강재·명장의 어유</Em>: 숫돌은 채광 주전공, 보강재는 벌목 주전공,
          어유는 낚시 주전공 명장{" "}
          {LIFE_MAJOR_CRAFT_MIN_STAGE}단계부터 생활 공방의 제작 탭에서 만듭니다. 부전공으로는
          만들 수 없고, 다른 등급의 두 배인 {BATTLE_PREP_MASTER_HOURS}시간 지속됩니다.
        </li>
        <li>
          <Em>명장 품종</Em>: 농사 주전공 명장 {LIFE_MAJOR_CRAFT_MIN_STAGE}단계부터 농장의 품종
          탭에서 작물을 {FARM_BREEDING_MASTER_STAGE}단계로 올릴 수 있습니다. 부전공으로는 올릴 수
          없고, 한 번 올린 단계는 전공을 바꿔도 유지됩니다.
        </li>
      </UL>

      <H2>농장</H2>
      <UL>
        <li>
          밭에 씨앗을 심고 성장 시간이 지나면 수확합니다. 수확한 밭마다 해당 씨앗 1개를 돌려받을 수 있으며, 반환 확률은 농사 1레벨 30%에서 100레벨 55%까지 매 레벨 증가합니다. 농장은 처음{" "}
          <Em>{FARM_PLOT_COUNT}칸</Em>으로 시작하며, 농장 증표를 사용해 최대{" "}
          <Em>{FARM_MAX_PLOT_COUNT}칸</Em>까지 넓힐 수 있습니다.
        </li>
        <li>
          현재 작물은 <Em>{FARM_CROP_LIST.length}종</Em>입니다. 일부 작물은 농부
          계열 스킬을 배워야 심을 수 있습니다.
        </li>
        <li>
          자라는 중인 작물은 파내서 밭을 비울 수 있습니다. 칸마다 파내거나 일괄
          작업의 <Em>모두 파내기</Em>로 한 번에 비우며, 씨앗과 거름은 돌려받지
          못합니다. 다 자란 작물은 파내지 않고 수확합니다.
        </li>
        <li>
          기본 납품은 하루 <Em>{FARM_DAILY_DELIVERY_LIMIT}회</Em>까지 가능하며,
          농장 증표와 납품한 작물의 씨앗 2개를 받습니다. 농장 증표는 고급 씨앗과 밭
          확장에 사용합니다.
        </li>
        <li>
          수확할 때 농사 경험치를 얻습니다. 낮은 확률로 희귀 작물이 함께 나오며,
          장착한 농장 패시브가 수확량과 희귀 수확 확률을 높입니다. 희귀 작물을 연속으로
          얻지 못하면 <Em>{FARM_RARE_PITY_HARVESTS}번째 수확</Em>에서 반드시 희귀 작물이 나옵니다.
          희귀 수확 납품은 횟수 제한이 없으며, 2개 이상 있으면 <Em>모두 납품</Em>으로
          보유한 만큼 한 번에 넘길 수 있습니다.
        </li>
        <li>
          주간 납품은 전체 작물 중 서로 다른 <Em>{FARM_WEEKLY_DELIVERY_LIMIT}종</Em>을
          골라 완료할 수 있습니다. 납품한 작물이 이번 주 선택으로 기록되며 같은 작물은
          주 1회만 납품할 수 있습니다. 일반 작물은 기본 조건이고 희귀 작물은 선택 보너스입니다. 희귀 작물을
          보유한 채 납품하면 1개가 자동 사용되고 추가 농장 증표를 받습니다. 주간 납품을
          마치면 밀·허브·옥수수는 해당 씨앗 6개, 나머지 작물은 주문에 따라 씨앗 1~3개를 받습니다.
        </li>
        <li>
          목장은 기본 닭장 1칸으로 시작해 최대 <Em>{RANCH_SLOT_DEFINITIONS.length}개 부지</Em>까지
          순서대로 넓힐 수 있습니다. 새 부지를 열 때 닭장·외양간·돼지우리 중 하나를
          직접 선택하며, 선택 가능 레벨은 각각 농사 Lv.1·20·50입니다. 6~10번 부지는
          농사 Lv.60·70·80·90·100에 열리고 농장 증표 1,000·2,000·4,000·8,000·16,000개가 듭니다.
        </li>
        <li>
          사료, 진행 중인 생산, 수확·출하 대기 물품이 모두 없는 축사는 다른 종류로
          재건축할 수 있습니다. 재건축 비용은 닭장 500개, 외양간 1,000개,
          돼지우리 2,000개이며 돼지우리를 건설하거나 재건축하면 첫 돼지가 포함됩니다.
        </li>
        <li>
          부지 이름 옆 화살표로 이웃한 축사와 자리를 바꿀 수 있습니다. 사료와
          생산 진행, 대기 물품은 축사를 따라 함께 옮겨지며 비용은 들지 않습니다.
        </li>
        <li>
          돼지우리에는 최대 <Em>{RANCH_ANIMAL_DEFINITIONS.pig.shipmentCapacityCycles}마리</Em>를
          들일 수 있습니다. 돼지 한 마리당 배합 사료 {RANCH_ANIMAL_DEFINITIONS.pig.feedPerCycle}개가
          필요하고 <Em>{RANCH_ANIMAL_DEFINITIONS.pig.cycleMs / (60 * 60 * 1_000)}시간</Em> 뒤
          돼지고기 {RANCH_ANIMAL_DEFINITIONS.pig.outputAmount}개와 농사 경험치{" "}
          {RANCH_ANIMAL_DEFINITIONS.pig.xpPerCycle}을 받습니다. 두 돼지의 비육 시간은 따로
          흐르며, 비육이 끝난 돼지도 출하할 때까지 한 자리를 차지합니다.
        </li>
        <li>
          밭 8칸과 목장 부지 1~5를 열면 <Em>농장주의 교환소</Em>가 열립니다. 이곳에서
          농장 증표 20개로 배합 사료 5개, 증표 24개로 유기질 거름 3개를 제한 없이
          교환하고 전용 칭호를 구매할 수 있습니다.
        </li>
        <li>
          농장의 <Em>품종</Em> 탭에서 작물마다 품종을 개량합니다. 그 작물의 일반 작물과 희귀
          작물을 써서 한 단계씩 올리며, {FARM_BREEDING_BASE_MAX_STAGE}단계까지 단계마다 그 작물의
          희귀 수확 확률이 <Em>+{farmBreedingRareChancePct(1)}%p</Em> 오릅니다. 단계별 비용은 일반
          작물이 수확 {FARM_BREEDING_BASE_COSTS.map((cost) => cost.harvests).join("·")}회분, 희귀
          작물이 {FARM_BREEDING_BASE_COSTS.map((cost) => cost.rare).join("·")}개입니다. 수확 1회분은
          그 작물의 기본 평균 수확량이며, 작물별 수량은 품종 탭에 표시됩니다.
        </li>
        <li>
          {FARM_BREEDING_MASTER_STAGE}단계 명장 품종은 수확 {FARM_BREEDING_MASTER_COST.harvests}회분,
          희귀 작물 {FARM_BREEDING_MASTER_COST.rare}개, 명장 작물{" "}
          {FARM_BREEDING_MASTER_COST.masterCrop}개가 들고 희귀 수확 확률이 모두{" "}
          <Em>+{farmBreedingRareChancePct(FARM_BREEDING_MASTER_STAGE)}%p</Em>가 됩니다. 품종 단계
          합계가 {FARM_BREEDING_TITLE_TOTAL_STAGE}에 이르면 칭호 ‘{TITLES[FARM_BREEDER_TITLE_ID].name}’,
          모든 작물을 {FARM_BREEDING_BASE_MAX_STAGE}단계 이상으로 올리면 ‘
          {TITLES[FARM_BREED_MASTER_TITLE_ID].name}’를 받습니다.
        </li>
      </UL>

      <P>생활 숙련도 랭킹에는 농사 레벨이 50을 넘어도 실제 레벨을 합산합니다.</P>
      <H2>개인 요리</H2>
      <P>
        요리 도감에서 수량을 1~20개로 골라 <Em>일괄 제작</Em>할 수 있습니다.
        재료는 선택 수량만큼 필요하고, 품질은 음식마다 독립적으로 판정됩니다.
        한 번에 만들었다고 모두 같은 품질이 되거나 품질 확률이 달라지지는 않습니다.
        미발견 요리는 이름이나 검색 결과로 미리 공개되지 않습니다.
        기본 정렬은 최근 발견순이라 방금 찾은 레시피가 즐겨찾기 다음에 먼저 보이고,
        조리법별로 도감을 걸러 볼 수 있습니다.
      </P>
      <UL>
        <li>
          주방의 <Em>연구</Em> 탭에서 조리법과 서로 다른 재료 2~5개를 직접 골라 숨은
          레시피를 찾습니다. 재료 순서는 관계없으며 오답은 선택한 재료를 1개씩 소비합니다.
          이미 실패한 조합과 이미 발견한 레시피의 조합은 연구 버튼이 잠겨 다시 시도할 수 없고,
          정답 조합에 관한 힌트는 제공하지 않습니다.
          현재 레시피는 기본 6종을 포함해 총 <Em>{COOKING_PUBLIC_RECIPES.length}종</Em>입니다.
        </li>
        <li>
          완성한 음식은 거래 가능한 소모품으로 인벤토리에 보관됩니다. 인벤토리의 소모품
          탭에서 사용하면 정확히 <Em>{COOKING_BUFF_DURATION_MS / 3_600_000}시간</Em> 동안 효과를 받습니다.
          같은 음식과 다른 음식 모두 새로 사용한 시점부터 12시간으로 교체되며 시간은 누적되지 않습니다.
          적용 중인 효과는 모험 탭의 캐릭터 간략 정보와 내 정보에서 확인할 수 있습니다. 음식 효과는 <Em>사냥 PvE 전용</Em>이며
          아레나·챔피언십·거점전·유저 친선전·스탯 합계 랭킹에는 반영되지 않습니다.
          대련장의 허수아비 연습에는 사냥과 똑같이 반영됩니다.
          음식 효과는 무기 손질·방어구 손질·기력 보충과 함께 적용됩니다.
        </li>
        <li>
          음식 효과는 공격력·방어력·HP·MP 같은 고정 수치, 소규모 주 능력치, 사냥 경험치·골드,
          요리 경험치 등으로 나뉩니다. 과거의 큰 능력치 퍼센트 효과는 제거됐습니다. 일반은 성능 100%,
          정성작은 110%, 걸작은 120%, 명장은 135%입니다. 고정 수치는 5티어 요리도 품질만큼 오르지만, 능력치 퍼센트는 5%,
          사냥 경험치·골드와 요리 경험치는 15%가 상한이라 5티어에서는 품질이 높아도 더 오르지 않습니다.
        </li>
        <li>
          특정 음식 주문 대신 매일 조건 요청 <Em>{COOKING_DAILY_REQUEST_COUNT}건</Em>과 주간 만찬 1건이 열립니다.
          분야·조리법·효과·최소 품질 조건을 만족하는 여러 음식으로 점수를 채울 수 있습니다.
          모든 음식을 낮은 가격에 받는 상시 납품은 하루 <Em>{COOKING_STANDING_DELIVERY_DAILY_LIMIT}개</Em>까지 가능합니다.
        </li>
        <li>
          서버에서 가장 먼저 숨은 레시피를 발견한 개발자는 해당 음식을 만들 때 <Em>성능 +10%</Em>를 받습니다.
          요리 Lv 20과 숨은 레시피 10종 발견 후에는 주 전문 분야를 고를 수 있습니다. 분야는 바꿀 수
          있지만, 바꾼 뒤에는 {COOKING_SPECIALTY_CHANGE_COOLDOWN_MS / 86_400_000}일 동안 다시 바꿀 수
          없습니다. 전문 숙련은 분야마다 따로 남고, 분야를 바꾸면 고른 특화는 풀립니다.
          전문 숙련 랭크에 따라 해당 분야 음식에 +1~5%가 붙습니다. 원조·전문·품질 보너스는 합산 최대 135%이며,
          음식에 제작 시점 기록으로 남아 거래 후에도 유지됩니다.
        </li>
        <li>
          소금·후추·기름·식초·향신료·효모는 재료 가공 탭의 주방 상점에서 구매합니다.
          밀가루·버터·치즈·육수·소스·크림은 농장·목장 재료로 직접 가공합니다. 요리 직업과
          장착 생활 스킬의 경험치·품질·재료 절약 보너스도 계속 적용됩니다.
        </li>
        <li>
          남는 <Em>일반 품질 요리</Em>는 생활 조합 작업장의 생활 제작 탭, 생활 보조품에서 한 종류{" "}
          {LEFTOVER_DISH_COMPOST_COST}개를 유기질 거름 1개로 바꿀 수 있습니다. 정성작 이상은
          재료로 쓰지 않습니다.
        </li>
      </UL>
      <CookingBranchManualSection />

      <H2>전투 준비물</H2>
      <P>
        생활 조합 작업장의 생활 제작 탭, 전투 준비물에서 벌목·채광 가공재로 숫돌과 보강재를, 낚시 어획물로 어유를 만듭니다.
        인벤토리의 소모품 탭에서 사용하며, 무기 손질·방어구 손질·기력 보충에 하나씩 음식과 함께
        적용됩니다.
      </P>
      <P>
        같은 칸에 다시 쓰면 새로 쓴 것으로 바뀌고 시간은 합쳐지지 않습니다. 효과는 사냥 전용이며
        아레나·챔피언십·거점전·유저 친선전·스탯 합계 랭킹에는 반영되지 않습니다.
        대련장의 허수아비 연습에는 사냥과 똑같이 반영됩니다.
      </P>
      <Table
        head={["품목", "칸", "효과", "지속", "재료", "제작 조건"]}
        rows={BATTLE_PREP_ITEMS.map((item) => [
          item.name,
          BATTLE_PREP_SLOT_NAME[item.slot],
          battlePrepEffectText(item.effect),
          `${item.durationMs / 3_600_000}시간`,
          battlePrepCostText(item),
          battlePrepConditionText(item),
        ])}
        caption="준비물은 거래소에서 거래할 수 있습니다."
      />
      <P>
        위험 해역 희귀 이상 어획물은 위험 해역에서 낚은 희귀·영웅·전설 등급 어획물을 어종과 상관없이 합쳐서 냅니다.
        낮은 등급부터 쓰이고, 영웅 이상은 영웅·전설 등급만 받습니다.
      </P>

      <H2>벌목과 채광</H2>
      <P>
        마을의 생활 지도에서 벌목지나 채광지를 고른 뒤 해당 작업장으로 이동합니다.
        벌목지는 <Em>{WOODCUTTING_SPOT_IDS.length}곳</Em>, 채광지는{" "}
        <Em>{MINING_SPOT_IDS.length}곳</Em>입니다. 장소에 따라 얻는 원목과 광석,
        작업 시간, 성공률이 달라집니다.
      </P>
      <UL>
        <li>
          수동 작업은 진행 표시가 끝날 때까지 버튼이나 Space·Enter를 사용합니다.
          성공하면 재료와 생활 경험치, 현재 직업 숙련도를 얻습니다.
        </li>
        <li>
          생활 레벨과 장착 패시브는 작업 시간과 실패율을 줄이거나 추가 재료 획득에
          영향을 줍니다.
        </li>
        <li>
          <Em>수동 벌목에 성공하면</Em> 농장 씨앗 1개를 발견할 수 있습니다. 발견 확률은 벌목 1레벨 1.495%에서 100레벨 5%까지 매 레벨 증가합니다.
          자동 벌목도 정산할 때 완료한 작업 수와 재료 효율에 따라 같은 씨앗 보상을
          판정합니다. 현재 농부 계열 전직 단계와 무관하게 상위 작물 씨앗도 먼저
          발견할 수 있습니다. 획득한 씨앗은 그대로 보관되고, 해당 작물에 필요한
          농부 계열 패시브를 배운 뒤 심을 수 있습니다. 고등급 작물일수록 발견
          확률이 낮습니다.
        </li>
        <li>
          자동 작업은 <Em>30분 기본 작업</Em>과 <Em>2시간 느긋한 작업</Em> 중에서
          고릅니다. 기본 작업은 재료 효율 80%·성공률 100%, 느긋한 작업은 재료
          효율 60%·기존 성공률의 80%를 적용합니다.
        </li>
        <li>
          자동 작업은 다른 화면으로 이동하거나 창을 닫아도 계속됩니다. 생활 레벨과
          작업 속도로 선택한 시간 동안의 예상 시도 횟수를 계산합니다. 경험치와
          숙련도 효율은 두 방식 모두 <Em>{AUTO_GATHERING_PLANS.standard.xpEfficiency * 100}%</Em>입니다.
        </li>
        <li>
          시작할 때 장착한 생활 패시브의 작업 시간·실패율·실패 구제·추가 재료
          효과를 끝까지 사용합니다. 진행 중 스킬을 바꿔도 이미 시작한 작업에는
          반영되지 않습니다.
        </li>
        <li>
          자동 벌목과 자동 채광은 동시에 실행할 수 없습니다. 둘 중 하나가 진행
          중이면 낚시와 수동 벌목·채광도 잠깁니다.
        </li>
        <li>
          월간 모험 지원권 이용 중에는 자동 작업이 도는 동안 <Em>다음 작업 1건</Em>을
          예약할 수 있습니다. 벌목·채광 어느 쪽이든, 어느 채집지든 고를 수 있습니다.
          예약한 작업은 앞 작업이 끝난 시각에 시작한 것으로 계산하므로, 나중에
          들어와 앞 작업의 보상을 받으면 예약한 작업이 그만큼 진행되어 있습니다.
          앞 작업을 중간에 중단하면 예약한 작업이 그때 바로 시작됩니다. 작업
          시간은 예약할 때의 정비 단계로 정해지고, 예약은 언제든 취소할 수
          있습니다.
        </li>
        <li>
          예약이 있으면 앞 작업이 끝나도 완료 알림을 보내지 않고, 예약한 작업까지
          끝난 뒤에 한 번 알립니다.
        </li>
        <li>
          완료 전에 중단하면 <Em>진행분 정산</Em>을 통해 중단 시점까지
          완료된 작업만큼의 재료·경험치·직업 숙련도를 받습니다. 아직 완료된
          작업이 없으면 보상도 없으며, 선택한 시간이 끝나면 취소 대신 전체 보상만
          수령할 수 있습니다.
        </li>
      </UL>

      <GatheringUpkeepManualSection />
      <GemCuttingManualSection />
      <RanchLineageManualSection />
      <PeddlerManualSection />

      <H2>낚시</H2>
      <UL>
        <li>
          <Em>일반 낚시는 기존 방식</Em>인{" "}
          <Em>찌 던지기 → 입질 기다리기 → 챔질</Em> 흐름을 그대로 사용하는 완전
          수동 반응형 미니게임입니다. 스태미나는 소모하지 않으며, 위험 해역의
          실시간 조작으로 바뀌지 않습니다.
        </li>
        <li>
          물고기를 낚을 때마다 <Em>낚시 레벨 경험치</Em>가 오릅니다. 낚시 레벨은
          입질 대기와 특별 손님 등장 확률에 작게 도움을 주지만, 캐릭터 스탯 합계와는
          분리됩니다.
        </li>
        <li>
          낚시 계열 직업으로 한 번이라도 전직했다면 현재 다른 직업이어도
          챔질 성공 때 <Em>전직 이력상 가장 높은 차수의 낚시 직업</Em> 숙련도가
          1 오릅니다. 낚시 직업 이력이 없으면 직업 숙련도를 주지 않고,
          생존자 직군 숙련도도 오르지 않습니다.
        </li>
        <li>
          낚시 코인 상점에서는 칭호·<Em>낚싯대</Em>·<Em>미끼</Em>와 보관형
          소비품을 살 수 있습니다. 스태미나 회복약은 주간{" "}
          {FISHING_STAMINA_POTION_WEEKLY_LIMIT}개, 농장 씨앗 주머니는 하루{" "}
          {FISHING_SEED_POUCH_DAILY_LIMIT}개까지 구매할 수 있습니다. 씨앗 주머니는
          같은 날 살 때마다 가격이 오릅니다.
        </li>
        <li>
          낚싯대와 미끼는 입질 대기시간, 물고기 크기, 희귀 어종 크기, 대물권,
          물때 특별 손님 쪽에 서로 다른 효과를 줍니다.
        </li>
        <li>
          시간대에 따라 <Em>물때</Em>가 바뀌고, 특정 물때에는 한정 특별 손님이
          등장합니다. 물때는 {TIDE_HOURS}시간마다 전환되며, 바로 앞 타임과 같은
          물때가 연속으로 나오지 않게 편성됩니다. 지금 물때와 손님이 나오는
          낚시터는 낚시터에 들어가기 전 <Em>생활 지도</Em>에서 볼 수 있습니다.
        </li>
        <li>
          주간 종별 최대어 대회, 오늘의 의뢰, 일일 과제, 누적 목표로{" "}
          <Em>낚시 코인</Em>을 모아 낚시터 상점에서 씁니다. 잡은 물고기는 모험의
          서 <Em>어보</Em>에 기록됩니다.
        </li>
      </UL>
      <P>
        현재 어보에는 총 <Em>{fishList.length}종</Em>이 있고, 기본 어종{" "}
        {normalFishCount}종과 물때 한정 특별 손님 {specialFishCount}종으로 나뉩니다.
      </P>
      <UL>
        <li>
          어보에 등록된 어종은 <Em>등록 권리</Em>를 거래 가능한{" "}
          <Em>어종 표본</Em> 1개로 추출할 수 있습니다. 추출해도 최대어·누적
          마릿수·최초 포획 같은 <Em>어획 기록은 유지</Em>됩니다.
        </li>
        <li>
          추출로 등록 수가 SP 보상 단계를 밑돌면 확인창에 전후 SP가 표시됩니다.
          장착 스킬 비용이 새 SP 한도를 넘는 경우에는 먼저 스킬 로드아웃을
          조정해야 합니다.
        </li>
        <li>
          표본은 자신의 해당 등록 권리가 비어 있을 때만 사용할 수 있으며, 직접
          포획 기록은 만들지 않습니다. 표본으로 채운 등록 권리도 다시 추출할 수
          있고, 직접 낚으면 보존된 기록에 이어서 자동 등록됩니다.
        </li>
      </UL>
      <Table
        head={["티어", "어종 수", "기본 챔질 코인", "주간 최대어 보상"]}
        rows={FISH_TIER_ORDER.map((tier) => {
          const meta = FISH_TIERS[tier];
          const count = fishList.filter((fish) => fish.tier === tier).length;
          return [
            <Em key={`${tier}-label`}>{meta.label}</Em>,
            `${count}종`,
            `${FISHING_CATCH_COIN_BY_TIER[tier]}코인`,
            `1위 ${meta.recordCoins.rank1} / 2위 ${meta.recordCoins.rank2} / 3위 ${meta.recordCoins.rank3}`,
          ];
        })}
        caption={`챔질 코인은 KST 일자 기준 하루 ${FISHING_CATCH_COIN_DAILY_CAP.toLocaleString()}코인까지만 직접 적립됩니다. 연속 낚시·물때·핫타임 보너스가 더해질 수 있으며, 일일 과제·의뢰·누적 목표·주간 랭킹·낚시 레벨업 보상은 별도 보상입니다.`}
      />

      <FishingTrapManualSection />

      <H2>위험 해역 낚시</H2>
      <P>
        낚시 <Em>Lv.{DANGEROUS_FISHING_UNLOCK_LEVEL}</Em>부터 낚시 화면 상단의
        위험 해역 탭에서 이용하는 선택형 상위 콘텐츠입니다. 기존 낚시 장비와는
        별개인 <Em>전용 낚싯대·릴·낚싯줄</Em>을 사용하며, 스타터 장비와 기본
        미끼는 무료로 지급됩니다.
      </P>
      <Table
        head={["해역", "해금", "기본 위험"]}
        rows={[
          [<Em key="reef">파쇄 암초</Em>, `Lv.${DANGEROUS_FISHING_UNLOCK_LEVEL}`, "0"],
          [<Em key="trench">폭풍 해구</Em>, "Lv.25", "2"],
          [<Em key="rift">심연 균열</Em>, "Lv.35", "3"],
        ]}
        caption="각 해역에서 표층·중층·심층 중 수심을 고르며, 깊은 수심은 위험도를 0·1·2 추가합니다. 해역과 수심을 합친 위험도는 0~5입니다."
      />
      <UL>
        <li>
          조작 버튼을 <Em>누르고 감아올리기</Em>를 하면 어체력과 거리를 줄이는
          대신 장력이 올라갑니다. 버튼을 <Em>놓아서 줄 풀기</Em>를 하면 장력을
          낮추는 대신 거리가 다시 벌어질 수 있습니다. 장력을 안전 구간에 맞추며{" "}
          <Em>어체력과 거리</Em>를 모두 0으로 만들면 <Em>포획 확보</Em> 단계로
          넘어갑니다. 이때부터는 추가 조작 없이 최소 연출 시간까지 자동으로 인양한
          뒤 결과를 확정합니다. 가장 강한 성장·장비·미끼 보정을 모두 적용해도 대상별
          기준 연출 시간의 <Em>최소 65%</Em>는 유지됩니다.
        </li>
        <li>
          실시간 진행은 <Em>{DANGEROUS_REALTIME_TICK_MS}ms 단위</Em>의 같은 결정
          규칙으로 기기와 서버에서 계산됩니다. 일시적으로 연결이 끊기면 승인된 진행
          상태와 이후 조작을 현재 탭에 보관했다가 재연결 후 다시 맞추므로, 연결 지연
          때문에 판정 규칙이 달라지지 않습니다.
        </li>
        <li>
          위험도가 높을수록 장력 안전 구간이 좁아지고 어종의 연속 행동과 장력 충격이
          거세어집니다. 장력이 최대치를 넘으면 줄이 끊어지고, 너무 낮은 상태가
          이어지면 바늘이 빠집니다. 새 조우는 장력이 안전 구간 아래로 내려가도
          <Em>2초 동안</Em> 다시 감아올릴 수 있습니다.
        </li>
        <li>
          포획한 재료는 먼저 <Em>귀환 전 화물</Em>에 쌓입니다. <Em>안전 귀환</Em>을
          마쳐야 거래 가능한 재료로 확정되며, 안전 귀환 자체에는 사고 판정이 없습니다.
          안전 귀환한 희귀 등급 이상 어획물은 상급 어유와 명장의 어유의 재료로도 씁니다.
        </li>
        <li>
          위험 해역에서는 하루에 <Em>{DANGEROUS_DAILY_CATCH_CAP}마리</Em>까지 낚을
          수 있습니다. 한도는 매일 자정에 초기화되며, 한도에 닿으면 새 출항과 새
          낚시가 막히고 진행 중인 항해의 귀환만 할 수 있습니다. 거대어 제압은 이
          한도에 들어가지 않습니다.
        </li>
        <li>
          위험도 0~2에는 사고가 없습니다. 다음 투척 시 위험도 3은 <Em>12%</Em>,
          위험도 4는 22%, 위험도 5는 <Em>32%</Em> 확률로 사고가 발생하며 화물
          일부를 잃고 강제 귀환합니다. 화물이 비어 있을 때는 사고가 나지
          않습니다. 기존 인벤토리·낚시 경험치·코인·도감 기록은 잃지 않습니다.
        </li>
        <li>
          위험도 4 이상에서 영웅·전설 어종을 잡으면 서버 공용 거대어를 발견할 수
          있습니다. 한 번 기여 자격을 확보하면 실패해도 기존 기여도는 유지되며,
          처치 후 보상 수령 버튼으로 낚시 코인과 거래 가능한 증표를 받습니다.
        </li>
        <li>
          거대어 체력 대비 기여율이 2%·5%·10% 이상이면 증표 2·3·4개(그 미만은
          1개)를 받습니다. 10%를 넘는 기여는 <Em>10%마다 증표 1개·낚시 코인 20</Em>을
          더 받아, 혼자 끝까지 제압하면 <Em>증표 13개</Em>를 받습니다. 발견자는
          증표 1개·낚시 코인 40을 추가로 받습니다.
        </li>
        <li>
          업데이트 전에 시작해 저장된 기존 위험 해역 조우는{" "}
          <Em>기존 세 가지 조작으로 완료</Em>할 수 있습니다. 조우의{" "}
          <Em>제한 시간이 지나면 정상적으로 만료</Em>되며 화물·기여도를 별도로
          초기화하지 않습니다.
        </li>
      </UL>

      <H2>위험 해역 성장과 전용 효과</H2>
      <UL>
        <li>
          <Em>낚시 레벨은 최대 {FISHING_LEVEL_CAP}</Em>까지 성장합니다. 위험 해역이
          열린 뒤 Lv.50까지는 최대 장력·감기·어체력 피해·장력 제어 보조가 점진적으로
          커집니다. Lv.50 이후에는 Lv.100까지 실시간{" "}
          <Em>감기 효율 최대 12%</Em>와 <Em>장력 제어 최대 8%</Em>가 추가로
          적용됩니다.
        </li>
        <li>
          낚시 직업 이력과 장착 스킬, 전용 장비와 미끼, 장비 강화 효과는 조우를
          짧게 만들거나 장력·거리·어체력 관리를 쉽게 하는 데 함께 반영됩니다.
          실제 소요 시간은 어종·위험도·조작에 따라 달라지며, 항상 같은 비율로
          줄어드는 것은 아닙니다.
        </li>
      </UL>
      <P>
        각 해역의 어종은 표층·중층·심층 중 하나를 선호합니다. 선택한 수심의 어종은
        <Em>선호 수심 100%</Em>, 한 단계 떨어진 수심의 어종은 <Em>한 단계 차이 22%</Em>,
        두 단계 떨어진 수심의 어종은 <Em>두 단계 차이 5%</Em>의 수심 가중치를 받습니다.
        따라서 같은 해역의 다른 수심 어종도 낮은 확률로 만날 수 있습니다.
      </P>
      <Table
        head={["미끼", "어종 출현 가중치", "위험 해역 실시간 효과"]}
        rows={[
          ["해역용 기본 미끼", "추가 어종 출현 보정 없음", "추가 실시간 효과 없음"],
          ["암초 향 미끼", "일반·희귀 어종 출현 가중치 +25%", "급선회 중 거리 회복·장력 충격 20% 감소"],
          ["핏빛 미끼", "희귀·영웅 어종 출현 가중치 +40%", "돌진·몸부림 중 어체력 피해 20% 증가"],
          ["발광 미끼", "영웅·전설 어종 출현 가중치 +65%", "다음 행동 1개 예고·잠수 속도 15% 감소"],
          ["심연 응축 미끼", "전설 어종(거대어 제외) 출현 가중치 +100%", "시작 어체력 10%·모든 행동 장력 충격 12% 감소"],
        ]}
        caption="출현 가중치는 확정 확률이 아닙니다. 전설 어종은 거대어가 아니며, 특수 미끼의 어종 유인과 조우 효과는 위험 해역에만 적용됩니다."
      />

      <H2>위험 해역 장비 영구 강화</H2>
      <P>
        보유한 전용 장비는 <Em>최대 +3</Em>까지 한 단계씩 강화합니다. 모든 강화는
        100% 성공하며 장비가 파괴되거나 강화 단계가 내려가지 않습니다.
      </P>
      <Table
        head={["단계", "강화 비용"]}
        rows={[
          ["+1", "일반 등급 위험 해역 어획물 6개 + 희귀 등급 위험 해역 어획물 4개 + 낚시 코인 1,000"],
          ["+2", "희귀 등급 위험 해역 어획물 8개 + 영웅 등급 위험 해역 어획물 5개 + 낚시 코인 3,000"],
          ["+3", "영웅 등급 위험 해역 어획물 8개 + 전설 등급 위험 해역 어획물 3개 + 낚시 코인 8,000"],
        ]}
        caption="필요한 등급별 어획물은 같은 등급의 여러 어종을 섞어 충당할 수 있습니다."
      />
      <Table
        head={["장비", "강화 레벨당 효과"]}
        rows={[
          ["낚싯대", "낚싯대 · 레벨당 어체력 피해 +6%"],
          ["릴", "릴 · 레벨당 거리 회수량 +5%"],
          ["낚싯줄", "낚싯줄 · 레벨당 안전 구간 폭 +3%p, 화물 보호 +2%p"],
        ]}
        caption="현재 장착한 장비의 강화 효과가 새로 시작하는 조우에 적용됩니다."
      />

      <H2>귀환 보상과 어획물 활용</H2>
      <UL>
        <li>
          귀환으로 확정된 화물은 <Em>남은 화물 가치 × 위험도 × 1%</Em>의 낚시
          코인을 추가로 줍니다. 소수점 이하는 버리며, 사고로 화물을 잃었다면{" "}
          <Em>사고 후 남은 화물 가치</Em>만 계산합니다.
        </li>
        <li>
          확정된 일반 위험 해역 어획물은 NPC에게 마리당{" "}
          <Em>화물 가치의 10배</Em> 골드로 판매할 수 있습니다. 판매 대금은
          소지금이 아닌 <Em>은행 예치금</Em>으로 입금되며, 같은 어획물은{" "}
          <Em>거래소에서도 계속 거래</Em>할 수 있습니다.
        </li>
        <li>
          거대어 증표는 NPC 판매 대상이 아닙니다. 증표로 미끼·장비·칭호·프로필
          테두리를 받는 <Em>거대어 증표 교환 경로는 그대로</Em>이며, 제작소 재료인
          태양석·심해성철로도 교환할 수 있습니다. 증표도 거래소에서 거래할 수
          있습니다.
        </li>
      </UL>
      <Note>
        위험 해역의 확정 어획물·거대어 증표·미끼·장비 강화·누적 도감 진행도는{" "}
        <Em>일간·주간·월간 단위로 초기화되지 않습니다</Em>. 다만 진행 중인 개별
        조우와 거대어 이벤트의 제한 시간은 그대로 적용됩니다.
      </Note>

      <H2>위험 해역 교환</H2>
      <P>
        낚시 상점의 위험 해역 탭에서 안전 귀환한 어획물과 거대어 증표를 교환합니다.
        위험 해역 어획물은 일반 낚시의 요리용 어획물과는 별도 재료입니다.
        같은 등급이라면 서로 다른 어종을 섞어 납품할 수 있으며, 보유량이 많은 어종부터
        자동으로 선택됩니다. 교환에 쓰지 않은 어획물과 증표는 거래소에서 계속
        거래할 수 있고, 일반 어획물은 NPC에게도 판매할 수 있습니다.
      </P>
      <Table
        head={["소모", "지급"]}
        rows={[
          ["일반 등급 위험 해역 어획물 4개", "암초 향 미끼 5개"],
          ["희귀 등급 위험 해역 어획물 4개", "핏빛 미끼 5개"],
          ["영웅 등급 위험 해역 어획물 3개", "발광 미끼 5개"],
          ["전설 등급 위험 해역 어획물 2개", "심연 응축 미끼 5개"],
          ["해일의 거신 증표 8개 + 낚시 코인 20,000", "대소용돌이 릴"],
          ["심연 크라켄 증표 8개 + 낚시 코인 35,000", "심연 사슬줄"],
          ["해일 증표 8개 + 심연 증표 4개 + 낚시 코인 40,000", "레비아탄 낚싯대"],
          ["해일의 거신 증표 10개", "칭호 ‘파도를 거둔 자’"],
          ["심연 크라켄 증표 10개", "칭호 ‘심연을 낚은 자’"],
          ["두 거대어 증표 각각 15개", "영구 프로필 테두리 ‘심해의 지배자’"],
          ["해일의 거신 증표 1개", "발광 미끼 5개"],
          ["심연 크라켄 증표 1개", "심연 응축 미끼 5개"],
          ["해일의 거신 증표 3개", "태양석 1개"],
          ["심연 크라켄 증표 2개", "태양석 1개"],
          ["해일의 거신 증표 1개", "심해성철 2개"],
          ["심연 크라켄 증표 1개", "심해성철 3개"],
        ]}
        caption="장비·칭호·프로필 테두리는 한 번만 교환할 수 있습니다. 태양석은 두 증표를 합쳐 주마다 5개까지 교환하며 매주 월요일에 한도가 초기화됩니다. 심해성철은 한도가 없습니다. 기존 낚시 코인 단독 장비·특수 미끼 구매 경로도 그대로 유지됩니다."
      />

      <H2>낚시 레벨과 보상</H2>
      <UL>
        <li>
          물고기를 낚으면 티어에 따라 낚시 경험치를 얻고, 레벨이 오르면{" "}
          <Em>낚시 레벨업 보상 코인</Em>이 추가로 지급됩니다. 이 보상은 챔질 코인
          일일 상한과 별개입니다.
        </li>
        <li>
          낚시 레벨은 물고기 크기와 물때 특별 손님 등장 확률을 조금 올리고,
          요리용 어획물 획득 확률을 25%에서 최대 40%까지 높여 줍니다.
          낚시 직업 전직에 쓰는 <Em>직업 숙련도</Em>와는 별개의 성장치입니다.
        </li>
        <li>
          일일 과제는 {FISHING_DAILY_CHALLENGES.length}종, 오늘의 의뢰는{" "}
          {FISHING_CONTRACTS_PER_DAY}종, 누적 수집 목표는{" "}
          {FISHING_COLLECTION_GOALS.length}종입니다. 조건을 달성한 뒤 직접 수령해야
          코인이 들어옵니다.
        </li>
        <li>
          오늘의 의뢰 중 어종 납품은 매일 다른 물고기로 바뀌며, 의뢰 설명에 그 물고기가
          잡히는 낚시터가 적혀 있습니다. 대물과 물때 손님 의뢰는 매일 나옵니다.
        </li>
      </UL>

      <H2>낚시 장비와 물때</H2>
      <Table
        head={["구분", "종류 수", "역할"]}
        rows={[
          [
            "낚싯대",
            `${Object.keys(FISHING_RODS).length}종`,
            "입질 대기시간, 크기, 희귀 이상 크기, 대물권 크기",
          ],
          [
            "미끼",
            `${Object.keys(FISHING_LURES).length}종`,
            "어종 등급 등장률, 특별 손님 등장률, 대물·희귀 크기",
          ],
        ]}
        caption="장비는 낚시 코인 상점에서 구매하고, 보유한 장비 중 하나씩 장착합니다."
      />
      <Table
        head={["물때", "효과", "특별 손님"]}
        rows={MULTTAE_CONDITIONS.map((condition) => [
          <Em key={condition.id}>{condition.label}</Em>,
          condition.effect.label,
          fishName(condition.specialFishId),
        ])}
        caption={`${TIDE_HOURS}시간 단위 전역 스케줄입니다. 물때별 배경 연출도 함께 바뀝니다.`}
      />

      <Note>
        생활 콘텐츠의 레벨과 보상 구조는 서로 다릅니다. 자동 벌목·채광을 시작하기
        전에는 다른 생활 작업을 마쳤는지 확인해 주세요.
      </Note>
    </>
  );
}
