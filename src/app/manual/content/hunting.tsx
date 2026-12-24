import { EMBLEM_BOSS_DROP_COUNT, EMBLEM_DIFFICULTIES, EMBLEM_DROP_CHANCE, EMBLEM_GRADE_PCT, EMBLEM_GROWTH_MAX, EMBLEM_FUSION_CHANCE, emblemChanceLabel, emblemMixedFusionChance, type EmblemGrade } from "@/adventure/data/v2/emblems";
import { UNEXPLORED_BOSSES } from "@/adventure/data/v2/unexploredBosses";
import { UNEXPLORED_BOSS_COOP_COIN } from "@/adventure/data/v2/unexploredBossRewards";
import {
  FINAL_BOSS_FRUIT_BASE_PCT,
  FINAL_BOSS_FRUIT_PER_HIGH_RISK_PCT,
  FINAL_BOSS_FRUIT_PER_RISK_PCT,
  FINAL_BOSS_FRUIT_STEEP_RISK,
  FINAL_BOSS_LADDER_FRAGMENTS,
  FINAL_BOSS_LADDER_MILESTONE_EVERY,
  FINAL_BOSS_LADDER_MILESTONE_FRAGMENTS,
  FINAL_BOSS_LADDER_TITLES,
  FINAL_BOSS_FRUIT_PITY,
  FINAL_BOSS_FRUIT_RISK_CAP,
  UNEXPLORED_FINAL_BOSS,
  UNEXPLORED_FINAL_BOSS_RISK_MAX,
  UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER,
  UNEXPLORED_FINAL_BOSS_STONE_COST,
  finalBossFruitChancePct,
} from "@/adventure/data/v2/unexploredFinalBoss";
import { SP_FRUIT } from "@/adventure/data/v2/spFruit";
import {
  UNEXPLORED_BASE_DIFFICULTY,
  UNEXPLORED_MAX_DIFFICULTY,
  UNEXPLORED_MIN_DIFFICULTY_CAP,
} from "@/adventure/data/v2/unexploredTree";
import { unexploredBossUniqueEffectOf } from "@/adventure/data/v2/unexploredBossUniqueEffects";
import {
  EXPLORATION_GRADE_TITLE_IDS,
  EXPLORATION_GRADE_XP,
  EXPLORATION_MAX_XP_POINTS,
  UNEXPLORED_PRESET_UNLOCK_GRADES,
  UNEXPLORED_TRACE_CAP_TIERS,
  nextExplorationGradePointGrade,
} from "@/adventure/data/v2/unexploredGrade";
import { TITLES } from "@/adventure/data/titles";
import {
  DEEP_STAGE_DEPTH_STEP,
  DEEP_STAGE_TITLE_IDS,
  DEEP_STAGE_TITLE_STAGES,
  DEEP_TOKEN_BASE,
  DEEP_TOKEN_PER_STAGE,
} from "@/adventure/data/v2/dungeonDeepStage";
import { DEEP_SHOP_ENTRIES } from "@/adventure/v2/deepShop";
import {
  UNEXPLORED_BOSS_JACKPOT_BASE_PCT,
  UNEXPLORED_BOSS_RISK_HP_STEP,
  UNEXPLORED_BOSS_RISK_JACKPOT_STEP_PCT,
  UNEXPLORED_BOSS_RISK_MAX,
  UNEXPLORED_BOSS_RISK_QUALITY_STEP_PCT,
  UNEXPLORED_BOSS_RISK_REWARD_CAP,
  UNEXPLORED_BOSS_RISK_STAT_STEP,
  UNEXPLORED_BOSS_RISK_TITLE_IDS,
  riskBossCoreCount,
  riskJackpotChancePct,
  riskMinimumQualityPct,
} from "@/adventure/data/v2/unexploredBossRisk";
import { SANCTUARY_DIFFICULTY_LABELS } from "@/adventure/data/v2/sanctuaryDungeon";
import {
  HUNT_COST,
  MAX_STAMINA,
  REGEN_SECONDS_PER_POINT,
} from "@/adventure/v2/stamina";
import {
  HP_RESTORE_MS,
  MIN_HUNT_HP_FRACTION,
} from "@/adventure/v2/hpRegen";
import {
  RARE_MAP_CAP,
  RARE_MAP_KINDS,
  RARE_MAP_TTL_MS,
  type RareMapKind,
  type RareMapKindId,
} from "@/adventure/data/v2/rareMaps";
import { TORN_MAP_FRAGMENT_COMBINE_COST } from "@/adventure/data/v2/scavengedCrafting";
import {
  STORM_EXPEDITION_DAILY_ATTEMPTS,
  STORM_EXPEDITION_STAGE_COUNT,
  STORM_EXPEDITION_UNLOCK_DEPTH,
} from "@/adventure/data/v2/stormExpedition";
import {
  STORM_EXPEDITION_CROSS_UNIQUE_IDS,
  STORM_EXPEDITION_EQUIPMENT_IDS,
  STORM_EXPEDITION_HEART_UNIQUE_ID,
  STORM_EXPEDITION_ROUTE_UNIQUE_IDS,
  STORM_EXPEDITION_SP_FRUIT_CAP,
  STORM_EXPEDITION_SP_FRUIT_CHANCE,
  STORM_EXPEDITION_SP_FRUIT_PITY_CLEARS,
  STORM_EXPEDITION_UNIQUE_LOOT,
} from "@/adventure/data/v2/stormExpeditionRewards";
import {
  MAX_FRONTIER_DEPTH,
  dungeonThemeCatalog,
  huntStageName,
} from "@/adventure/data/v2/dungeon";
import {
  V2_EQUIPMENT,
  type V2EquipmentId,
} from "@/adventure/data/v2/v2Equipment";
import { AUTO_HUNT_LEVEL_TARGET } from "@/adventure/v2/autoHuntStopPolicy";
import { H2, H3, P, UL, Em, Code, Table } from "./primitives";

const HUNTING_THEMES = dungeonThemeCatalog(MAX_FRONTIER_DEPTH);
const LAST_HUNTING_THEME = HUNTING_THEMES.at(-1);

