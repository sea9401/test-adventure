import { V2_LEVEL_CAP } from "@/adventure/data/v2/coreLoopConfig";
import { COOKING_JOB_MASTERY_DAILY_LIMIT } from "@/adventure/v2/cooking/constants";
import {
  TIER2_UNLOCK_CUMLEVEL,
  TIER3_UNLOCK_CUMLEVEL,
  TIER4_UNLOCK_CUMLEVEL,
  TIER5_UNLOCK_CUMLEVEL,
  TIER6_UNLOCK_CUMLEVEL,
  jobById,
} from "@/adventure/data/v2/v2JobCatalog";
import {
  TIER7_COMBAT_JOB_IDS,
  TIER7_COMBAT_JOB_NAMES,
  TIER7_COMBAT_JOB_PREREQS,
} from "@/adventure/data/v2/tier7Jobs";
import {
  TIER7_FIRST_UNLOCK_LEVEL,
  TIER7_FIRST_UNLOCK_MATERIAL_COST,
  TIER7_PREREQUISITE_MASTERY,
} from "@/adventure/data/v2/tier7Advancement";
import {
  buildJobRoadmap,
  type JobRoadmapNode as RoadmapNode,
} from "@/adventure/v2/jobRoadmapModel";
import {
  MASTERY_TOWER_DAILY_ENTRY_STAMINA_COST,
  MASTERY_TOWER_MAX_FLOOR,
  MASTERY_TOWER_MAX_TURNS,
  MASTERY_TOWER_MILESTONES,
  MASTERY_TOWER_REWARD_MAX_FLOOR,
  MASTERY_TOWER_REENTRY_COOLDOWN_MS,
  masteryTowerFloorReward,
} from "@/adventure/data/v2/masteryTower";
import { ATB_TIMELINE_TICK_CAP } from "@/adventure/v2/combat/combatTimeline";
import { H2, P, UL, Em, Table, Note } from "./primitives";
import { JobRoadmapScroller } from "./JobRoadmapScroller";

const MASTERY_TOWER_SAMPLE_FLOORS = [10, 30, 50, 60, 80, 100];
const TIER7_ROWS = TIER7_COMBAT_JOB_IDS.map((jobId) => [
  TIER7_COMBAT_JOB_NAMES[jobId],
  TIER7_COMBAT_JOB_PREREQS[jobId]
    .map((prerequisiteId) => jobById(prerequisiteId)?.name ?? prerequisiteId)
    .join(" + "),
]);

