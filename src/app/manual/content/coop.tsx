import {
  COOP_EQUIPMENT_BOX,
  COOP_EXTRA_REWARD_RULES,
  COOP_MASTERY_TOME_GAIN,
} from "@/adventure/data/v2/coopRewards";
import {
  COOP_ATTACK_COOLDOWN_MS,
  COOP_ATTACK_STAMINA_COST,
  COOP_DEFAULT_MIN_CONTRIBUTION,
  COOP_TIER_LABEL,
  COOP_TIER_ORDER,
} from "@/adventure/data/v2/coopBosses";
import {
  COOP_SUMMON_SCROLL_DAILY_LIMIT,
  COOP_UNEXPLORED_BASE_MATERIAL_COST,
  COOP_UNEXPLORED_EXCHANGE_WEEKLY_LIMIT,
  COOP_UNEXPLORED_RARE_MATERIAL_COST,
} from "@/adventure/v2/coop/coopShop";
import { UNEXPLORED_BOSS_COOP_COIN } from "@/adventure/data/v2/unexploredBossRewards";
import {
  UNEXPLORED_BASE_DROP_MATERIALS,
  UNEXPLORED_BASE_MATERIAL_IDS,
  UNEXPLORED_RARE_MATERIAL_IDS,
} from "@/adventure/data/v2/unexploredRewards";
import { H2, P, UL, Em, Note, Table } from "./primitives";