const HUNT_RARE_MAP_IDS = [
  "worn_map",
  "gilded_map",
  "sage_map",
  "hunter_map",
  "relic_map",
] satisfies RareMapKindId[];

const LOCATION_RARE_MAP_IDS = ["secret_shop_map"] satisfies RareMapKindId[];
const RARE_MAP_TTL_MINUTES = Math.floor(RARE_MAP_TTL_MS / 60_000);
const HP_RESTORE_MINUTES = HP_RESTORE_MS / 60_000;
const MIN_HUNT_HP_PERCENT = MIN_HUNT_HP_FRACTION * 100;
const STORM_EXPEDITION_ROUTES = [
  { id: "wreckage", name: "잔해" },
  { id: "gale", name: "칼바람" },
  { id: "thunder", name: "뇌운" },
] as const;

function percentText(pct: number) {
  return `${pct}%`;
}

function equipmentNames(ids: readonly V2EquipmentId[]) {
  return ids.map((id) => V2_EQUIPMENT[id]?.name ?? id).join(" · ");
}

function chanceText(chance: number) {
  return (chance * 100).toFixed(2) + "%";
}

function multText(label: string, mult: number) {
  return mult > 1 ? `${label} x${mult}` : null;
}

function rareMapRewardText(def: RareMapKind) {
  return [
    multText("EXP", def.expMult),
    multText("골드", def.goldMult),
    multText("장비·재료", def.equipDropMult),
    multText("유니크", def.uniqueDropMult),
    multText("강화석", def.enhanceStoneMult),
  ]
    .filter(Boolean)
    .join(", ");
}

// 심층 단계 칭호 이름(원정 → 성소, 낮은 단계부터).
const DEEP_STAGE_TITLE_NAMES = (["storm", "sanctuary"] as const).flatMap((dungeon) =>
  DEEP_STAGE_TITLE_STAGES.map(
    (stage) => TITLES[DEEP_STAGE_TITLE_IDS[dungeon][stage]]?.name ?? "",
  ),
);

// 탐사 등급 보상표 — 수치는 unexploredGrade.ts 의 상수에서 읽는다.
const EXPLORATION_GRADE_POINT_GRADES = (() => {
  const grades: number[] = [];
  let grade = 0;
  for (let count = 0; count < 5; count += 1) {
    grade = nextExplorationGradePointGrade(grade);
    grades.push(grade);
  }
  return grades;
})();
const PRESET_UNLOCK_GRADES = UNEXPLORED_PRESET_UNLOCK_GRADES.filter((grade) => grade > 0);
const TRACE_CAP_UPGRADES = UNEXPLORED_TRACE_CAP_TIERS.filter((tier) => tier.grade > 0);