export function JobsContent() {
  return (
    <>
      <H2>직군과 직업 사다리</H2>
      <P>
        직업은 <Em>전사·무도가·마법사·도적</Em>과 보조 계열인 <Em>생존자</Em>로
        나뉩니다. 각 직군은 <Em>견습 직업</Em>에서 시작해 전직 조건을 갖추면 상위
        직업으로 올라갑니다. 직군마다 성장을 이끄는 앵커 스탯이 다릅니다.
      </P>
      <Table
        head={["직군", "앵커", "시작 직업"]}
        rows={[
          ["전사", "힘", "견습 병사"],
          ["무도가", "활력", "견습 무인"],
          ["마법사", "지능", "견습 마법사"],
          ["도적", "민첩", "견습 도적"],
          ["생존자", "활력", "생존자"],
        ]}
        caption="방패병·기사·마도사 등 상위 직업의 전체 계보는 모험의 서 → 직업에서 확인할 수 있습니다."
      />
      <JobRoadmap />

      <H2>직업이 주는 것</H2>
      <UL>
        <li>
          <Em>직업 스탯 보너스</Em>: 전직해 있는 동안 그 직업의 주력 스탯에 고정
          보너스가 붙고, 상위 직업일수록 커집니다.
        </li>
        <li>
          <Em>직업 전용 스킬</Em>: 상위 직업일수록 더 강한 스킬을 배울 수
          있습니다. 자세한 내용은 <Em>스킬</Em>에서 확인할 수 있습니다.
        </li>
        <li>
          <Em>고차 직업의 고유 특성</Em>: 6차와 7차 전투 직업에는 계열의 전투
          방식을 강화하는 고유 특성이 있습니다. 정확한 발동 조건과 PvE·PvP 차이는
          각 직업과 스킬 상세에서 확인합니다.
        </li>
      </UL>
      <P>
        모든 직업의 <Em>레벨 상한은 {V2_LEVEL_CAP}</Em>입니다. 캐릭터는{" "}
        <Em>모험가로 시작</Em>하고, 레벨 {V2_LEVEL_CAP}에 성장의 신전에서 첫 직업을
        고릅니다. 모험가로 사냥하는 동안에는 직업 숙련도가 쌓이지 않습니다. 그
        뒤의 상위 직업도 <Em>전직</Em>으로 올라갑니다.
      </P>

      <H2>전직</H2>
      <P>
        <Em>수행 화면</Em>(캐릭터 → 성장의 신전)의 직업 사다리에서 전직합니다.
        전투 직업은 전투 레벨 {V2_LEVEL_CAP}이 필요하지만,
        <Em>낚시·농사·요리·벌목·채광 계열</Em>은 캐릭터 레벨 제한 없이 생활 숙련
        조건을 갖추면 상위 직업으로 전직할 수 있습니다. 전직에 골드는 들지 않지만,
        7차 최초 해금에는 별도 재료가 필요합니다.
      </P>
      <P>
        상위 직업은 <Em>바로 아래 직업의 숙련도</Em>가 게이트를 넘으면 열립니다.
        계보가 깊어질수록 필요한 숙련도가 높아집니다({TIER2_UNLOCK_CUMLEVEL} →{" "}
        {TIER3_UNLOCK_CUMLEVEL} → {TIER4_UNLOCK_CUMLEVEL} →{" "}
        {TIER5_UNLOCK_CUMLEVEL} → {TIER6_UNLOCK_CUMLEVEL}). 일부 상위 직업은
        두 계보를 합친 <Em>하이브리드</Em>라 양쪽을 모두 키워야 열립니다(예:
        성기사 = 기사 + 사제).
      </P>
      <H2>7차 전직</H2>
      <P>
        현재 공개된 7차 전투 직업은 두 6차 계보를 결합합니다. 최초 해금하려면 두
        선행 직업의 숙련도가 <Em>각각 {TIER7_PREREQUISITE_MASTERY.toLocaleString("ko-KR")}</Em>
        이상이어야 하며, 두
        선행 직업 중 하나로 레벨 <Em>{TIER7_FIRST_UNLOCK_LEVEL}</Em>에 도달해야 합니다.
      </P>
      <Table
        head={["7차 직업", "선행 6차 직업"]}
        rows={TIER7_ROWS}
        caption="현재 공개된 7차 직업을 표시합니다. 전직 로드맵에서도 같은 계보와 진행 상태를 확인할 수 있습니다."
      />
      <P>
        조건을 모두 갖춘 뒤 <Em>폭풍 기원의 파편 {TIER7_FIRST_UNLOCK_MATERIAL_COST}개</Em>를
        사용하면 처음 해금됩니다. 한 번
        해금한 7차 직업은 <Em>영구 해금</Em>되어 이후에는 파편과 두 선행 숙련 조건을
        다시 요구하지 않으며, 일반 전직의 레벨 초기화 규칙은 그대로 적용됩니다.
      </P>
      <UL>
        <li>
          전직하면 <Em>레벨이 1로</Em> 돌아가고 이번 직업 스탯도 하한부터 다시
          성장합니다. <Em>숙달 포인트·직업 숙련도·스탯 한계·배운 스킬</Em>은
          그대로 유지됩니다.
        </li>
        <li>
          <Em>현재 직업으로 다시 전직</Em>(재전직)해 같은 직업을 계속 키우는 환생
          루프도 가능합니다.
        </li>
        <li>
          <Em>예전에 수련했던 직업</Em>으로 돌아온 경우에는 놓친 스킬을 배운 뒤
          다시 레벨 {V2_LEVEL_CAP}을 올리지 않고 다른 직업으로 바로 이동할 수
          있습니다. 같은 직업을 다시 초기화하려면 원래대로 레벨 {V2_LEVEL_CAP}이
          필요합니다.
        </li>
        <li>
          <Em>모험가</Em>는 시작 상태이자 기본 킷입니다. 언제든 돌아가
          강인함·수련을 배울 수 있지만, 직업 숙련도와 정복 보상은 쌓이지 않습니다.
        </li>
      </UL>
      <Note>
        전투 직업은 전투 레벨 {V2_LEVEL_CAP}에 도달한 뒤 전직을 거듭하고, 생산
        직업은 캐릭터 레벨과 관계없이 각 생활 콘텐츠의 숙련 조건을 채워 계보를
        넓힙니다. 직업 숙련도는 재전직 후에도 유지됩니다.
      </Note>

      <H2>숙련도와 숙달 포인트</H2>
      <UL>
        <li>
          사냥에서 승리할 때마다 <Em>숙달 포인트</Em>가 공용 잔액으로 쌓입니다
          (깊은 사냥터일수록 많이).
        </li>
        <li>
          숙달 포인트는 <Em>수행</Em>(스탯 한계 올리기)과 <Em>스킬 습득</Em>에
          씁니다.
        </li>
        <li>
          <Em>전투 직업 숙련도</Em>는 현재 직업으로 사냥에서 승리할 때마다 1씩
          쌓입니다. <Em>벌목·채광·낚시 직업</Em>은 성공할 때마다 숙련도가 1 오릅니다.{" "}
          <Em>농사 직업</Em>은 수확할 때 얻은 농사 경험치만큼, <Em>요리 직업</Em>은 요리를
          만들 때 얻은 조리 경험치만큼 오릅니다. 요리 직업 숙련도는 하루{" "}
          {COOKING_JOB_MASTERY_DAILY_LIMIT.toLocaleString("ko-KR")}까지만 쌓이고, 한도는 매일
          자정에 새로 시작합니다. 숙련도는 전직해도 줄지 않고,
          전직 조건과 스탯 하한의 기준이 됩니다.
        </li>
        <li>
          사냥 화면 캐릭터 정보의 직업 아래에 <Em>다음 전직</Em>까지 필요한
          현재 직업 숙련도가 표시됩니다. 다른 선행 직업 조건은 전직 화면에서
          확인합니다.
        </li>
        <li>
          낚시는 예외적으로 현재 다른 직업이어도 전직해 본 낚시 직업 중
          <Em>가장 높은 차수</Em>의 숙련도가 챔질 성공당 1 오릅니다. 낚시 직업
          이력이 없으면 직업 숙련도가 오르지 않으며, 생존자 직군 숙련도는
          별도로 지급하지 않습니다.
        </li>
        <li>
          모험가 상태에서는 전투 직업 숙련도가 오르지 않습니다.
        </li>
      </UL>

      <H2>숙련의 탑</H2>
      <P>
        전투 탭의 <Em>숙련의 탑</Em>은 하루 한 번 보상을 받는 숙련 보조 콘텐츠입니다.
        도전 자체는 제한 없이 다시 할 수 있고, 그날 도달한 최고층 기준으로{" "}
        <Em>숙련 증서</Em>를 수령합니다.
      </P>
      <UL>
        <li>
          하루 첫 실제 전투에만 스태미나{" "}
          <Em>{MASTERY_TOWER_DAILY_ENTRY_STAMINA_COST}</Em>을 사용합니다. 월간 모험 지원권
          프리미엄 적용 중에는 이 비용을 받지 않습니다. 이후 층 진행과
          재도전은 무료이며, 한 번 시도한 뒤에는{" "}
          <Em>{MASTERY_TOWER_REENTRY_COOLDOWN_MS / 1_000}초</Em>가 지나면 다시
          입장할 수 있습니다.
        </li>
        <li>
          탑은 총 <Em>{MASTERY_TOWER_MAX_FLOOR}층</Em>이고, 각 층의 수호자와
          전투해 승리하면 다음 층으로 올라갑니다.
        </li>
        <li>
          각 층 전투는 <Em>{MASTERY_TOWER_MAX_TURNS}턴</Em> 제한이 있습니다. 턴은 틱이
          아니라 내 캐릭터가 행동한 횟수이고, 속도가 빠를수록 같은{" "}
          {MASTERY_TOWER_MAX_TURNS}턴이 더 이른 틱에 끝납니다.{" "}
          {MASTERY_TOWER_MAX_TURNS}턴과 전투 틱 상한(
          {ATB_TIMELINE_TICK_CAP.toLocaleString("ko-KR")}틱) 중 먼저 닿을 때까지 수호자를
          쓰러뜨리지 못하면 패배합니다.
        </li>
        <li>
          보상은 현재 직업에 바로 들어가지 않고 <Em>숙련 증서</Em>로 지급됩니다.
          증서는 해금된 직업에 원하는 수량만큼 사용해 그 직업 숙련도를 올릴 수
          있습니다.
        </li>
        <li>
          10·20·30·40·50층은 처음 도달했을 때 추가 보너스가 붙습니다. 일일 보상은 KST
          기준 하루 한 번만 수령합니다. 날짜가 바뀔 때까지 받지 않은 보상은 다음
          숙련의 탑 접속 시 숙련 증서로 자동 지급됩니다.
        </li>
        <li>
          숙련 증서 보상은 <Em>{MASTERY_TOWER_REWARD_MAX_FLOOR}층까지만</Em>
          증가합니다. <Em>51~{MASTERY_TOWER_MAX_FLOOR}층은 도전 구간</Em>이며 추가 보상 없이 역대 최고층
          기록만 높입니다.
        </li>
        <li>
          최고층과 체크포인트는 주간 초기화 없이 유지됩니다. 역대 최고층 기준으로
          10층 단위 체크포인트를 돌파하면 새 등반을 1층 또는 최근 체크포인트의
          다음 층에서 시작할 수 있습니다. 체크포인트에서 시작하면 그 체크포인트 층까지
          오늘 기록으로 인정되어, 시작층에서 바로 패배해도 해당 층 보상을 받을 수
          있습니다. 최초 돌파 보너스 기록도 유지되며,
          일일 진행과 보상 수령 여부는 매일 초기화됩니다.
        </li>
        <li>
          {MASTERY_TOWER_MAX_FLOOR}층을 완료한 뒤에는 같은 날 {MASTERY_TOWER_MAX_FLOOR}층 수호자에게 연습
          재도전할 수 있습니다.
          연습 승패는 최고층 기록과 보상을 바꾸지 않으며 추가 스태미나도 들지
          않습니다. 각 연습 시도 사이에는 같은 재입장 대기 시간이 적용됩니다.
        </li>
      </UL>
      <Table
        head={["층", "일일 기본 증서", "첫 달성 보너스"]}
        rows={MASTERY_TOWER_SAMPLE_FLOORS.map((floor) => {
          const milestone = MASTERY_TOWER_MILESTONES.find(
            (m) => m.floor === floor,
          );
          return [
            `${floor}층`,
            masteryTowerFloorReward(floor).toLocaleString("ko-KR"),
            milestone ? `+${milestone.bonus}` : "-",
          ];
        })}
        caption="표는 대표 층 예시입니다. 실제 수령량은 그날 최고 도달층으로 계산됩니다."
      />

      <H2>수행 (한계 올리기)</H2>
      <P>
        성장의 신전 <Em>수행</Em> 탭에서 숙달 포인트를 쓰면 먼저 <Em>수행 성장 직업</Em>을
        고릅니다. <Em>전직 이력이 있는 전투 직업</Em>이라면 현재 직업과 달라도 선택할
        수 있고, 목록에서 직업별 1회 성장 수치를 비교한 뒤 확정합니다. 생활 직업은
        수행 대상으로 고를 수 없습니다.
      </P>
      <P>
        수행 결과는 선택한 직업의 성장 프로필에 따라 해당 스탯의 <Em>한계치</Em>를
        올립니다(스탯 자체가 아니라 천장을 올리는 것). 한계를 높일수록 비용이
        증가하며, 넓어진 범위는 이후 레벨업 성장에 반영됩니다.
      </P>
    </>
  );
}