export function CoopContent() {
  return (
    <>
      <H2>협동 보스</H2>
      <P>
        사냥에서 얻은 <Em>보스 소환서</Em>로 서버 공용 보스를 소환합니다. 여러
        모험가가 같은 보스의 HP를 함께 깎으며, 제한 시간 안에 HP가 0이 되면
        토벌에 성공합니다. 참여 기록과 보상은 전투 탭 → 협동 보스에서 확인합니다.
      </P>

      <H2>무료 토벌 지원</H2>
      <P>
        목록의 <Em>소환 시 자동 무료 지원</Em> 설정을 켜면 다음 소환부터 무료 토벌 지원을
        허용합니다(기본 꺼짐). 설정은 계정에 저장되며 낚시로 출현하는 보스에도 적용됩니다.
        이미 소환한 보스는 상세 화면이나 <Em>내 보스 일괄 설정</Em>에서 켜거나 끌 수 있습니다.
        기존 공개 범위 안의 모험가가 무료 지원 버튼으로
        스태미나 소모 없이 공격하며, 일반 공격과 재공격 대기시간을 공유합니다.
        지원 공격에는 기여도와 처치 확정타 보상이 없고 기존 일반 공격의 보상 자격은 유지됩니다.
        지원 공격으로 보스가 처치되면 토벌이 종료됩니다.
        미개척지 개인 보스는 소환자가 혼자 잡는 보스라 무료 지원을 쓸 수 없습니다.
      </P>

      <H2>소환서 모으기</H2>
      <P>
        사냥 승리 시 낮은 확률로 <Em>보스 소환서</Em>가 떨어집니다(모든 깊이 공통).
        인벤토리 재료 탭에 보관되며 거래소에서 사고팔 수 있습니다. 협동 교환소에서는
        협동 주화로 하루 {COOP_SUMMON_SCROLL_DAILY_LIMIT}장까지 바꿀 수 있습니다.
      </P>
      <P>
        미개척지에서 남는 재료도 협동 교환소에서 소환서로 바꿉니다. 기본 재료는{" "}
        {COOP_UNEXPLORED_BASE_MATERIAL_COST}개, 희귀 재료는 {COOP_UNEXPLORED_RARE_MATERIAL_COST}개를 보스 소환서
        1장으로 바꾸며, 재료마다 주 {COOP_UNEXPLORED_EXCHANGE_WEEKLY_LIMIT}장까지입니다. 가진 재료만 교환소에
        보입니다.
      </P>
      <Table
        head={["구분", "재료", "소환서 1장"]}
        rows={[
          [
            "기본 재료",
            UNEXPLORED_BASE_MATERIAL_IDS.map((id) => UNEXPLORED_BASE_DROP_MATERIALS[id].name).join(" · "),
            `${COOP_UNEXPLORED_BASE_MATERIAL_COST}개`,
          ],
          [
            "희귀 재료",
            UNEXPLORED_RARE_MATERIAL_IDS.map((id) => UNEXPLORED_BASE_DROP_MATERIALS[id].name).join(" · "),
            `${COOP_UNEXPLORED_RARE_MATERIAL_COST}개`,
          ],
        ]}
      />

      <H2>소환과 토벌</H2>
      <UL>
        <li>
          강한 보스일수록 더 많은 소환서가 필요하고 유지 시간이 길며 보상도
          좋아집니다. 같은 종류의 보스를 여러 마리 소환할 수도 있습니다.
        </li>
        <li>
          미개척지 개인 보스는 흔적 보관함에서 소환석으로 소환합니다. 소환해도 화면이 넘어가지
          않아 여러 마리를 이어서 소환할 수 있고, 토벌은 협동 보스 목록에서 합니다.
        </li>
        <li>
          공격 1회마다 스태미나 <Em>{COOP_ATTACK_STAMINA_COST}</Em>을 사용하고, 공격한
          뒤에는 <Em>{COOP_ATTACK_COOLDOWN_MS / 1_000}초</Em>가 지나야 다시 공격할 수
          있습니다. 전투에서 깎은 HP는 기여도로 기록됩니다.
        </li>
        <li>
          보스는 고유 스킬과 상태이상으로 반격하며, HP가 낮아지면 더 강해집니다.
          제한 시간 안에 처치하지 못하면 보상 없이 사라집니다.
        </li>
      </UL>

      <H2>공개 범위</H2>
      <P>
        모든 보스는 먼저 <Em>나만</Em> 공격할 수 있는 상태로 소환됩니다. 소환자는
        이후 공개 범위를 <Em>길드원만</Em> 또는 <Em>공개</Em>로 넓힐 수 있습니다. 전체
        공개한 뒤에는 다시 범위를 줄일 수 없습니다.
        목록의 <Em>내 보스 일괄 설정</Em>에서 진행 중인 내 보스들의 무료 지원과 공개 범위를
        한 번에 변경할 수 있습니다. 변경 안 함을 선택한 항목은 유지하며, 종료된 보스와
        전체 공개 보스의 범위 축소는 건너뜁니다. 소속 길드가 없으면 길드원만 설정은 나만으로 적용됩니다.
      </P>

      <H2>기여 보상</H2>
      <P>
        토벌에 성공하면 <Em>누적 피해 비율</Em>이 그 보스의{" "}
        <Em>{`최소 기여도(${Math.round(COOP_DEFAULT_MIN_CONTRIBUTION * 100)}%)`}</Em>
        이상인 모험가가 모두 같은 <Em>기본 보상</Em>을 받습니다. 기여도가 더
        높으면 GOLD·EPIC·LEGEND 단계의 <Em>추가 보상</Em>이 붙습니다. 보상은 SP
        최대치를 영구히 올리는 <Em>SP 열매</Em>, 협동 보스에서만 나오는{" "}
        <Em>보스 전용 유니크 장비</Em>, 협동 주화·보스 재료·장비 상자입니다.
        제한 시간 안에 처치하지 못하면 보상이 없고, 보상은 협동 보스 화면에서
        직접 수령합니다. 최소 기여도는 보스마다 다를 수 있으며 보스 상세 화면의
        보상 표에 표시됩니다.
      </P>
      <Table
        head={["보상 단계", "협동 주화", "보스 재료", "장비 상자 확률"]}
        rows={COOP_TIER_ORDER.map((tier) => {
          const rule = COOP_EXTRA_REWARD_RULES[tier];
          return [
            <Em key={tier}>{COOP_TIER_LABEL[tier]}</Em>,
            `x${rule.coin}`,
            `x${rule.bossMaterial}`,
            rule.equipmentBoxChance > 0
              ? `${Math.round(rule.equipmentBoxChance * 100)}%`
              : "-",
          ];
        })}
        caption="일반 보스 기준 합계입니다. 기본은 최소 기여도를 채운 모두가 받고, GOLD·EPIC·LEGEND는 기본 보상에 추가 보상을 더한 값입니다. SP 열매는 기본·EPIC·LEGEND 단계에서 한 번씩 굴리고, 보스 전용 유니크는 EPIC부터 나옵니다."
      />
      <Table
        head={["장비 상자", "출처"]}
        rows={Object.values(COOP_EQUIPMENT_BOX).map((box) => [
          <Em key={box.id}>{box.name}</Em>,
          box.source,
        ])}
        caption="장비 상자는 인벤토리 소모품 영역에서 사용합니다. 1~4T 상자는 해당 구간의 정규 장비를 주며, 장비 도감에 없고 가지고 있지도 않은 종류가 먼저 나옵니다. 보스 전용 상자는 해당 보스의 전용 장비를 무작위로 줍니다."
      />
      <P>
        미개척지 개인 보스 여섯 종도 처치할 때마다 협동 주화 {UNEXPLORED_BOSS_COOP_COIN}개를 줍니다. 기여 단계와
        위험도에 따라 달라지지 않으며, 미답의 왕은 협동 주화를 주지 않습니다.
      </P>
      <Note>
        SP 열매와 상급 숙련 교본은 거래소에서 거래할 수 있습니다. 상급 숙련 교본은
        사용하면 현재 직업 숙련도가 {COOP_MASTERY_TOME_GAIN} 오릅니다. 토벌에
        참여하면 처치 기록은 남지만 보상은 최소 기여도 이상부터 지급됩니다.
      </Note>
    </>
  );
}
