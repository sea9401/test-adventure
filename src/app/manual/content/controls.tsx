import {
  ADVENTURE_SUPPORT_PASS,
  PREMIUM_ADVENTURE_SUPPORT_PASS,
} from "@/adventure/data/v2/adventureSupport";
import { MASTERY_TOWER_DAILY_ENTRY_STAMINA_COST } from "@/adventure/data/v2/masteryTower";
import { MUSEUN_COSMETIC_ACCESS_DAYS } from "@/adventure/data/v2/museunCosmetics";
import { EMBLEM_GRADE_PCT, EMBLEM_KINDS } from "@/adventure/data/v2/emblems";
import {
  BINGO_BOARD_COINS,
  BINGO_BOARD_EMBLEM_BOXES,
  BINGO_BOARDS,
  BINGO_CELL_COINS,
  BINGO_COIN_NAME,
  BINGO_LINE_COINS,
  BINGO_MILESTONES,
  BINGO_NEWYEAR_STARTS_AT,
  BINGO_SHOP_ENDS_AT,
  BINGO_SHOP_ITEMS,
  BINGO_TASKS,
  BINGO_TASKS_END_AT,
} from "@/adventure/data/v2/christmasBingo";
import {
  WINTER_BATTLE_COIN_TIERS,
  WINTER_BATTLE_COINS_DAILY_MAX,
  WINTER_DAILY_DICE_MAX,
  WINTER_LAP_COINS,
  WINTER_MILESTONES,
  WINTER_QUEST_DICE_DAILY_CAP,
  WINTER_ROLLING_ENDS_AT,
  WINTER_SHOP_ENDS_AT,
  WINTER_SHOP_ITEMS,
  WINTER_TILE_COIN_VALUES,
  WINTER_TILES,
} from "@/adventure/data/v2/winterBoard";
import { READ_NOTIFICATION_KEEP_MS } from "@/lib/v2-notification-config";
import {
  SANTA_RAID_DAILY_ATTACKS,
  SANTA_RAID_ENDS_AT,
  SANTA_RAID_FIRST_STAGE_HP_EOK,
  SANTA_RAID_SACKS_PER_KILL,
  SANTA_RAID_STAGE_STEP_HP_EOK,
  SANTA_RAID_STARTS_AT,
} from "@/adventure/data/v2/santaRaid";
import { SANTA_GIFT_SACK_POTIONS, santaGiftBonusOdds } from "@/adventure/data/v2/santaGiftSack";
import { H2, H3, P, UL, Em, Table, Note } from "./primitives";

const winterDay = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
});
// 종료 시각은 다음 날 0시라, 그 직전의 날짜가 마지막 날이다.
const WINTER_ROLLING_LAST_DAY = winterDay.format(WINTER_ROLLING_ENDS_AT - 1);
const WINTER_SHOP_LAST_DAY = winterDay.format(WINTER_SHOP_ENDS_AT - 1);
const BINGO_CHRISTMAS_LAST_DAY = winterDay.format(BINGO_NEWYEAR_STARTS_AT - 1);
const SANTA_RAID_FIRST_DAY = winterDay.format(SANTA_RAID_STARTS_AT);
const SANTA_RAID_LAST_DAY = winterDay.format(SANTA_RAID_ENDS_AT - 1);
const SANTA_RAID_START_HOUR = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "numeric",
  hourCycle: "h23",
}).format(SANTA_RAID_STARTS_AT);
const BINGO_NEWYEAR_FIRST_DAY = winterDay.format(BINGO_NEWYEAR_STARTS_AT);
const BINGO_TASKS_LAST_DAY = winterDay.format(BINGO_TASKS_END_AT - 1);
const BINGO_SHOP_LAST_DAY = winterDay.format(BINGO_SHOP_ENDS_AT - 1);
// 크리스마스 판의 칸 순서대로 과제를 적는다(가운데 무료 칸 제외).
const BINGO_TASK_ROWS = BINGO_BOARDS.christmas.flatMap((cell) =>
  cell === "free" ? [] : [[BINGO_TASKS[cell].label, BINGO_TASKS[cell].task]],
);