export function HuntingContent() {
  return (
    <>
      <H2>사냥터 진행</H2>
      <P>
        사냥은 <Em>사냥터</Em>를 고르는 것으로 시작합니다(전투 탭 → 사냥터).
        각 사냥터에는 <Em>입구·심부·최심부</Em>의 3단계가 있으며, 뒤쪽 단계일수록
        몬스터가 강해지고 보상도 커집니다.
      </P>
      <Table
        head={["사냥터", "단계"]}
        rows={HUNTING_THEMES.map((theme) => [
          <Em key={theme.name}>{theme.name}</Em>,
          "입구 · 심부 · 최심부",
        ])}
        caption={`현재 단계에서 승리하면 다음 단계가 열리고, 최심부를 돌파하면 다음 사냥터로 이어집니다. ${LAST_HUNTING_THEME?.name ?? "마지막 사냥터"}가 현재 마지막 사냥터입니다.`}
      />

      <H2>사냥과 스태미나</H2>
      <P>
        사냥 1회에는 <Em>스태미나 {HUNT_COST}</Em>을 사용하며 몬스터 한 마리와 자동으로
        전투합니다. 일괄 사냥으로 여러 전투를 묶어 진행할 수도 있습니다. 패배하면
        이번 전투 보상을 받지 못하고 마지막 패배 이후 사냥으로 번 골드 일부를
        잃습니다. 시간초과는 골드 페널티 계산에서 무승부로 처리되어 손실이
        없습니다. 은행 예치금과 장비·경험치는 안전합니다.
      </P>
      <Table
        head={["요소", "값"]}
        rows={[
          ["사냥 1회 비용", <Code key="c">{HUNT_COST}</Code>],
          ["최대치", <Code key="m">{MAX_STAMINA.toLocaleString()}</Code>],
          ["회복 속도", <Code key="r">{REGEN_SECONDS_PER_POINT}초당 1</Code>],
        ]}
        caption="스태미나는 사냥할 때 사용합니다. 스태미나 포션으로 최대치를 넘겨 비축할 수 있습니다."
      />

      <H2>HP</H2>
      <P>
        HP가 최대치의 <Em>{MIN_HUNT_HP_PERCENT}% 미만</Em>이면 사냥할 수 없습니다.
        HP는 최대치와 관계없이 0에서 가득 차기까지 약 {HP_RESTORE_MINUTES}분의
        속도로 회복되며, 마을 치료소에서 즉시 모두 채울 수 있습니다.
      </P>

      <H2>자동 사냥과 정지 조건</H2>
      <P>
        사냥 버튼을 길게 누르면 손을 떼도 사냥이 이어지는 <Em>자동 사냥</Em>이
        시작됩니다. 스태미나나 HP가 부족해지면 멈추며, 전투 설정(톱니바퀴)의
        정지 조건으로 원하는 시점에 멈추게 할 수 있습니다. 정지 조건은 일괄
        사냥에도 똑같이 적용되고, 일반 사냥터와 미개척지에서 같은 설정을 씁니다.
      </P>
      <UL>
        <li><Em>충전약 기준</Em>: HP/MP 충전약 중 하나라도 정한 값 이하가 되면 멈춥니다.</li>
        <li><Em>희귀 탐사맵 발견 시</Em>: 희귀 탐사 지도가 열리면 멈춥니다. 비밀 상점 지도는 이 조건에 포함되지 않습니다.</li>
        <li><Em>레어맵 {RARE_MAP_CAP}장 보유 시</Em>: 비밀 상점을 포함한 보유 레어맵이 한도에 닿으면 멈춥니다. 한도가 차면 새 레어맵이 열리지 않습니다.</li>
        <li><Em>레벨 {AUTO_HUNT_LEVEL_TARGET} 도달 시</Em>: 레벨 {AUTO_HUNT_LEVEL_TARGET}이 되면 멈춥니다.</li>
        <li><Em>전투 패배 시</Em>: 전투에서 지면 충전약으로 체력이 회복되어도 멈춥니다. 멈춘 뒤 전투 기록에서 패배한 전투를 확인할 수 있습니다. 열 번째 뒤에서 진 전투도 붉은 버튼으로 바로 보입니다.</li>
      </UL>

      <H2>던전</H2>
      <P>전투 메뉴의 던전에서 폭풍 원정과 태초의 성소를 선택합니다. 각 던전은 하루 3회씩 별도로 입장할 수 있으며, 매일 00:00에 입장 횟수가 초기화됩니다. 진행 중인 던전은 자정이 지나도 유지됩니다.</P>
      <H2>태초의 성소와 문장</H2>
      <P>미개척지 해금 이후 입장할 수 있습니다. 일반 전투 2연전 → 보급 → 일반 전투 2연전 → 휴식 → 정예 → 제단 → 수호자 → 최종 정비 → 최종 보스의 일자 경로를 진행합니다.</P>
      <UL>
        <li>입장할 때 노말과 하드 중 하나를 고릅니다. 화면에 들어올 때마다 난이도가 비어 있어, 고르기 전에는 입장과 일괄 진행을 할 수 없습니다. 하드는 몬스터가 크게 강해지는 대신 문장을 더 많이, 더 높은 등급으로 줍니다. 하루 입장 횟수는 두 난이도가 함께 씁니다.</li>
        <li>일반 전투·정예·수호자를 이기면 아래 표의 확률로 문장이 나오고, 최종 보스는 정해진 개수를 확정 지급합니다.</li>
        <li>문장은 임시 전리품입니다. 귀환하거나 최종 보스를 처치하면 획득하며, 패배하면 이번 탐험의 임시 문장을 잃습니다.</li>
        <li>일괄 진행은 진행 중인 탐험과 남은 입장을 끝까지 자동으로 진행합니다. 보급품·샘·최종 정비는 정해 둔 효과를, 제단은 제시된 효과 중 순위가 가장 높은 것을 고르며, 중간에 귀환하지 않습니다. 1회만 자동 진행을 고르면 탐험 한 번만 진행하고 남은 입장은 그대로 두어, 탐험마다 난이도와 심층 단계를 바꿀 수 있습니다. 마지막으로 쓴 설정은 저장됩니다.</li>
        <li><Em>연습</Em>은 입장 횟수를 쓰지 않고 실전과 같은 적과 싸웁니다. 난이도와 심층 단계는 실전에서 고를 수 있는 범위와 같고, 입장 횟수를 다 쓴 날에도 할 수 있습니다. 문장과 심층 증표를 얻지 않으며 완주 기록도 오르지 않습니다. 연습과 실전은 동시에 진행할 수 없습니다.</li>
        <li>HP·MP·힘·활력·민첩·지능·정신·행운 8종은 각각 12.5% 확률입니다. 4·5등급은 합성으로만 획득합니다.</li>
        <li>캐릭터 → 문장에서 4개 슬롯에 장착합니다. 같은 종류를 여러 개 장착할 수 있고 모든 문장은 거래 불가입니다.</li>
        <li>장착 중 실제 레벨업할 때 문장마다 0~최대치의 정수 값을 따로 추첨해 추가 성장합니다. 이전 레벨에는 소급하지 않으며, 장착 해제해도 이미 얻은 능력치는 유지됩니다.</li>
        <li>스탯 문장에는 기존 수행 한계치가 적용됩니다. 재전직으로 레벨이 초기화되면 해당 생애의 추가 성장도 초기화되지만 문장과 등급은 유지됩니다.</li>
        <li>동일 종류·동일 등급 문장 1개를 재료로 합성합니다. 성공하면 대상 등급이 하나 오르고, 실패하면 대상은 유지됩니다. 재료는 항상 소모하며 장착 중인 문장은 재료로 쓸 수 없습니다.</li>
        <li>같은 문장이 여러 개면 모두 합성으로 재료가 남지 않을 때까지 이어서 합성할 수 있습니다. 성공률은 하나씩 합성할 때와 같고, 올라간 문장은 이어서 합성하지 않습니다.</li>
        <li>같은 등급이면 종류가 다른 문장끼리도 합성할 수 있습니다. 두 문장을 모두 소모하고 8종 중 무작위 종류의 문장 1개를 받습니다. 성공하면 한 등급 위, 실패하면 같은 등급입니다. 장착 중인 문장은 쓸 수 없습니다.</li>
      </UL>
      <Table head={["난이도", "일반 전투", "정예·수호자", "최종 보스", "등급 확률(1/2/3등급)"]} rows={EMBLEM_DIFFICULTIES.map((difficulty) => [SANCTUARY_DIFFICULTY_LABELS[difficulty], `${Math.round(EMBLEM_DROP_CHANCE[difficulty].early_trash * 100)}%`, `${Math.round(EMBLEM_DROP_CHANCE[difficulty].elite * 100)}%`, `${EMBLEM_BOSS_DROP_COUNT[difficulty]}개 확정`, `${EMBLEM_GRADE_PCT[difficulty][1]}% / ${EMBLEM_GRADE_PCT[difficulty][2]}% / ${EMBLEM_GRADE_PCT[difficulty][3]}%`])} />
      <Table head={["등급", "HP 성장", "MP 성장", "스탯 성장", "같은 종류 합성 성공률", "다른 종류 합성 성공률"]} rows={([1, 2, 3, 4, 5] as EmblemGrade[]).map((grade) => [String(grade), `0~${EMBLEM_GROWTH_MAX.hp[grade]}`, `0~${EMBLEM_GROWTH_MAX.mp[grade]}`, `0~${EMBLEM_GROWTH_MAX.stat[grade]}`, grade === 5 ? "최대 등급" : emblemChanceLabel(EMBLEM_FUSION_CHANCE[grade]), grade === 5 ? "최대 등급" : emblemChanceLabel(emblemMixedFusionChance(grade))])} />
      <H2>폭풍 원정</H2>
      <P>
        <Em>{huntStageName(STORM_EXPEDITION_UNLOCK_DEPTH)}</Em>를 돌파하면 전투 탭의
        던전 목록에서 폭풍 원정이 열립니다. 폭풍 원정은 하루{" "}
        <Em>{STORM_EXPEDITION_DAILY_ATTEMPTS}회</Em> 입장할 수 있으며, 한 번의
        원정은 <Em>{STORM_EXPEDITION_STAGE_COUNT}개 체크포인트</Em>와 그 안의
        7개 전투로 구성됩니다.
      </P>
      <UL>
        <li>지도에서 연결된 다음 노드를 누르고 상세 미리보기 후 이동을 확정합니다. 지나온 노드로 돌아갈 수 없습니다.</li>
        <li>첫 항로를 고른 뒤 공용 보급과 폭풍 제단에서 다른 항로로 갈아탈 수 있으며, 이후 적과 항로 보상은 새 항로를 따릅니다.</li>
        <li>보급품, 야영지, 폭풍 제단, 최종 정비에서 회복이나 원정 전용 강화 효과를 선택할 수 있습니다.</li>
        <li>원정마다 위험 이벤트 하나가 고정됩니다. 정확한 이익과 대가를 확인한 뒤 수락하거나 지나칠 수 있습니다.</li>
        <li>
          적을 처치할 때마다 골드·재료·장비가 임시 가방에 쌓입니다. 중간에 귀환하면
          지금까지 모은 전리품을 모두 확보합니다.
        </li>
        <li>
          다음 전투에서 패배하면 해당 원정의 임시 전리품을 모두 잃습니다. 남은
          상태와 보상을 보고 계속 진행할지 결정해야 합니다.
        </li>
        <li>
          <Em>연습 모드</Em>는 일일 입장 횟수를 소모하지 않고 실전과 같은 항로·전투·
          선택을 체험합니다. 골드·재료·장비·SP 열매는 생성되지 않으며 완주와 천장
          기록도 오르지 않습니다.
        </li>
        <li>
          최종 보스를 처치해 완주하면 <Em>SP 열매 V</Em>를 {percentText(STORM_EXPEDITION_SP_FRUIT_CHANCE * 100)}
          확률로 얻습니다. 항로를 바꿔도 미획득 횟수는 공용으로 누적되며, {STORM_EXPEDITION_SP_FRUIT_PITY_CLEARS}회
          연속 미획득 시 확정 지급됩니다. 원정에서는 캐릭터당 최대 {STORM_EXPEDITION_SP_FRUIT_CAP}개까지 획득할 수 있습니다.
        </li>
      </UL>

      <H2>원정 장비와 획득 위치</H2>
      <P>
        항로 일반 장비는 해당 항로의 모든 전투에서 나오며, 깊은 체크포인트일수록
        장비 획득 확률이 높습니다. 아래 유니크 확률은 폭풍 계약을 적용하지 않은 기본
        확률입니다.
      </P>
      <Table
        head={["구분", "획득 위치", "장비"]}
        rows={[
          ...STORM_EXPEDITION_ROUTES.map((route) => [
            route.name + " 항로 일반 장비",
            route.name + " 항로의 모든 전투",
            equipmentNames(STORM_EXPEDITION_EQUIPMENT_IDS[route.id]),
          ]),
          ...STORM_EXPEDITION_ROUTES.map((route) => [
            route.name + " 항로 유니크",
            "해당 항로 수호자 " +
              chanceText(STORM_EXPEDITION_UNIQUE_LOOT.guardianRouteChance) +
              " · 폭풍의 심장 " +
              chanceText(STORM_EXPEDITION_UNIQUE_LOOT.finalRouteChance),
            V2_EQUIPMENT[STORM_EXPEDITION_ROUTE_UNIQUE_IDS[route.id]]?.name ??
              STORM_EXPEDITION_ROUTE_UNIQUE_IDS[route.id],
          ]),
          [
            "교차 유니크",
            "폭풍의 심장 " +
              chanceText(STORM_EXPEDITION_UNIQUE_LOOT.finalCrossChance),
            equipmentNames(STORM_EXPEDITION_CROSS_UNIQUE_IDS),
          ],
          [
            "폭풍심장 유니크",
            "폭풍의 심장 " +
              chanceText(STORM_EXPEDITION_UNIQUE_LOOT.finalHeartChance),
            V2_EQUIPMENT[STORM_EXPEDITION_HEART_UNIQUE_ID]?.name ??
              STORM_EXPEDITION_HEART_UNIQUE_ID,
          ],
        ]}
        caption="폭풍 계약은 항로·교차 유니크 확률을 2배로 올리지만 폭풍심장 유니크 확률은 바꾸지 않습니다."
      />

      <H2>직접 진행과 일괄 진행</H2>
      <P>
        원정 지도에서는 노드를 하나씩 확인하는 직접 진행과, 경로·정비 방침을 먼저
        정하는 <Em>일괄 진행</Em>을 선택할 수 있습니다. 일괄 진행 설정에서 실전 또는
        연습 모드, <Em>외곽·중층·수호자</Em> 항로, <Em>공격·생존·자원</Em> 축복 전략을
        정하면 완주하거나 패배할 때까지 이어서 처리합니다.
      </P>
      <UL>
        <li>
          실전에서는 <Em>진행 횟수</Em>를 남은 입장 모두로 정할 수 있습니다. 완주하면 같은
          설정으로 다음 원정을 시작하고, 패배하면 멈추고 남은 입장은 쓰지 않습니다.
        </li>
        <li>
          일괄 진행 중 회복·정비·축복은 현재 HP·MP와 선택한 전략에 따라 자동으로
          고릅니다. 위험 이벤트는 자동으로 지나칩니다.
        </li>
        <li>
          일괄 진행도 패배하면 임시 전리품을 모두 잃으며 <Em>자동 귀환하지 않습니다</Em>.
          안전하게 전리품을 확보하려면 직접 진행으로 전환해 전투 뒤 귀환해야 합니다.
        </li>
        <li>
          중단을 누르면 <Em>현재 요청이 끝난 뒤</Em> 멈춥니다. 새로고침하거나 다시
          들어왔을 때 현재 원정과 저장된 경로가 맞으면 <Em>일괄 진행 재개</Em>를
          명시적으로 눌러 이어 갑니다. 자동으로 다시 시작되지는 않습니다.
        </li>
      </UL>

      <H2>전리품</H2>
      <UL>
        <li>
          <Em>재료</Em>: 모든 사냥터에서 강화석·보스 소환서·재련석·정착지 재료와
          활력의 파편 등이 독립적으로 떨어집니다. 구간별 길드 제작 재료와 일부
          몬스터 전용 재료도 있으며, 정확한 종류와 기본 확률은 모험의 서 →
          사냥터에서 확인할 수 있습니다.
        </li>
        <li>
          <Em>장비</Em>: 깊이별 풀에서 드랍됩니다. 같은 장비도 옵션 굴림이 달라
          더 좋은 굴림을 노린 재드랍 추격이 가능하고, 드물게 드랍 전용{" "}
          <Em>유니크</Em>가 나옵니다. 단, <Em>천공 균열의 입구·심부·최심부</Em> 방어구는
          모든 난이도가 같은 6티어 전역 후보 풀을 사용하고 깊은 구간일수록 총
          드랍률만 높아집니다. 천공 균열 시그니처 유니크 12종도 전 구간에서 같은
          초저확률 후보 풀을 공유합니다. 무기 완제품은 천공 균열 최심부에서만 극히
          낮은 확률로 나옵니다. <Em>별의 무덤의 입구·심부·최심부</Em>는 같은 6티어 방어구 21종과
          시그니처 유니크 12종을 다시 노리는 고난도 사냥터입니다. 일반 장비 확률은
          천공 균열의 각 구간과 같고, 시그니처 유니크만 처치당 총 0.0035%로 조금
          높습니다. 경험치와 골드는 천공 균열 최심부와 동일합니다.
        </li>
        <li>
          <Em>희귀 탐사</Em>: 아주 낮은 확률로 열리는 특별 사냥. 발견된
          깊이에서 보상이 크게 불어난 농축 사냥을 진행합니다. 비밀 상점도
          별도의 희귀 장소 레어맵으로 열립니다. 희귀 탐사 지도는 거래소에서
          거래할 수 있고, 비밀 상점 지도는 거래할 수 없습니다.
        </li>
      </UL>

      <H2>희귀 탐사와 희귀 장소</H2>
      <P>
        모든 레어맵은 <Em>일반 사냥과 미개척지 사냥 승리</Em> 때 낮은 확률로
        열립니다. 미개척지에서 열린 지도는 정복한 일반 사냥터 중 가장 깊은 단계의
        지도입니다. 발견 후{" "}
        {RARE_MAP_TTL_MINUTES}분 동안 전투 탭 → 사냥터의 <Em>열린 레어맵</Em>에서
        입장합니다. 비밀 상점도 소모품이 아니라 이 목록에 열린 희귀 장소로
        표시됩니다.
      </P>
      <P>
        희귀 탐사 지도를 가지고 있으면 일반 사냥터와 미개척지 사냥 화면의 사냥
        버튼 옆에 <Em>희귀 탐사 단추</Em>가 생깁니다. 단추를 누르면 가장 먼저
        끝나는 지도로 바로 입장합니다. 미개척지에서 누르면 그 지도의 일반
        사냥터로 이동합니다. 지도를 직접 고르고 싶으면 전투 설정의 희귀 탐사
        단추 항목을 <Em>목록에서 고르기</Em>로 바꿉니다. 이 설정은 쓰는 기기에
        저장됩니다.
      </P>
      <Table
        head={["희귀 탐사", "열리는 곳", "횟수", "보너스", "승리당 개방률"]}
        rows={HUNT_RARE_MAP_IDS.map((id) => {
          const def = RARE_MAP_KINDS[id];
          return [
            <Em key={id}>{def.name}</Em>,
            "발견 깊이의 농축 사냥터",
            `${def.runs}판`,
            rareMapRewardText(def),
            percentText(def.dropPct),
          ];
        })}
        caption={`희귀 탐사는 열린 깊이로만 진행됩니다. 개방 후 ${RARE_MAP_TTL_MINUTES}분 동안 유효하고, 판수는 승패와 무관하게 소모되며, 희귀 탐사 안에서는 또 다른 희귀 탐사가 열리지 않습니다.`}
      />
      <Table
        head={["희귀 장소", "열리는 곳", "완료 조건", "용도", "승리당 개방률"]}
        rows={LOCATION_RARE_MAP_IDS.map((id) => {
          const def = RARE_MAP_KINDS[id];
          return [
            <Em key={id}>{def.name}</Em>,
            "비밀 상점",
            "모든 품목 구매",
            def.desc,
            percentText(def.dropPct),
          ];
        })}
        caption={`희귀 장소는 인벤토리 소모품이 아니며, 사냥터의 열린 레어맵 목록에서 입장합니다. 발견 후 ${RARE_MAP_TTL_MINUTES}분 동안 유효하며, 보유한 모든 레어맵은 합쳐서 최대 ${RARE_MAP_CAP}장까지 유지됩니다.`}
      />
      <P>
        현재 사냥터 진행도보다 깊어 사용할 수 없거나 필요하지 않은 지도는 열린
        레어맵 카드의 <Em>삭제</Em>로 보유 목록에서 비울 수 있습니다. 삭제한 지도는
        복구되지 않습니다.
      </P>
      <P>
        찢어진 지도 조각은 대장간의 조합이나 사냥 화면에서 희귀 지도로 복원합니다.
        조각이 {TORN_MAP_FRAGMENT_COMBINE_COST}개 이상이면 사냥 버튼 옆에{" "}
        <Em>지도 조합 단추</Em>가 나옵니다. 들어갈 희귀 탐사 지도가 있으면 희귀 탐사 단추가
        조합 단추 왼쪽에 함께 나옵니다. 지도 깊이는 이미 정복한 사냥
        단계 중에서 직접 선택합니다. 기본으로 선택된 단계가 현재 빌드에 너무 어렵다면
        더 낮은 단계를 고를 수 있습니다.
      </P>
      <H2>미개척지 입장</H2>
      <P>
        미개척지는 100레벨만으로는 열리지 않습니다. 100레벨이 되면 탐사 포인트 1이 자동으로
        지급되니, <Em>캐릭터 → 개척 노드</Em>에서 탐사망 가운데의 탐사 시작 노드를 켜 주세요.
        그 뒤 사냥터 목록의 미개척지 카드로 입장할 수 있습니다. 재전직하면 현재 직업으로 다시
        100레벨을 달성해야 입장할 수 있습니다. 그동안에도 탐사망과 프리셋은 미리 바꿔 둘 수
        있습니다.
      </P>
      <H2>미개척지 특화 사냥</H2>
      <P>
        100레벨부터 탐사망에서 원하는 특화 몬스터군 노드를 활성화하고 미개척지에서 사냥합니다.
        노드를 선택하면 해당 몬스터군이 조우 대상에 추가되며, 각 몬스터를 처치할 때 지정된
        전용 장비의 드롭을 판정합니다. 해당 군의 <Em>집중 강화</Em> 노드를 활성화하면
        전용 장비 드롭률이 높아집니다. 별의 무덤 일반 사냥과 희귀맵에는 적용되지 않습니다.
      </P>
      <Table
        head={["방식", "대상", "전용 장비 기본 드롭률"]}
        rows={[
          ["특화 몬스터군 노드", "해당 군의 특화 몬스터 처치", "0.4%"],
          ["해당 군의 집중 강화 노드", "집중 강화된 특화 몬스터 처치", "0.6%"],
          ["미개척지 기본 몬스터", "기본 몬스터 보상", "특화 전용 장비 대상 아님"],
        ]}
      />
      <P>
        특화 몬스터군마다 세 몬스터가 각자 지정된 장비를 드롭합니다.
        총 12세트·36종이며, 표시 6T의 무기 외 부위로 구성됩니다.
        같은 세트 2개를 장착하면 2세트 효과, 3개를 장착하면 2·3세트 효과가 함께 적용됩니다.
        전용 장비는 기존 보상과 별도로 판정하며, 일반 장비 보너스나 희귀 보상 복사는
        적용되지 않습니다.
        기존 개척자·제작·보스 장비와 조합할 수 있고, 귀속 등 거래 제한이 없는 장비는 거래할 수 있습니다.
      </P>
      <P>
        개척자 방어구·장신구 12종은 길드 공방 제작 전용입니다. 개척자 무기 6종은
        철갑 군단·마력 방벽체·재생 군체·붉은 광전대·수정 포격대·정밀 사냥단에서
        해당 군의 몬스터 처치당 기본 0.1%, 집중 강화 시 0.2% 확률로 드롭합니다.
      </P>
      <H2>미개척지 노드 보상 확인</H2>
      <P>
        탐사 노드를 고를 때 얻을 수 있는 아이템 목록을 확인할 수 있습니다.
        탐사망 위 검색창에 골드처럼 효과 이름을 넣으면 이름이나 설명에 그 말이 들어간 노드가
        하늘색 테두리로 표시됩니다. 띄어 쓴 단어는 모두 들어간 노드만 찾습니다.
        노드를 선택한 뒤 미개척지 사냥에서 승리하면 기본·특수 몬스터 공통으로
        <Em>SP 열매 VI</Em>를 0.005% 확률로 얻습니다. 특화 사냥의 장비 확률과는 별도이며
        드롭 배율·추가 복사·천장이 적용되지 않습니다. 사용 시 최대 SP +1, 종류별 사용 한도는 VI 기준 5회입니다.
      </P>
      <H2>미개척지 개인 보스 고유 장비</H2>
      <P>
        개인 보스를 처치하면 고유 장비 세 종류를 각각 따로 판정합니다. 모든 고유 장비는
        <Em>장비 하나만 착용해도 효과가 발동</Em>하며, 같은 보스의 장비를 함께 끼면 같은 자원을
        나눠 써서 더 자주 터집니다. 효과는 사냥·보스·투기장에 똑같이 적용됩니다.
      </P>
      <Table
        head={["보스", "장비", "확률", "효과"]}
        rows={Object.values(UNEXPLORED_BOSSES).flatMap((boss) =>
          boss.uniqueDrops.map((drop) => {
            const effect = unexploredBossUniqueEffectOf(drop.equipmentId);
            return [
              boss.name,
              drop.equipmentName,
              `${drop.chancePct}%`,
              effect ? `${effect.label}: ${effect.description}` : "",
            ];
          }),
        )}
      />
      <P>
        고유 장비와 별도로 처치할 때마다 우두머리 핵, 연결 특화 재료 1개,{" "}
        <Em>협동 주화 {UNEXPLORED_BOSS_COOP_COIN}개</Em>를 받습니다. 협동 주화는 위험도로는 늘지 않습니다.
      </P>
      <H3>개인 보스 위험도</H3>
      <P>
        한 번이라도 처치한 개인 보스는 소환할 때 <Em>위험도</Em>를 고를 수 있습니다(캐릭터 → 개척 노드 →
        흔적 보관함). 위험도는 보스마다 따로 기록하며, 위험도 N으로 처치하면 그 보스의 N+1이 열립니다.
        위험도마다 보스 체력이 {Math.round(UNEXPLORED_BOSS_RISK_HP_STEP * 100)}%, 공격·방어 등 능력치 배율이{" "}
        {Math.round(UNEXPLORED_BOSS_RISK_STAT_STEP * 100)}%씩 오릅니다. 소환석과 세션 시간(24시간)은 같고, 시간 안에
        처치하지 못하면 소환석만 잃습니다.
      </P>
      <Table
        head={["보상", "위험도마다", `위험도 ${UNEXPLORED_BOSS_RISK_REWARD_CAP}`]}
        rows={[
          ["우두머리 핵", "+1개", `${riskBossCoreCount(UNEXPLORED_BOSS_RISK_REWARD_CAP)}개`],
          [
            "고유 장비 최소 품질",
            `+${UNEXPLORED_BOSS_RISK_QUALITY_STEP_PCT}%`,
            `${riskMinimumQualityPct(UNEXPLORED_BOSS_RISK_REWARD_CAP)}% 이상`,
          ],
          [
            `가장 드문 고유 장비(기본 ${UNEXPLORED_BOSS_JACKPOT_BASE_PCT}%)`,
            `+${UNEXPLORED_BOSS_RISK_JACKPOT_STEP_PCT}%p`,
            `${Math.round(riskJackpotChancePct(UNEXPLORED_BOSS_RISK_REWARD_CAP) * 10) / 10}%`,
          ],
        ]}
        caption={`보상은 위험도 ${UNEXPLORED_BOSS_RISK_REWARD_CAP}까지 오르고 그 위는 기록용입니다. 다른 고유 장비의 확률과 군 재료는 그대로입니다. 여섯 보스의 최고 처치 위험도 합계 ${Object.keys(UNEXPLORED_BOSS_RISK_TITLE_IDS).join(" · ")}에 칭호(${Object.values(UNEXPLORED_BOSS_RISK_TITLE_IDS).map((titleId) => TITLES[titleId]?.name ?? titleId).join(", ")})를 받고, 랭킹의 심층 단계 탭에서 순위를 볼 수 있습니다.`}
      />
      <H3>최종 우두머리: {UNEXPLORED_FINAL_BOSS.name}</H3>
      <P>
        여섯 개인 보스를 각각 한 번 이상 처치하면 흔적 보관함에서 <Em>{UNEXPLORED_FINAL_BOSS.name}</Em>을 소환할 수
        있습니다. 소환석은 우두머리 핵 {UNEXPLORED_FINAL_BOSS_STONE_COST.bossCore}개와 골드{" "}
        {UNEXPLORED_FINAL_BOSS_STONE_COST.gold.toLocaleString()}으로 만들며(장비 해방의 제작 할인 적용), 탐사 노드 조건은
        없습니다. 소환석은 여섯 보스를 다 잡기 전에도 만들고 거래할 수 있지만, 쓰는 조건은 산 사람에게도
        같습니다.
      </P>
      <UL>
        <li>
          세션 체력은 {UNEXPLORED_FINAL_BOSS.sharedMaxHp.toLocaleString()}이고 여섯 구간으로 나뉩니다. 구간마다{" "}
          {UNEXPLORED_FINAL_BOSS_SEGMENT_ORDER.map((bossId) => UNEXPLORED_BOSSES[bossId].name).join(", ")} 순서로 그 보스의
          능력치와 스킬로 싸웁니다. 여섯 보스의 고유 기믹(추적, 독혈 폭발, 빙결, 방벽, 조준 붕괴, 부활)은
          쓰지 않습니다.
        </li>
        <li>
          혼자 싸우는 개인 보스이며 위험도 규칙과 세션 시간(24시간)은 다른 개인 보스와 같습니다. 다만{" "}
          {UNEXPLORED_FINAL_BOSS.name}은 위험도 {UNEXPLORED_FINAL_BOSS_RISK_MAX}까지 고를 수 있습니다(다른 개인 보스는{" "}
          {UNEXPLORED_BOSS_RISK_MAX}까지).
        </li>
        <li>
          처치하면 <Em>SP 열매 VII</Em>를 {FINAL_BOSS_FRUIT_BASE_PCT}% 확률로 얻습니다. 위험도 {FINAL_BOSS_FRUIT_STEEP_RISK}까지는
          1마다 {FINAL_BOSS_FRUIT_PER_RISK_PCT}%p씩, 그 위로는 1마다 {FINAL_BOSS_FRUIT_PER_HIGH_RISK_PCT}%p씩 올라 위험도{" "}
          {FINAL_BOSS_FRUIT_RISK_CAP}에서 {finalBossFruitChancePct(FINAL_BOSS_FRUIT_RISK_CAP)}%가 됩니다.{" "}
          {FINAL_BOSS_FRUIT_PITY}번 연속으로 얻지 못하면 다음 처치에서 확정으로 얻고, 얻으면 횟수가 0으로 돌아갑니다.
        </li>
        <li>
          위험도를 처음 넘을 때마다 <Em>룬 조각 {FINAL_BOSS_LADDER_FRAGMENTS}개</Em>를 한 번씩 받습니다.{" "}
          {FINAL_BOSS_LADDER_MILESTONE_EVERY}단계마다는 {FINAL_BOSS_LADDER_MILESTONE_FRAGMENTS}개(상급 룬 제작 한 번 분량)이고,
          위험도 {Object.keys(FINAL_BOSS_LADDER_TITLES).join(", ")}을 처음 넘으면 칭호를 받습니다. 위험도는 처치한 최고
          위험도의 다음 단계까지만 고를 수 있어 한 번에 한 단계씩 오릅니다.
        </li>
        <li>
          SP 열매 VII는 사용 시 최대 SP +1, 사용 한도 {SP_FRUIT[7].useCap}회이며 거래할 수 있습니다. 우두머리 핵, 고유
          장비, 군 재료는 주지 않습니다.
        </li>
        <li>첫 처치에 칭호와 HP 성장 단계 하나가 열립니다(스탯과 성장 항목 참고).</li>
      </UL>
      <H2>난이도 노드와 최대 난이도</H2>
      <P>
        난이도를 올리고 보상을 주는 노드는 기본 {UNEXPLORED_BASE_DIFFICULTY}단에서 최대 {UNEXPLORED_MAX_DIFFICULTY}단까지만 반영됩니다.
        최대 난이도는 탐사망 위쪽에서 {UNEXPLORED_MIN_DIFFICULTY_CAP}단부터 {UNEXPLORED_MAX_DIFFICULTY}단 사이로 직접 고를 수 있고,
        프리셋마다 따로 기억합니다. 바꾸는 데 골드는 들지 않습니다.
        먼저 찍은 노드부터 난이도를 채우고, 최대 난이도를 넘겨 찍은 노드는 경로만 연결하며
        보상은 적용되지 않습니다. 이런 노드는 탐사망에서 점선 테두리로 표시됩니다.
        반영 순서는 노드 상세에서 바꿀 수 있습니다. 점선 노드에서 <Em>먼저 반영</Em>을 누르면
        그 노드부터 채우고, 반영된 노드에서 <Em>후순위로 미루기</Em>를 누르면 가장 나중에 채웁니다.
        노드를 반환하지 않으므로 골드가 들지 않습니다.
        난이도가 붙지 않은 보상 노드는 최대 난이도에서도 그대로 쌓입니다.
      </P>
      <H2>던전 심층 단계</H2>
      <P>
        폭풍 원정과 태초의 성소를 한 번이라도 완주하면 그 던전의 <Em>심층 1단계</Em>가 열립니다.
        한 단계를 실전으로 완주하면 다음 단계가 열리고, 상한은 없습니다. 출발할 때 열린 단계 가운데
        원하는 단계를 고릅니다. 적의 깊이는 단계마다 {DEEP_STAGE_DEPTH_STEP}씩 높아지며, 태초의 성소
        심층은 하드 위에 더해집니다(하드로만 입장). 입장 횟수는 지금의 하루 3회를 같이 쓰고,
        전리품과 문장 보상은 심층이 아닐 때와 같습니다.
      </P>
      <UL>
        <li>
          심층 단계를 실전으로 완주할 때마다 <Em>심층 증표</Em>를 {DEEP_TOKEN_BASE} + {DEEP_TOKEN_PER_STAGE} × 단계만큼
          받습니다. 증표는 거래할 수 없습니다. 두 던전 모두 연습 모드에서는 증표와 기록이 없습니다.
        </li>
        <li>
          패배하면 지금처럼 그 탐험의 임시 전리품을 잃지만, 완주한 단계 기록은 내려가지 않습니다.
        </li>
        <li>
          던전별 최고 완주 단계 {DEEP_STAGE_TITLE_STAGES.join(" · ")}단계에 칭호를 받습니다(
          {DEEP_STAGE_TITLE_NAMES.join(", ")}). 랭킹의 심층 단계 탭에서 던전별 순위를 볼 수 있습니다.
        </li>
      </UL>
      <H3>심층 교환소</H3>
      <P>
        전투 → 던전의 <Em>심층 교환소</Em>에서 심층 증표와 골드를 함께 내고 재료를 받습니다. 한도는
        매주 월요일 00:00에 초기화됩니다.
      </P>
      <Table
        head={["품목", "증표", "골드", "주간 한도"]}
        rows={DEEP_SHOP_ENTRIES.map((entry) => [
          entry.count > 1 ? `${entry.name} ${entry.count}개` : entry.name,
          `${entry.tokenCost.toLocaleString("ko-KR")}개`,
          `${entry.goldCost.toLocaleString("ko-KR")} G`,
          `${entry.weeklyLimit}회`,
        ])}
      />
      <H2>탐사 등급</H2>
      <P>
        탐사 경험치로 받는 탐사 포인트 {EXPLORATION_MAX_XP_POINTS}개를 모두 채운 뒤에도 탐사 경험치는
        계속 쌓여 <Em>탐사 등급</Em>이 오릅니다. 탐사 경험치는 지금처럼 100레벨 사냥에서 이길 때마다
        1씩 쌓이고, {EXPLORATION_GRADE_XP.toLocaleString()}마다 1등급입니다. 등급에는 상한이 없고
        재전직해도 남습니다. 등급과 다음 등급까지의 경험치는 캐릭터 → 개척 노드 위쪽에서 확인합니다.
      </P>
      <Table
        head={["보상", "받는 등급", "내용"]}
        rows={[
          [
            "탐사 포인트 +1",
            `${EXPLORATION_GRADE_POINT_GRADES.join(" · ")} …`,
            "받을 때마다 다음 간격이 5등급씩 늘어납니다. 모든 프리셋에 함께 적용됩니다.",
          ],
          [
            "탐사망 프리셋 칸",
            PRESET_UNLOCK_GRADES.map((grade) => `${grade}등급`).join(" · "),
            `기본 ${UNEXPLORED_PRESET_UNLOCK_GRADES.length - PRESET_UNLOCK_GRADES.length}칸에서 한 칸씩 늘어납니다.`,
          ],
          [
            "흔적 보관 상한",
            TRACE_CAP_UPGRADES.map((tier) => `${tier.grade}등급`).join(" · "),
            `군마다 ${UNEXPLORED_TRACE_CAP_TIERS[0].cap.toLocaleString()}개에서 ${TRACE_CAP_UPGRADES.map((tier) => `${tier.cap.toLocaleString()}개`).join(", ")}로 늘어납니다.`,
          ],
          [
            "칭호",
            Object.keys(EXPLORATION_GRADE_TITLE_IDS).map((grade) => `${grade}등급`).join(" · "),
            Object.values(EXPLORATION_GRADE_TITLE_IDS)
              .map((titleId) => TITLES[titleId]?.name ?? titleId)
              .join(", "),
          ],
        ]}
        caption="등급이 오르면 알림으로 알려 드립니다. 랭킹의 탐사 등급 탭에서 순위를 볼 수 있습니다."
      />
    </>
  );
}