function JobRoadmap() {
  const root = buildJobRoadmap();
  return (
    <section className="mt-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          간략 전직 로드맵
        </h3>
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {[
            ["warrior", "전사"],
            ["martial", "무도가"],
            ["mage", "마법사"],
            ["rogue", "도적"],
            ["survivor", "생존자"],
            ["hybrid", "하이브리드"],
            ["production", "생산직 · 전투 Lv 제한 없음"],
          ].map(([key, label]) => (
            <span
              key={key}
              className={`manual-job-legend manual-job-${key}`}
            >
              {label}
            </span>
          ))}
        </div>
      </div>
      <JobRoadmapScroller>
        <ul className="manual-job-tree">
          <RoadmapBranch node={root} />
        </ul>
      </JobRoadmapScroller>
      <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
        초록색으로 강조된 생산직은 전투 레벨 제한 없이 생활 숙련 조건으로 전직할 수
        있습니다. 같은 생존자 계보라도 헬스 트레이너처럼 초록색 표시가 없는 직업은
        생산직이 아닙니다. 복합 표시는 여러 선행 직업 숙련도가 필요한 하이브리드
        전직입니다.
      </p>
      <style>{ROADMAP_CSS}</style>
    </section>
  );
}

function RoadmapBranch({ node }: { node: RoadmapNode }) {
  const tierLabel =
    node.tier === "start" ? "" : node.tier === 0 ? "루트" : `${node.tier}차`;
  return (
    <li>
      <div
        className={`manual-job-node manual-job-${node.group} ${
          node.hybrid ? "manual-job-hybrid" : ""
        } ${node.production ? "manual-job-production" : ""}`}
        title={node.prereqText || undefined}
      >
        {tierLabel && <span className="manual-job-tier">{tierLabel}</span>}
        <span className="manual-job-name">{node.name}</span>
        {node.hybrid && <span className="manual-job-badge">복합</span>}
      </div>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <RoadmapBranch key={child.id} node={child} />
          ))}
        </ul>
      )}
    </li>
  );
}

