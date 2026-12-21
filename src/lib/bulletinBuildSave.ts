// 게시판 글에 붙은 세팅을 내 프리셋으로 저장한다 — 스킬 목록은 스킬 프리셋 한 칸, 전투 패턴은
// 패턴 프리셋 한 칸. 지금 장착한 스킬과 전투 패턴은 건드리지 않는다(적용은 프리셋 화면에서 하고,
// 배우지 않은 스킬과 SP 초과는 그 화면의 조정이 처리한다). 장비는 가져오지 않는다.

import {
  PRESET_NAME_MAX,
  totalPresetSlots,
} from "@/adventure/data/v2/v2LoadoutPresets";
import type { V2SkillsState } from "@/adventure/data/v2/v2Skills";
import {
  V2_COMBAT_PATTERN_MAX_PRESETS,
  type V2CombatPattern,
} from "@/adventure/v2/combat/combatPattern";
import type { BulletinBuildShare } from "./bulletinBuildShare";

export type BulletinBuildSaveResult = {
  /** 저장한 프리셋 이름. 스킬 프리셋과 패턴 프리셋에 같은 이름을 쓴다. */
  name: string;
  /** 스킬 프리셋에 넣은 내용. 넣지 않았으면 null. notLearned = 아직 배우지 않은 스킬 수. */
  skillPreset: { skillCount: number; notLearned: number } | null;
  /** 패턴 프리셋에 넣은 내용. 넣지 않았으면 null. notLearned = 패턴이 가리키는, 배우지 않은 스킬 수. */
  patternPreset: { blockCount: number; notLearned: number } | null;
  /** 넣을 스킬 목록이 있는데 칸이 가득 차 넣지 못했다. */
  skillPresetsFull: boolean;
  patternPresetsFull: boolean;
};

/** 프리셋 기본 이름: "글쓴이 직업". 프리셋 이름 길이 한도에 맞춘다. */
export function bulletinBuildSaveName(authorName: string, jobName: string): string {
  const name = `${authorName.trim()} ${jobName.trim()}`.trim();
  return name.slice(0, PRESET_NAME_MAX).trimEnd() || "게시판 세팅";
}

// 두 프리셋 목록 어디에도 없는 이름. 같은 이름으로 짝을 알아볼 수 있게 양쪽을 함께 본다.
function freeName(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const candidate = `${base.slice(0, PRESET_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function patternSkillIds(pattern: V2CombatPattern): Set<string> {
  const ids = new Set<string>();
  for (const { action } of pattern.blocks) {
    if (action.kind === "skill") ids.add(action.skillId);
    if (action.kind === "alternate") {
      ids.add(action.firstSkillId);
      ids.add(action.secondSkillId);
    }
  }
  return ids;
}

export function addBulletinBuildToPresets(
  skills: V2SkillsState,
  build: BulletinBuildShare,
  baseName: string,
): { skills: V2SkillsState; result: BulletinBuildSaveResult } {
  const skillPresets = skills.loadoutPresets ?? [];
  const patternPresets = skills.presets ?? [];
  const learned = new Set<string>(skills.learned);
  const name = freeName(
    baseName,
    new Set([...skillPresets, ...patternPresets].map((preset) => preset.name)),
  );

  const wantsSkills = build.skills.length > 0;
  const pattern = build.pattern && build.pattern.blocks.length > 0 ? build.pattern : null;
  const skillPresetsFull = wantsSkills && skillPresets.length >= totalPresetSlots();
  const patternPresetsFull =
    pattern != null && patternPresets.length >= V2_COMBAT_PATTERN_MAX_PRESETS;
  const savesSkills = wantsSkills && !skillPresetsFull;
  const savesPattern = pattern != null && !patternPresetsFull;

  const next: V2SkillsState = { ...skills };
  if (savesSkills) {
    next.loadoutPresets = [...skillPresets, { name, skills: [...build.skills] }];
  }
  if (savesPattern) {
    next.presets = [...patternPresets, { name, pattern }];
  }

  return {
    skills: next,
    result: {
      name,
      skillPreset: savesSkills
        ? {
            skillCount: build.skills.length,
            notLearned: build.skills.filter((id) => !learned.has(id)).length,
          }
        : null,
      patternPreset: savesPattern
        ? {
            blockCount: pattern.blocks.length,
            notLearned: [...patternSkillIds(pattern)].filter((id) => !learned.has(id))
              .length,
          }
        : null,
      skillPresetsFull,
      patternPresetsFull,
    },
  };
}
