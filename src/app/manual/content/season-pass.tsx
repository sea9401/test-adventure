import { GROWTH_LEAP_SALE_END_KST } from "@/adventure/data/v2/growthLeap";
import {
  ADVENTURE_COIN_FIXED_GOODS,
  ADVENTURE_COIN_RANDOM_POOL,
  ADVENTURE_COIN_RANDOM_SLOTS,
  ADVENTURE_COIN_SHOP_REFRESH_COSTS,
  adventureCoinSeasonTitleGood,
} from "@/adventure/data/v2/adventureCoinShop";
import {
  WEEKLY_PARTICIPATION_COINS,
  WEEKLY_PARTICIPATION_GOALS,
  WEEKLY_PARTICIPATION_MAX,
  WEEKLY_RANK_BONUS,
  type WeeklyCoinContent,
} from "@/adventure/data/v2/adventureCoinWeekly";
import { adventureRewardLabel } from "@/adventure/data/v2/adventureRewards";
import { EMBLEM_GRADE_PCT, EMBLEM_KINDS } from "@/adventure/data/v2/emblems";
import {
  ADVENTURE_COIN_PRODUCT_IDS,
  MUSEUN_CASH_ITEMS,
  SEASON_PASS_PREMIUM_PRICE,
} from "@/adventure/data/v2/museunCashItems";
import {
  SEASON_PASS_CLAIM_GRACE_MS,
  SEASON_PASS_MAIN_LEVELS,
  SEASON_PASS_MAX_LEVEL,
  SEASON_PASS_QUEST_XP,
  SEASON_PASS_FIRST_SEASON_WEEKS,
  SEASON_PASS_WEEKS,
  SEASON_PASS_XP_PER_LEVEL,
  seasonPassFirstStartsAt,
  seasonPassRewards,
  type SeasonPassTrack,
} from "@/adventure/data/v2/seasonPass";
import { SEASON_PASS_VETERAN_JOB_TIER } from "@/adventure/data/v2/seasonPassNewbie";
import { H2, H3, P, UL, Em, Table } from "./primitives";

const VETERAN_TIER_LABEL = `${SEASON_PASS_VETERAN_JOB_TIER}차`;

const count = (n: number) => n.toLocaleString("ko-KR");

function kstDate(ms: number): string {
  const date = new Date(ms + 9 * 60 * 60 * 1000);
  return `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`;
}
const FIRST_SEASON_DATE = kstDate(seasonPassFirstStartsAt());
const GROWTH_LEAP_SALE_END_DATE = kstDate(Date.parse(`${GROWTH_LEAP_SALE_END_KST}T00:00:00+09:00`));

const CONTENT_ROWS: Record<WeeklyCoinContent, { title: string; goal: (n: number) => string; rank: string }> = {
  raid: { title: "길드 토벌전", goal: (n) => `공격 ${n}회`, rank: "길드 순위" },
  arena: { title: "아레나", goal: (n) => `랭크전 ${n}판`, rank: "개인 순위" },
  tower: { title: "숙련의 탑", goal: (n) => `이번 주 최고 ${n}층`, rank: "개인 순위" },
  festival: { title: "생활 축제", goal: (n) => `납품 ${n}회`, rank: "개인 순위" },
};

function rankText(tiers: readonly { maxRank: number; coins: number }[]): string {
  let from = 1;
  return tiers
    .map((tier) => {
      const range = from === tier.maxRank ? `${from}위` : `${from}~${tier.maxRank}위`;
      from = tier.maxRank + 1;
      return `${range} ${count(tier.coins)}`;
    })
    .join(", ");
}

// 값과 이름은 시즌마다 같다. 첫 시즌의 칭호 상품에서 읽는다.
const SEASON_TITLE_GOOD = adventureCoinSeasonTitleGood("s1", "season_pass_1")!;
const REFRESH_COSTS = ADVENTURE_COIN_SHOP_REFRESH_COSTS.filter((cost) => cost > 0);
const TRADEABLE_FIXED = ADVENTURE_COIN_FIXED_GOODS.filter((good) => good.tradeable).map(
  (good) => good.name.replace(/ [\d,]+(개|장)$/, ""),
);
const RANDOM_CHANCE_PCT = (
  (ADVENTURE_COIN_RANDOM_SLOTS / ADVENTURE_COIN_RANDOM_POOL.length) *
  100
).toFixed(1);