const ROADMAP_CSS = `
.manual-job-roadmap-wrap{position:relative;max-width:100%}
.manual-job-roadmap-controls{position:absolute;right:10px;top:10px;z-index:2;display:flex;gap:6px}
.manual-job-roadmap-button{display:inline-flex;height:30px;width:30px;align-items:center;justify-content:center;border:1px solid rgba(248,250,252,.18);border-radius:7px;background:rgba(23,19,29,.86);color:#f8fafc;box-shadow:0 8px 18px rgba(0,0,0,.28);transition:background-color .15s ease,border-color .15s ease,transform .12s ease}
.manual-job-roadmap-button:hover{border-color:rgba(248,250,252,.34);background:rgba(40,33,52,.95)}
.manual-job-roadmap-button:active{transform:translateY(1px)}
.manual-job-roadmap{max-width:100%;overflow-x:auto;overflow-y:hidden;color:#f8fafc;background:#17131d;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:28px 28px;overscroll-behavior-x:contain;touch-action:pan-x pan-y;-webkit-overflow-scrolling:touch;cursor:grab}
.manual-job-roadmap.is-dragging{cursor:grabbing}
.manual-job-tree{display:flex;width:max-content;min-width:max(100%,1320px);justify-content:flex-start;margin:0;padding:34px 24px 0}
.manual-job-tree ul{position:relative;display:flex;justify-content:center;margin:0;padding:34px 0 0}
.manual-job-tree li{position:relative;display:flex;flex-direction:column;align-items:center;list-style:none;margin:0;padding:34px 8px 0}
.manual-job-tree li::before,.manual-job-tree li::after{content:"";position:absolute;top:0;right:50%;width:50%;height:34px;border-top:2px solid #5e526e}
.manual-job-tree li::after{right:auto;left:50%;border-left:2px solid #5e526e}
.manual-job-tree li:only-child::before,.manual-job-tree li:only-child::after{display:none}
.manual-job-tree li:only-child{padding-top:0}
.manual-job-tree li:first-child::before,.manual-job-tree li:last-child::after{border:0}
.manual-job-tree li:last-child::before{border-right:2px solid #5e526e;border-radius:0 8px 0 0}
.manual-job-tree li:first-child::after{border-radius:8px 0 0 0}
.manual-job-tree>li>ul::before,.manual-job-tree ul ul::before{content:"";position:absolute;top:0;left:50%;width:0;height:34px;border-left:2px solid #5e526e}
.manual-job-node{--accent:#d9b45a;position:relative;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-width:102px;height:31px;padding:4px 12px 4px 9px;border:1px solid color-mix(in srgb,var(--accent) 74%,#ffffff 8%);border-left:5px solid var(--accent);border-radius:7px;background:#fffaf0;color:#211827;font-size:13px;font-weight:900;line-height:1;white-space:nowrap;box-shadow:0 9px 20px rgba(0,0,0,.28),inset 0 -2px 0 rgba(0,0,0,.08)}
.manual-job-tier{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:18px;padding:0 5px;border-radius:5px;background:color-mix(in srgb,var(--accent) 22%,#211827);color:#fff;font-size:9px;font-weight:900}
.manual-job-root{--accent:#f3c64b;background:#fff0a8;color:#2b2105}
.manual-job-warrior{--accent:#ff5f5f}
.manual-job-martial{--accent:#41d68a}
.manual-job-mage{--accent:#5aa8ff}
.manual-job-rogue{--accent:#c07cff}
.manual-job-survivor{--accent:#ff9c4a}
.manual-job-node.manual-job-hybrid{background:#fff2f6;border-color:#ff6b8b;color:#32111d}
.manual-job-node.manual-job-hybrid::after{content:"";position:absolute;inset:-5px;border:1px dashed #ff89a3;border-radius:8px;pointer-events:none}
.manual-job-badge{position:absolute;right:7px;top:-18px;display:inline-flex;align-items:center;justify-content:center;height:16px;padding:0 5px;border:1px solid #ff89a3;border-radius:5px;background:#3a1e2a;color:#ffd5df;font-size:9px;font-weight:900;box-shadow:0 7px 14px rgba(0,0,0,.25)}
.manual-job-node.manual-job-production{border-color:#10b981;border-left-color:#059669;background:#ecfdf5;color:#064e3b;box-shadow:0 0 0 3px rgba(16,185,129,.42),0 9px 20px rgba(0,0,0,.28),inset 0 -2px 0 rgba(0,0,0,.08)}
.manual-job-node.manual-job-production::before{content:"생산직";position:absolute;left:7px;top:-18px;display:inline-flex;height:16px;align-items:center;padding:0 5px;border:1px solid #34d399;border-radius:5px;background:#064e3b;color:#a7f3d0;font-size:9px;font-weight:900;box-shadow:0 7px 14px rgba(0,0,0,.25)}
.manual-job-legend{display:inline-flex;align-items:center;height:22px;border:1px solid color-mix(in srgb,var(--accent,#d9b45a) 70%,#ffffff 10%);border-left-width:4px;border-radius:6px;background:#211b2a;color:#f7f1ff;padding:0 7px}
.manual-job-legend.manual-job-hybrid{border-color:#ff6b8b;border-left-color:#ff6b8b;background:#3a1e2a;color:#ffd5df}
.manual-job-legend.manual-job-production{border-color:#34d399;border-left-color:#10b981;background:#064e3b;color:#a7f3d0}
`;
