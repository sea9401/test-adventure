import { V2_STAT_KEYS, V2_STAT_LABELS } from "./v2StatKeys";
import type { StormExpeditionEncounterKind } from "./stormExpedition";

export const EMBLEM_KINDS = ["hp", "mp", ...V2_STAT_KEYS] as const;
export type EmblemKind = (typeof EMBLEM_KINDS)[number];
export type EmblemGrade = 1 | 2 | 3 | 4 | 5;
export type Emblem = { iid: string; kind: EmblemKind; grade: EmblemGrade };
export type EmblemState = {
  owned: Emblem[];
  slots: (string | null)[];
  revision: number;
};
export type EmblemGrowth = Record<EmblemKind, number>;
export const EMBLEM_SLOT_COUNT = 4;
export const EMBLEM_LABELS: Record<EmblemKind, string> = { hp: "HP", mp: "MP", ...V2_STAT_LABELS };
export const EMBLEM_FUSION_CHANCE: Record<EmblemGrade, number> = { 1: 0.35, 2: 0.20, 3: 0.08, 4: 0.02, 5: 0 };
/** 서로 다른 종류끼리 합성할 때의 성공률 배율. 결과 종류를 고를 수 없는 대신 남는 문장을 쓸 수 있다. */
export const EMBLEM_MIXED_FUSION_RATE = 0.5;
export function emblemMixedFusionChance(grade: EmblemGrade): number {
  return EMBLEM_FUSION_CHANCE[grade] * EMBLEM_MIXED_FUSION_RATE;
}
/** 성공률 표기. 17.5%처럼 소수 첫째 자리까지 적는다. */
export function emblemChanceLabel(chance: number): string {
  return `${Math.round(chance * 1000) / 10}%`;
}
export const EMBLEM_GROWTH_MAX = {
  // 2026-12-13: HP 성장 단계의 폭을 키우면서 HP 문장의 몫이 줄지 않게 약 1.3배로 올렸다(종전 4·8·15·24·40).
  hp: [0, 5, 11, 20, 32, 53],
  mp: [0, 2, 4, 7, 11, 18],
  stat: [0, 1, 2, 4, 6, 9],
} as const;
export type EmblemDifficulty = "normal" | "hard";
export const EMBLEM_DIFFICULTIES = ["normal", "hard"] as const satisfies readonly EmblemDifficulty[];
export const EMBLEM_DROP_CHANCE: Record<EmblemDifficulty, Record<StormExpeditionEncounterKind, number>> = {
  normal: { early_trash: 0.05, late_trash: 0.05, elite: 0.15, guardian: 0.15, final_boss: 1 },
  hard: { early_trash: 0.10, late_trash: 0.10, elite: 0.30, guardian: 0.30, final_boss: 1 },
};
/** 최종 보스가 확정 지급하는 문장 개수. */
export const EMBLEM_BOSS_DROP_COUNT: Record<EmblemDifficulty, number> = { normal: 1, hard: 2 };
/** 등급별 확률(%). 4·5등급은 합성으로만 얻는다. */
export const EMBLEM_GRADE_PCT: Record<EmblemDifficulty, { 1: number; 2: number; 3: number }> = {
  normal: { 1: 89, 2: 10, 3: 1 },
  hard: { 1: 70, 2: 25, 3: 5 },
};

function record(raw: unknown): Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
}
function unit(rng: () => number): number {
  const value = rng();
  return Number.isFinite(value) ? Math.max(0, Math.min(1 - Number.EPSILON, value)) : 0;
}

export function parseEmblemState(raw: unknown): EmblemState {
  const obj = record(raw);
  const owned: Emblem[] = [];
  const seen = new Set<string>();
  for (const value of Array.isArray(obj.owned) ? obj.owned : []) {
    const entry = record(value);
    if (typeof entry.iid !== "string" || !entry.iid || entry.iid.length > 100 || seen.has(entry.iid)) continue;
    if (!(EMBLEM_KINDS as readonly unknown[]).includes(entry.kind)) continue;
    if (typeof entry.grade !== "number" || !Number.isInteger(entry.grade) || entry.grade < 1 || entry.grade > 5) continue;
    owned.push({ iid: entry.iid, kind: entry.kind as EmblemKind, grade: entry.grade as EmblemGrade });
    seen.add(entry.iid);
  }
  const equipped = new Set<string>();
  const rawSlots = Array.isArray(obj.slots) ? obj.slots : [];
  const slots = Array.from({ length: EMBLEM_SLOT_COUNT }, (_, index) => {
    const iid = rawSlots[index];
    if (typeof iid !== "string" || !seen.has(iid) || equipped.has(iid)) return null;
    equipped.add(iid);
    return iid;
  });
  return { owned, slots, revision: typeof obj.revision === "number" && Number.isSafeInteger(obj.revision) && obj.revision >= 0 ? obj.revision : 0 };
}