/** 경제 항목에 들어가는 모험 주화, 주화 상점, 품질 재굴림권 안내. */
export function AdventureCoinManual() {
  return (
    <>
      <H2>모험 주화와 주화 상점</H2>
      <P>
        <Em>모험 주화</Em>는 주간 콘텐츠와 시즌 패스로 모으는 재화입니다. 계정에
        귀속되어 거래하거나 선물할 수 없고, 시즌이 끝나도 남습니다. 마을의{" "}
        <Em>주화 상점</Em>에서 씁니다.
      </P>

      <H3>주화를 얻는 곳</H3>
      <Table
        head={[
          "콘텐츠",
          `참여 보상 ${WEEKLY_PARTICIPATION_COINS[0]}`,
          `참여 보상 ${WEEKLY_PARTICIPATION_COINS[1]}`,
          "순위 보너스",
        ]}
        rows={(Object.keys(CONTENT_ROWS) as WeeklyCoinContent[]).map((content) => {
          const row = CONTENT_ROWS[content];
          const [first, second] = WEEKLY_PARTICIPATION_GOALS[content];
          return [
            row.title,
            row.goal(first),
            row.goal(second),
            `${row.rank} ${rankText(WEEKLY_RANK_BONUS[content])}`,
          ];
        })}
        caption={`참여 보상은 콘텐츠마다 한 주에 ${WEEKLY_PARTICIPATION_COINS[1]}까지, 네 곳을 합쳐 ${count(WEEKLY_PARTICIPATION_MAX)}까지입니다. 순위 보너스는 참여 보상에 더해 받습니다.`}
      />
      <UL>
        <li>
          한 주는 월요일 0시에 바뀝니다. 조건을 채운 참여 보상은 주화 상점을 열 때
          들어오고, 열지 않았어도 월요일 0시 정산 때 들어옵니다.
        </li>
        <li>
          순위 보너스는 월요일 0시 정산 때 그 주의 마지막 순위로 들어옵니다. 길드
          토벌전은 길드 순위로 정해지고 그 주에 공격한 길드원이 각자 받습니다.
        </li>
        <li>
          숙련의 탑 순위는 그 주 최고 층이 높은 순이고, 층이 같으면 그 층을 가장 짧은
          전투 시간(틱)에 깬 기록이 앞섭니다. 같은 층을 더 짧은 시간에 다시 깨면 기록이
          바뀝니다.
        </li>
        <li>
          시즌 패스 단계 보상으로도 주화를 받습니다. 모자란 주화는 무슨 코인
          상점에서 살 수 있습니다.
        </li>
      </UL>

      <H3>주화 상점</H3>
      <Table
        head={["고정 상품", "값", "진열마다 살 수 있는 수"]}
        rows={[
          ...ADVENTURE_COIN_FIXED_GOODS.map((good) => [
            good.name,
            `${count(good.price)}주화`,
            `${good.stock}`,
          ]),
          [SEASON_TITLE_GOOD.name, `${count(SEASON_TITLE_GOOD.price)}주화`, "계정당 1개"],
        ]}
        caption="시즌 한정 칭호는 시즌마다 바뀌고, 그 시즌 동안에만 살 수 있습니다."
      />
      <UL>
        <li>
          진열은 매일 0시에 새로 찹니다. 새로고침하면 고정 상품의 재고가 다시 차고
          오늘의 상품이 새로 뽑힙니다. 그날 첫 새로고침은 무료이고, 이후{" "}
          {REFRESH_COSTS.join(", ")}주화가 듭니다. {REFRESH_COSTS[REFRESH_COSTS.length - 1]}
          주화부터는 값이 더 오르지 않습니다.
        </li>
        <li>
          고정 상품으로 받은 아이템은 계정에 귀속됩니다.{" "}
          {TRADEABLE_FIXED.join(", ")}만은 일반 재료라 거래할 수 있습니다.
        </li>
        <li>
          문장 상자는 열면 문장 {EMBLEM_KINDS.length}종 가운데 하나가 같은 확률로
          나오고, 등급은 1등급 {EMBLEM_GRADE_PCT.normal[1]}%, 2등급{" "}
          {EMBLEM_GRADE_PCT.normal[2]}%, 3등급 {EMBLEM_GRADE_PCT.normal[3]}%입니다.
        </li>
      </UL>
      <Table
        head={["오늘의 상품 후보", "값"]}
        rows={ADVENTURE_COIN_RANDOM_POOL.map((good) => [
          good.name,
          `${count(good.price)}주화`,
        ])}
        caption={`진열마다 후보 ${ADVENTURE_COIN_RANDOM_POOL.length}종 가운데 서로 다른 ${ADVENTURE_COIN_RANDOM_SLOTS}종이 같은 확률로 뽑힙니다. 한 후보가 한 진열에 나올 확률은 ${RANDOM_CHANCE_PCT}%입니다. 오늘의 상품은 일반 재료라 거래할 수 있고, 진열마다 한 번씩 살 수 있습니다.`}
      />

      <H3>품질 재굴림권</H3>
      <UL>
        <li>
          가방에서 장비를 눌러 나오는 창에서 씁니다. 장비 하나의 위력과 옵션을{" "}
          <Em>지금 품질 이상에서만</Em> 다시 굴립니다. 각 능력치가 지금 품질의
          위치부터 최고값 사이에서 같은 확률로 나옵니다.
        </li>
        <li>
          결과 품질이 지금보다 낮게 계산되면 지금 굴림을 그대로 둡니다. 이때도
          재굴림권은 쓰입니다.
        </li>
        <li>
          품질 100%인 장비에는 쓸 수 없습니다. 품질이 표시되지 않는 장비에도 쓸 수
          없으며, 이 경우 재굴림권은 쓰이지 않습니다.
        </li>
        <li>강화 단계와 마법부여는 그대로 남습니다.</li>
      </UL>

      <H3>무슨 코인 상점의 주화 상품</H3>
      <P>
        무슨 코인 상점의 모험 주화 탭에서{" "}
        {ADVENTURE_COIN_PRODUCT_IDS.map((id) => MUSEUN_CASH_ITEMS[id].name).join(", ")}
        을 팝니다. 무슨 코인 1개에 주화 1개입니다. 시즌 패스 프리미엄과 모험 주화
        상품은 선물할 수 없습니다.
      </P>
      <P>
        성장 도약 패키지는 {GROWTH_LEAP_SALE_END_DATE}부터 판매하지
        않습니다. 그 전에 산 패키지의 성장 도약 의뢰는 그대로 진행됩니다. 새로
        시작한 모험가의 따라잡기 보상은 시즌 패스의 신규 모험가 줄로 옮겨집니다.
      </P>
    </>
  );
}

