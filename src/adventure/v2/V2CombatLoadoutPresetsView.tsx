"use client";

import { useCallback, useEffect, useState } from "react";
import { notifyLoadoutChanged } from "./useActivePresetRefresh";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle,
  FloppyDisk,
  Lightning,
  Link as LinkIcon,
  Lock,
  PencilSimple,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import { ADVENTURE_SUPPORT_PASS } from "@/adventure/data/v2/adventureSupport";
import { V2_UNEXPLORED } from "@/adventure/data/v2/coreLoopConfig";
import type {
  CombatLoadoutPreset,
  CombatLoadoutPresetMoveDirection,
  CombatLoadoutPresetSlots as CombatLoadoutPresetSlotData,
} from "@/adventure/data/v2/combatLoadoutPresets";
import type { CombatPresetLinkChoice } from "@/adventure/data/v2/combatPresetLinks";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { SubViewHeader } from "@/components/ui/SubViewHeader";
import { SURFACE_ACCENT, SURFACE_CARD } from "@/components/ui/surfaces";
import { TextInput } from "@/components/ui/TextInput";
import { skillSecretDisplayName } from "@/adventure/data/v2/skillSecrets";
import { combatSkillCount } from "@/adventure/data/v2/v2Skills";
import type { SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import {
  CombatPresetLinkEditor,
  combatPresetLinkText,
  type CombatPresetLibrary,
} from "./CombatPresetLinkEditor";
import { useSystemMessageState } from "./RewardToastProvider";
import {
  confirmPresetDelete,
  confirmPresetOverwrite,
} from "./presetConfirmation";

// 쓸 수 있는 칸 수는 서버가 알려 준다(기본 칸 + 지원권 이용 중 추가 칸). 응답이 오기 전에만 쓰는 값으로,
// 화면 번들에 장비 데이터 모듈을 끌어오지 않도록 combatLoadoutPresets.ts 의 COMBAT_LOADOUT_PRESET_SLOTS 와 같은 값을 둔다.
const BASE_PRESET_SLOT_COUNT = 10;
const SUPPORT_SLOT_BONUS = ADVENTURE_SUPPORT_PASS.combatPresetSlotBonus;
const SUPPORT_SLOT_HINT = `모험 지원권 이용 중에는 ${SUPPORT_SLOT_BONUS}칸이 더 열립니다.`;

type ExcludedPresetItems = {
  skillIds: string[];
  equipmentIids: string[];
  skillSecretIids?: string[];
};

/** 제외한 것들: "스킬 1개", "스킬 1개와 장비 1개", "스킬 1개, 장비 1개와 룬 1개". 없으면 "". */
function excludedItemsText(excluded: ExcludedPresetItems): string {
  const parts = [
    excluded.skillIds.length > 0 ? `스킬 ${excluded.skillIds.length}개` : "",
    excluded.equipmentIids.length > 0 ? `장비 ${excluded.equipmentIids.length}개` : "",
    (excluded.skillSecretIids?.length ?? 0) > 0 ? `룬 ${excluded.skillSecretIids!.length}개` : "",
  ].filter(Boolean);
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")}와 ${parts.at(-1)}`;
}

export type CombatLoadoutSpSummary = {
  budget: number;
  currentUsed: number;
  presetUsed: Array<number | null>;
};

type PresetResponse = {
  ok: true;
  presets: CombatLoadoutPresetSlotData;
  slotLimit?: number;
  baseSlots?: number;
  activeSlot: number | null;
  sp?: CombatLoadoutSpSummary;
  library?: CombatPresetLibrary;
  linkBreaks?: Array<CombatPresetLinkBreaks | null>;
  excluded?: ExcludedPresetItems;
};

/** 지금 세팅으로 덮어쓰면 풀리는 연결. */
type CombatPresetLinkBreaks = { skills: boolean; pattern: boolean };

const EMPTY_LIBRARY: CombatPresetLibrary = { skills: [], patterns: [] };

type PresetErrorResponse = { ok: false; error?: string };

function formatSp(value: number): string {
  return value.toLocaleString("ko-KR");
}

function formatSavedAt(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "저장 시각 없음";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(time));
}

export function applyResultMessage(
  name: string,
  excluded: ExcludedPresetItems,
): string {
  const excludedText = excludedItemsText(excluded);
  if (!excludedText) return `'${name}' 프리셋의 스킬·전투패턴·장비·룬을 적용했어요.`;
  return `'${name}' 프리셋을 적용했어요. 사용할 수 없는 ${excludedText}는 제외했어요.`;
}