export type EmblemMutation = {
  action?: unknown;
  iid?: unknown;
  slot?: unknown;
  materialIid?: unknown;
  /** 모두 합성(fuse_all)이 고른 묶음. */
  kind?: unknown;
  grade?: unknown;
  expectedRevision?: unknown;
};

/** 합성 대상은 장착 중인 문장을 우선해 장착 칸이 바로 좋아지게 하고, 재료는 장착하지 않은 문장에서 고른다. */
export function pickFusionPair(
  state: Pick<EmblemState, "owned" | "slots">,
  kind: EmblemKind,
  grade: EmblemGrade,
): { targetIid: string; materialIid: string } | null {
  if (grade >= 5) return null;
  const same = state.owned.filter((item) => item.kind === kind && item.grade === grade);
  const isEquipped = (iid: string) => state.slots.includes(iid);
  const target = same.find((item) => isEquipped(item.iid)) ?? same[0];
  const material = same.find((item) => item.iid !== target?.iid && !isEquipped(item.iid));
  return target && material ? { targetIid: target.iid, materialIid: material.iid } : null;
}

/** 같은 종류 합성 한 번: 재료는 사라지고, 성공하면 대상이 한 등급 오른다. */
function fuseOnce(owned: Emblem[], targetIid: string, materialIid: string, success: boolean): Emblem[] {
  return owned.filter((entry) => entry.iid !== materialIid).map((entry) =>
    success && entry.iid === targetIid ? { ...entry, grade: (entry.grade + 1) as EmblemGrade } : entry,
  );
}

/**
 * Caller must hold the character lock. All failures leave the input unchanged.
 * `nextIid` names the emblem a mixed fusion creates; the server passes a fresh UUID.
 */
export function mutateEmblems(
  state: EmblemState,
  input: EmblemMutation,
  rng: () => number = Math.random,
  nextIid: () => string = () => `mixed-${state.revision + 1}`,
): { state: EmblemState; success?: boolean; result?: Emblem; batch?: { attempts: number; successes: number } } {
  if (input.expectedRevision !== state.revision) throw new Error("stale_state");
  const next: EmblemState = { owned: [...state.owned], slots: [...state.slots], revision: state.revision + 1 };
  if (input.action === "equip" || input.action === "unequip") {
    if (typeof input.slot !== "number" || !Number.isInteger(input.slot) || input.slot < 0 || input.slot >= EMBLEM_SLOT_COUNT) throw new Error("invalid_slot");
    if (input.action === "unequip") {
      next.slots[input.slot] = null;
    } else {
      const target = state.owned.find((entry) => entry.iid === input.iid);
      if (!target) throw new Error("not_owned");
      next.slots = next.slots.map((iid) => iid === target.iid ? null : iid);
      next.slots[input.slot] = target.iid;
    }
    return { state: next };
  }
  if (input.action === "fuse_all") {
    // 고른 묶음(같은 종류·같은 등급)에서 재료가 남지 않을 때까지 하나씩 합성할 때와 같은 규칙으로 잇는다.
    //   올라간 문장은 묶음을 떠나므로 윗등급으로 이어지지 않는다.
    if (!(EMBLEM_KINDS as readonly unknown[]).includes(input.kind)) throw new Error("invalid_action");
    if (typeof input.grade !== "number" || !Number.isInteger(input.grade) || input.grade < 1 || input.grade > 5) throw new Error("invalid_action");
    if (input.grade === 5) throw new Error("max_grade");
    const kind = input.kind as EmblemKind;
    const grade = input.grade as EmblemGrade;
    const batch = { attempts: 0, successes: 0 };
    for (let pair = pickFusionPair(next, kind, grade); pair; pair = pickFusionPair(next, kind, grade)) {
      const success = unit(rng) < EMBLEM_FUSION_CHANCE[grade];
      next.owned = fuseOnce(next.owned, pair.targetIid, pair.materialIid, success);
      batch.attempts += 1;
      if (success) batch.successes += 1;
    }
    if (batch.attempts === 0) throw new Error("invalid_material");
    return { state: next, batch };
  }
  if (input.action !== "fuse" && input.action !== "fuse_mixed") throw new Error("invalid_action");
  const target = state.owned.find((entry) => entry.iid === input.iid);
  if (!target) throw new Error("not_owned");
  if (target.grade === 5) throw new Error("max_grade");
  const material = state.owned.find((entry) => entry.iid === input.materialIid);
  if (input.action === "fuse_mixed") {
    // 재료 둘을 모두 없애고 무작위 종류 하나를 새로 만든다. 같은 종류끼리는 대상이 남는 일반 합성을 쓴다.
    if (!material || material.kind === target.kind || material.grade !== target.grade) throw new Error("invalid_material");
    if (state.slots.includes(target.iid) || state.slots.includes(material.iid)) throw new Error("material_equipped");
    const success = unit(rng) < emblemMixedFusionChance(target.grade);
    const result: Emblem = {
      iid: nextIid(),
      kind: EMBLEM_KINDS[Math.floor(unit(rng) * EMBLEM_KINDS.length)],
      grade: (success ? target.grade + 1 : target.grade) as EmblemGrade,
    };
    next.owned = [...state.owned.filter((entry) => entry.iid !== target.iid && entry.iid !== material.iid), result];
    return { state: next, success, result };
  }
  if (!material || material.iid === target.iid || material.kind !== target.kind || material.grade !== target.grade) throw new Error("invalid_material");
  if (state.slots.includes(material.iid)) throw new Error("material_equipped");
  const success = unit(rng) < EMBLEM_FUSION_CHANCE[target.grade];
  next.owned = fuseOnce(state.owned, target.iid, material.iid, success);
  return { state: next, success };
}

