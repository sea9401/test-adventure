// 비결 화면이 쓰는 순수 계산(거르기·정렬·표시 문구). 화면 컴포넌트와 시험이 같이 쓴다.
import {
  SKILL_SECRET_DISMANTLE_FRAGMENTS,
  SKILL_SECRET_GRADE_LABEL,
  SKILL_SECRET_ITEM_CAP,
  formatSkillSecretValue,
  skillSecretKind,
  type SkillSecretGrade,
} from "@/adventure/data/v2/skillSecrets";
import type { SkillSecretItem, SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import type { SkillSecretSlotStatus } from "@/adventure/data/v2/skillSecretLoadout";
import { UNEXPLORED_POOL_BY_ID, type UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import { V2_SKILLS, type V2SkillId } from "@/adventure/data/v2/v2Skills";

/** GET/POST /api/v2/skill-secrets 응답 중 화면이 쓰는 부분. */
export type SkillSecretsView = {
  save: SkillSecretSave;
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

export type SkillSecretFilter = {
  poolId: UnexploredPoolId | "all";
  grade: SkillSecretGrade | "all";
  /** 대상 스킬. "equipped"는 지금 장착한 스킬 전부. */
  skillId: V2SkillId | "equipped" | "all";
};

export const ALL_SKILL_SECRETS: SkillSecretFilter = { poolId: "all", grade: "all", skillId: "all" };

/** 대상 스킬 거르기 선택지: 가진 비결의 대상 스킬만, 이름순. */
export function skillSecretSkillOptions(save: SkillSecretSave): Array<{ skillId: V2SkillId; name: string }> {
  const ids = new Set<V2SkillId>();
  for (const item of save.items) {
    const kind = skillSecretKind(item.kindId);
    if (kind) ids.add(kind.skillId);
  }
  return [...ids]
    .map((skillId) => ({ skillId, name: V2_SKILLS[skillId]?.name ?? skillId }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

export function slotIndexOf(save: SkillSecretSave, iid: string): number {
  return save.slots.findIndex((slot) => slot === iid);
}

/** 낀 것 → 등급 높은 것 → 종류표 순서 → 좋은 수치 순. */
export function filterSkillSecrets(
  save: SkillSecretSave,
  filter: SkillSecretFilter,
  equippedSkillIds: readonly V2SkillId[],
): SkillSecretItem[] {
  const equippedSkills = new Set(equippedSkillIds);
  return save.items
    .filter((item) => {
      const kind = skillSecretKind(item.kindId);
      if (!kind) return false;
      if (filter.poolId !== "all" && kind.poolId !== filter.poolId) return false;
      if (filter.grade !== "all" && item.grade !== filter.grade) return false;
      if (filter.skillId === "equipped") return equippedSkills.has(kind.skillId);
      return filter.skillId === "all" || kind.skillId === filter.skillId;
    })
    .sort((a, b) => {
      const slotted = Number(slotIndexOf(save, b.iid) >= 0) - Number(slotIndexOf(save, a.iid) >= 0);
      if (slotted) return slotted;
      const grade = GRADE_RANK[b.grade] - GRADE_RANK[a.grade];
      if (grade) return grade;
      if (a.kindId !== b.kindId) return a.kindId.localeCompare(b.kindId);
      return skillSecretKind(a.kindId)?.lowerIsBetter ? a.value - b.value : b.value - a.value;
    });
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
    skillName: V2_SKILLS[kind.skillId]?.name ?? kind.skillId,
    poolName: pool.name,
    materialName: pool.materialName,
    dismantleFragments: SKILL_SECRET_DISMANTLE_FRAGMENTS[item.grade],
  };
}

/** 효과 문장의 수치 자리에 등급 범위를 넣는다. 예: "출혈 1중첩당 기본 공격 피해 +1~2%". */
export function skillSecretEffectRangeText(kindId: SkillSecretItem["kindId"], grade: SkillSecretGrade): string {
  const kind = skillSecretKind(kindId)!;
  const [min, max] = kind.ranges[grade];
  const maxText = formatSkillSecretValue(max, kind.step);
  if (min === max) return kind.effectText(max);
  return kind.effectText(max).replace(maxText, `${formatSkillSecretValue(min, kind.step)}~${maxText}`);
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
  same_skill: "같은 스킬의 비결은 한 칸에만 낄 수 있습니다.",
  gold: "골드가 모자랍니다. 소지금과 은행을 합쳐 냅니다.",
  material: "특화 재료가 모자랍니다.",
  unauthorized: "로그인 상태를 확인해 주세요.",
  rate_limited: "요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",
};
