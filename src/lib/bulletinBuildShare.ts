// 게시판 글에 붙이는 세팅 복사본 — 글을 올린 시점의 스킬·전투 패턴·장비.
// 내용은 서버가 글쓴이의 세이브에서 만든다(클라이언트가 보낸 값은 저장하지 않는다).
// 장비는 채팅 장비 공유와 같은 공개 형식이라 개체 번호·잠금 여부가 들어가지 않는다.

import {
  V2_SKILLS,
  isLifestyleSkill,
  parseV2SkillsState,
  type V2SkillId,
} from "@/adventure/data/v2/v2Skills";
import {
  V2_EQUIPMENT,
  parseEquipmentSave,
  type V2EquipInstance,
  type V2EquipSlot,
} from "@/adventure/data/v2/v2Equipment";
import {
  COMBAT_LOADOUT_EQUIPMENT_SLOTS,
  COMBAT_LOADOUT_PRESET_STORED_SLOTS,
  eligiblePresetEquipment,
  eligiblePresetSkills,
  parseCombatLoadoutPresets,
} from "@/adventure/data/v2/combatLoadoutPresets";
import { arenaPatternActionSummary } from "@/adventure/data/v2/arenaLoadout";
import {
  parseCombatPattern,
  type V2CombatPattern,
} from "@/adventure/v2/combat/combatPattern";
import {
  chatEquipmentLinkFromInstance,
  parseChatEquipmentLink,
  type ChatEquipmentLink,
} from "@/lib/chat-item-link";

const JOB_NAME_MAX = 40;

export type BulletinBuildShare = {
  v: 1;
  /** 글을 올린 시점의 직업 이름. */
  jobName: string;
  level: number;
  /** 장착 순서 그대로. 생활 스킬은 담지 않는다. */
  skills: V2SkillId[];
  /** null이면 기본 패턴. */
  pattern: V2CombatPattern | null;
  equipment: Partial<Record<V2EquipSlot, ChatEquipmentLink>>;
};

export type BulletinBuildSource =
  | { source: "current" }
  | { source: "preset"; slot: number };

export type BulletinBuildRequest =
  | { kind: "keep" }
  | { kind: "remove" }
  | { kind: "capture"; source: BulletinBuildSource };

export type BulletinBuildView = {
  jobName: string;
  level: number;
  skills: { id: string; name: string; passive: boolean }[];
  patternActions: { key: string; name: string; condition: string }[];
  /** 여섯 칸 고정 순서. 빈 칸은 link가 null. */
  equipment: { slot: V2EquipSlot; link: ChatEquipmentLink | null }[];
};

export type BulletinBuildCaptureError = "empty_preset" | "empty_build";

