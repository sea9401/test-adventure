// 비결 화면이 쓰는 순수 계산(거르기·정렬·표시 문구). 화면 컴포넌트와 시험이 같이 쓴다.
import {
  SKILL_SECRET_DISMANTLE_FRAGMENTS,
  SKILL_SECRET_GRADE_LABEL,
  SKILL_SECRET_ITEM_CAP,
  SKILL_SECRET_KINDS,
  fillSkillSecretRule,
  formatSkillSecretValue,
  skillSecretKind,
  type SkillSecretGrade,
  type SkillSecretKind,
  type SkillSecretKindId,
  activeSkillSecretTargetSkill,
  skillSecretKindTargetName,
} from "@/adventure/data/v2/skillSecrets";
import type { SecretBranchProgress } from "@/adventure/data/v2/skillSecretBranch";
import type { SkillSecretItem, SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import type { SkillSecretSlotStatus } from "@/adventure/data/v2/skillSecretLoadout";
import { SKILL_SECRET_TARGETS, skillSecretTargetsForPool } from "@/adventure/data/v2/skillSecretTargets";
import { UNEXPLORED_MONSTER_POOLS, UNEXPLORED_POOL_BY_ID, type UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import type { V2SkillId } from "@/adventure/data/v2/v2Skills";

/** GET/POST /api/v2/skill-secrets 응답 중 화면이 쓰는 부분. */
export type SkillSecretsView = {
  save: SkillSecretSave;
  /** 탐색 포인트와 숙련 진행도, 가지 한 칸을 되돌리는 골드. */
  branch: SecretBranchProgress & { refundGoldCost: number };
  slotStatus: SkillSecretSlotStatus[];
  equippedSkillIds: V2SkillId[];
  wallet: { gold: number; bankedGold: number };
  poolMaterials: Partial<Record<UnexploredPoolId, number>>;
};

/** 등급 글자색. 하급은 중립, 중급 하늘, 상급 바이올렛(스킬 계열), 극의 앰버(희귀). */
export const SKILL_SECRET_GRADE_TONE: Record<SkillSecretGrade, string> = {
  low: "text-zinc-600 dark:text-zinc-300",
  mid: "text-sky-700 dark:text-sky-300",
  high: "text-violet-700 dark:text-violet-300",
  apex: "text-amber-700 dark:text-amber-300",
};

const GRADE_RANK: Record<SkillSecretGrade, number> = { low: 0, mid: 1, high: 2, apex: 3 };

export function slotIndexOf(save: SkillSecretSave, iid: string): number {
  return save.slots.findIndex((slot) => slot === iid);
}

/** 가진 비결 보기: 장착한 스킬의 비결만 또는 전체, 이름으로 찾기, 묶는 기준. */
export type SecretOwnedFilter = {
  view: "equipped" | "all";
  query: string;
  groupBy: "pool" | "target" | "grade";
};

export const SECRET_GROUP_LABEL: Record<SecretOwnedFilter["groupBy"], string> = {
  pool: "무리별",
  target: "대상 스킬별",
  grade: "등급별",
};

export type SecretOwnedGroup = { key: string; label: string; items: SkillSecretItem[] };

const KIND_ORDER = new Map<string, number>(SKILL_SECRET_KINDS.map((kind, index) => [kind.id, index]));
const TARGET_ORDER = new Map<string, number>(SKILL_SECRET_TARGETS.map((target, index) => [target.id, index]));
const POOL_ORDER = new Map<string, number>(UNEXPLORED_MONSTER_POOLS.map((pool, index) => [pool.id, index]));

/** 장착한 스킬에 걸리는 비결이거나 칸에 낀 비결. 낀 비결은 대상 스킬을 빼 두었어도 보인다. */
function inEquippedView(save: SkillSecretSave, item: SkillSecretItem, equippedSkillIds: readonly V2SkillId[]): boolean {
  const kind = skillSecretKind(item.kindId);
  if (!kind) return false;
  return slotIndexOf(save, item.iid) >= 0 || activeSkillSecretTargetSkill(kind, equippedSkillIds) !== undefined;
}

/** 처음 보기: 장착한 스킬의 비결이 하나라도 있으면 그것부터, 없으면 전체. */
export function defaultSecretOwnedFilter(save: SkillSecretSave, equippedSkillIds: readonly V2SkillId[]): SecretOwnedFilter {
  const view = save.items.some((item) => inEquippedView(save, item, equippedSkillIds)) ? "equipped" : "all";
  return { view, query: "", groupBy: "pool" };
}

/**
 * 가진 비결을 거르고 묶는다. 찾기는 비결 이름과 대상 스킬 이름에 걸린다.
 * 묶음 안은 낀 것 → 등급 높은 것 → 종류표 순서 → 좋은 수치 순이다.
 */
export function ownedSecretRows(
  save: SkillSecretSave,
  equippedSkillIds: readonly V2SkillId[],
  filter: SecretOwnedFilter,
): SecretOwnedGroup[] {
  const query = filter.query.trim().toLowerCase();
  const groups = new Map<string, SecretOwnedGroup & { order: number }>();
  for (const item of save.items) {
    const kind = skillSecretKind(item.kindId);
    if (!kind) continue;
    if (filter.view === "equipped" && !inEquippedView(save, item, equippedSkillIds)) continue;
    const targetName = skillSecretKindTargetName(kind);
    if (query && !`${kind.name} 비결`.toLowerCase().includes(query) && !targetName.toLowerCase().includes(query)) continue;
    const group =
      filter.groupBy === "pool"
        ? { key: kind.poolId, label: UNEXPLORED_POOL_BY_ID[kind.poolId].name, order: POOL_ORDER.get(kind.poolId)! }
        : filter.groupBy === "target"
          ? { key: kind.targetId, label: targetName, order: TARGET_ORDER.get(kind.targetId) ?? 0 }
          : { key: item.grade, label: SKILL_SECRET_GRADE_LABEL[item.grade], order: -GRADE_RANK[item.grade] };
    const existing = groups.get(group.key) ?? { ...group, items: [] };
    existing.items.push(item);
    groups.set(group.key, existing);
  }
  return [...groups.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ key, label, items }) => ({
      key,
      label,
      items: items.sort((a, b) => {
        const slotted = Number(slotIndexOf(save, b.iid) >= 0) - Number(slotIndexOf(save, a.iid) >= 0);
        if (slotted) return slotted;
        const grade = GRADE_RANK[b.grade] - GRADE_RANK[a.grade];
        if (grade) return grade;
        const order = KIND_ORDER.get(a.kindId)! - KIND_ORDER.get(b.kindId)!;
        return order || b.value - a.value;
      }),
    }));
}

