// 비결 찾기: 비결 이름, 대상 스킬 이름, (계열 대상이면) 그 계열에 든 스킬 이름으로 찾는다.
import { skillSecretKind, skillSecretKindTargetName, type SkillSecretKind } from "@/adventure/data/v2/skillSecrets";
import { skillSecretTarget } from "@/adventure/data/v2/skillSecretTargets";
import { V2_SKILLS, type V2SkillDefinition } from "@/adventure/data/v2/v2Skills";

const SKILLS = V2_SKILLS as Readonly<Record<string, V2SkillDefinition>>;
const cache = new Map<string, string>();

/** 찾기에 쓰는 글(소문자). 종류마다 한 번만 만든다. */
export function skillSecretSearchText(kind: SkillSecretKind): string {
  const cached = cache.get(kind.id);
  if (cached !== undefined) return cached;
  const skillNames = (skillSecretTarget(kind.targetId)?.skillIds ?? []).map((skillId) => SKILLS[skillId]?.name ?? "");
  const text = [`${kind.name} 비결`, skillSecretKindTargetName(kind), ...skillNames].join(" ").toLowerCase();
  cache.set(kind.id, text);
  return text;
}

/** 빈 검색어는 모두 맞는 것으로 친다. */
export function skillSecretMatchesSearch(kind: SkillSecretKind, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle.length === 0 || skillSecretSearchText(kind).includes(needle);
}

const LISTING_PREFIX = "skill_secret:";

/** 거래소 품목 ID(`skill_secret:<종류>:<등급>`)의 비결 종류. 비결 품목이 아니면 null. */
export function skillSecretKindOfListingItemId(itemId: string): SkillSecretKind | null {
  if (!itemId.startsWith(LISTING_PREFIX)) return null;
  return skillSecretKind(itemId.slice(LISTING_PREFIX.length).split(":")[0] ?? "") ?? null;
}