function cycleRow(track: Extract<SeasonPassTrack, "basic" | "premium">): string {
  return [1, 2, 3, 4, 5]
    .map((level) =>
      seasonPassRewards(track, level)
        .items.filter((reward) => reward.kind !== "adventure_support_days")
        .map(adventureRewardLabel)
        .join(", "),
    )
    .join(" → ");
}

function trackCoins(track: SeasonPassTrack): number {
  let coins = 0;
  for (let level = 1; level <= SEASON_PASS_MAX_LEVEL; level += 1) {
    coins += seasonPassRewards(track, level).coins;
  }
  return coins;
}

/** 퀘스트 항목에 들어가는 시즌 패스 안내. */
export function SeasonPassManual() {
  const tail = SEASON_PASS_MAIN_LEVELS + 1;
  const newbie = seasonPassRewards("newbie", 5).items.map(adventureRewardLabel);
  return (
    <>
      <H2>시즌 패스</H2>
      <P>
        일일·주간 퀘스트를 채우면 시즌 패스 경험치가 쌓이고, 단계가 오를 때마다
        보상을 받습니다. 홈과 퀘스트 화면의 <Em>시즌 패스</Em>에서 확인합니다.
        첫 시즌은 {FIRST_SEASON_DATE} 0시에 시작해 시작 주를 여유 주로 더한{" "}
        {SEASON_PASS_FIRST_SEASON_WEEKS}주 동안 이어지고, 그 뒤 시즌은 {SEASON_PASS_WEEKS}주마다 쉬는
        주 없이 이어집니다.
      </P>
      <UL>
        <li>
          일일 퀘스트 하나를 채우면 경험치 {SEASON_PASS_QUEST_XP.daily}, 주간 퀘스트
          하나를 채우면 경험치 {SEASON_PASS_QUEST_XP.weekly}을 얻습니다. 경험치{" "}
          {SEASON_PASS_XP_PER_LEVEL}마다 한 단계 오르고 {SEASON_PASS_MAX_LEVEL}단계가
          마지막입니다.
        </li>
        <li>
          보상은 시즌 패스 화면의 <Em>모두 받기</Em>로 받습니다. 받은 아이템은
          계정에 귀속됩니다.
        </li>
        <li>
          시즌이 끝나면 단계는 처음으로 돌아갑니다. 받지 않은 보상은 시즌이 끝난 뒤{" "}
          {SEASON_PASS_CLAIM_GRACE_MS / 86_400_000}일 안에 받아야 합니다. 모은 주화는
          시즌이 끝나도 남습니다.
        </li>
      </UL>
      <Table
        head={["줄", `1~${SEASON_PASS_MAIN_LEVELS}단계(단계마다)`, `${tail}~${SEASON_PASS_MAX_LEVEL}단계(단계마다)`, "시즌 주화 합계"]}
        rows={[
          [
            "기본",
            `주화 ${seasonPassRewards("basic", 1).coins}과 아이템 하나`,
            `주화 ${seasonPassRewards("basic", tail).coins}`,
            count(trackCoins("basic")),
          ],
          [
            "프리미엄",
            `주화 ${seasonPassRewards("premium", 1).coins}과 아이템 하나`,
            `주화 ${seasonPassRewards("premium", tail).coins}`,
            count(trackCoins("premium")),
          ],
        ]}
        caption={`아이템은 다섯 단계마다 같은 순서로 돕니다. ${cycleRow("basic")}`}
      />
      <UL>
        <li>
          프리미엄 줄은 기본 줄에 더해 받습니다. 아이템 순서는 기본 줄과 같고, 25단계와
          50단계에서는 문장 상자 대신 품질 재굴림권 1장을 받습니다. 1단계와 26단계에서는
          월간 모험 지원 7일을 함께 받으며, 이미 쓰고 있는 지원 기간 뒤에 이어집니다.
        </li>
        <li>
          프리미엄 패스는 무슨 코인 상점에서 {count(SEASON_PASS_PREMIUM_PRICE)} 무슨
          코인에 시즌마다 한 번 살 수 있습니다. 시즌 중간에 사도 지나온 단계의 프리미엄
          보상을 모두 받습니다. 선물할 수 없습니다.
        </li>
        <li>
          <Em>신규 모험가 줄</Em>은 그 시즌에 처음 접속했을 때{" "}
          {VETERAN_TIER_LABEL} 직업을 아직 열지 않은 계정에 열립니다. 1~
          {SEASON_PASS_MAIN_LEVELS}단계에서 단계마다 {newbie[0]}를 더 받고, 5단계마다{" "}
          {newbie.slice(1).join(", ")}를 함께 받습니다. 시즌 도중에{" "}
          {VETERAN_TIER_LABEL} 직업을 열어도 그 시즌 동안은 유지됩니다.
        </li>
      </UL>
    </>
  );
}
