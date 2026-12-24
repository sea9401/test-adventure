import { H2, H3, P, UL, Em, Table } from "./primitives";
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
  SKILL_SECRET_WORDING_NOTE,
  formatSkillSecretValue,
  skillSecretKindsForPool,
  type SkillSecretKind,
  skillSecretKindTargetName,
} from "@/adventure/data/v2/skillSecrets";
import {
  SECRET_REFINE_WEIGHT_MULT,
  SECRET_SALVAGE_BONUS,
  SECRET_TARGET_SHARE,
} from "@/adventure/data/v2/skillSecretBranch";
import {
  SECRET_BRANCH_POINT_CAP,
  SECRET_MASTERY_SCORE,
  SECRET_START_POINTS,
  secretMasteryProgress,
} from "@/adventure/data/v2/skillSecretMastery";
import { skillSecretGradeWeight } from "@/adventure/data/v2/skillSecretRolls";
import { UNEXPLORED_MONSTER_POOLS } from "@/adventure/data/v2/unexploredMonsterPools";

const won = (value: number) => value.toLocaleString("ko-KR");
const pct = (ratio: number) => {
  const value = ratio * 100;
  return `${value >= 1 ? Math.round(value) : Number(value.toFixed(2))}%`;
};
const weightTotal = SKILL_SECRET_GRADES.reduce((sum, grade) => sum + SKILL_SECRET_GRADE_WEIGHTS[grade], 0);
const refinedTotal = SKILL_SECRET_GRADES.reduce((sum, grade) => sum + skillSecretGradeWeight(grade, true), 0);
const TYPE_LABEL: Record<SkillSecretKind["type"], string> = { convert: "전환형", boost: "강화형" };