export function emblemGrowthMax(emblem: Pick<Emblem, "kind" | "grade">): number {
  return EMBLEM_GROWTH_MAX[emblem.kind === "hp" || emblem.kind === "mp" ? emblem.kind : "stat"][emblem.grade];
}

export function emptyEmblemGrowth(): EmblemGrowth {
  return { hp: 0, mp: 0, str: 0, dex: 0, vit: 0, int: 0, spi: 0, luk: 0 };
}

/** Independent inclusive roll for each equipped instance for each newly gained level. */
export function rollEmblemGrowth(state: EmblemState, levelsGained: number, rng: () => number = Math.random): EmblemGrowth {
  const growth = emptyEmblemGrowth();
  if (!Number.isFinite(levelsGained) || levelsGained <= 0) return growth;
  const equipped = state.slots.map((iid) => state.owned.find((entry) => entry.iid === iid)).filter((entry): entry is Emblem => !!entry);
  for (let level = 0; level < Math.floor(levelsGained); level++) {
    for (const emblem of equipped) {
      growth[emblem.kind] += Math.floor(unit(rng) * (emblemGrowthMax(emblem) + 1));
    }
  }
  return growth;
}

/** Drop chance first, then independent grade (EMBLEM_GRADE_PCT) and kind (12.5% each). */
export function rollEmblemDrop(
  kind: StormExpeditionEncounterKind,
  iid: string,
  rng: () => number = Math.random,
  difficulty: EmblemDifficulty = "normal",
): Emblem | null {
  if (kind !== "final_boss" && unit(rng) >= EMBLEM_DROP_CHANCE[difficulty][kind]) return null;
  const gradeRoll = unit(rng);
  const pct = EMBLEM_GRADE_PCT[difficulty];
  const grade: EmblemGrade = gradeRoll < pct[1] / 100 ? 1 : gradeRoll < (pct[1] + pct[2]) / 100 ? 2 : 3;
  return { iid, grade, kind: EMBLEM_KINDS[Math.floor(unit(rng) * EMBLEM_KINDS.length)] };
}

/** 문장 상자는 성소 노말 최종 보스와 같은 등급표로 문장 하나를 확정 지급한다. */
export function rollEmblemBox(iid: string, rng: () => number = Math.random): Emblem {
  return rollEmblemDrop("final_boss", iid, rng, "normal")!;
}

/** 전투 1회의 문장 보상. 최종 보스는 난이도별 개수를 확정 지급하고, 그 외는 0~1개다. */
export function rollEmblemDrops(
  kind: StormExpeditionEncounterKind,
  difficulty: EmblemDifficulty,
  nextIid: () => string,
  rng: () => number = Math.random,
): Emblem[] {
  const rolls = kind === "final_boss" ? EMBLEM_BOSS_DROP_COUNT[difficulty] : 1;
  return Array.from({ length: rolls }, () => rollEmblemDrop(kind, nextIid(), rng, difficulty)).filter((emblem): emblem is Emblem => emblem !== null);
}
