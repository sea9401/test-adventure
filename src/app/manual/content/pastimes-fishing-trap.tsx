import {
  FISHING_TRAP_CAPACITY,
  FISHING_TRAP_CATCH_ITEM_CHANCE_PCT,
  FISHING_TRAP_COIN_PER_FISH,
  FISHING_TRAP_DURATION_MS,
  FISHING_TRAP_XP_EFFICIENCY,
} from "@/adventure/v2/fishingTrap";
import { H2, P, UL, Em } from "./primitives";

const HOURS = FISHING_TRAP_DURATION_MS / (60 * 60 * 1_000);

// 안내서 생활 편의 낚시 절 아래에 붙는 통발 설명. 수치는 통발 규칙의 상수를 그대로 쓴다.
export function FishingTrapManualSection() {
  return (
    <>
      <H2>통발</H2>
      <P>
        낚시터 화면 아래의 통발 카드에서 낚시터를 골라 통발을 놓으면{" "}
        <Em>
          {HOURS}시간 동안 {FISHING_TRAP_CAPACITY}마리
        </Em>
        가 담깁니다. 자동 벌목·채광과는 따로 돌고, 가득 차면 걷을 때까지 더 담기지
        않습니다.
      </P>
      <UL>
        <li>
          <Em>통발이 놓여 있는 동안에는 손낚시와 위험 해역 낚시를 할 수 없습니다</Em>.
          통발을 걷으면 바로 다시 낚을 수 있습니다. 위험 해역은 출항, 낚시 시작, 거대어
          개인 시도가 막히고, 이미 나간 항해의 귀환과 시작해 둔 낚시의 마무리, 보상 수령은
          할 수 있습니다.
        </li>
        <li>
          통발은 한 개만 놓을 수 있습니다. 언제든 걷을 수 있고, 중간에 걷으면 그때까지
          담긴 만큼 받습니다. 아직 한 마리도 담기지 않았을 때 걷으면 받는 것 없이 통발만
          거둡니다. 걷은 뒤에는 원하는 낚시터에 다시 놓을 수 있습니다.
        </li>
        <li>
          통발에는 그 낚시터의 <Em>흔함·보통 등급 어종</Em>만 담깁니다. 한 마리에{" "}
          <Em>낚시 코인은 마리당 {FISHING_TRAP_COIN_PER_FISH}코인</Em>, 낚시 경험치는{" "}
          <Em>손낚시의 {FISHING_TRAP_XP_EFFICIENCY * 100}%</Em>이고,{" "}
          <Em>{FISHING_TRAP_CATCH_ITEM_CHANCE_PCT}%</Em> 확률로 일반·신선한 어획물이
          나옵니다. 담긴 물고기는 어보에 기록됩니다.
        </li>
        <li>
          낚시 코인과 어획물의 <Em>하루 한도는 손낚시와 같이 씁니다</Em>. 걷는 날의
          한도에서 빠지고, 한도를 넘는 몫은 받지 못합니다.
        </li>
        <li>
          희귀 등급 이상 어종과 어획물, 물때 특별 손님, <Em>주간 최대어 기록</Em>, 연속
          낚시, 일일 과제와 의뢰, 누적 목표, 낚시 직업 숙련도, 명장 산물은 손낚시로만
          얻습니다.
        </li>
        <li>
          통발이 가득 차면 홈의 오늘의 모험 체크와 낚시 메뉴에 표시됩니다.
        </li>
      </UL>
    </>
  );
}