/** 덮어쓰기 확인 창에 덧붙이는 연결 안내. 풀리는 연결이 없으면 undefined. */
export function linkBreakNote(
  links: CombatLoadoutPreset["links"],
  breaks: CombatPresetLinkBreaks | null | undefined,
): string | undefined {
  const broken = combatPresetLinkText({
    ...(breaks?.skills ? { skills: links?.skills } : {}),
    ...(breaks?.pattern ? { pattern: links?.pattern } : {}),
  });
  if (!broken) return undefined;
  return `지금 세팅이 연결한 프리셋과 달라 연결이 풀립니다: ${broken}\n연결을 유지하려면 스킬 화면에서 그 프리셋을 덮어쓰세요.`;
}

export function firstEmptyPresetSlot(
  presets: CombatLoadoutPresetSlotData,
  slotLimit: number = BASE_PRESET_SLOT_COUNT,
): number | null {
  for (let slot = 0; slot < slotLimit; slot += 1) {
    if (!presets[slot]) return slot;
  }
  return null;
}

// 저장 카드 하나 + 저장된 프리셋 행. 빈 칸은 카드로 늘어놓지 않고 개수로만 알린다.
// 이름 변경은 한 번에 한 행만 입력칸으로 연다.
// slotLimit 번째부터는 지원권이 끝나 잠긴 칸이라, 저장해 둔 프리셋을 보여 주되 삭제만 받는다.
/** 프리셋에 저장한 룬 칸 3개를 한 줄로. 없어진 룬은 "없어짐"으로 보인다. */
export function skillSecretPresetText(
  slots: readonly (string | null)[],
  items: readonly SkillSecretItem[],
): string {
  return slots
    .map((iid) => {
      if (!iid) return "빈 자리";
      const item = items.find((entry) => entry.iid === iid);
      return item ? skillSecretDisplayName(item.kindId, item.grade) : "없어짐";
    })
    .join(" · ");
}