export const SKILL_SECRET_TYPE_LABEL: Record<SkillSecretKind["type"], string> = { convert: "전환형", boost: "강화형" };

export type SecretCatalogKind = {
  id: SkillSecretKindId;
  /** "삼침 비결" */
  name: string;
  typeLabel: string;
  /** 하급 최소에서 극의 최대까지의 범위를 넣은 규칙 문장. */
  text: string;
  found: boolean;
};

export type SecretCatalog = {
  found: number;
  total: number;
  pools: Array<{
    poolId: UnexploredPoolId;
    poolName: string;
    found: number;
    total: number;
    targets: Array<{ targetId: string; name: string; kinds: SecretCatalogKind[] }>;
  }>;
};

/** 대상의 두 종류. 전환형이 먼저다. */
function kindsOfTarget(targetId: string): SkillSecretKind[] {
  return SKILL_SECRET_KINDS.filter((kind) => kind.targetId === targetId).sort(
    (a, b) => Number(a.type === "boost") - Number(b.type === "boost"),
  );
}

/** 비결 목록: 무리별 전체 종류와 한 번이라도 얻었는지. 보상은 없고 무엇이 있는지 보는 자리다. */
export function secretCatalog(discovered: readonly string[]): SecretCatalog {
  const known = new Set(discovered);
  const pools = UNEXPLORED_MONSTER_POOLS.map((pool) => {
    const targets = skillSecretTargetsForPool(pool.id).map((target) => ({
      targetId: target.id,
      name: target.name,
      kinds: kindsOfTarget(target.id).map((kind): SecretCatalogKind => ({
        id: kind.id,
        name: `${kind.name} 비결`,
        typeLabel: SKILL_SECRET_TYPE_LABEL[kind.type],
        text: fillSkillSecretRule(
          kind.ruleText,
          `${formatSkillSecretValue(kind.ranges.low[0], kind.step)}~${formatSkillSecretValue(kind.ranges.apex[1], kind.step)}`,
        ),
        found: known.has(kind.id),
      })),
    }));
    const kinds = targets.flatMap((target) => target.kinds);
    return {
      poolId: pool.id,
      poolName: pool.name,
      found: kinds.filter((kind) => kind.found).length,
      total: kinds.length,
      targets,
    };
  });
  return {
    found: pools.reduce((sum, pool) => sum + pool.found, 0),
    total: pools.reduce((sum, pool) => sum + pool.total, 0),
    pools,
  };
}

export type SecretCraftChoice = {
  targetId: string;
  name: string;
  /** 이 대상의 스킬을 지금 장착했는지. 장착한 대상이 위에 온다. */
  equipped: boolean;
  convert: SkillSecretKind;
  boost: SkillSecretKind;
};