/** 글쓰기 화면의 고르는 목록 한 줄. 개수는 실제로 올라갈 내용으로 센다. */
export type BulletinBuildSourceRow = {
  source: BulletinBuildSource;
  /** "현재 세팅" 또는 프리셋 이름. 글쓴이 본인에게만 보인다. */
  label: string;
  skillCount: number;
  patternCount: number;
  equipmentCount: number;
  /** 붙일 스킬도 장비도 없어 고를 수 없는 줄. */
  empty: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isKnownSkill(id: unknown): id is V2SkillId {
  return (
    typeof id === "string" && Object.prototype.hasOwnProperty.call(V2_SKILLS, id)
  );
}

/** 요청 본문의 build 값. 키가 없으면 그대로 두고, null이면 떼고, 형식이 틀리면 null을 돌려준다. */
export function parseBulletinBuildRequest(
  raw: unknown,
): BulletinBuildRequest | null {
  if (raw === undefined) return { kind: "keep" };
  if (raw === null) return { kind: "remove" };
  if (!isRecord(raw)) return null;
  if (raw.source === "current") {
    return { kind: "capture", source: { source: "current" } };
  }
  if (raw.source !== "preset") return null;
  const slot = raw.slot;
  if (
    typeof slot !== "number" ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot >= COMBAT_LOADOUT_PRESET_STORED_SLOTS
  ) {
    return null;
  }
  return { kind: "capture", source: { source: "preset", slot } };
}

function equipmentLinks(
  slotToIid: Partial<Record<V2EquipSlot, string>>,
  owned: readonly V2EquipInstance[],
): BulletinBuildShare["equipment"] {
  const ownedByIid = new Map(owned.map((instance) => [instance.iid, instance]));
  const equipment: BulletinBuildShare["equipment"] = {};
  for (const slot of COMBAT_LOADOUT_EQUIPMENT_SLOTS) {
    const iid = slotToIid[slot];
    const instance = iid ? ownedByIid.get(iid) : undefined;
    if (instance && V2_EQUIPMENT[instance.id]?.slot === slot) {
      equipment[slot] = chatEquipmentLinkFromInstance(instance);
    }
  }
  return equipment;
}

export function captureBulletinBuildShare(input: {
  source: BulletinBuildSource;
  skillsRaw: unknown;
  equipmentRaw: unknown;
  presetsRaw: unknown;
  jobName: string;
  level: number;
}):
  | { ok: true; build: BulletinBuildShare }
  | { ok: false; error: BulletinBuildCaptureError } {
  const skillsState = parseV2SkillsState(input.skillsRaw);
  const { owned, equipped } = parseEquipmentSave(input.equipmentRaw);

  let skills: V2SkillId[];
  let pattern: V2CombatPattern | null;
  let slotToIid: Partial<Record<V2EquipSlot, string>>;
  if (input.source.source === "current") {
    skills = skillsState.equipped;
    pattern = skillsState.pattern ?? null;
    slotToIid = equipped;
  } else {
    const preset = parseCombatLoadoutPresets(input.presetsRaw)[
      input.source.slot
    ];
    if (!preset) return { ok: false, error: "empty_preset" };
    skills = eligiblePresetSkills(preset, skillsState.learned).skills;
    pattern = preset.pattern;
    slotToIid = eligiblePresetEquipment(preset, owned).equipment;
  }

  const combatSkills = skills.filter(
    (id) => isKnownSkill(id) && !isLifestyleSkill(V2_SKILLS[id]),
  );
  const equipment = equipmentLinks(slotToIid, owned);
  if (combatSkills.length === 0 && Object.keys(equipment).length === 0) {
    return { ok: false, error: "empty_build" };
  }

  return {
    ok: true,
    build: {
      v: 1,
      jobName: input.jobName.trim().slice(0, JOB_NAME_MAX),
      level: Math.max(1, Math.floor(Number(input.level) || 1)),
      skills: combatSkills,
      pattern,
      equipment,
    },
  };
}

/** DB의 JSONB를 그대로 믿지 않고 다시 검증한다. 목록에서 사라진 스킬·장비는 빠진다. */
export function parseBulletinBuildShare(raw: unknown): BulletinBuildShare | null {
  if (!isRecord(raw) || raw.v !== 1) return null;
  if (typeof raw.jobName !== "string") return null;

  const skills: V2SkillId[] = [];
  const seen = new Set<string>();
  for (const id of Array.isArray(raw.skills) ? raw.skills : []) {
    if (!isKnownSkill(id) || seen.has(id)) continue;
    seen.add(id);
    skills.push(id);
  }

  const equipment: BulletinBuildShare["equipment"] = {};
  const rawEquipment = isRecord(raw.equipment) ? raw.equipment : {};
  for (const slot of COMBAT_LOADOUT_EQUIPMENT_SLOTS) {
    const link = parseChatEquipmentLink(rawEquipment[slot]);
    if (link && V2_EQUIPMENT[link.itemId].slot === slot) equipment[slot] = link;
  }

  return {
    v: 1,
    jobName: raw.jobName.slice(0, JOB_NAME_MAX),
    level: Math.max(1, Math.floor(Number(raw.level) || 1)),
    skills,
    pattern: raw.pattern == null ? null : parseCombatPattern(raw.pattern),
    equipment,
  };
}

/** 화면에 보낼 형식. 스킬 이름과 전투 패턴 문장은 읽는 시점의 목록으로 만든다. */
export function bulletinBuildView(raw: unknown): BulletinBuildView | null {
  const build = parseBulletinBuildShare(raw);
  if (!build) return null;
  return {
    jobName: build.jobName,
    level: build.level,
    skills: build.skills.map((id) => ({
      id,
      name: V2_SKILLS[id].name,
      passive: Boolean(V2_SKILLS[id].passive),
    })),
    patternActions: arenaPatternActionSummary({ pattern: build.pattern }),
    equipment: COMBAT_LOADOUT_EQUIPMENT_SLOTS.map((slot) => ({
      slot,
      link: build.equipment[slot] ?? null,
    })),
  };
}

/** 글쓴이가 고를 수 있는 세팅 목록: 현재 세팅, 이어서 저장된 전투 프리셋(칸 순서). */
export function bulletinBuildSourceRows(input: {
  skillsRaw: unknown;
  equipmentRaw: unknown;
  presetsRaw: unknown;
}): BulletinBuildSourceRow[] {
  const sources: { source: BulletinBuildSource; label: string }[] = [
    { source: { source: "current" }, label: "현재 세팅" },
  ];
  parseCombatLoadoutPresets(input.presetsRaw).forEach((preset, slot) => {
    if (preset) {
      sources.push({ source: { source: "preset", slot }, label: preset.name });
    }
  });
  return sources.map(({ source, label }) => {
    const captured = captureBulletinBuildShare({
      ...input,
      source,
      jobName: "",
      level: 1,
    });
    if (!captured.ok) {
      return {
        source,
        label,
        skillCount: 0,
        patternCount: 0,
        equipmentCount: 0,
        empty: true,
      };
    }
    return {
      source,
      label,
      skillCount: captured.build.skills.length,
      patternCount: captured.build.pattern?.blocks.length ?? 0,
      equipmentCount: Object.keys(captured.build.equipment).length,
      empty: false,
    };
  });
}
