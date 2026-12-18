"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { notifyLoadoutChanged } from "./useActivePresetRefresh";
import { darkPriestPattern } from "@/adventure/data/v2/darkPriestPattern";
import { arenaPatternActionSummary } from "@/adventure/data/v2/arenaLoadout";
import { fetchGameState } from "./fetchGameState";
import { ArrowClockwise, CaretDown, CheckCircle, ListNumbers, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { DraftNumberInput } from "@/components/ui/DraftNumberInput";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import {
  SURFACE_ACCENT,
  SURFACE_CARD,
  SURFACE_INSET,
} from "@/components/ui/surfaces";
import {
  V2_SKILLS,
  defaultCombatConditionForSkill,
  describeV2Skill,
  smartDefaultPatternFromEquipped,
  type V2SkillId,
} from "@/adventure/data/v2/v2Skills";
import {
  highestEquippedDeclaration,
  isDuelistDeclarationId,
} from "./combat/duelistCombat";
import { STAT_LABELS, type StatKey } from "@/adventure/data/stats";
import { V2_EQUIPMENT, WEAPON_TYPE_LABELS, type V2WeaponType } from "@/adventure/data/v2/v2Equipment";
import {
  COAGULATION_MAX,
  FOCUS_MAX,
  ORBIT_PURSUIT_MAX,
  TOXIC_BLOOD_MAX,
  TRACKING_EDGE_MAX,
} from "./combat/unexploredBossUniqueEffects";
import {
  V2_COMBAT_PATTERN_MAX_PRESETS,
  V2_COMBAT_PATTERN_MAX_SUBCONDITIONS,
  V2_COMBAT_PRESET_NAME_MAXLEN,
  type V2CombatAction,
  type V2CombatBlock,
  type V2CombatCondition,
  type V2CombatPreset,
  type V2CombatRole,
  type V2PatternEnemyDebuff,
  type V2PatternEnemyStatus,
  type V2PatternSelfResource,
  type V2PatternSelfStatus,
} from "@/adventure/v2/combat/combatPattern";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useModalA11y } from "@/lib/useModalA11y";
import { useSystemMessageState } from "./RewardToastProvider";
import { linkedPresetNote, type LinkedCombatPresetChanges } from "./linkedPresetNote";
import { confirmPresetOverwrite } from "./presetConfirmation";

// "전투 패턴"(갬빗) 에디터 — 우선순위 {조건→행동} 블록을 배열하면 전투에서 위에서부터 조건 맞는
// 스킬 후보를 검사한다. 운영에서는 procChance 실패 시 다음 후보로 넘어간다. 조건 어휘는 1:1
// 자동전투 기준(내HP/MP/버프·적HP/상태·턴).
// 행동은 학습한 스킬 사용(캐릭터>스킬 탭에서 학습). 저장 버튼은 없다 — 편집하면 짧은 디바운스
// 뒤 자동으로 POST /api/v2/me/combat-pattern 한다.

const STAT_KEYS: StatKey[] = ["str", "dex", "vit", "spd", "luk", "int"];

type CondKind = V2CombatCondition["kind"];
type SimpleCondKind = Exclude<CondKind, "all" | "any">;
type PatternChoiceOption<T extends string> = {
  value: T;
  label: string;
  group?: string;
  detail?: string;
};

export const COMBAT_PATTERN_CONDITION_OPTIONS: PatternChoiceOption<CondKind>[] = [
  { value: "always", label: "항상", group: "기본" },
  { value: "self_hp", label: "내 HP", group: "내 상태" },
  { value: "self_mp", label: "내 MP", group: "내 상태" },
  { value: "self_shield", label: "내 보호막", group: "내 상태" },
  { value: "self_buff", label: "내 능력치 버프", group: "내 상태" },
  { value: "self_buff_pct", label: "내 상태 효과", group: "내 상태" },
  { value: "self_resource", label: "내 전투 자원", group: "내 상태" },
  { value: "formula_completion", label: "완전식 발동", group: "내 상태", detail: "이 스킬로 주문식 3단계를 완성하는지 확인" },
  { value: "enemy_hp", label: "적 HP", group: "적 상태" },
  { value: "enemy_weapon", label: "상대 무기 종류", group: "아레나 상대", detail: "상대가 장착한 무기 종류" },
  { value: "enemy_max_mp", label: "상대 최대 MP", group: "아레나 상대", detail: "전투 중 줄지 않는 최대 MP" },
  { value: "enemy_status", label: "적 상태", group: "적 상태" },
  { value: "enemy_debuff", label: "적 디버프", group: "적 상태" },
  { value: "turn", label: "내 공격 차례", group: "타이밍" },
  {
    value: "all",
    label: "AND (모두 만족)",
    group: "복합 조건",
    detail: "모든 하위 조건을 만족할 때",
  },
  {
    value: "any",
    label: "OR (하나 만족)",
    group: "복합 조건",
    detail: "하위 조건을 하나 이상 만족할 때",
  },
];
const SIMPLE_COND_KINDS: PatternChoiceOption<SimpleCondKind>[] =
  COMBAT_PATTERN_CONDITION_OPTIONS.filter(
    (c): c is PatternChoiceOption<SimpleCondKind> =>
      c.value !== "all" && c.value !== "any",
  );

const ROLE_OPTIONS: { value: V2CombatRole; label: string }[] = [
  { value: "main_attack", label: "주 공격" },
  { value: "heal", label: "회복" },
  { value: "buff", label: "버프" },
  { value: "debuff", label: "디버프" },
];

const ABOVE_BELOW_OPTIONS = [
  { value: "below", label: "이하" },
  { value: "above", label: "이상" },
] as const;
const ACTIVE_OPTIONS = [
  { value: "n", label: "없을 때" },
  { value: "y", label: "있을 때" },
] as const;
type ShieldConditionMode = "inactive" | "active" | "atMost" | "atLeast";
const SHIELD_CONDITION_MODE_OPTIONS = [
  { value: "inactive", label: "없을 때" },
  { value: "active", label: "있을 때" },
  { value: "atMost", label: "이하" },
  { value: "atLeast", label: "이상" },
] as const;
export const ACTION_KIND_OPTIONS = [
  { value: "basic_attack", label: "일반 공격" },
  { value: "role", label: "역할 사용" },
  { value: "skill", label: "특정 스킬" },
  { value: "alternate", label: "교대 사용" },
] as const;
const STAT_OPTIONS: PatternChoiceOption<StatKey>[] = STAT_KEYS.map((value) => ({
  value,
  label: STAT_LABELS[value],
}));
const SELF_STATUS_OPTIONS: PatternChoiceOption<V2PatternSelfStatus>[] = [
  { value: "evasion", label: "회피 증가" },
  { value: "crit", label: "치명타 확률 증가" },
  { value: "damageReduction", label: "받는 피해 감소" },
  { value: "reflectDamage", label: "반사 피해" },
  { value: "regen", label: "지속 회복" },
  { value: "guaranteedEvade", label: "확정 회피" },
  { value: "duelistDeclaration", label: "결투가 선언" },
  { value: "berserkerFinisher", label: "혈전 준비" },
  { value: "berserkerDeathOvercome", label: "사망 극복 공격 준비" },
];
// 미개척지 우두머리 고유 장비의 자원. 어느 장비의 자원인지 장비 이름을 함께 적는다.
const BOSS_UNIQUE_RESOURCE_OPTIONS: PatternChoiceOption<V2PatternSelfResource>[] = (
  [
    ["bossOrbit", "궤도", "v2_unexplored_tracking_blade_dagger"],
    ["bossPursuit", "추적", "v2_unexplored_infinite_orbit_heart"],
    ["bossCoagulation", "응고", "v2_unexplored_coagulated_venom_ring"],
    ["bossToxicBlood", "독혈", "v2_unexplored_uncorrupted_heart"],
    ["bossFocus", "조준", "v2_unexplored_infinite_focus_crystal_eye"],
    ["bossEternal", "영겁 발동 여부", "v2_unexplored_eternal_life_core"],
  ] as const
).map(([value, label, equipmentId]) => ({ value, label, detail: V2_EQUIPMENT[equipmentId].name }));
const SELF_RESOURCE_OPTIONS: PatternChoiceOption<V2PatternSelfResource>[] = [
  { value: "pain", label: "고통 (최대 HP %)" },
  { value: "darkSanctuary", label: "검은 성역 남은 행동" },
  { value: "painAbsolution", label: "다음 사죄 강화" },
  { value: "painCondemnation", label: "다음 단죄 강화" },
  { value: "darkSanctuaryUsed", label: "검은 성역 사용 여부" },
  { value: "holyPower", label: "성력" },
  { value: "windCurrent", label: "기류" },
  { value: "sanctuary", label: "성역 남은 행동" },
  { value: "impact", label: "충격" },
  { value: "ironWallReflect", label: "철벽 반사" },
  { value: "inscription", label: "각인 총합" },
  { value: "weight", label: "중량" },
  { value: "physicalWard", label: "금강결계" },
  { value: "magicWard", label: "봉마결계" },
  { value: "purificationWard", label: "정화결계" },
  { value: "bloodlineBurstReady", label: "혈맥 폭발 상태" },
  { value: "crystalFocus", label: "수정 집속" },
  { value: "spores", label: "적에게 붙은 홀씨" },
  { value: "husk", label: "허물" },
  { value: "molt", label: "탈피" },
  { value: "bond", label: "교감" },
  ...BOSS_UNIQUE_RESOURCE_OPTIONS,
];
/** 전투 자원별 입력 상한. 표에 없는 자원은 3이다. */
const SELF_RESOURCE_MAX: Partial<Record<V2PatternSelfResource, number>> = {
  pain: 20,
  darkSanctuary: 4,
  painAbsolution: 1,
  painCondemnation: 1,
  darkSanctuaryUsed: 1,
  holyPower: 100,
  sanctuary: 4,
  inscription: 8,
  crystalFocus: 2,
  spores: 8,
  bossOrbit: TRACKING_EDGE_MAX,
  bossPursuit: ORBIT_PURSUIT_MAX,
  bossCoagulation: COAGULATION_MAX,
  bossToxicBlood: TOXIC_BLOOD_MAX,
  bossFocus: FOCUS_MAX,
  bossEternal: 1,
};
const SELF_RESOURCE_OP_OPTIONS = [
  { value: "none", label: "없을 때" },
  { value: "atLeast", label: "이상" },
  { value: "atMost", label: "이하" },
] as const;
const BLOODLINE_BURST_STATE_OPTIONS = [
  { value: "ready", label: "발동 가능할 때" },
  { value: "waiting", label: "재사용 대기 중일 때" },
] as const;
const ENEMY_STATUS_OPTIONS = [
  { value: "bleed", label: "출혈" },
  { value: "poison", label: "중독" },
  { value: "vuln", label: "마법취약" },
  { value: "frostChill", label: "한기" },
] as const;
const ENEMY_WEAPON_OPTIONS: PatternChoiceOption<V2WeaponType>[] =
  (Object.keys(WEAPON_TYPE_LABELS) as V2WeaponType[]).map((value) => ({
    value,
    label: WEAPON_TYPE_LABELS[value],
  }));
