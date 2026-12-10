import { H2, P, UL, Em, Table } from "./primitives";
import {
  SKILL_SECRET_ACTION_GOLD,
  SKILL_SECRET_ACTION_MATERIAL,
  SKILL_SECRET_CRAFT_FRAGMENTS,
  SKILL_SECRET_DISMANTLE_FRAGMENTS,
  SKILL_SECRET_DROP_CHANCE,
  SKILL_SECRET_GRADES,
  SKILL_SECRET_GRADE_LABEL,
  SKILL_SECRET_GRADE_WEIGHTS,
  SKILL_SECRET_ITEM_CAP,
  SKILL_SECRET_KINDS,
  SKILL_SECRET_MERGE_SUCCESS,
  SKILL_SECRET_SLOT_COUNT,
  formatSkillSecretValue,
  skillSecretKindsForPool,
  type SkillSecretKind,
} from "@/adventure/data/v2/skillSecrets";
import { UNEXPLORED_MONSTER_POOLS, UNEXPLORED_POOL_BY_ID } from "@/adventure/data/v2/unexploredMonsterPools";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";

const won = (value: number) => value.toLocaleString("ko-KR");
const pct = (ratio: number) => {
  const value = ratio * 100;
  return `${value >= 1 ? Math.round(value) : Number(value.toFixed(2))}%`;
};
const weightTotal = SKILL_SECRET_GRADES.reduce((sum, grade) => sum + SKILL_SECRET_GRADE_WEIGHTS[grade], 0);

function rangeText(kind: SkillSecretKind): string {
  return SKILL_SECRET_GRADES.map((grade) => {
    const [min, max] = kind.ranges[grade];
    const low = formatSkillSecretValue(min, kind.step);
    const high = formatSkillSecretValue(max, kind.step);
    return low === high ? low : `${low}~${high}`;
  }).join(" / ");
}