export function CombatLoadoutPresetList({
  presets,
  slotLimit = BASE_PRESET_SLOT_COUNT,
  baseSlots = BASE_PRESET_SLOT_COUNT,
  activeSlot,
  sp,
  busySlot,
  draftName,
  onDraftNameChange,
  onSave,
  onApply,
  onDelete,
  onOverwrite,
  onRename,
  onMove,
  onLink,
  library = EMPTY_LIBRARY,
  skillSecretItems,
}: {
  presets: CombatLoadoutPresetSlotData;
  slotLimit?: number;
  baseSlots?: number;
  activeSlot: number | null;
  sp: CombatLoadoutSpSummary | null;
  busySlot: number | null;
  draftName: string;
  onDraftNameChange: (name: string) => void;
  onSave: () => void;
  onApply: (slot: number) => void;
  onDelete: (slot: number) => void;
  onOverwrite: (slot: number) => void;
  onRename: (slot: number, name: string) => void;
  onMove: (slot: number, direction: CombatLoadoutPresetMoveDirection) => void;
  onLink: (slot: number, choice: CombatPresetLinkChoice) => void;
  library?: CombatPresetLibrary;
  /** 가진 룬. 주면 프리셋마다 저장한 룬 칸을 이름으로 보인다. */
  skillSecretItems?: readonly SkillSecretItem[];
}) {
  const [renamingSlot, setRenamingSlot] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [linkingSlot, setLinkingSlot] = useState<number | null>(null);
  const disabled = busySlot !== null;
  const emptySlot = firstEmptyPresetSlot(presets, slotLimit);
  const supportActive = slotLimit > baseSlots;
  const saved = Array.from(
    { length: Math.max(slotLimit, presets.length) },
    (_, slot) => ({ slot, preset: presets[slot] ?? null }),
  ).filter(
    (entry): entry is { slot: number; preset: CombatLoadoutPreset } =>
      entry.preset !== null,
  );
  // saved는 칸 순서라서 잠긴 칸은 늘 뒤에 모인다. 앞의 movableCount개끼리만 자리를 바꾼다.
  const movableCount = saved.filter((entry) => entry.slot < slotLimit).length;
  const emptyCount = slotLimit - movableCount;
  // 이름 입력칸과 연결 설정은 칸 번호에 붙어 있어서, 여는 동안 순서를 바꾸면 다른 프리셋을 고치게 된다.
  const moveDisabled = disabled || renamingSlot !== null || linkingSlot !== null;

  return (
    <div className="space-y-4">
      <section className={`${SURFACE_CARD} space-y-3 p-4`} aria-label="현재 세팅 저장">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <label className="text-sm font-semibold" htmlFor="preset-name">
            지금 장착한 스킬·전투패턴·장비·룬 저장
          </label>
          {sp ? (
            <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              장착 SP {formatSp(sp.currentUsed)} / 최대 {formatSp(sp.budget)}
            </span>
          ) : null}
        </div>
        <div className="flex gap-2">
          <TextInput
            id="preset-name"
            value={draftName}
            maxLength={24}
            disabled={disabled || emptySlot === null}
            onChange={(event) => onDraftNameChange(event.target.value)}
            placeholder={emptySlot === null ? "빈 칸 없음" : `프리셋 ${emptySlot + 1}`}
            className="flex-1"
          />
          <Button
            variant="primary"
            size="md"
            disabled={disabled || emptySlot === null}
            onClick={onSave}
            className="shrink-0"
          >
            <FloppyDisk size={16} aria-hidden /> 현재 세팅 저장
          </Button>
        </div>
        {emptySlot === null ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            빈 칸이 없습니다. 아래 프리셋을 덮어쓰거나 삭제하세요.
            {supportActive ? null : ` ${SUPPORT_SLOT_HINT}`}
          </p>
        ) : null}
      </section>

      {saved.length === 0 ? (
        <EmptyState
          icon={<FloppyDisk size={32} aria-hidden />}
          title="저장한 프리셋이 없습니다"
          message={`보스용·사냥용처럼 세팅을 ${slotLimit}개까지 저장해 두고 한 번에 바꿀 수 있습니다.`}
        />
      ) : (
        <section
          className={`${SURFACE_CARD} divide-y divide-zinc-200 dark:divide-zinc-700`}
          aria-label="저장한 프리셋"
        >
          {saved.map(({ slot, preset }, index) => {
            const locked = slot >= slotLimit;
            const equipmentCount = Object.values(preset.equipment).filter(Boolean).length;
            const spUsed = sp?.presetUsed[slot] ?? null;
            const spOver = sp && spUsed !== null ? spUsed - sp.budget : 0;
            const renaming = renamingSlot === slot;
            const linkText = combatPresetLinkText(preset.links);
            const nextName = renameDraft.trim();
            const canRename = !disabled && nextName !== "" && nextName !== preset.name;
            const submitRename = () => {
              if (!canRename) return;
              setRenamingSlot(null);
              onRename(slot, nextName);
            };
            return (
              <article key={slot} className="space-y-2 px-4 py-3" aria-label={`전투 프리셋 ${preset.name}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {renaming ? (
                      <div className="flex gap-2">
                        <TextInput
                          value={renameDraft}
                          maxLength={24}
                          autoFocus
                          disabled={disabled}
                          onChange={(event) => setRenameDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") submitRename();
                            if (event.key === "Escape") setRenamingSlot(null);
                          }}
                          aria-label={`${preset.name} 프리셋 새 이름`}
                          className="flex-1"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!canRename}
                          onClick={submitRename}
                          className="shrink-0"
                        >
                          이름 저장
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setRenamingSlot(null)}
                          className="shrink-0"
                        >
                          취소
                        </Button>
                      </div>
                    ) : (
                      <h2 className="truncate font-bold text-zinc-900 dark:text-zinc-100">
                        {preset.name}
                      </h2>
                    )}
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      스킬 {combatSkillCount(preset.skills)}
                      {sp && spUsed !== null ? (
                        <>
                          {" · "}
                          <span
                            className={
                              spOver > 0
                                ? "font-semibold text-amber-700 dark:text-amber-300"
                                : undefined
                            }
                          >
                            SP {formatSp(spUsed)}/{formatSp(sp.budget)}
                            {spOver > 0 ? ` (${formatSp(spOver)} 초과)` : null}
                          </span>
                        </>
                      ) : null}
                      {" · "}패턴 {preset.pattern?.blocks.length ?? 0} · 장비{" "}
                      {equipmentCount}/6
                      <span className="mx-1">·</span>
                      {formatSavedAt(preset.savedAt)} 저장
                    </p>
                    {linkText ? (
                      <p className="mt-0.5 break-words text-xs text-zinc-600 dark:text-zinc-300">
                        연결: {linkText}
                      </p>
                    ) : null}
                    {skillSecretItems && preset.skillSecrets ? (
                      <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-300">
                        룬 {skillSecretPresetText(preset.skillSecrets, skillSecretItems)}
                      </p>
                    ) : null}
                  </div>
                  {locked ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      <Lock size={14} weight="fill" aria-hidden /> 잠김
                    </span>
                  ) : activeSlot === slot ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle size={14} weight="fill" aria-hidden /> 적용 중
                    </span>
                  ) : null}
                </div>
                {locked ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    모험 지원권 이용 중에만 쓸 수 있는 칸입니다. 지원권을 다시 쓰면 그대로
                    돌아옵니다.
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {locked ? null : (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={disabled}
                        onClick={() => onApply(slot)}
                        aria-label={`${preset.name} 프리셋 적용`}
                      >
                        <Lightning size={14} aria-hidden /> 적용
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={disabled}
                        onClick={() => onOverwrite(slot)}
                        aria-label={`${preset.name} 프리셋을 현재 세팅으로 덮어쓰기`}
                      >
                        덮어쓰기
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={disabled}
                        onClick={() => {
                          setLinkingSlot(null);
                          setRenameDraft(preset.name);
                          setRenamingSlot(slot);
                        }}
                        aria-label={`${preset.name} 프리셋 이름 변경`}
                      >
                        <PencilSimple size={14} aria-hidden /> 이름 변경
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={disabled}
                        onClick={() => {
                          setRenamingSlot(null);
                          setLinkingSlot(linkingSlot === slot ? null : slot);
                        }}
                        aria-expanded={linkingSlot === slot}
                        aria-label={`${preset.name} 프리셋 연결`}
                      >
                        <LinkIcon size={14} aria-hidden /> 연결
                      </Button>
                      {movableCount > 1 ? (
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={moveDisabled || index === 0}
                            onClick={() => onMove(slot, "up")}
                            aria-label={`${preset.name} 프리셋 위로 이동`}
                            className="sm:size-8"
                          >
                            <ArrowUp size={18} aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={moveDisabled || index === movableCount - 1}
                            onClick={() => onMove(slot, "down")}
                            aria-label={`${preset.name} 프리셋 아래로 이동`}
                            className="sm:size-8"
                          >
                            <ArrowDown size={18} aria-hidden />
                          </Button>
                        </div>
                      ) : null}
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    onClick={() => {
                      setLinkingSlot(null);
                      onDelete(slot);
                    }}
                    aria-label={`${preset.name} 프리셋 삭제`}
                    className="ml-auto"
                  >
                    <Trash size={14} aria-hidden /> 삭제
                  </Button>
                </div>
                {linkingSlot === slot && !locked ? (
                  <CombatPresetLinkEditor
                    links={preset.links}
                    library={library}
                    disabled={disabled}
                    onSave={(choice) => {
                      setLinkingSlot(null);
                      onLink(slot, choice);
                    }}
                    onCancel={() => setLinkingSlot(null)}
                  />
                ) : null}
              </article>
            );
          })}
          {emptyCount > 0 ? (
            <p className="px-4 py-2.5 text-xs text-zinc-500 dark:text-zinc-400">빈 칸 {emptyCount}개</p>
          ) : null}
        </section>
      )}
    </div>
  );
}

export function V2CombatLoadoutPresetsView({ onBack }: { onBack: () => void }) {
  const [presets, setPresets] = useState<CombatLoadoutPresetSlotData>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [slots, setSlots] = useState({
    limit: BASE_PRESET_SLOT_COUNT,
    base: BASE_PRESET_SLOT_COUNT,
  });
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [sp, setSp] = useState<CombatLoadoutSpSummary | null>(null);
  const [library, setLibrary] = useState<CombatPresetLibrary>(EMPTY_LIBRARY);
  const [linkBreaks, setLinkBreaks] = useState<Array<CombatPresetLinkBreaks | null>>([]);
  const [draftName, setDraftName] = useState("");
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [excluded, setExcluded] = useState<ExcludedPresetItems | null>(null);
  const [, setMessage] = useSystemMessageState();
  const [skillSecretItems, setSkillSecretItems] = useState<readonly SkillSecretItem[] | undefined>(undefined);

  const acceptResponse = useCallback((response: PresetResponse) => {
    setPresets(response.presets);
    setSlots({
      limit: response.slotLimit ?? BASE_PRESET_SLOT_COUNT,
      base: response.baseSlots ?? BASE_PRESET_SLOT_COUNT,
    });
    setActiveSlot(response.activeSlot);
    setSp(response.sp ?? null);
    setLibrary(response.library ?? EMPTY_LIBRARY);
    setLinkBreaks(response.linkBreaks ?? []);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const response = await fetch("/api/v2/me/combat-loadout-presets");
      const json = (await response.json().catch(() => null)) as PresetResponse | null;
      if (!response.ok || !json?.ok) throw new Error("load failed");
      acceptResponse(json);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [acceptResponse]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 마운트 1회 서버 프리셋 조회
    void load();
  }, [load]);

  // 프리셋 행에 저장한 룬 칸을 이름으로 보이려고 가진 룬을 한 번 읽는다. 못 읽으면 그 줄만 생략한다.
  useEffect(() => {
    if (!V2_UNEXPLORED) return;
    const controller = new AbortController();
    void fetch("/api/v2/skill-secrets", { signal: controller.signal, cache: "no-store" })
      .then((response) => response.json())
      .then((data: { ok?: boolean; save?: { items?: SkillSecretItem[] } }) => {
        if (!controller.signal.aborted && data?.ok && Array.isArray(data.save?.items)) setSkillSecretItems(data.save.items);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const mutate = useCallback(
    async (
      slot: number,
      action: "save" | "apply" | "delete" | "rename" | "move" | "link",
      extra: {
        name?: string;
        direction?: CombatLoadoutPresetMoveDirection;
        links?: CombatPresetLinkChoice;
      } = {},
    ): Promise<PresetResponse | null> => {
      if (busySlot !== null) return null;
      setBusySlot(slot);
      setExcluded(null);
      try {
        const response = await fetch("/api/v2/me/combat-loadout-presets", {
          method: "POST",
          headers: { "content-type": "application/json" },
          // savedAt: 이 화면이 그 칸에서 본 프리셋. 다른 탭이나 기기에서 바뀌었으면 서버가 거절한다.
          body: JSON.stringify({
            action,
            slot,
            ...extra,
            savedAt: presets[slot]?.savedAt ?? null,
          }),
        });
        const json = (await response.json().catch(() => null)) as
          | PresetResponse
          | PresetErrorResponse
          | null;
        if (json && !json.ok && json.error === "slot_locked") {
          // 화면을 열어 둔 사이 지원권이 끝난 경우. 잠긴 칸이 보이도록 목록을 다시 받는다.
          setMessage("✗ 모험 지원권 이용 중에만 쓸 수 있는 칸이에요.");
          void load();
          return null;
        }
        if (json && !json.ok && json.error === "link_missing") {
          setMessage("✗ 고른 프리셋이 지워져 목록을 새로 불러왔어요. 다시 골라 주세요.");
          void load();
          return null;
        }
        if (json && !json.ok && json.error === "preset_changed") {
          setMessage("✗ 다른 화면에서 프리셋이 바뀌어 목록을 새로 불러왔어요. 다시 시도해 주세요.");
          void load();
          return null;
        }
        if (!response.ok || !json?.ok) throw new Error("mutation failed");
        acceptResponse(json);
        // 적용·저장·이름 바꾸기 모두 상단 바의 지금 프리셋 이름을 바꿀 수 있다.
        notifyLoadoutChanged();
        return json;
      } catch {
        setMessage("✗ 전투 프리셋을 변경하지 못했어요.");
        return null;
      } finally {
        setBusySlot(null);
      }
    },
    [acceptResponse, busySlot, load, presets, setMessage],
  );

  const save = useCallback(async () => {
    const slot = firstEmptyPresetSlot(presets, slots.limit);
    if (slot === null) return;
    const result = await mutate(slot, "save", { name: draftName });
    if (!result) return;
    const name = result.presets[slot]?.name ?? `프리셋 ${slot + 1}`;
    setDraftName("");
    setMessage(`✓ '${name}' 프리셋에 현재 세팅을 저장했어요.`);
  }, [draftName, mutate, presets, setMessage, slots.limit]);

  const overwrite = useCallback(
    async (slot: number) => {
      const current = presets[slot];
      if (!current) return;
      await confirmPresetOverwrite({
        name: current.name,
        note: linkBreakNote(current.links, linkBreaks[slot]),
        onConfirm: async () => {
          const result = await mutate(slot, "save", { name: current.name });
          if (result) {
            setMessage(`✓ '${current.name}' 프리셋을 현재 세팅으로 덮어썼어요.`);
          }
        },
      });
    },
    [linkBreaks, mutate, presets, setMessage],
  );

  const link = useCallback(
    async (slot: number, links: CombatPresetLinkChoice) => {
      const result = await mutate(slot, "link", { links });
      const preset = result?.presets[slot];
      if (!preset) return;
      const linkText = combatPresetLinkText(preset.links);
      setMessage(
        linkText
          ? `✓ '${preset.name}' 프리셋에 연결했어요: ${linkText}`
          : `✓ '${preset.name}' 프리셋의 연결을 풀었어요. 내용은 그대로예요.`,
      );
    },
    [mutate, setMessage],
  );

  const rename = useCallback(
    async (slot: number, name: string) => {
      const result = await mutate(slot, "rename", { name });
      if (!result) return;
      const renamed = result.presets[slot]?.name ?? name;
      setMessage(`✓ '${renamed}' 프리셋으로 이름을 바꿨어요.`);
    },
    [mutate, setMessage],
  );

  const apply = useCallback(
    async (slot: number) => {
      const current = presets[slot];
      if (!current) return;
      const result = await mutate(slot, "apply");
      if (!result) return;
      const skipped = result.excluded ?? { skillIds: [], equipmentIids: [] };
      setExcluded(excludedItemsText(skipped) ? skipped : null);
      setMessage(`✓ ${applyResultMessage(current.name, skipped)}`);
    },
    [mutate, presets, setMessage],
  );

  const remove = useCallback(
    async (slot: number) => {
      const current = presets[slot];
      if (!current) return;
      await confirmPresetDelete({
        name: current.name,
        onConfirm: async () => {
          const result = await mutate(slot, "delete");
          if (result) setMessage(`✓ '${current.name}' 프리셋을 삭제했어요.`);
        },
      });
    },
    [mutate, presets, setMessage],
  );

  return (
    <main className="mx-auto max-w-[760px] space-y-4 px-4 py-5 text-zinc-900 sm:p-6 dark:text-zinc-100">
      <SubViewHeader
        title="전투 프리셋"
        onBack={onBack}
        help={
          <p>
            현재 장착한 스킬, 전투패턴, 장비를 한 칸에 함께 저장하고 한 번에 바꿀 수 있습니다.
            연결에서 스킬 화면의 스킬 프리셋과 패턴 프리셋을 골라 두면, 그 프리셋을 덮어쓸 때
            전투 프리셋도 함께 바뀝니다. 아레나 전투 템플릿은 별도로 유지됩니다. 기본 {slots.base}
            칸이며 {SUPPORT_SLOT_HINT}
          </p>
        }
      />

      {excluded ? (
        <div className={`${SURFACE_ACCENT} flex items-start gap-2 p-3 text-sm`} role="status">
          <WarningCircle size={20} weight="fill" className="mt-0.5 shrink-0 text-amber-600" />
          <p>사용할 수 없는 {excludedItemsText(excluded)}는 제외하고 적용했습니다.</p>
        </div>
      ) : null}

      {loadError ? (
        <LoadErrorBanner onRetry={load} message="전투 프리셋을 불러오지 못했습니다." />
      ) : loading ? (
        <div className={`${SURFACE_CARD} p-8 text-center text-sm text-zinc-500`}>
          프리셋을 불러오는 중…
        </div>
      ) : (
        <CombatLoadoutPresetList
          presets={presets}
          slotLimit={slots.limit}
          baseSlots={slots.base}
          activeSlot={activeSlot}
          sp={sp}
          busySlot={busySlot}
          draftName={draftName}
          onDraftNameChange={setDraftName}
          onSave={() => void save()}
          onApply={(slot) => void apply(slot)}
          onDelete={(slot) => void remove(slot)}
          onOverwrite={(slot) => void overwrite(slot)}
          onRename={(slot, name) => void rename(slot, name)}
          onMove={(slot, direction) => void mutate(slot, "move", { direction })}
          onLink={(slot, choice) => void link(slot, choice)}
          library={library}
          skillSecretItems={skillSecretItems}
        />
      )}
    </main>
  );
}