type EnemyStatusCondition = Extract<
  V2CombatCondition,
  { kind: "enemy_status" }
>;
export type EnemyStatusConditionMode =
  | "stacksAtLeast"
  | "stacksAtMost"
  | "stacksNone"
  | "turnsAtLeast"
  | "turnsAtMost"
  | "turnsNone";
const ENEMY_STATUS_STACK_OPTIONS: PatternChoiceOption<EnemyStatusConditionMode>[] = [
  { value: "stacksAtLeast", label: "스택 이상" },
  { value: "stacksAtMost", label: "스택 이하" },
  { value: "stacksNone", label: "스택 없을 때" },
];
const ENEMY_STATUS_TURN_OPTIONS: PatternChoiceOption<EnemyStatusConditionMode>[] = [
  { value: "turnsAtLeast", label: "횟수 이상" },
  { value: "turnsAtMost", label: "횟수 이하" },
  { value: "turnsNone", label: "횟수 없을 때" },
];

export function enemyStatusConditionOptions(
  tag: V2PatternEnemyStatus,
): PatternChoiceOption<EnemyStatusConditionMode>[] {
  return tag === "poison" || tag === "bleed"
    ? [...ENEMY_STATUS_STACK_OPTIONS, ...ENEMY_STATUS_TURN_OPTIONS]
    : [...ENEMY_STATUS_STACK_OPTIONS];
}

function enemyStatusConditionMode(
  condition: EnemyStatusCondition,
): EnemyStatusConditionMode {
  const prefix =
    condition.metric === "remainingTurns" ? "turns" : "stacks";
  const suffix =
    condition.op === "atLeast"
      ? "AtLeast"
      : condition.op === "atMost"
        ? "AtMost"
        : "None";
  return `${prefix}${suffix}` as EnemyStatusConditionMode;
}

export function withEnemyStatusConditionMode(
  condition: EnemyStatusCondition,
  mode: EnemyStatusConditionMode,
): EnemyStatusCondition {
  const op = mode.endsWith("AtLeast")
    ? "atLeast"
    : mode.endsWith("AtMost")
      ? "atMost"
      : "none";
  const remainingTurns =
    mode.startsWith("turns") &&
    (condition.tag === "poison" || condition.tag === "bleed");
  return {
    kind: "enemy_status",
    tag: condition.tag,
    ...(remainingTurns ? { metric: "remainingTurns" as const } : {}),
    op,
    stacks: condition.stacks,
  };
}
export const ENEMY_DEBUFF_OPTIONS: PatternChoiceOption<V2PatternEnemyDebuff>[] = [
  { value: "vulnerability", label: "받는 피해 증가(취약)" },
  { value: "damageDown", label: "주는 피해 감소" },
  { value: "skillProcDown", label: "스킬 발동률 감소" },
  { value: "healReduction", label: "회복 효과 감소" },
  { value: "dotVulnerability", label: "지속/저주 피해 증가(침식)" },
  ...STAT_KEYS.map((value) => ({
    value,
    label: `${STAT_LABELS[value]} 감소`,
  })),
];
const TURN_OP_OPTIONS = [
  { value: "atMost", label: "이하" },
  { value: "atLeast", label: "이상" },
  { value: "every", label: "매 배수" },
] as const;

export function filterPatternChoiceOptions<T extends string>(
  options: readonly PatternChoiceOption<T>[],
  queryRaw: string,
): PatternChoiceOption<T>[] {
  const query = queryRaw.trim().toLocaleLowerCase();
  if (!query) return [...options];
  return options.filter((option) =>
    `${option.label} ${option.group ?? ""} ${option.detail ?? ""}`
      .toLocaleLowerCase()
      .includes(query),
  );
}