export function ControlsContent() {
  return (
    <>
      <H2>화면 구성</H2>
      <P>
        화면은 <Em>상단바·메인 탭·본문</Em>으로 나뉩니다. 왼쪽 위 홈 아이콘과
        메인 탭은 화면에 남아 있으며, 탭이나 카드를 누르면 본문이 바뀝니다.
      </P>
      <P>
        휴대폰에서는 메인 탭이 <Em>화면 아래 메뉴 바</Em>에 있고 맨 왼쪽에 홈
        탭이 있습니다. 탭을 누르면 하위 메뉴가 바 위로 펼쳐지고, 항목을 누르면 바로
        그 화면으로 이동합니다. PC에서는 메인 탭이 상단바 옆에 있습니다.
      </P>

      <H2>홈 아이콘과 메인 탭 5개</H2>
      <Table
        head={["메뉴", "역할"]}
        rows={[
          [
            <Em key="a">홈 아이콘</Em>,
            "캐릭터 요약, 오늘의 모험 체크, 퀘스트 보상, 핫타임·공지·게시판·랭킹 위젯.",
          ],
          [<Em key="b">전투</Em>, "사냥터·협동 보스·아레나·대련장·숙련의 탑·원정."],
          [<Em key="c">마을</Em>, "모험가 협회·치료소·은행·통합 교환소·대장간."],
          [<Em key="l">생활</Em>, "생활 지도·생활 의뢰·조합 작업장·농장·낚시·주방."],
          [
            <Em key="d">캐릭터</Em>,
            "내 정보·인벤토리·스킬·전투 프리셋·퀘스트·성장의 신전·모험의 서·트로피 전시대.",
          ],
          [<Em key="e">길드</Em>, "길드 창단·가입과 길드원·연구·공동 시설 운영."],
        ]}
      />
      <P>
        <Em>광장</Em>(게시판·소식·거래소·우편함·랭킹)은 상단바 오른쪽{" "}
        <Em>메뉴(☰)</Em> 안에 있습니다.
      </P>

      <H2>상단바</H2>
      <UL>
        <li>
          <Em>홈 아이콘 (좌측, PC)</Em>: 누르면 홈 화면으로 돌아갑니다. 휴대폰에서는
          아래 메뉴 바의 홈 탭을 씁니다.
        </li>
        <li>
          <Em>생활 상태</Em>: 진행 중인 벌목·채광 또는 낚시 상태를 보여 주며,
          누르면 해당 작업 화면으로 이동합니다.
        </li>
        <li>
          <Em>스태미나</Em>: 현재치와 최대치를 보여 줍니다. 누르면 스태미나
          회복약을 여러 개 선택해 사용할 수 있습니다. 처음에는 최대치까지 채우는
          데 필요한 개수가 제안되며, 남아 있던 스태미나에 회복량이 그대로 더해집니다.
        </li>
        <li>
          <Em>알림</Em>: 일반 알림과 아직 수령하지 않은 우편을 합쳐 보여줍니다.
          종을 누르면 최근 항목을 확인하거나 전체 알림·우편함으로 이동할 수 있습니다.
          확인한 알림도 전체 알림 화면에는 {READ_NOTIFICATION_KEEP_MS / 3_600_000}시간 동안 남습니다.
        </li>
        <li>
          <Em>채팅</Em>: 전체·길드·사용자 채팅방과 시스템 알림.
        </li>
        <li>
          <Em>메뉴 (☰)</Em>: 게시판·우편함·거래소·랭킹·전체 소식, 이벤트,
          꾸미기, 게임 안내서, 환경 설정, 건의사항과 로그아웃.
        </li>
      </UL>

      <H2>화면 전환</H2>
      <P>
        메인 탭의 카드를 누르면 세부 화면으로 들어갑니다. 왼쪽 위{" "}
        <Em>← 뒤로</Em> 또는 브라우저의 뒤로가기를 사용하면 이전 화면으로
        돌아옵니다.
      </P>

      <H2>홈 화면 구성과 알림</H2>
      <P>
        <Em>메뉴(☰) → 환경 설정 → 홈 화면 구성</Em>에서 홈 위젯의 순서를
        바꾸거나 쓰지 않는 항목을 숨길 수 있습니다. 캐릭터·스태미나·퀘스트·오늘의
        모험 체크·핫타임·공지·최근 게시글·랭킹 위젯을 조정하며, 기본 배치로
        되돌릴 수도 있습니다.
      </P>
      <P>
        같은 화면의 <Em>콘텐츠 알림 표시</Em>를 끄면 전투·마을·생활 메뉴와 하위
        콘텐츠의 노란 알림 점이 숨겨집니다. 활동 자체나 보상 진행이 중단되는 것은
        아니며, 표시만 바뀝니다.
      </P>

      <H2>화면 모드</H2>
      <P>
        상단의 <Em>메뉴(☰) → 환경 설정</Em>에서 아래 화면 모드를 선택할 수
        있습니다.
      </P>
      <UL>
        <li>
          <Em>라이트·다크 모드</Em>: 화면의 기본 명암을 바꿉니다.
        </li>
        <li>
          <Em>화면 스타일</Em>: 클래식과 금빛 중에서 고릅니다. 금빛은 따뜻한
          바탕에 명조 제목과 금색 버튼을 씁니다.
        </li>
        <li>
          <Em>기본 모드</Em>: 장면 배경과 프로필·닉네임 꾸미기를 모두 표시합니다.
        </li>
        <li>
          <Em>배경 숨김</Em>: 장면 배경만 끄고 화려한 프로필·닉네임 연출은
          그대로 유지합니다.
        </li>
        <li>
          <Em>은신 모드</Em>: 장면 배경과 화려한 프로필·닉네임 연출을 모두
          숨기고, 화면을 중립적인 스프레드시트 형태로 바꿉니다. 채팅·우편과 길드
          목록·기록의 이름 앞 작은 프사, 주화 상점과 무슨 코인 상점의 상품 그림도 숨깁니다. 기능을 구분하는 장비·음식 같은
          아이콘은 그대로 유지됩니다.
        </li>
        <li>
          <Em>터미널 모드</Em>: 검은 배경과 모노스페이스 글꼴을 사용하고 이미지,
          그림자, 둥근 모서리와 애니메이션을 최소화해 업무용 콘솔처럼 표시합니다.
          기능에 필요한 아이콘과 이미지는 어둡고 단색에 가깝게 남겨 두고,
          채팅·우편과 길드 목록·기록의 이름 앞 작은 프사, 주화 상점과 무슨 코인 상점의 상품
          그림은 숨깁니다.
        </li>
        <li>
          <Em>사냥터 그림</Em>: 화면 모드와 따로 사냥터 목록의 지역 그림만
          켜고 끌 수 있습니다.
        </li>
        <li>
          선택한 모드는 현재 브라우저에 저장되어 새로고침하거나 다시 접속해도
          유지됩니다. 환경 설정에서 다른 화면 모드를 누르면 즉시 표시가 바뀝니다.
        </li>
      </UL>

      <H2>이벤트</H2>
      <H3>출석 체크</H3>
      <P>
        상단 메뉴의 이벤트 화면은 출석 체크·게임 홍보·쿠폰 등록 탭으로 나뉩니다.
        출석 체크는 KST 기준 하루에 한 칸씩 누적되며, 빠진 날이 있어도 같은 달의
        진도는 유지됩니다. 오늘 보상을 아직 받지 않았다면 메뉴와 출석 탭에 빨간
        알림 표시가 나타납니다.
      </P>
      <UL>
        <li>
          보상 구성과 수량은 해당 월의 <Em>월별 출석판</Em>에서 확인할 수
          있습니다.
        </li>
        <li>
          <Em>마법부여서</Em>는 대장간 마법부여 작업대에서 골드 대신 1장을 써서
          마법부여 또는 재마법부여를 1회 진행합니다. 전체 이전에는 쓸 수 없습니다.
        </li>
        <li>
          <Em>문장 상자</Em>는 가방의 소모품에서 열면 문장 1개를 얻습니다. 종류는{" "}
          {EMBLEM_KINDS.length}종 중 무작위이고 등급은 1등급{" "}
          {EMBLEM_GRADE_PCT.normal[1]}%, 2등급 {EMBLEM_GRADE_PCT.normal[2]}%, 3등급{" "}
          {EMBLEM_GRADE_PCT.normal[3]}%입니다.
        </li>
        <li>마법부여서와 문장 상자는 계정 귀속이라 거래할 수 없습니다.</li>
      </UL>

      <H3>월간 모험 지원권</H3>
      <UL>
        <li>
          사용하면 이용 기간이 즉시 적용됩니다. 이미 이용 중이라면 남은 기간 뒤에
          이어집니다.
        </li>
        <li>
          지원권 적용 중에는 최대 스태미나 +
          {ADVENTURE_SUPPORT_PASS.staminaMaxBonus.toLocaleString("ko-KR")},
          스태미나 회복 속도 +{ADVENTURE_SUPPORT_PASS.staminaRegenBonusPct}%,
          일괄 사냥 최대 {ADVENTURE_SUPPORT_PASS.activeMaxHuntBatch}회, 거래소 등록 +
          {ADVENTURE_SUPPORT_PASS.marketplaceSlotBonus}개와 판매세{" "}
          {ADVENTURE_SUPPORT_PASS.marketplaceTaxRate * 100}% 혜택을 받습니다.
        </li>
        <li>
          지원권(일반·프리미엄) 적용 중에는 자동 벌목·채광이 끝난 뒤 이어서 시작할{" "}
          <Em>다음 작업 {ADVENTURE_SUPPORT_PASS.autoGatheringReservations}건</Em>을
          예약할 수 있습니다. 예약한 뒤에 이용 기간이 끝나도 이미 건 예약은 그대로
          이어집니다.
        </li>
        <li>
          지원권(일반·프리미엄) 적용 중에는 캐릭터 메뉴의 <Em>전투 프리셋</Em> 칸이{" "}
          {ADVENTURE_SUPPORT_PASS.combatPresetSlotBonus}개 더 열립니다. 이용 기간이
          끝나면 추가 칸에 저장해 둔 프리셋은 지워지지 않고 잠기며, 지원권을 다시
          쓰면 그대로 돌아옵니다. 잠긴 프리셋은 삭제만 할 수 있습니다. 계속 쓸
          프리셋은 이용 기간이 끝나기 전에 위에서 열 번째 안으로 옮겨 두면 잠기지
          않습니다.
        </li>
        <li>
          이용 기간이 끝나기 3일 전과 끝난 뒤에 알림 목록으로 한 번씩 알려 드립니다.
          끝난 뒤 7일 넘게 접속하지 않았다면 끝났다는 알림은 보내지 않습니다.
        </li>
        <li>
          <Em>월간 모험 지원권 프리미엄</Em>은 최대 스태미나 +
          {PREMIUM_ADVENTURE_SUPPORT_PASS.staminaMaxBonus.toLocaleString(
            "ko-KR",
          )}
          , 스태미나 회복 속도 +
          {PREMIUM_ADVENTURE_SUPPORT_PASS.staminaRegenBonusPct}%, 일괄 사냥 최대{" "}
          {PREMIUM_ADVENTURE_SUPPORT_PASS.activeMaxHuntBatch}회, 거래소 등록 +
          {PREMIUM_ADVENTURE_SUPPORT_PASS.marketplaceSlotBonus}개와 판매세{" "}
          {PREMIUM_ADVENTURE_SUPPORT_PASS.marketplaceTaxRate * 100}% 혜택을
          제공하고, 숙련의 탑 입장 스태미나{" "}
          {MASTERY_TOWER_DAILY_ENTRY_STAMINA_COST}을 받지 않습니다. 탑의 입장
          스태미나는 하루 첫 입장 때 한 번만 내므로, 프리미엄 이용 중에는 탑에서
          스태미나를 쓰지 않습니다. 사용할 때마다 꾸미기 30일 연장권{" "}
          {PREMIUM_ADVENTURE_SUPPORT_PASS.cosmeticExtensionGrant}개를 받으며,
          연장권은 설정 메뉴의 꾸미기에서 사용합니다. 일반 지원권과 혜택이 합쳐지지
          않고, 일반 지원권의 남은 기간은 프리미엄 이용 중 소모되지 않고 종료 뒤
          이어집니다.
        </li>
        <li>
          이용 기간이 끝나도 이미 올린 거래소 매물은 내려가지 않고 그대로
          진행됩니다. 새 매물은 진행 중인 매물이 기본 등록 수 아래로 줄어든 뒤에
          올릴 수 있습니다. 판매세는 등록할 때가 아니라 판매 대금이 정산될 때의
          지원권 상태로 계산합니다.
        </li>
      </UL>

      <H3>가짜 산타 토벌</H3>
      <P>
        이벤트 화면의 <Em>가짜 산타 토벌</Em> 탭에서 모든 모험가가 같은 가짜 산타를 공격합니다.{" "}
        {`${SANTA_RAID_FIRST_DAY} ${SANTA_RAID_START_HOUR}부터 ${SANTA_RAID_LAST_DAY} 밤까지입니다.`}
      </P>
      <UL>
        <li>
          <Em>공격</Em>: {`하루 ${SANTA_RAID_DAILY_ATTACKS}회이고 매일 0시에 다시 찹니다.`}{" "}
          스태미나와 지금 HP·MP는 쓰지 않습니다. 길드가 없어도 참여할 수 있습니다.
        </li>
        <li>
          <Em>체력</Em>:{" "}
          {`${SANTA_RAID_FIRST_STAGE_HP_EOK}억에서 시작해 한 번 처치할 때마다 ${SANTA_RAID_STAGE_STEP_HP_EOK}억씩 늘어납니다.`}{" "}
          남은 피해는 다음 단계로 넘어갑니다.
        </li>
        <li>
          <Em>보상</Em>:{" "}
          {`처치할 때마다 한 번이라도 공격한 모험가 모두에게 산타의 선물 주머니 ${SANTA_RAID_SACKS_PER_KILL}개를 우편으로 보냅니다.`}{" "}
          늦게 참여해도 그전에 처치된 단계 몫을 첫 공격 때 한꺼번에 받습니다.
        </li>
        <li>
          <Em>선물 주머니</Em>:{" "}
          {`가방의 소모품에서 열면 스태미나 회복약 ${SANTA_GIFT_SACK_POTIONS}개와 아래 보상 중 하나를 받습니다.`}{" "}
          이벤트가 끝난 뒤에도 열 수 있습니다.
        </li>
      </UL>
      <Table
        head={["추가 보상", "확률"]}
        rows={santaGiftBonusOdds().map((entry) => [
          entry.label,
          `${entry.percent.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%`,
        ])}
        caption="회복약, 마법부여서, 문장 상자는 계정 귀속입니다. 칭호를 이미 가졌다면 칭호 대신 다른 보상이 나옵니다."
      />

      <H3>크리스마스 빙고</H3>
      <P>
        이벤트 화면의 <Em>크리스마스 빙고</Em> 탭에서 스물다섯 칸짜리 빙고판을 채웁니다.{" "}
        {`크리스마스 판은 ${BINGO_CHRISTMAS_LAST_DAY}까지, 새해 판은 ${BINGO_NEWYEAR_FIRST_DAY}부터 ${BINGO_TASKS_LAST_DAY}까지이고, 받지 않은 보상과 교환소는 ${BINGO_SHOP_LAST_DAY}까지입니다.`}
      </P>
      <UL>
        <li>
          <Em>칸</Em>: 칸마다 과제가 하나씩 있고, 가운데는 접속하면 끝나는 무료 칸입니다.
          과제를 끝내면 {`${BINGO_COIN_NAME} ${BINGO_CELL_COINS}개`}가 바로 들어오고, 끝낸 칸은
          다시 풀리지 않습니다.
        </li>
        <li>
          <Em>빙고</Em>: 가로, 세로, 대각선으로 다섯 칸이 이어지면 한 줄입니다.{" "}
          {`한 줄마다 ${BINGO_COIN_NAME} ${BINGO_LINE_COINS}개, 판을 다 채우면 ${BINGO_BOARD_COINS.toLocaleString("ko-KR")}개와 문장 상자 ${BINGO_BOARD_EMBLEM_BOXES}개`}
          를 받습니다. 줄 보상과 판 완성 보상은 받기를 눌러야 지급됩니다.
        </li>
        <li>
          <Em>세는 때</Em>: 과제는 그 판에 처음 접속한 때부터 셉니다. 접속해 있으면 몇 분마다
          자동으로 반영되고, 그전에 해 둔 것은 세지 않습니다. 통발, 협동 보스, 숙련의 탑,
          일일 퀘스트 칸은 반영까지 조금 더 걸릴 수 있습니다.
          접속 칸은 월간 출석 체크와 따로, 게임에 접속한 날을 셉니다.
        </li>
        <li>
          <Em>새해 판</Em>: 같은 과제를 자리만 바꿔 처음부터 다시 셉니다. 크리스마스 판은
          그 상태로 남고, 받지 않은 보상은 {BINGO_SHOP_LAST_DAY}까지 받을 수 있습니다.
        </li>
      </UL>
      <Table
        head={["칸", "과제"]}
        rows={BINGO_TASK_ROWS}
        caption="아레나 칸은 내가 도전한 판만 셉니다. 낙찰과 거래 성사는 거래가 끝난 때를 기준으로 셉니다."
      />
      <Table
        head={["누적 빙고", "보상"]}
        rows={BINGO_MILESTONES.map((milestone) => [
          `${milestone.lines}줄`,
          milestone.label,
        ])}
        caption="두 판에서 완성한 줄을 모두 더합니다. 회복약, 마법부여서, 문장 상자는 계정 귀속입니다."
      />
      <Table
        head={["교환 품목", BINGO_COIN_NAME, "교환 한도"]}
        rows={BINGO_SHOP_ITEMS.map((item) => [
          item.name,
          `${item.cost}개`,
          item.limit === null ? "제한 없음" : `${item.limit}회`,
        ])}
        caption={`여러 번을 한꺼번에 교환할 수 있습니다. 한도는 이벤트 전체 기간 기준입니다. 남은 ${BINGO_COIN_NAME}은 교환소가 닫히면 쓸 수 없습니다.`}
      />

      <H3>겨울 이벤트</H3>
      <P>
        이벤트 화면의 <Em>겨울 이벤트</Em> 탭에서 주사위를 굴려 {WINTER_TILES.length}칸
        말판을 돕니다.{" "}
        {`주사위 굴리기는 ${WINTER_ROLLING_LAST_DAY}까지, 바퀴 보상 받기와 교환소는 ${WINTER_SHOP_LAST_DAY}까지입니다.`}
      </P>
      <UL>
        <li>
          <Em>주사위</Em>: 매일 접속하면 1개, 일일 퀘스트를 하나 완료할 때마다 1개(하루{" "}
          {WINTER_QUEST_DICE_DAILY_CAP}개까지)를 받습니다.{" "}
          {`하루 최대 ${WINTER_DAILY_DICE_MAX}개`}이고, 굴리지 않은 주사위는 다음 날로
          넘어갑니다. 접속해 있으면 완료한 퀘스트만큼 자동으로 적립됩니다.
        </li>
        <li>
          <Em>칸</Em>: {`겨울 주화 ${WINTER_TILE_COIN_VALUES.join("·")}개`}, 스태미나 회복약
          1개, 한 번 더(주사위 1개를 돌려받음), 앞으로 3칸이 있습니다.{" "}
          {`출발 칸을 지날 때마다 겨울 주화 ${WINTER_LAP_COINS}개`}를 더 받습니다.
        </li>
        <li>
          <Em>전투 주화</Em>:{" "}
          {`하루 전투 ${WINTER_BATTLE_COIN_TIERS.map((tier) => `${tier.battles.toLocaleString("ko-KR")}회에 ${tier.coins}개`).join(", ")}`}
          를 받습니다. {`하루 최대 ${WINTER_BATTLE_COINS_DAILY_MAX}개`}이고, 주사위 굴리기
          기간에만 받을 수 있습니다. 접속해 있으면 자동으로 들어옵니다.
        </li>
        <li>
          <Em>누적 바퀴 보상</Em>: 조건을 채운 뒤 받기를 눌러야 지급됩니다.
        </li>
      </UL>
      <Table
        head={["바퀴", "보상"]}
        rows={WINTER_MILESTONES.map((milestone) => [
          `${milestone.laps}바퀴`,
          milestone.label,
        ])}
        caption="회복약, 마법부여서, 문장 상자는 계정 귀속입니다."
      />
      <Table
        head={["교환 품목", "겨울 주화", "교환 한도"]}
        rows={WINTER_SHOP_ITEMS.map((item) => [
          item.name,
          `${item.cost}개`,
          item.limit === null ? "제한 없음" : `${item.limit}회`,
        ])}
        caption="한도는 이벤트 전체 기간 기준입니다. 남은 겨울 주화는 교환소가 닫히면 쓸 수 없습니다."
      />

      <H3>게임 홍보와 쿠폰</H3>
      <P>
        게임 홍보 탭에서는 내 홍보 링크와 보상 실적을 관리합니다. 링크로 합류한
        친구는 가입 완료, 사냥터 깊이 24·36, 길드 가입 또는 창단, 최고 생활 레벨
        5·10으로 이어지는 여섯 단계 튜토리얼을 진행합니다. 단계마다 양쪽에
        스태미나 회복약 2개가 우편으로 지급되어, 신규 모험가와 홍보자는 각자 최대
        12개를 받을 수 있습니다. 합류한 모험가의 전체 단계별 보상 진척도도 이
        탭에서 확인할 수 있습니다. 홍보 링크 없이 가입했더라도 가입 후에도 이
        탭에서 추천인의 홍보 링크나 코드를 등록할 수 있습니다. 추천인은 계정당 한
        번만 등록할 수 있고 이후 변경하거나 취소할 수 없으며, 이미 완료한 단계의
        보상도 양쪽에 즉시 지급됩니다. 추천인이 탈퇴해도 등록은 유지되어 남은
        단계의 내 보상은 계속 받을 수 있고, 다른 추천인을 새로 등록할 수는
        없습니다. 쿠폰 등록 탭에서는 쿠폰 코드를 입력해
        보상을 우편함으로 받을 수 있습니다.
      </P>

      <H2>꾸미기</H2>
      <P>
        꾸미기 화면에서는 프로필 이미지와 획득한 닉네임 색상·특수 효과·프로필
        꾸미기·배지를 관리합니다. 아레나 본선 입상 메달도 배지 목록에서 선택할 수
        있으며, 일반 채팅 배지와 입상 메달 중 하나만 착용할 수 있습니다. 상자에서
        얻은 꾸미기는 도감에 영구 기록되고{" "}
        {MUSEUN_COSMETIC_ACCESS_DAYS}일 동안 사용할 수 있으며, 연장권으로 이용 기간을
        늘릴 수 있습니다. 프로필 꾸미기는 등급에 따라 테두리뿐 아니라 카드 안쪽의
        배경과 움직이는 테마 효과도 함께 바꿉니다. 일부 고급 테마는 큰 프로필 카드에
        전용 모서리 일러스트가, 작은 프로필에는 전용 엠블럼이 표시됩니다.
      </P>

      <H2>모험 이력</H2>
      <P>
        프로필의 모험 이력에는 시작한 날과 7차 전직, 미개척지·탑·생활의 큰 기록,
        아레나 챔피언십 입상, 전설 트로피, 이벤트 한정 칭호가 날짜순으로 남습니다.
        다른 모험가의 프로필에서도 같은 이력을 볼 수 있습니다. 기록을 시작하기 전에
        달성한 7차 전직과 숙련의 탑 100층은 날짜 없이 따로 표시됩니다.
      </P>

      <H2>계정과 정책</H2>
      <P>
        <Em>메뉴(☰) → 환경 설정</Em>의 계정 및 안내에서 이용약관·개인정보처리방침·
        운영정책·오픈소스 고지를 확인할 수 있습니다. 같은 곳의 회원 탈퇴는 계정과
        모든 게임 데이터를 영구 삭제하며 복구할 수 없습니다.
      </P>

      <Note>
        화면 모드와 꾸미기 설정은 모바일과 PC 웹에서 같은 기능을 제공하며, 화면
        너비에 맞춰 배치만 달라집니다. 배경 숨김과 은신 모드는 꾸미기 아이템을
        해제하거나 사용 기간을 멈추는 기능이 아니라 화면 표시만 바꿉니다.
      </Note>
    </>
  );
}