export function SkillSecretsContent() {
  return (
    <>
      <H2>비결과 칸</H2>
      <P>
        비결은 스킬 하나의 규칙 한 줄을 바꾸는 물건입니다. 캐릭터 → 비결 화면에서{" "}
        <Em>칸 {SKILL_SECRET_SLOT_COUNT}개</Em>에 끼우며, 직업과 차수에 상관없이 누구나 같은 칸 수를 씁니다.
        비결마다 무리·종류·등급(하급·중급·상급·극의)·수치가 하나씩 정해져 있고, 높은 등급의 수치가 늘 낮은 등급 이상입니다.
      </P>
      <UL>
        <li>같은 스킬의 비결은 하나만 낄 수 있습니다. 같은 스킬 비결을 다른 칸에 끼우려 하면 이유를 알리고 막습니다.</li>
        <li>대상 스킬을 장착해야 효과가 있습니다. 패시브도 장착해야 합니다. 배우지 않은 스킬의 비결도 가지거나 낄 수 있습니다.</li>
        <li>사냥, 미개척지, 던전, 탑, 보스, 토벌전, 아레나를 포함한 모든 전투에 적용됩니다.</li>
        <li>전투 프리셋에 비결 칸도 함께 저장됩니다. 불러올 때 그 비결이 없으면 그 칸만 비웁니다.</li>
      </UL>

      <H2>얻는 법</H2>
      <P>
        탐사망에서 무리마다 하나씩 있는 <Em>비결 탐색</Em> 노드를 켜면, 미개척지에서 그 무리를 만나 이긴 판마다{" "}
        <Em>1/{won(Math.round(1 / SKILL_SECRET_DROP_CHANCE))}</Em> 확률로 그 무리의 비결 3종 가운데 하나가 떨어집니다.
        무리가 아닌 기본 조우, 특수 몬스터, 개인 보스, 던전, 탑, 아레나에서는 떨어지지 않습니다.
        확률은 이 노드만 정하며 지원권·회복약·길드 효과·장비 옵션·다른 노드의 보상 증가는 적용되지 않습니다.
        무리 출현 비중을 높이는 노드는 그 무리를 더 자주 만나게 하므로 얻는 속도도 함께 오릅니다.
      </P>
      <Table
        head={["등급", "떨어질 때 등급 확률"]}
        rows={SKILL_SECRET_GRADES.map((grade) => [
          SKILL_SECRET_GRADE_LABEL[grade],
          pct(SKILL_SECRET_GRADE_WEIGHTS[grade] / weightTotal),
        ])}
      />

      <H2>합성</H2>
      <P>
        같은 무리·같은 등급 비결 3개(종류는 달라도 됨)와 비용을 내고 한 등급 위 비결 1개에 도전합니다.
        성공하면 같은 무리의 한 등급 위 비결을 얻고, 종류와 수치는 무작위입니다. 실패하면 재료 3개와 비용이 사라집니다.
        계정에 묶인 비결도 재료로 쓸 수 있지만 잠근 비결과 낀 비결은 쓸 수 없습니다.
      </P>
      <Table
        head={["합성", "성공 확률"]}
        rows={[
          ["하급 → 중급", pct(SKILL_SECRET_MERGE_SUCCESS.low)],
          ["중급 → 상급", pct(SKILL_SECRET_MERGE_SUCCESS.mid)],
          ["상급 → 극의", pct(SKILL_SECRET_MERGE_SUCCESS.high)],
        ]}
      />

      <H2>분해와 제작</H2>
      <P>
        분해하면 비결이 사라지고 <Em>비결 조각</Em>을 얻습니다. 조각을 모아 무리·종류·등급을 골라 제작하면 그 비결 1개를
        확정으로 얻습니다(수치는 그 등급 범위에서 무작위). 조각은 모든 무리가 함께 쓰고 계정에 묶여 옮길 수 없습니다.
      </P>
      <Table
        head={["등급", "분해하면", "제작에 필요"]}
        rows={SKILL_SECRET_GRADES.map((grade) => [
          SKILL_SECRET_GRADE_LABEL[grade],
          `조각 ${won(SKILL_SECRET_DISMANTLE_FRAGMENTS[grade])}`,
          `조각 ${won(SKILL_SECRET_CRAFT_FRAGMENTS[grade])}`,
        ])}
      />
      <P>
        합성과 제작은 1회에 <Em>골드 {won(SKILL_SECRET_ACTION_GOLD)}</Em>와 그 무리의{" "}
        <Em>특화 재료 {SKILL_SECRET_ACTION_MATERIAL}개</Em>가 듭니다. 골드는 소지금과 은행을 합쳐 냅니다.
      </P>

      <H2>거래와 귀속</H2>
      <UL>
        <li>비결은 처음 끼면 계정에 묶여 거래할 수 없습니다. 처음 낄 때 확인 창이 뜹니다.</li>
        <li>묶이지 않은 비결은 거래소 비결 분류에 올릴 수 있습니다. 우편으로 보내거나 은행에 넣을 수는 없습니다.</li>
        <li>
          비결은 {won(SKILL_SECRET_ITEM_CAP)}개까지 가질 수 있습니다. 넘으면 거래소 구매·우편 수령·제작이 막히고 사냥에서 떨어진
          비결은 그대로 받습니다. 조각은 한도가 없습니다.
        </li>
      </UL>

      <H2>무리별 비결과 특화 재료</H2>
      <Table
        head={["무리", "특화 재료", "비결"]}
        rows={UNEXPLORED_MONSTER_POOLS.map((pool) => [
          pool.name,
          pool.materialName,
          skillSecretKindsForPool(pool.id).map((kind) => kind.name).join(" · "),
        ])}
      />

      <H2>종류표</H2>
      <Table
        head={["이름", "무리", "대상 스킬", "바뀌는 규칙", "하급 / 중급 / 상급 / 극의"]}
        caption="n은 비결의 수치입니다."
        rows={SKILL_SECRET_KINDS.map((kind) => [
          kind.name,
          UNEXPLORED_POOL_BY_ID[kind.poolId].name,
          V2_SKILLS[kind.skillId]?.name ?? kind.skillId,
          kind.ruleText,
          rangeText(kind),
        ])}
      />
    </>
  );
}
