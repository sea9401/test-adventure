import type {
  CombatLoadoutPreset,
  CombatLoadoutPresetSlots,
  CombatPresetLinks,
} from "./combatLoadoutPresets";
import { V2_SKILLS, isLifestyleSkill, type V2SkillId, type V2SkillsState } from "./v2Skills";

// 전투 프리셋의 스킬·패턴을 스킬 프리셋·패턴 프리셋에 연결하는 규칙.
//
// 연결한 전투 프리셋은 고른 프리셋의 내용을 그대로 복사해 갖고 있고, 그 프리셋이 바뀔 때마다
// syncCombatPresetLinks로 다시 맞춘다. 그래서 전투 프리셋을 읽는 쪽은 연결을 몰라도 된다.

/** 고를 수 있는 프리셋. skills.v2의 loadoutPresets(스킬)와 presets(패턴). */
export type CombatPresetLinkLibrary = Pick<V2SkillsState, "loadoutPresets" | "presets">;

/** 스킬·패턴마다 연결할 프리셋 이름. null이면 이 칸에 직접 저장한 내용을 쓴다. */
export type CombatPresetLinkChoice = { skills: string | null; pattern: string | null };

type PresetContent = Pick<CombatLoadoutPreset, "skills" | "pattern">;

const same = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

function withLinks<T extends object>(content: T, links: CombatPresetLinks): T {
  const { links: _previous, ...rest } = content as T & { links?: CombatPresetLinks };
  return (links.skills || links.pattern ? { ...rest, links } : rest) as T;
}

/** 고른 프리셋에 연결한다. 고른 프리셋이 없으면 null. */
export function linkCombatPreset(
  preset: CombatLoadoutPreset,
  choice: CombatPresetLinkChoice,
  library: CombatPresetLinkLibrary,
): CombatLoadoutPreset | null {
  const skills = library.loadoutPresets?.find((entry) => entry.name === choice.skills);
  const pattern = library.presets?.find((entry) => entry.name === choice.pattern);
  if ((choice.skills && !skills) || (choice.pattern && !pattern)) return null;
  return withLinks(
    {
      ...preset,
      skills: skills ? [...skills.skills] : preset.skills,
      pattern: pattern ? pattern.pattern : preset.pattern,
    },
    {
      ...(skills ? { skills: skills.name } : {}),
      ...(pattern ? { pattern: pattern.name } : {}),
    },
  );
}

/**
 * 스킬·패턴 프리셋이 바뀐 뒤 연결한 전투 프리셋을 맞춘다. 지워진 프리셋은 마지막 내용을 남기고
 * 연결만 푼다. updated·unlinked는 영향을 받은 전투 프리셋 이름이고, 둘 다 비면 받은 목록 그대로다.
 */
export function syncCombatPresetLinks(
  presets: CombatLoadoutPresetSlots,
  library: CombatPresetLinkLibrary,
): { presets: CombatLoadoutPresetSlots; updated: string[]; unlinked: string[] } {
  const updated: string[] = [];
  const unlinked: string[] = [];
  const next = presets.map((preset) => {
    if (!preset?.links) return preset;
    const { links } = preset;
    const choice: CombatPresetLinkChoice = {
      skills: library.loadoutPresets?.some((entry) => entry.name === links.skills)
        ? links.skills!
        : null,
      pattern: library.presets?.some((entry) => entry.name === links.pattern)
        ? links.pattern!
        : null,
    };
    const synced = linkCombatPreset(preset, choice, library) ?? preset;
    if (!same(synced.skills, preset.skills) || !same(synced.pattern, preset.pattern)) {
      updated.push(preset.name);
    }
    if ((links.skills && !choice.skills) || (links.pattern && !choice.pattern)) {
      unlinked.push(preset.name);
    }
    return synced;
  });
  return updated.length + unlinked.length > 0
    ? { presets: next, updated, unlinked }
    : { presets, updated, unlinked };
}

// 배운 생활 스킬은 저절로 장착된다. 그대로 비교하면 생활 스킬을 배울 때마다 연결이 풀린다.
const combatSkills = (skills: readonly V2SkillId[]) =>
  skills.filter((id) => !V2_SKILLS[id] || !isLifestyleSkill(V2_SKILLS[id]));

/** 지금 세팅으로 덮어쓰면 풀리는 연결. 지금 세팅이 연결한 프리셋과 다른 쪽만 true. */
export function brokenCombatPresetLinks(
  preset: CombatLoadoutPreset,
  current: PresetContent,
): { skills: boolean; pattern: boolean } {
  return {
    skills:
      Boolean(preset.links?.skills) &&
      !same(combatSkills(preset.skills), combatSkills(current.skills)),
    pattern: Boolean(preset.links?.pattern) && !same(preset.pattern, current.pattern),
  };
}

/** 지금 세팅으로 덮어쓴 뒤의 스킬·패턴·연결. 유지되는 연결은 그 프리셋의 내용을 그대로 쓴다. */
export function overwriteCombatPresetContent(
  previous: CombatLoadoutPreset | null,
  current: PresetContent,
): PresetContent & { links?: CombatPresetLinks } {
  const broken = previous ? brokenCombatPresetLinks(previous, current) : null;
  const skills = broken?.skills ? undefined : previous?.links?.skills;
  const pattern = broken?.pattern ? undefined : previous?.links?.pattern;
  return withLinks<PresetContent & { links?: CombatPresetLinks }>(
    {
      skills: previous && skills ? previous.skills : current.skills,
      pattern: previous && pattern ? previous.pattern : current.pattern,
    },
    { ...(skills ? { skills } : {}), ...(pattern ? { pattern } : {}) },
  );
}