export function PatternChoicePicker<T extends string>({
  value,
  options,
  onChange,
  label,
  placeholder = "선택하세요",
  searchable = options.length >= 6,
  disabled = false,
  className = "",
}: {
  value: T;
  options: readonly PatternChoiceOption<T>[];
  onChange: (value: T) => void;
  label: string;
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const selected = options.find((option) => option.value === value);
  const visibleOptions = filterPatternChoiceOptions(options, query);
  const groupedOptions = visibleOptions.reduce<
    Array<{ group: string; options: PatternChoiceOption<T>[] }>
  >((groups, option) => {
    const group = option.group ?? "선택지";
    const previous = groups.at(-1);
    if (previous?.group === group) previous.options.push(option);
    else groups.push({ group, options: [option] });
    return groups;
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      // 시트는 body에 그려져 rootRef 밖에 있다. 시트 안을 누른 것은 바깥 누름이 아니다.
      if (rootRef.current?.contains(target) || sheetRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [close, open]);

  const choose = (next: T) => {
    onChange(next);
    close();
  };

  const choiceList = (surface: "mobile" | "desktop") => (
    <>
      {searchable ? (
        <div className="sticky top-0 z-10 bg-white p-3 dark:bg-zinc-900">
          <label className="sr-only" htmlFor={`${titleId}-${surface}-search`}>
            {label} 검색
          </label>
          <input
            id={`${titleId}-${surface}-search`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`${label} 검색`}
            className="h-11 w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 text-base outline-none focus:border-focus focus:ring-2 focus:ring-focus/30 dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>
      ) : null}
      <div className="space-y-3 px-3 pb-4" role="listbox" aria-label={label}>
        {groupedOptions.map((group) => (
          <div key={group.group} role="group" aria-label={group.group}>
            {(groupedOptions.length > 1 || group.group !== "선택지") && (
              <div className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                {group.group}
              </div>
            )}
            <div className="grid gap-1 sm:grid-cols-2">
              {group.options.map((option) => {
                const active = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => choose(option.value)}
                    className={`min-h-11 rounded-lg border px-3 py-2 text-left transition ${
                      active
                        ? "border-selected-line bg-primary/10 text-selected dark:bg-zinc-800"
                        : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2 text-sm font-medium">
                      {option.label}
                      {active ? <span aria-hidden>✓</span> : null}
                    </span>
                    {option.detail ? (
                      <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                        {option.detail}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {visibleOptions.length === 0 ? (
          <div className="py-8 text-center text-sm text-zinc-500">
            일치하는 선택지가 없습니다.
          </div>
        ) : null}
      </div>
    </>
  );

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-left text-sm font-medium text-zinc-800 shadow-sm transition hover:border-selected-line disabled:cursor-not-allowed disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:disabled:text-zinc-500"
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        <span aria-hidden className="shrink-0 text-zinc-400">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open ? (
        <>
          {/* 탭 감싸개가 겹침 순서를 가두면 시트가 하단 메뉴 바 아래로 깔린다. body에 그려 항상 위에 둔다. */}
          {createPortal(
            <div
              ref={sheetRef}
              data-pattern-choice-sheet
              className="fixed inset-0 z-[140] flex items-end bg-black/45 sm:hidden"
            >
              <button
                type="button"
                aria-label={`${label} 선택 닫기`}
                onClick={close}
                className="absolute inset-0"
              />
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby={`${titleId}-mobile`}
                className={`${SURFACE_CARD} relative z-10 max-h-[78dvh] w-full overflow-y-auto rounded-b-none p-0 pb-[var(--safe-area-bottom)]`}
              >
                <div className="sticky top-0 z-20 flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900">
                  <h3 id={`${titleId}-mobile`} className="font-semibold">
                    {label}
                  </h3>
                  <button
                    type="button"
                    onClick={close}
                    className="min-h-9 rounded-md px-2 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    닫기
                  </button>
                </div>
                {choiceList("mobile")}
              </section>
            </div>,
            document.body,
          )}
          <section
            role="dialog"
            aria-label={label}
            className={`${SURFACE_CARD} absolute left-0 top-full z-40 mt-1 hidden max-h-96 min-w-80 overflow-y-auto p-0 sm:block`}
          >
            {choiceList("desktop")}
          </section>
        </>
      ) : null}
    </div>
  );
}

export function PatternChoiceButtons<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly PatternChoiceOption<T>[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`min-h-8 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
              active
                ? "border-primary-border bg-primary text-on-primary"
                : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

type SkillPatternChoice = {
  value: string;
  unavailable?: boolean;
  resonanceMaterial?: boolean;
};

export function combatPatternSkillChoices({
  castableEquipped,
  currentSkillId,
  resonanceMaterialIds,
}: {
  castableEquipped: readonly string[];
  currentSkillId: string;
  resonanceMaterialIds: ReadonlySet<string>;
}): SkillPatternChoice[] {
  const activeSkillIds = castableEquipped.filter(
    (id) => !resonanceMaterialIds.has(id),
  );
  const currentChoice = currentSkillId
    ? resonanceMaterialIds.has(currentSkillId)
      ? { value: currentSkillId, resonanceMaterial: true as const }
      : !castableEquipped.includes(currentSkillId)
        ? { value: currentSkillId, unavailable: true as const }
        : null
    : null;
  return [
    ...(currentChoice ? [currentChoice] : []),
    ...activeSkillIds.map((value) => ({ value })),
  ];
}

const SKILL_CATEGORY_LABEL = {
  attack: "공격",
  heal: "회복",
  buff: "버프",
  debuff: "디버프",
  passive: "패시브",
} as const;

export function SkillPatternChoiceList({
  choices,
  value,
  onSelect,
}: {
  choices: readonly SkillPatternChoice[];
  value: string;
  onSelect: (value: string) => void;
}) {
  return (
    <div role="listbox" aria-label="사용 가능한 스킬" className="space-y-2">
      {choices.map((choice) => {
        const skill = V2_SKILLS[choice.value as V2SkillId];
        if (!skill) return null;
        const active = choice.value === value;
        return (
          <button
            key={choice.value}
            type="button"
            role="option"
            aria-selected={active}
            disabled={choice.resonanceMaterial}
            onClick={() => onSelect(choice.value)}
            className={`${active ? SURFACE_ACCENT : SURFACE_INSET} w-full p-3 text-left transition hover:border-selected-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed`}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-sm text-zinc-900 dark:text-zinc-100">
                    {skill.name}
                  </strong>
                  <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {SKILL_CATEGORY_LABEL[skill.category]}
                  </span>
                  {choice.unavailable ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                      미장착
                    </span>
                  ) : null}
                  {choice.resonanceMaterial ? (
                    <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                      공명 재료
                    </span>
                  ) : null}
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {skill.description}
                </span>
              </span>
              {active ? (
                <CheckCircle
                  size={20}
                  weight="fill"
                  aria-label="현재 선택"
                  className="shrink-0 text-selected"
                />
              ) : null}
            </span>
            <span className="mt-2 flex flex-wrap gap-1">
              {describeV2Skill(skill).map((detail) => (
                <span
                  key={detail}
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                >
                  {detail}
                </span>
              ))}
            </span>
            {choice.unavailable ? (
              <span className="mt-2 block text-[11px] font-medium text-amber-700 dark:text-amber-300">
                현재 장착되지 않아 전투에서는 발동하지 않습니다.
              </span>
            ) : null}
            {choice.resonanceMaterial ? (
              <span className="mt-2 block text-[11px] font-medium text-violet-700 dark:text-violet-300">
                상위 원소 스킬에 흡수되어 개별 발동하지 않습니다.
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function SkillPatternDialog({
  choices,
  value,
  onSelect,
  onClose,
}: {
  choices: readonly SkillPatternChoice[];
  value: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  useEscapeKey(onClose);
  useModalA11y(contentRef);

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="skill-pattern-dialog-title"
        className={`${SURFACE_CARD} flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-b-none sm:rounded-lg`}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] dark:border-zinc-700 sm:pt-4">
          <div>
            <h2
              id="skill-pattern-dialog-title"
              className="font-semibold text-zinc-900 dark:text-zinc-100"
            >
              사용할 스킬 선택
            </h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              장착한 액티브 스킬의 효과와 발동 정보를 비교한 뒤 선택하세요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="사용할 스킬 선택 닫기"
            className="flex size-9 shrink-0 items-center justify-center rounded-md border border-zinc-300 text-zinc-500 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          <SkillPatternChoiceList
            choices={choices}
            value={value}
            onSelect={onSelect}
          />
        </div>
        <footer className="shrink-0 border-t border-zinc-200 px-4 pb-[max(0.75rem,var(--safe-area-bottom))] pt-3 text-[11px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400 sm:pb-3">
          선택하면 이 패턴 블록에 즉시 반영되고 자동 저장됩니다.
        </footer>
      </div>
    </div>,
    document.body,
  );
}

export function SkillPatternPicker({
  value,
  choices,
  onChange,
  placeholder = "장착한 스킬 없음",
  disabled = false,
  className = "",
}: {
  value: string;
  choices: readonly SkillPatternChoice[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = V2_SKILLS[value as V2SkillId];
  const selectedChoice = choices.find((choice) => choice.value === value);
  const close = useCallback(() => setOpen(false), []);
  const choose = useCallback(
    (next: string) => {
      onChange(next);
      setOpen(false);
    },
    [onChange],
  );

  return (
    <div className={`min-w-0 ${className}`}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="flex min-h-10 w-full min-w-0 items-center justify-between gap-3 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-left shadow-sm transition hover:border-selected-line disabled:cursor-not-allowed disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:disabled:text-zinc-500"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {selected?.name ?? placeholder}
          </span>
          {selected ? (
            <span className="mt-0.5 block truncate text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
              {selectedChoice?.resonanceMaterial
                ? "공명 재료 · 개별 발동 불가"
                : describeV2Skill(selected).slice(0, 3).join(" · ")}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-xs font-semibold text-selected">
          {selected ? "변경" : "선택"}
        </span>
      </button>
      {open ? (
        <SkillPatternDialog
          choices={choices}
          value={value}
          onSelect={choose}
          onClose={close}
        />
      ) : null}
    </div>
  );
}

// 블록의 행동을 특정 스킬로 정한다. 조건을 아직 손대지 않았으면(항상, 또는 직전 스킬의 기본
// 조건 그대로) 새 스킬의 기본 조건을 채운다. 직접 고친 조건은 그대로 둔다(건의 #935: 무저갱
// 개방을 "항상"으로 넣어 중독 없이 발동).
export function blockWithSkillAction(
  block: V2CombatBlock,
  skillId: string,
): V2CombatBlock {
  const action = { kind: "skill" as const, skillId };
  if (!skillId) return { ...block, action };
  const previousSkillId =
    block.action.kind === "skill" ? block.action.skillId : "";
  const untouched =
    block.condition.kind === "always" ||
    (previousSkillId !== "" &&
      sameConditionValue(
        block.condition,
        defaultCombatConditionForSkill(previousSkillId),
      ));
  return {
    condition: untouched
      ? defaultCombatConditionForSkill(skillId)
      : block.condition,
    action,
  };
}

// 저장된 조건은 DB(jsonb)를 거치며 키 순서가 바뀌므로 순서와 무관하게 비교한다.
function sameConditionValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (
    typeof left !== "object" ||
    typeof right !== "object" ||
    left === null ||
    right === null ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    return false;
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  if (leftKeys.length !== Object.keys(rightRecord).length) return false;
  return leftKeys.every((key) =>
    sameConditionValue(leftRecord[key], rightRecord[key]),
  );
}

// 조건 종류를 바꿀 때 쓰던 조건을 버리지 않는다(건의 #920).
// 단일 → AND/OR: 쓰던 조건을 첫 하위 조건으로. AND ↔ OR: 하위 조건 그대로.
// AND/OR → 단일: 같은 종류의 하위 조건이 있으면 그것을 되살린다.
export function conditionForKindChange(
  prev: V2CombatCondition,
  kind: CondKind,
): V2CombatCondition {
  if (kind === prev.kind) return prev;
  const prevCompound = prev.kind === "all" || prev.kind === "any";
  if (kind === "all" || kind === "any") {
    if (prevCompound) return { kind, conditions: prev.conditions };
    if (prev.kind === "always") return defaultCondition(kind);
    return {
      kind,
      conditions: [prev, { kind: "self_hp", op: "below", pct: 50 }],
    };
  }
  if (prevCompound) {
    const kept = prev.conditions.find((child) => child.kind === kind);
    if (kept) return kept;
  }
  return defaultCondition(kind);
}

// kind 변경 시 기본 파라미터.
function defaultCondition(kind: CondKind): V2CombatCondition {
  switch (kind) {
    case "always":
      return { kind: "always" };
    case "all":
      return {
        kind: "all",
        conditions: [
          { kind: "self_hp", op: "below", pct: 50 },
          { kind: "self_shield", active: false },
        ],
      };
    case "any":
      return {
        kind: "any",
        conditions: [
          { kind: "self_hp", op: "below", pct: 30 },
          { kind: "self_mp", op: "below", pct: 20 },
        ],
      };
    case "self_hp":
      return { kind: "self_hp", op: "below", pct: 50 };
    case "self_mp":
      return { kind: "self_mp", op: "below", pct: 30 };
    case "self_shield":
      return { kind: "self_shield", active: false };
    case "self_buff":
      return { kind: "self_buff", stat: "str", active: false };
    case "self_buff_pct":
      return { kind: "self_buff_pct", target: "evasion", active: false };
    case "formula_completion":
      return { kind: "formula_completion", active: true };
    case "self_resource":
      return {
        kind: "self_resource",
        resource: "impact",
        op: "atLeast",
        value: 3,
      };
    case "enemy_hp":
      return { kind: "enemy_hp", op: "below", pct: 30 };
    case "enemy_weapon":
      return { kind: "enemy_weapon", weaponType: "staff" };
    case "enemy_max_mp":
      return { kind: "enemy_max_mp", op: "atLeast", value: 500 };
    case "enemy_status":
      return { kind: "enemy_status", tag: "bleed", op: "atLeast", stacks: 1 };
    case "enemy_debuff":
      return { kind: "enemy_debuff", target: "damageDown", active: false };
    case "turn":
      return { kind: "turn", op: "atMost", value: 1 };
  }
}

type StateShape = {
  ok?: boolean;
  skills?: {
    equipped?: string[];
    library?: Array<{
      skillId?: string;
      resonanceRole?: "catalyst" | "material" | "solo" | "inactive";
    }>;
    pattern?: { blocks?: V2CombatBlock[] } | null;
    presets?: V2CombatPreset[] | null;
  };
};

export function resonanceMaterialSkillIds(
  library: ReadonlyArray<{
    skillId?: string;
    resonanceRole?: "catalyst" | "material" | "solo" | "inactive";
  }>,
): Set<string> {
  return new Set(
    library
      .filter(
        (entry): entry is typeof entry & { skillId: string } =>
          entry.resonanceRole === "material" && !!entry.skillId,
      )
      .map((entry) => entry.skillId),
  );
}

const num =
  "w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm tabular-nums dark:border-zinc-700 dark:bg-zinc-900";

function PatternNumberInput({
  value,
  min,
  max,
  onValueChange,
}: {
  value: number;
  min: number;
  max?: number;
  onValueChange: (value: number) => void;
}) {
  return (
    <DraftNumberInput
      min={min}
      max={max}
      className={num}
      value={value}
      onValueChange={onValueChange}
    />
  );
}

function actionSkillIds(action: V2CombatAction): string[] {
  if (action.kind === "skill") return [action.skillId];
  if (action.kind === "alternate") {
    return [action.firstSkillId, action.secondSkillId];
  }
  return [];
}

function AlternateSkillPatternPickers({
  action,
  castableEquipped,
  activeCastableCount,
  resonanceMaterialIds,
  onChange,
}: {
  action: Extract<V2CombatAction, { kind: "alternate" }>;
  castableEquipped: readonly string[];
  activeCastableCount: number;
  resonanceMaterialIds: ReadonlySet<string>;
  onChange: (action: Extract<V2CombatAction, { kind: "alternate" }>) => void;
}) {
  return (
    <div className="grid w-full gap-2 pl-10 sm:grid-cols-2">
      <div className="space-y-1">
        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          1회차 · A
        </span>
        <SkillPatternPicker
          value={action.firstSkillId}
          choices={combatPatternSkillChoices({
            castableEquipped: castableEquipped.filter(
              (skillId) => skillId !== action.secondSkillId,
            ),
            currentSkillId: action.firstSkillId,
            resonanceMaterialIds,
          })}
          placeholder="첫 스킬 선택"
          disabled={activeCastableCount === 0}
          onChange={(firstSkillId) => onChange({ ...action, firstSkillId })}
        />
      </div>
      <div className="space-y-1">
        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          2회차 · B
        </span>
        <SkillPatternPicker
          value={action.secondSkillId}
          choices={combatPatternSkillChoices({
            castableEquipped: castableEquipped.filter(
              (skillId) => skillId !== action.firstSkillId,
            ),
            currentSkillId: action.secondSkillId,
            resonanceMaterialIds,
          })}
          placeholder="둘째 스킬 선택"
          disabled={activeCastableCount < 2}
          onChange={(secondSkillId) => onChange({ ...action, secondSkillId })}
        />
      </div>
    </div>
  );
}

// 패턴 규칙 — 단독 화면은 머리 도움말, 스킬 화면 탭은 맨 위 접기에서 보여 준다.
export function PatternRulesHelp() {
  return (
    <ul className="list-disc space-y-1.5 pl-5 leading-relaxed">
      <li>
        위에서부터 조건과 사용 가능 여부를 확인합니다. 스킬 발동률 판정에 실패하면 다음 블록을
        확인하고, 모두 실패하면 기본 공격을 사용합니다.
      </li>
      <li>
        서로 다른 스킬은 독립적으로 판정하며, 같은 스킬을 중복 배치해도 발동률을 따로 다시
        굴리지는 않습니다.
      </li>
      <li>
        교대 사용은 두 스킬을 A → B → A → B 순서로 반복하되, 선택된 스킬이 실제로 발동한 뒤에만
        다음 순서로 넘어갑니다. 사용할 수 없거나 발동률 판정에 실패하면 아래 블록을 확인하고 현재
        A/B 차례를 유지합니다.
      </li>
      <li>
        여러 조건은 AND (모두 만족) 또는 OR (하나 만족)으로 묶습니다. 예: 내 HP 50% 이상 AND 혈전
        준비 없음 → 혈전, 혈전 준비 있음 → 필살기.
      </li>
      <li>
        결계는 내 전투 자원에서 선택합니다. 예: 금강결계 없음 OR 봉마결계 없음 OR 정화결계 없음 →
        만법불침.
      </li>
      <li>
        아레나에서는 상대 무기 종류와 상대 최대 MP를 AND/OR로 묶어 방어 스킬을 고를 수 있습니다.
        무기 정보가 없으면 무기 조건은 성립하지 않습니다.
      </li>
    </ul>
  );
}

export function V2CombatPatternView({
  onBack,
  embedded = false,
}: {
  onBack: () => void;
  // 스킬 허브(탭)에 끼워질 때 — 자체 헤더/페이지 컨테이너 생략(허브가 제공).
  embedded?: boolean;
}) {
  const [blocks, setBlocks] = useState<V2CombatBlock[]>([]);
  const [equipped, setEquipped] = useState<string[]>([]);
  const [resonanceMaterialIds, setResonanceMaterialIds] = useState<Set<string>>(
    new Set(),
  );
  const [presets, setPresets] = useState<V2CombatPreset[]>([]);
  const [presetName, setPresetName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useSystemMessageState();
  // 프리셋 저장·불러오기 결과. 블록 목록 위의 프리셋 칸 안에 띄운다(msg 는 블록 목록 아래).
  const [presetMsg, setPresetMsg] = useSystemMessageState();
  // 자동 저장 상태 — idle(아직 편집 없음) → pending(편집됨, 디바운스 대기) → saving → saved/error.
  const [saveState, setSaveState] = useState<
    "idle" | "pending" | "saving" | "saved" | "error"
  >("idle");

  useEffect(() => {
    (async () => {
      try {
        const res = await fetchGameState();
        const j = (await res.json().catch(() => null)) as StateShape | null;
        const eq = j?.skills?.equipped ?? [];
        setEquipped(eq);
        setResonanceMaterialIds(
          resonanceMaterialSkillIds(j?.skills?.library ?? []),
        );
        setPresets(j?.skills?.presets ?? []);
        const saved = j?.skills?.pattern?.blocks;
        // 전투용 필터는 하위 선언 블록을 제외하므로 편집에는 적용하지 않는다.
        // 저장된 블록은 모두 보존하고 미설정·빈 패턴만 기본값으로 보완한다.
        setBlocks(
          saved?.length ? saved : smartDefaultPatternFromEquipped(eq).blocks,
        );
      } catch {}
      setLoading(false);
    })();
  }, []);

  const skillName = (id: string) => V2_SKILLS[id as V2SkillId]?.name ?? id;
  const highestDeclaration = highestEquippedDeclaration(equipped);
  const linkedDeclarationIds = new Set(
    equipped.filter(
      (id) => isDuelistDeclarationId(id) && id !== highestDeclaration,
    ),
  );
  // 패시브 스킬은 캐스트 대상 아님(상시 효과) — 전투패턴 슬롯 후보에서 제외.
  const castableEquipped = equipped.filter(
    (id) => V2_SKILLS[id as V2SkillId]?.category !== "passive",
  );
  const activeCastableEquipped = castableEquipped.filter(
    (id) => !resonanceMaterialIds.has(id),
  );
  const roleCandidate = (role: V2CombatRole): string | null => {
    for (const id of activeCastableEquipped) {
      const def = V2_SKILLS[id as V2SkillId];
      if (!def) continue;
      if (role === "main_attack" && def.category === "attack") return id;
      if (role !== "main_attack" && def.category === role) return id;
    }
    return null;
  };

  // 사용자가 패턴을 편집할 때마다 호출 — 자동 저장 디바운스를 깨운다(아래 useEffect 가 처리).
  const markEdited = useCallback(() => {
    setSaveState("pending");
    setMsg(null);
    setPresetMsg(null);
  }, [setMsg, setPresetMsg]);

  const update = useCallback(
    (i: number, next: Partial<V2CombatBlock>) => {
      setBlocks((prev) => prev.map((b, idx) => (idx === i ? { ...b, ...next } : b)));
      markEdited();
    },
    [markEdited],
  );
  const move = useCallback(
    (i: number, dir: -1 | 1) => {
      setBlocks((prev) => {
        const j = i + dir;
        if (j < 0 || j >= prev.length) return prev;
        const next = [...prev];
        [next[i], next[j]] = [next[j], next[i]];
        return next;
      });
      markEdited();
    },
    [markEdited],
  );
  const remove = useCallback(
    (i: number) => {
      setBlocks((prev) => prev.filter((_, idx) => idx !== i));
      markEdited();
    },
    [markEdited],
  );
  const add = useCallback(() => {
    setBlocks((prev) => [
      ...prev,
      {
        condition: { kind: "always" },
        action: { kind: "role", role: "main_attack" },
      },
    ]);
    markEdited();
  }, [markEdited]);

  // 자동 저장 — 편집(markEdited→saveState="pending") 후 짧은 정적기 뒤 1회 POST.
  //   디바운스: 편집이 이어지면 blocks 가 바뀌어 이 effect 가 재실행되며 타이머를 리셋한다.
  //   서버 응답으로 blocks 를 덮어쓰지 않는다(저장 중 들어온 편집을 지우는 클로버 방지).
  useEffect(() => {
    if (loading) return; // 최초 로드 시 불러온 값으로는 저장하지 않음
    if (saveState !== "pending") return; // 편집으로 깨어났을 때만 저장
    const t = setTimeout(async () => {
      // 스킬 안 고른 빈 블록은 서버가 조용히 버린다(parseCombatPattern) → 데이터 손실. 저장을
      //   보류하고 경고만 — 사용자가 스킬을 고르거나 블록(✕)을 지우면 다시 깨어나 재시도한다.
      const emptyCount = blocks.filter((b) =>
        actionSkillIds(b.action).some((skillId) => !skillId),
      ).length;
      if (emptyCount > 0) {
        setSaveState("error");
        setMsg(`✗ 스킬을 안 고른 블록이 ${emptyCount}개 있습니다. 스킬을 고르거나 블록(✕)을 지워주세요`);
        return;
      }
      setSaveState("saving");
      try {
        const res = await fetch("/api/v2/me/combat-pattern", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ blocks }),
        });
        const j = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        // 저장 중 새 편집이 들어왔으면(saveState 가 다시 "pending") 그 상태를 보존 —
        //   다음 디바운스가 최신 편집을 마저 저장하도록 둔다.
        setSaveState((s) => (s === "saving" ? (j?.ok ? "saved" : "error") : s));
        // 패턴이 바뀌면 전투 프리셋과 맞는지도 달라진다.
        if (j?.ok) notifyLoadoutChanged();
      } catch {
        setSaveState((s) => (s === "saving" ? "error" : s));
      }
    }, 700);
    return () => clearTimeout(t);
  }, [saveState, blocks, loading, setMsg]);

  // 저장 대기(디바운스) 중에 화면을 떠나면 위 타이머가 지워져 편집이 사라진다. 떠날 때 바로 보낸다.
  //   스킬을 안 고른 블록이 있으면 위 자동 저장과 같은 이유로 보내지 않는다.
  const unsavedBlocksRef = useRef<V2CombatBlock[] | null>(null);
  useEffect(() => {
    unsavedBlocksRef.current = !loading && saveState === "pending" ? blocks : null;
  }, [saveState, blocks, loading]);
  useEffect(
    () => () => {
      const unsaved = unsavedBlocksRef.current;
      if (!unsaved) return;
      if (unsaved.some((b) => actionSkillIds(b.action).some((skillId) => !skillId))) return;
      void fetch("/api/v2/me/combat-pattern", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ blocks: unsaved }),
        keepalive: true,
      })
        // 화면을 옮기며 보낸 저장이라 이동 때의 프리셋 조회보다 늦게 끝날 수 있다.
        .then((res) => { if (res.ok) notifyLoadoutChanged(); })
        .catch(() => {});
    },
    [],
  );

  // 프리셋 라이브러리 전체를 서버에 영속(항목 추가/삭제 후 호출). 성공 시 정규화된 결과로 동기화하고
  //   done 문구로 알린다. 연결한 전투 프리셋이 함께 바뀌었으면 그 수도 덧붙인다.
  const persistPresets = useCallback(
    async (next: V2CombatPreset[], done: string): Promise<boolean> => {
      setBusy(true);
      setPresetMsg(null);
      try {
        const res = await fetch("/api/v2/me/combat-pattern/presets", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ presets: next }),
        });
        const j = (await res.json().catch(() => null)) as {
          ok?: boolean;
          presets?: V2CombatPreset[];
          linked?: LinkedCombatPresetChanges;
        } | null;
        if (j?.ok) {
          setPresets(j.presets ?? next);
          // 연결한 전투 프리셋이 함께 바뀌면 지금 세팅과 맞는 프리셋도 달라질 수 있다.
          notifyLoadoutChanged();
          const note = linkedPresetNote(j.linked);
          setPresetMsg(`✓ ${done}${note ? `. ${note}` : ""}`);
          return true;
        }
        setPresetMsg("✗ 프리셋 저장 실패");
        return false;
      } catch (err) {
        setPresetMsg(`✗ ${(err as Error).message}`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [setPresetMsg],
  );

  // 현재 편집 중인 블록을 이름 붙여 프리셋으로 저장(같은 이름 = 덮어쓰기).
  const savePreset = useCallback(async () => {
    const name = presetName.trim().slice(0, V2_COMBAT_PRESET_NAME_MAXLEN);
    if (!name) {
      setPresetMsg("✗ 프리셋 이름을 입력하세요");
      return;
    }
    const exists = presets.some((p) => p.name === name);
    if (!exists && presets.length >= V2_COMBAT_PATTERN_MAX_PRESETS) {
      setPresetMsg(`✗ 프리셋은 최대 ${V2_COMBAT_PATTERN_MAX_PRESETS}개`);
      return;
    }
    const entry: V2CombatPreset = { name, pattern: { blocks } };
    const next = exists
      ? presets.map((p) => (p.name === name ? entry : p))
      : [...presets, entry];
    if (await persistPresets(next, `프리셋 '${name}' 저장`)) setPresetName("");
  }, [blocks, presetName, presets, persistPresets, setPresetMsg]);

  const overwritePreset = useCallback(
    async (preset: V2CombatPreset) => {
      await confirmPresetOverwrite({
        name: preset.name,
        onConfirm: async () => {
          const entry: V2CombatPreset = {
            name: preset.name,
            pattern: { blocks },
          };
          const next = presets.map((candidate) =>
            candidate.name === preset.name ? entry : candidate,
          );
          await persistPresets(next, `프리셋 '${preset.name}' 덮어쓰기 완료`);
        },
      });
    },
    [blocks, persistPresets, presets],
  );

  // 프리셋 불러오기 = 그 블록을 에디터에 싣고 활성 패턴으로 즉시 적용(빠른 스왑).
  const loadPreset = useCallback(
    async (p: V2CombatPreset) => {
      const next = p.pattern.blocks ?? [];
      setBlocks(next);
      setBusy(true);
      // 프리셋 적용은 그 자체로 영속(POST)이므로 자동 저장 디바운스를 깨우지 않는다(saving 으로 고정).
      setSaveState("saving");
      setMsg(null);
      setPresetMsg(null);
      try {
        const res = await fetch("/api/v2/me/combat-pattern", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ blocks: next }),
        });
        const j = (await res.json().catch(() => null)) as {
          ok?: boolean;
          pattern?: { blocks?: V2CombatBlock[] };
        } | null;
        if (j?.ok) {
          if (j.pattern?.blocks) setBlocks(j.pattern.blocks);
          setSaveState("saved");
          notifyLoadoutChanged();
          setPresetMsg(`✓ '${p.name}' 적용됨`);
        } else {
          setSaveState("error");
          setPresetMsg("✗ 적용 실패");
        }
      } catch (err) {
        setSaveState("error");
        setPresetMsg(`✗ ${(err as Error).message}`);
      } finally {
        setBusy(false);
      }
    },
    [setMsg, setPresetMsg],
  );

  const deletePreset = useCallback(
    async (name: string) => {
      const next = presets.filter((p) => p.name !== name);
      await persistPresets(next, `프리셋 '${name}' 삭제`);
    },
    [presets, persistPresets],
  );

  const Wrapper = embedded ? "div" : "main";
  return (
    <Wrapper
      className={
        embedded
          ? `${SURFACE_CARD} space-y-3 rounded-lg p-4`
          : `${SURFACE_CARD} mx-auto max-w-[640px] space-y-3 rounded-lg p-6 text-zinc-900 dark:text-zinc-100`
      }
    >
      {!embedded && (
        <SubViewHeader title="스킬 패턴" onBack={onBack} help={<PatternRulesHelp />} />
      )}
      {equipped.includes("v2c_darkpriest_blessing") && (
        <section className={`${SURFACE_INSET} rounded-lg p-3 text-sm`}>
          <p className="font-semibold">암흑사제 스킬 변경</p>
          <p className="mt-1">영혼 수확이 고통의 기도로 변경되었습니다. 피해량 흡혈 대신 고통을 소비합니다. 기존 패턴은 유지되며, 다음 추천을 확인하고 적용할 수 있습니다.</p>
          <ol className="my-2 list-inside list-decimal text-xs">
            {arenaPatternActionSummary({ pattern: darkPriestPattern(equipped) }).map((item) => <li key={item.key}>{item.condition} → {item.name}</li>)}
          </ol>
          <Button size="sm" disabled={loading || busy} onClick={() => {
            const suggested = darkPriestPattern(equipped);
            if (suggested) { setBlocks(suggested.blocks); setSaveState("pending"); }
          }}>암흑사제 추천 패턴 적용</Button>
        </section>
      )}
      {embedded && (
        <details className={`${SURFACE_INSET} group p-3 text-sm`}>
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-zinc-800 dark:text-zinc-100 [&::-webkit-details-marker]:hidden">패턴이 작동하는 방식
            <CaretDown size={16} aria-hidden className="shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-2 text-zinc-700 dark:text-zinc-200">
            <PatternRulesHelp />
          </div>
        </details>
      )}

      {loading ? (
        <p className="text-sm text-zinc-500">불러오는 중…</p>
      ) : (
        <>
          {/* 스킬 탭의 스킬 프리셋처럼 편집 영역보다 위에 펼쳐 둔다. 접을 수는 있다. */}
          <details open className={`${SURFACE_INSET} group p-3`}>
            <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              패턴 프리셋 ({presets.length}/{V2_COMBAT_PATTERN_MAX_PRESETS})
              <CaretDown size={16} aria-hidden className="shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">불러오면 바로 적용됩니다.</p>
            {presets.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                저장된 프리셋이 없습니다. 아래에서 현재 패턴을 이름 붙여 저장하면 빠르게 바꿔 끼울 수 있습니다.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {presets.map((p) => (
                  <li
                    key={p.name}
                    className="flex max-w-full items-center gap-1 rounded-md border border-zinc-300 bg-white py-1 pl-2 pr-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <span className="max-w-[140px] truncate font-medium">{p.name}</span>
                    <button type="button" onClick={() => loadPreset(p)} disabled={busy}
                      className="shrink-0 rounded px-1.5 text-selected hover:bg-primary/10 disabled:opacity-40">불러오기</button>
                    <button
                      type="button"
                      onClick={() => void overwritePreset(p)}
                      disabled={busy}
                      aria-label={`${p.name} 프리셋을 현재 패턴으로 덮어쓰기`}
                      title="현재 패턴으로 덮어쓰기"
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-amber-500 text-amber-700 transition hover:bg-amber-50 active:scale-90 disabled:opacity-40 dark:border-amber-600 dark:text-amber-300 dark:hover:bg-amber-950"
                    >
                      <ArrowClockwise size={16} weight="bold" aria-hidden />
                    </button>
                    <button type="button" onClick={() => deletePreset(p.name)} disabled={busy}
                      className="rounded px-1.5 text-rose-500 hover:bg-rose-100 disabled:opacity-40 dark:hover:bg-rose-950">✕</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex items-center gap-2">
              <input
                type="text"
                value={presetName}
                maxLength={V2_COMBAT_PRESET_NAME_MAXLEN}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="현재 패턴 이름 (예: 보스용)"
                className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
              <button type="button" onClick={savePreset} disabled={busy}
                className="shrink-0 rounded-md border border-zinc-300 px-3 py-1 text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800">
                프리셋으로 저장
              </button>
            </div>
            {presetMsg && (
              <StatusBanner
                role={presetMsg.startsWith("✓") ? "status" : "alert"}
                tone={presetMsg.startsWith("✓") ? "success" : "error"}
                className="mt-2"
              >
                {presetMsg}
              </StatusBanner>
            )}
          </details>

          {resonanceMaterialIds.size > 0 && (
            <div className={`${SURFACE_ACCENT} p-3 text-sm text-violet-800 dark:text-violet-200`}>
              <strong>공명 재료 {resonanceMaterialIds.size}개</strong>는 상위 원소
              스킬에 흡수되어 개별 발동하지 않습니다. 기존 패턴 블록은 보존되지만
              전투에서는 건너뜁니다.
            </div>
          )}

          {activeCastableEquipped.length === 0 && (
            <StatusBanner tone="warning" className="space-y-1 text-sm">
              <p>개별 발동 가능한 장착 스킬이 없어 새 역할 블록은 전투에서 발동하지 않습니다.</p>
              <p className="text-xs">
                기존 특정 스킬 블록은 보존되며, 스킬을 다시 장착하면 그대로 발동합니다.
                {embedded ? " 스킬 탭에서 장착할 수 있습니다." : null}
              </p>
              {!embedded && (
                <Link href="/character/skills" className="inline-flex min-h-10 items-center font-semibold underline underline-offset-2">
                  스킬 장착하러 가기
                </Link>
              )}
            </StatusBanner>
          )}

          {blocks.length === 0 && (
            <EmptyState
              icon={<ListNumbers size={32} aria-hidden />}
              title="블록이 없으면 기본 공격만 사용합니다"
              message="조건과 행동을 정한 블록을 위에서부터 차례로 확인합니다."
              action={{ label: "블록 추가", onClick: add }}
            />
          )}

          <ul className="space-y-2">
            {blocks.map((b, i) => (
              <li
                key={i}
                className="rounded-md border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-900"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    우선순위 {i + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0}
                      className="rounded px-1.5 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30 dark:hover:bg-zinc-800">↑</button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === blocks.length - 1}
                      className="rounded px-1.5 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30 dark:hover:bg-zinc-800">↓</button>
                    <button type="button" onClick={() => remove(i)}
                      className="rounded px-1.5 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950">✕</button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-8 text-zinc-500 dark:text-zinc-400">조건</span>
                  <PatternChoicePicker
                    value={b.condition.kind}
                    options={COMBAT_PATTERN_CONDITION_OPTIONS}
                    label="행동 조건 선택"
                    className="w-40"
                    onChange={(kind) =>
                      update(i, {
                        condition: conditionForKindChange(b.condition, kind),
                      })
                    }
                  />
                  <ConditionParams
                    condition={b.condition}
                    onChange={(condition) => update(i, { condition })}
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-8 text-zinc-500 dark:text-zinc-400">행동</span>
                  <PatternChoiceButtons
                    value={b.action.kind}
                    options={ACTION_KIND_OPTIONS}
                    label="행동 방식"
                    onChange={(kind) => {
                      if (kind === "skill") {
                        update(
                          i,
                          blockWithSkillAction(b, activeCastableEquipped[0] ?? ""),
                        );
                        return;
                      }
                      update(i, {
                        action:
                          kind === "basic_attack"
                            ? { kind: "basic_attack" }
                            : kind === "role"
                              ? { kind: "role", role: "main_attack" }
                              : {
                                  kind: "alternate",
                                  firstSkillId:
                                    activeCastableEquipped[0] ?? "",
                                  secondSkillId:
                                    activeCastableEquipped[1] ?? "",
                                },
                      });
                    }}
                  />
                  {b.action.kind === "basic_attack" ? (
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      장착 스킬 대신 일반 공격을 사용합니다.
                    </span>
                  ) : b.action.kind === "role" ? (
                    <PatternChoiceButtons
                      value={b.action.role}
                      options={ROLE_OPTIONS}
                      label="사용할 역할"
                      onChange={(role) =>
                        update(i, {
                          action: { kind: "role", role },
                        })
                      }
                    />
                  ) : b.action.kind === "alternate" ? (
                    <AlternateSkillPatternPickers
                      action={b.action}
                      castableEquipped={castableEquipped}
                      activeCastableCount={activeCastableEquipped.length}
                      resonanceMaterialIds={resonanceMaterialIds}
                      onChange={(action) => update(i, { action })}
                    />
                  ) : (
                    <SkillPatternPicker
                      value={b.action.skillId}
                      choices={combatPatternSkillChoices({
                        castableEquipped,
                        currentSkillId: b.action.skillId,
                        resonanceMaterialIds,
                      })}
                      placeholder="장착한 스킬 없음"
                      disabled={
                        activeCastableEquipped.length === 0 && !b.action.skillId
                      }
                      className="w-full sm:w-64"
                      onChange={(skillId) =>
                        update(i, blockWithSkillAction(b, skillId))
                      }
                    />
                  )}
                </div>

                {/* 선택 스킬 정보 칩(MP·피해·효과) — 무엇을 발동하는지 한눈에. */}
                {(() => {
                  const selectedSkillIds =
                    b.action.kind === "skill"
                      ? [b.action.skillId]
                      : b.action.kind === "alternate"
                        ? [b.action.firstSkillId, b.action.secondSkillId]
                      : b.action.kind === "role"
                        ? [roleCandidate(b.action.role)]
                        : [];
                  return (
                    <div className="mt-1.5 space-y-1 pl-10">
                      {selectedSkillIds.map((selectedSkillId, skillIndex) => {
                        const def = selectedSkillId
                          ? V2_SKILLS[selectedSkillId as V2SkillId]
                          : undefined;
                        if (!def) return null;
                        return (
                          <div key={`${selectedSkillId}-${skillIndex}`} className="flex flex-wrap gap-1">
                            {b.action.kind === "alternate" ? (
                              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                {skillIndex === 0 ? "A" : "B"}
                              </span>
                            ) : null}
                            {describeV2Skill(def).map((chip, chipIndex) => (
                              <span key={chipIndex}
                                className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                                {chip}
                              </span>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                {b.action.kind === "role" && (
                  <p className="mt-1 pl-10 text-[11px] text-zinc-500 dark:text-zinc-400">
                    현재 장착 기준: {roleCandidate(b.action.role) ? skillName(roleCandidate(b.action.role)!) : "해당 역할 스킬 없음"}
                  </p>
                )}
                {highestDeclaration && actionSkillIds(b.action).some((skillId) =>
                  linkedDeclarationIds.has(skillId),
                ) && (
                  <p className="mt-1 pl-10 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                    상위 선언 연계 중 · 별도 시전 안 함. 장착한 하위 선언 효과는{" "}
                    {skillName(highestDeclaration)}에 합쳐지며, 이 블록은 전투에서 건너뜁니다.
                  </p>
                )}
                {/* 미장착 스킬 경고 — 저장돼도 전투에서 발동 안 함(평타 폴백). */}
                {actionSkillIds(b.action).some(
                  (skillId) => skillId && !equipped.includes(skillId),
                ) && (
                    <p className="mt-1 pl-10 text-[11px] text-amber-600 dark:text-amber-400">
                      미장착 스킬: 해당 차례에는 이 블록이 발동하지 않습니다
                    </p>
                  )}
                {actionSkillIds(b.action).some((skillId) =>
                  resonanceMaterialIds.has(skillId),
                ) && (
                    <p className="mt-1 pl-10 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                      공명 재료: 상위 원소 스킬에 흡수되어 해당 차례에는 이 블록이 발동하지 않습니다
                    </p>
                  )}
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between gap-2">
            {blocks.length > 0 ? (
              <Button size="sm" onClick={add}>
                + 블록 추가
              </Button>
            ) : (
              <span />
            )}
            {/* 저장 버튼 없음 — 편집하면 자동 저장된다. 아래는 그 상태 표시. */}
            <span
              role="status"
              className={`text-xs tabular-nums ${
                saveState === "saved"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : saveState === "error"
                    ? "text-rose-600 dark:text-rose-400"
                    : saveState === "pending" || saveState === "saving"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-zinc-400 dark:text-zinc-500"
              }`}
            >
              {saveState === "saved"
                ? "✓ 저장됨"
                : saveState === "error"
                  ? "✗ 저장 실패"
                  : saveState === "pending" || saveState === "saving"
                    ? "저장 중…"
                    : "변경하면 자동 저장됩니다"}
            </span>
          </div>

          {msg && (
            <StatusBanner
              role={msg.startsWith("✓") ? "status" : "alert"}
              tone={msg.startsWith("✓") ? "success" : "error"}
            >
              {msg}
            </StatusBanner>
          )}
        </>
      )}
    </Wrapper>
  );
}

// 조건 kind 별 파라미터 입력. 변경 시 같은 kind 유지하며 파라미터만 갱신.
export function ConditionParams({
  condition: c,
  onChange,
}: {
  condition: V2CombatCondition;
  onChange: (c: V2CombatCondition) => void;
}) {
  switch (c.kind) {
    case "always":
      return null;
    case "all":
    case "any":
      return (
        <CompoundConditionParams
          condition={c}
          onChange={onChange}
        />
      );
    case "self_hp":
    case "self_mp":
    case "enemy_hp":
      return (
        <>
          <PatternChoiceButtons
            value={c.op}
            options={ABOVE_BELOW_OPTIONS}
            label="수치 비교 방식"
            onChange={(op) => onChange({ ...c, op })}
          />
          <PatternNumberInput
            key={`${c.kind}-pct`}
            min={0}
            max={100}
            value={c.pct}
            onValueChange={(pct) => onChange({ ...c, pct })}
          />
          <span className="text-zinc-400">%</span>
        </>
      );
    case "enemy_weapon":
      return (
        <>
          <PatternChoicePicker
            value={c.weaponType}
            options={ENEMY_WEAPON_OPTIONS}
            label="상대 무기 종류 선택"
            className="w-28"
            onChange={(weaponType) => onChange({ ...c, weaponType })}
          />
          <span className="basis-full text-[11px] text-zinc-500 dark:text-zinc-400">
            아레나 상대의 장착 무기를 확인합니다. 무기 정보가 없으면 이 조건은 성립하지 않습니다.
          </span>
        </>
      );
    case "enemy_max_mp":
      return (
        <>
          <PatternChoiceButtons
            value={c.op}
            options={[{ value: "atLeast", label: "이상" }, { value: "atMost", label: "이하" }]}
            label="상대 최대 MP 비교 방식"
            onChange={(op) => onChange({ ...c, op })}
          />
          <PatternNumberInput
            key="enemy-max-mp"
            min={0}
            value={c.value}
            onValueChange={(value) => onChange({ ...c, value })}
          />
          <span className="text-zinc-400">MP</span>
        </>
      );
    case "formula_completion":
      return (
        <>
          <PatternChoiceButtons
            value={c.active ? "y" : "n"}
            options={[
              { value: "y", label: "발동할 때" },
              { value: "n", label: "발동하지 않을 때" },
            ]}
            label="완전식 발동 여부"
            onChange={(active) => onChange({ ...c, active: active === "y" })}
          />
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            완전식 장착 중, 이 스킬로 주문식 3단계를 완성하는지 확인합니다. 같은 주기에 사용한 주문은 중복 충전되지 않습니다.
          </span>
        </>
      );
    case "self_shield": {
      const mode: ShieldConditionMode =
        "active" in c ? (c.active ? "active" : "inactive") : c.op;
      return (
        <>
          <PatternChoiceButtons
            value={mode}
            options={SHIELD_CONDITION_MODE_OPTIONS}
            label="보호막 비교 방식"
            onChange={(nextMode) => {
              if (nextMode === "inactive" || nextMode === "active") {
                onChange({
                  kind: "self_shield",
                  active: nextMode === "active",
                });
                return;
              }
              onChange({
                kind: "self_shield",
                op: nextMode,
                value: "active" in c ? 0 : c.value,
              });
            }}
          />
          {"active" in c ? null : (
            <PatternNumberInput
              key="self-shield-value"
              min={0}
              value={c.value}
              onValueChange={(value) => onChange({ ...c, value })}
            />
          )}
        </>
      );
    }
    case "self_buff":
      return (
        <>
          <PatternChoicePicker
            value={c.stat}
            options={STAT_OPTIONS}
            label="능력치 선택"
            className="w-28"
            onChange={(stat) => onChange({ ...c, stat })}
          />
          <PatternChoiceButtons
            value={c.active ? "y" : "n"}
            options={ACTIVE_OPTIONS}
            label="능력치 버프 상태"
            onChange={(active) => onChange({ ...c, active: active === "y" })}
          />
        </>
      );
    case "self_buff_pct":
      return (
        <>
          <PatternChoicePicker
            value={c.target}
            options={SELF_STATUS_OPTIONS}
            label="내 상태 효과 선택"
            className="w-48"
            onChange={(target) => onChange({ ...c, target })}
          />
          <PatternChoiceButtons
            value={c.active ? "y" : "n"}
            options={ACTIVE_OPTIONS}
            label="내 상태 효과 유무"
            onChange={(active) => onChange({ ...c, active: active === "y" })}
          />
        </>
      );
    case "self_resource":
      return (
        <>
          <PatternChoicePicker
            value={c.resource}
            options={SELF_RESOURCE_OPTIONS}
            label="내 전투 자원 선택"
            className="w-36"
            onChange={(resource) =>
              onChange(
                resource === "bloodlineBurstReady" ||
                  c.resource === "bloodlineBurstReady"
                  ? { ...c, resource, op: "atLeast", value: 1 }
                  : { ...c, resource },
              )
            }
          />
          {c.resource === "bloodlineBurstReady" ? (
            <>
              <PatternChoiceButtons
                value={
                  c.op === "atLeast" && c.value >= 1 ? "ready" : "waiting"
                }
                options={BLOODLINE_BURST_STATE_OPTIONS}
                label="혈맥 폭발 상태"
                onChange={(state) =>
                  onChange({
                    ...c,
                    op: state === "ready" ? "atLeast" : "none",
                    value: state === "ready" ? 1 : 0,
                  })
                }
              />
              <span className="basis-full text-[11px] text-zinc-500 dark:text-zinc-400">
                첫 발동 전에는 가능하며, 발동 후 다음 3행동 동안 재사용을 기다립니다.
              </span>
            </>
          ) : (
            <>
              <PatternChoiceButtons
                value={c.op}
                options={SELF_RESOURCE_OP_OPTIONS}
                label="전투 자원 비교 방식"
                onChange={(op) => onChange({ ...c, op })}
              />
              {c.op !== "none" && (
                <PatternNumberInput
                  key="self-resource-value"
                  min={0}
                  max={SELF_RESOURCE_MAX[c.resource] ?? 3}
                  value={c.value}
                  onValueChange={(value) => onChange({ ...c, value })}
                />
              )}
              {c.resource === "crystalFocus" && (
                <span className="basis-full text-xs text-zinc-500 dark:text-zinc-400">
                  2이면 다음 MP 소모 피해 스킬이 강화됩니다.
                </span>
              )}
              {c.resource === "bossEternal" && (
                <span className="basis-full text-xs text-zinc-500 dark:text-zinc-400">
                  영겁으로 버틴 뒤에는 전투가 끝날 때까지 1입니다.
                </span>
              )}
            </>
          )}
        </>
      );
    case "enemy_status":
      return (
        <>
          <PatternChoiceButtons
            value={c.tag}
            options={ENEMY_STATUS_OPTIONS}
            label="적 상태 종류"
            onChange={(tag) => {
              const currentMode = enemyStatusConditionMode(c);
              const nextMode =
                tag !== "poison" &&
                tag !== "bleed" &&
                currentMode.startsWith("turns")
                  ? (`stacks${currentMode.slice(5)}` as EnemyStatusConditionMode)
                  : currentMode;
              onChange(withEnemyStatusConditionMode({ ...c, tag }, nextMode));
            }}
          />
          <PatternChoiceButtons
            value={enemyStatusConditionMode(c)}
            options={enemyStatusConditionOptions(c.tag)}
            label="적 상태 비교 방식"
            onChange={(mode) =>
              onChange(withEnemyStatusConditionMode(c, mode))
            }
          />
          {c.op !== "none" && (
            <PatternNumberInput
              key={`enemy-status-${c.metric ?? "stacks"}`}
              min={c.op === "atLeast" ? 1 : 0}
              max={c.tag === "frostChill" ? 5 : undefined}
              value={c.stacks}
              onValueChange={(stacks) => onChange({ ...c, stacks })}
            />
          )}
        </>
      );
    case "enemy_debuff":
      return (
        <>
          <PatternChoicePicker
            value={c.target}
            options={ENEMY_DEBUFF_OPTIONS}
            label="적 디버프 선택"
            className="w-52"
            onChange={(target) => onChange({ ...c, target })}
          />
          <PatternChoiceButtons
            value={c.active ? "y" : "n"}
            options={ACTIVE_OPTIONS}
            label="적 디버프 유무"
            onChange={(active) => onChange({ ...c, active: active === "y" })}
          />
        </>
      );
    case "turn":
      return (
        <>
          <PatternChoiceButtons
            value={c.op}
            options={TURN_OP_OPTIONS}
            label="공격 차례 비교 방식"
            onChange={(op) => onChange({ ...c, op })}
          />
          <PatternNumberInput
            key="turn-value"
            min={1}
            value={c.value}
            onValueChange={(value) => onChange({ ...c, value })}
          />
          <span className="text-zinc-400">회</span>
        </>
      );
  }
}

function CompoundConditionParams({
  condition: c,
  onChange,
}: {
  condition: Extract<V2CombatCondition, { kind: "all" | "any" }>;
  onChange: (c: V2CombatCondition) => void;
}) {
  const updateChild = (idx: number, child: V2CombatCondition) => {
    onChange({
      ...c,
      conditions: c.conditions.map((prev, i) => (i === idx ? child : prev)),
    });
  };
  const removeChild = (idx: number) => {
    const next = c.conditions.filter((_, i) => i !== idx);
    if (next.length > 0) onChange({ ...c, conditions: next });
  };
  const addChild = () => {
    if (c.conditions.length >= V2_COMBAT_PATTERN_MAX_SUBCONDITIONS) return;
    onChange({
      ...c,
      conditions: [...c.conditions, { kind: "self_hp", op: "below", pct: 50 }],
    });
  };

  return (
    <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        {c.kind === "all"
          ? "AND는 모든 하위 조건을 만족해야 합니다."
          : "OR는 하위 조건을 하나 이상 만족하면 됩니다."}
      </p>
      {c.conditions.map((child, idx) => (
        <div
          key={idx}
          className={`${SURFACE_INSET} flex flex-wrap items-center gap-1 px-2 py-1`}
        >
          <span className="w-10 text-[11px] text-zinc-400">
            {c.kind === "all" ? "AND" : "OR"} {idx + 1}
          </span>
          <PatternChoicePicker
            value={child.kind === "all" || child.kind === "any" ? "always" : child.kind}
            options={SIMPLE_COND_KINDS}
            label={`하위 조건 ${idx + 1} 선택`}
            className="w-36"
            onChange={(kind) => updateChild(idx, defaultCondition(kind))}
          />
          <ConditionParams condition={child} onChange={(next) => updateChild(idx, next)} />
          {c.conditions.length > 1 && (
            <button
              type="button"
              onClick={() => removeChild(idx)}
              className="rounded px-1.5 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950"
            >
              ✕
            </button>
          )}
        </div>
      ))}
      {c.conditions.length < V2_COMBAT_PATTERN_MAX_SUBCONDITIONS && (
        <button
          type="button"
          onClick={addChild}
          className="w-fit rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          + 하위 조건
        </button>
      )}
    </div>
  );
}