/** 제작에서 고를 대상 스킬. 무리 → 대상 스킬 → 전환형·강화형 → 등급 순서의 둘째 단계다. */
export function craftChoices(poolId: UnexploredPoolId, equippedSkillIds: readonly string[]): SecretCraftChoice[] {
  const equipped = new Set(equippedSkillIds);
  return skillSecretTargetsForPool(poolId)
    .map((target): SecretCraftChoice => {
      const [convert, boost] = kindsOfTarget(target.id);
      return {
        targetId: target.id,
        name: target.name,
        equipped: target.skillIds.some((skillId) => equipped.has(skillId)),
        convert,
        boost,
      };
    })
    .sort((a, b) => Number(b.equipped) - Number(a.equipped));
}

export type SkillSecretText = {
  name: string;
  gradeLabel: string;
  valueText: string;
  effect: string;
  rangeText: string;
  skillName: string;
  poolName: string;
  materialName: string;
  dismantleFragments: number;
};

export function skillSecretText(item: Pick<SkillSecretItem, "kindId" | "grade" | "value">): SkillSecretText {
  const kind = skillSecretKind(item.kindId)!;
  const [min, max] = kind.ranges[item.grade];
  const pool = UNEXPLORED_POOL_BY_ID[kind.poolId];
  const valueText = formatSkillSecretValue(item.value, kind.step);
  return {
    name: `${kind.name} 비결`,
    gradeLabel: SKILL_SECRET_GRADE_LABEL[item.grade],
    valueText,
    effect: kind.effectText(item.value),
    rangeText: min === max
      ? `${SKILL_SECRET_GRADE_LABEL[item.grade]} ${formatSkillSecretValue(min, kind.step)}`
      : `${SKILL_SECRET_GRADE_LABEL[item.grade]} ${formatSkillSecretValue(min, kind.step)}~${formatSkillSecretValue(max, kind.step)}`,
    skillName: skillSecretKindTargetName(kind),
    poolName: pool.name,
    materialName: pool.materialName,
    dismantleFragments: SKILL_SECRET_DISMANTLE_FRAGMENTS[item.grade],
  };
}

/** 규칙 문장의 수치 자리에 등급 범위를 넣는다. 예: "출혈 1중첩당 기본 공격 피해 +1~2%". */
export function skillSecretEffectRangeText(kindId: SkillSecretItem["kindId"], grade: SkillSecretGrade): string {
  const kind = skillSecretKind(kindId)!;
  const [min, max] = kind.ranges[grade];
  const maxText = formatSkillSecretValue(max, kind.step);
  return fillSkillSecretRule(kind.ruleText, min === max ? maxText : `${formatSkillSecretValue(min, kind.step)}~${maxText}`);
}

export function walletTotal(view: Pick<SkillSecretsView, "wallet">): number {
  return view.wallet.gold + view.wallet.bankedGold;
}

export const SKILL_SECRET_ERRORS: Record<string, string> = {
  not_found: "비결을 찾지 못했습니다. 목록을 다시 불러와 주세요.",
  locked: "잠근 비결은 쓸 수 없습니다. 잠금을 먼저 풀어 주세요.",
  equipped: "낀 비결은 쓸 수 없습니다. 칸에서 먼저 빼 주세요.",
  listed: "거래소에 올린 비결입니다.",
  mismatch: "같은 무리, 같은 등급 비결 3개가 필요합니다.",
  need_three: "같은 무리, 같은 등급 비결 3개가 필요합니다.",
  max_grade: "극의는 더 합성할 수 없습니다.",
  cap: `비결은 ${SKILL_SECRET_ITEM_CAP}개까지 가질 수 있습니다.`,
  fragments: "비결 조각이 모자랍니다.",
  slot: "칸을 다시 골라 주세요.",
  same_target: "같은 스킬의 비결은 한 칸에만 낄 수 있습니다.",
  gold: "골드가 모자랍니다. 소지금과 은행을 합쳐 냅니다.",
  material: "특화 재료가 모자랍니다.",
  unknown: "가지 칸을 찾지 못했습니다. 화면을 다시 불러와 주세요.",
  no_points: "탐색 포인트가 없습니다.",
  needs_search: "비결 탐색을 먼저 찍어야 합니다.",
  already: "이미 찍은 칸입니다.",
  not_allocated: "찍지 않은 칸입니다.",
  has_children: "이 무리의 나머지 칸을 먼저 되돌려야 합니다.",
  no_target_node: "표적 지정을 먼저 찍어야 합니다.",
  wrong_pool: "이 무리에서 비결이 나오는 스킬만 표적으로 고를 수 있습니다.",
  unauthorized: "로그인 상태를 확인해 주세요.",
  rate_limited: "요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",
};