/** 탐색 포인트를 그만큼 얻는 데 드는 누적 탐색 숙련. */
function masteryForPoints(points: number): number {
  let mastery = 0;
  for (let guard = 0; guard < SECRET_BRANCH_POINT_CAP; guard += 1) {
    const progress = secretMasteryProgress(mastery);
    if (progress.points >= points || progress.needNext <= 0) break;
    mastery += progress.needNext - progress.intoNext;
  }
  return mastery;
}
const MASTERY_MARKS = [3, 5, 10, 20, 30, SECRET_BRANCH_POINT_CAP];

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
      <H2>룬 끼기</H2>
      <P>
        룬은 스킬 하나의 규칙 한 줄을 바꾸는 물건입니다. 캐릭터 → 룬 화면에서{" "}
        <Em>{SKILL_SECRET_SLOT_COUNT}개까지</Em> 끼우며, 직업과 차수에 상관없이 누구나 같은 수를 낍니다.
        룬마다 무리·종류·등급(하급·중급·상급·극의)·수치가 하나씩 정해져 있고, 높은 등급의 수치가 늘 낮은 등급 이상입니다.
      </P>
      <P>
        룬이 있는 스킬마다 종류가 둘입니다. <Em>전환형</Em>은 스킬의 한 부분을 버리고 다른 것을 얻고,{" "}
        <Em>강화형</Em>은 조건을 달아 원래 효과를 키웁니다. 종류는 모두 {SKILL_SECRET_KINDS.length}가지입니다.
      </P>
      <UL>
        <li>같은 스킬의 룬은 하나만 낄 수 있습니다. 같은 스킬의 룬이 이미 끼어 있으면 그 룬과 바꿔 낍니다.</li>
        <li>대상 스킬을 장착해야 효과가 있습니다. 패시브도 장착해야 합니다. 배우지 않은 스킬의 룬도 가지거나 낄 수 있습니다.</li>
        <li>대상이 계열이면 그 계열의 어느 단계를 장착해도 효과가 있습니다. 여러 단계를 함께 장착해도 가장 높은 단계 하나에만 적용되고 중복되지 않습니다.</li>
        <li>사냥, 미개척지, 던전, 탑, 보스, 토벌전, 아레나를 포함한 모든 전투에 적용됩니다.</li>
        <li>전투 프리셋에 끼운 룬도 함께 저장됩니다. 불러올 때 그 룬이 없으면 그 자리만 비웁니다.</li>
        <li>아레나 전투 세팅을 저장하면 끼운 룬도 함께 저장되어, 나중에 룬을 바꿔 끼워도 아레나에서는 저장한 룬이 적용됩니다. 룬이 저장되지 않은 예전 세팅은 다시 저장할 때까지 전투할 때 끼고 있는 룬이 적용됩니다.</li>
      </UL>

      <H2>얻는 법</H2>
      <P>
        탐사망의 룬 가지에서 무리의 <Em>룬 탐색</Em>을 찍으면, 미개척지에서 그 무리를 만나 이긴 판마다{" "}
        <Em>1/{won(Math.round(1 / SKILL_SECRET_DROP_CHANCE))}</Em> 확률로 그 무리의 룬 가운데 하나가 떨어집니다.
        무리가 아닌 기본 조우, 특수 몬스터, 개인 보스, 던전, 탑, 아레나에서는 떨어지지 않습니다.
        확률은 이 칸만 정하며 지원권·회복약·길드 효과·장비 옵션·다른 노드의 보상 증가는 적용되지 않습니다.
        무리 출현 비중을 높이는 노드는 그 무리를 더 자주 만나게 하므로 얻는 속도도 함께 오릅니다.
      </P>
      <Table
        head={["등급", "떨어질 때 등급 확률", "정련을 찍은 무리"]}
        rows={SKILL_SECRET_GRADES.map((grade) => [
          SKILL_SECRET_GRADE_LABEL[grade],
          pct(SKILL_SECRET_GRADE_WEIGHTS[grade] / weightTotal),
          pct(skillSecretGradeWeight(grade, true) / refinedTotal),
        ])}
      />

      <H2>룬 가지와 탐색 포인트</H2>
      <P>
        탐사망 지도에는 무리마다 룬 가지 네 칸이 있습니다. 가지는 <Em>탐색 포인트</Em>로만 찍고 칸마다 1포인트가 듭니다.
        탐사 포인트와 탐사 등급은 쓰지 않으며, 탐사망 노드를 이어 찍지 않아도 됩니다.
      </P>
      <P>
        가지는 탐사망 프리셋마다 따로 찍고, 프리셋마다 탐색 포인트를 모두 쓸 수 있습니다. 룬은 지금 켜 둔 프리셋의 가지대로
        떨어지고, 분해할 때 회수도 켜 둔 프리셋의 가지를 따릅니다. 표적은 무리마다 하나라서 같은 무리에 표적 지정을 찍은
        프리셋은 모두 같은 표적을 씁니다.
      </P>
      <Table
        head={["칸", "효과"]}
        rows={[
          ["룬 탐색", "그 무리의 룬이 떨어지기 시작합니다. 나머지 세 칸은 이 칸을 찍어야 열립니다."],
          [
            "표적 지정",
            `그 무리의 스킬 하나를 점찍습니다. 떨어지거나 합성으로 나오는 룬의 ${pct(SECRET_TARGET_SHARE)}가 그 스킬의 룬(전환형·강화형 가운데 하나)이 됩니다. 표적은 비용 없이 언제든 바꿀 수 있습니다.`,
          ],
          ["정련", `그 무리에서 떨어지는 룬의 중급·상급 비중이 ${SECRET_REFINE_WEIGHT_MULT}배가 됩니다.`],
          ["회수", `그 무리의 룬을 분해하면 조각을 ${pct(SECRET_SALVAGE_BONUS)} 더 얻습니다.`],
        ]}
      />
      <UL>
        <li>
          처음에 {SECRET_START_POINTS}포인트를 받고, 모두 {SECRET_BRANCH_POINT_CAP}포인트(무리 {UNEXPLORED_MONSTER_POOLS.length}곳 × 네 칸)까지
          얻습니다.
        </li>
        <li>
          그 뒤 포인트는 <Em>탐색 숙련</Em>으로 얻고, 얻은 사냥의 결과에 표시됩니다. 숙련은 사냥에서 떨어진 룬만 셉니다(
          {SKILL_SECRET_GRADES.map((grade) => `${SKILL_SECRET_GRADE_LABEL[grade]} ${SECRET_MASTERY_SCORE[grade]}`).join(" · ")}). 합성·제작·거래·분해로는
          오르지 않습니다.
        </li>
        <li>찍은 칸은 골드를 내고 되돌릴 수 있습니다. 룬 탐색을 되돌리면 그 무리의 다른 칸도 함께 되돌아가며, 골드는 칸마다 냅니다.</li>
      </UL>
      <Table
        head={["탐색 포인트", "필요한 누적 숙련"]}
        rows={MASTERY_MARKS.map((points) => [String(points), won(masteryForPoints(points))])}
      />

      <H2>합성</H2>
      <P>
        같은 무리·같은 등급 룬 3개(종류는 달라도 됨)와 비용을 내고 한 등급 위 룬 1개에 도전합니다.
        성공하면 같은 무리의 한 등급 위 룬을 얻고, 종류와 수치는 무작위입니다. 그 무리에 표적을 두었다면 합성 결과에도 표적이 적용됩니다. 실패하면 재료 3개와 비용이 사라집니다.
        계정에 묶인 룬도 재료로 쓸 수 있지만 잠근 룬과 낀 룬은 쓸 수 없습니다.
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
        분해하면 룬이 사라지고 <Em>룬 조각</Em>을 얻습니다. 조각을 모아 무리·종류·등급을 골라 제작하면 그 룬 1개를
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
        <li>룬은 처음 끼면 계정에 묶여 거래할 수 없습니다. 처음 낄 때 확인 창이 뜹니다.</li>
        <li>묶이지 않은 룬은 거래소 룬 분류에 올릴 수 있습니다. 우편으로 보내거나 은행에 넣을 수는 없습니다.</li>
        <li>
          룬은 {won(SKILL_SECRET_ITEM_CAP)}개까지 가질 수 있습니다. 넘으면 거래소 구매·우편 수령·제작이 막히고 사냥에서 떨어진
          룬은 그대로 받습니다. 조각은 한도가 없습니다.
        </li>
      </UL>

      <H2>무리별 특화 재료</H2>
      <Table
        head={["무리", "특화 재료", "룬 종류"]}
        rows={UNEXPLORED_MONSTER_POOLS.map((pool) => [
          pool.name,
          pool.materialName,
          `${skillSecretKindsForPool(pool.id).length}종`,
        ])}
      />

      <H2>종류표</H2>
      <P>n은 룬의 수치이고, 마지막 칸은 하급 / 중급 / 상급 / 극의의 수치 범위입니다. {SKILL_SECRET_WORDING_NOTE}</P>
      {UNEXPLORED_MONSTER_POOLS.map((pool) => {
        const kinds = skillSecretKindsForPool(pool.id);
        return (
          <section key={pool.id}>
            <H3>
              {pool.name} · {kinds.length}종
            </H3>
            <Table
              head={["이름", "갈래", "대상 스킬", "바뀌는 규칙", "수치 범위"]}
              rows={kinds.map((kind) => [
                kind.name,
                TYPE_LABEL[kind.type],
                skillSecretKindTargetName(kind),
                kind.ruleText,
                rangeText(kind),
              ])}
            />
          </section>
        );
      })}
    </>
  );
}
