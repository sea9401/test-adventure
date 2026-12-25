"use client";

import { useCallback, useEffect, useState } from "react";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import {
  FloppyDisk,
  HandFist,
  Shield,
  Sneaker,
  Sword,
  Trash,
  WarningCircle,
  type Icon,
} from "@phosphor-icons/react";
import { NecklaceIcon, RingIcon } from "./EquipmentSlotIcons";
import {
  V2_EQUIPMENT,
  type V2EquipInstance,
  type V2EquipSlot,
} from "@/adventure/data/v2/v2Equipment";
import type { ArenaCombatBodySummary } from "@/adventure/data/v2/arenaCombatBody";
import type { ArenaRuneSummary } from "@/adventure/data/v2/arenaLoadout";
import {
  V2ItemCard,
  anchorOf,
  powerNameClass,
  type ItemCardAnchor,
} from "@/adventure/v2/V2ItemCard";
import { useSystemMessageState } from "./RewardToastProvider";
import { SKILL_SECRET_GRADE_TONE, skillSecretText } from "./skillSecrets/skillSecretViewModel";
import {
  SURFACE_ACCENT,
  SURFACE_CARD,
  SURFACE_INSET,
} from "@/components/ui/surfaces";

type Loadout = {
  id: string;
  name: string;
  savedAt: string;
  skills: string[];
  pattern: { blocks?: unknown[] } | null;
  equipment: Record<string, string>;
  summary?: {
    skills: { id: string; name: string; passive: boolean }[];
    equipment: {
      slot: V2EquipSlot;
      slotLabel: string;
      iid: string | null;
      name: string | null;
      inst: V2EquipInstance | null;
    }[];
    patternActions: { key: string; name: string; condition: string }[];
    runes: ArenaRuneSummary;
    issues: {
      emptyEquipmentSlots: V2EquipSlot[];
      unavailableEquipmentSlots: V2EquipSlot[];
      uncoveredActiveSkills: { id: string; name: string }[];
    };
  };
};

const EQUIP_SLOTS: {
  slot: V2EquipSlot;
  label: string;
  Icon: Icon;
  color: string;
}[] = [
  { slot: "weapon", label: "무기", Icon: Sword, color: "text-rose-500" },
  { slot: "armor", label: "갑옷", Icon: Shield, color: "text-sky-500" },
  { slot: "gloves", label: "장갑", Icon: HandFist, color: "text-amber-500" },
  { slot: "boots", label: "신발", Icon: Sneaker, color: "text-emerald-500" },
  { slot: "ring", label: "반지", Icon: RingIcon, color: "text-violet-500" },
  {
    slot: "necklace",
    label: "목걸이",
    Icon: NecklaceIcon,
    color: "text-pink-500",
  },
];

function formatKst(iso: string | undefined): string {
  if (!iso) return "-";
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return "-";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(time));
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`${SURFACE_CARD} p-4`}>
      <h3 className="mb-3 text-sm font-bold text-amber-600 dark:text-amber-300">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** 아레나에 적용되는 룬. 룬을 저장하기 전에 만든 템플릿이면 지금 낀 룬이 적용된다는 것도 적는다. */
export function ArenaLoadoutRunes({ runes }: { runes: ArenaRuneSummary }) {
  return (
    <Section title="룬">
      {runes.items.length === 0 ? (
        <div className="text-sm text-zinc-500">
          {runes.saved ? "저장된 룬이 없습니다." : "끼운 룬이 없습니다."}
        </div>
      ) : (
        <ul className="space-y-2 text-sm">
          {runes.items.map((rune) => {
            const text = skillSecretText(rune);
            return (
              <li key={rune.iid} className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-semibold">{text.name}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                    {text.effect}
                  </span>
                  {rune.active ? null : (
                    <span className="block text-xs font-medium leading-5 text-amber-700 dark:text-amber-300">
                      템플릿에 없는 스킬: {text.skillName}. 이 룬은 적용되지 않습니다.
                    </span>
                  )}
                </span>
                <span
                  className={`shrink-0 text-xs font-bold tabular-nums ${SKILL_SECRET_GRADE_TONE[rune.grade]}`}
                >
                  {text.gradeLabel} {text.valueText}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {runes.saved ? null : (
        <p className="mt-3 text-xs leading-5 text-zinc-500 dark:text-zinc-400">
          이 템플릿에는 룬이 저장되어 있지 않아 전투할 때 끼고 있는 룬이 적용됩니다. 현재 세팅으로 다시
          저장하면 룬도 함께 저장됩니다.
        </p>
      )}
    </Section>
  );
}

/** Lv.100보다 낮을 때 아레나에서 어떤 레벨·스탯으로 싸우는지 알린다. */
export function ArenaCombatBodyNote({ body }: { body: ArenaCombatBodySummary }) {
  return (
    <p className={`${SURFACE_INSET} p-3 text-sm leading-6`}>
      {body.storedJobName
        ? `지금은 Lv.${body.level}이라 아레나에서는 마지막으로 Lv.100이었던 ${body.storedJobName}의 레벨과 스탯으로 싸웁니다.`
        : `지금은 Lv.${body.level}이라 아레나에서도 이 레벨과 스탯으로 싸웁니다. Lv.100 전투 직업에서 전직하면 그때의 레벨과 스탯이 보관되어, 다시 Lv.100이 될 때까지 아레나에 쓰입니다.`}
    </p>
  );
}

export function V2ArenaLoadoutTab() {
  const [loadout, setLoadout] = useState<Loadout | null>(null);
  const [combatBody, setCombatBody] = useState<ArenaCombatBodySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useSystemMessageState();
  const [card, setCard] = useState<{
    inst: V2EquipInstance;
    anchor: ItemCardAnchor;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(false);
    try {
      const res = await fetch("/api/v2/arena/loadout");
      const j = (await res.json().catch(() => null)) as {
        ok?: boolean;
        loadout?: Loadout | null;
        combatBody?: ArenaCombatBodySummary | null;
      } | null;
      if (j?.ok) {
        setLoadout(j.loadout ?? null);
        setCombatBody(j.combatBody ?? null);
      } else setErr(true);
    } catch {
      setErr(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 탭 마운트 1회 fetch
    load();
  }, [load]);

  const post = useCallback(async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/v2/arena/loadout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    return (await res.json().catch(() => null)) as
      | { ok: true; loadout?: Loadout | null }
      | { ok: false; error: string }
      | null;
  }, []);

  const saveCurrent = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const j = await post({ action: "save" });
    if (j && j.ok) {
      setLoadout(j.loadout ?? null);
      setNotice("현재 세팅을 아레나 전투 템플릿으로 저장했어요.");
    } else {
      setNotice("저장에 실패했어요.");
    }
    setBusy(false);
  }, [busy, post, setNotice]);

  const remove = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const j = await post({ action: "delete" });
    if (j && j.ok) {
      setLoadout(null);
      setNotice("아레나 전투 템플릿을 삭제했어요.");
    } else {
      setNotice("삭제에 실패했어요.");
    }
    setBusy(false);
  }, [busy, post, setNotice]);

  if (err) return <LoadErrorBanner onRetry={load} />;

  const skills = loadout?.summary?.skills.filter((s) => s.passive) ?? [];
  const patternActions = loadout?.summary?.patternActions ?? [];
  const equipmentBySlot = new Map(
    (loadout?.summary?.equipment ?? []).map((item) => [item.slot, item]),
  );
  const issues = loadout?.summary?.issues;
  const missingRunes = loadout?.summary?.runes.missing ?? 0;
  const hasIssues = Boolean(
    issues &&
      (missingRunes > 0 ||
        issues.emptyEquipmentSlots.length > 0 ||
        issues.unavailableEquipmentSlots.length > 0 ||
        issues.uncoveredActiveSkills.length > 0),
  );

  return (
    <section className="space-y-4">
      <div className="space-y-3">
        <p className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
          현재 장착된 스킬, 전투패턴, 장비, 룬을 아레나 전투용 템플릿으로 저장합니다. 아레나에서는
          공격할 때도, 다른 모험가가 나를 상대할 때도 이 템플릿이 사용됩니다. 본선 전투 세팅은
          일요일 12:00에 최종 확정되므로 그 전까지 다시 저장할 수 있습니다.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={saveCurrent}
            className="flex items-center gap-1 rounded-md bg-amber-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-zinc-400 dark:bg-amber-500 dark:hover:bg-amber-400 dark:disabled:bg-zinc-700"
          >
            <FloppyDisk size={16} /> {loadout ? "현재 세팅으로 다시 저장" : "현재 세팅 저장"}
          </button>
          {loadout && (
            <button
              type="button"
              disabled={busy}
              onClick={remove}
              className="flex items-center gap-1 rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold text-zinc-600 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-rose-950/40"
            >
              <Trash size={16} /> 삭제
            </button>
          )}
        </div>
      </div>

      {combatBody ? <ArenaCombatBodyNote body={combatBody} /> : null}

      {notice && (
        <div className={`${SURFACE_INSET} p-2 text-sm`}>
          {notice}
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-sm text-zinc-500">불러오는 중...</div>
      ) : !loadout ? (
        <div className={`${SURFACE_CARD} p-6 text-center text-sm text-zinc-500`}>
          저장된 아레나 전투 템플릿이 없어요. 현재 장비가 일반 아레나에는 사용되지만, 본선 세팅을
          확실히 고정하려면 현재 세팅을 저장해 주세요.
        </div>
      ) : (
        <>
          <div className="text-sm font-semibold text-amber-600 dark:text-amber-300">
            현재 저장된 템플릿 ({formatKst(loadout.savedAt)})
          </div>

          {hasIssues && issues ? (
            <div className={`${SURFACE_ACCENT} space-y-3 p-4`} role="alert">
              <div className="flex items-start gap-2">
                <WarningCircle
                  size={22}
                  weight="fill"
                  className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300"
                />
                <div className="space-y-1 text-sm">
                  <div className="font-bold">이 템플릿은 일부 세팅이 전투에 적용되지 않습니다.</div>
                  {issues.unavailableEquipmentSlots.length > 0 ? (
                    <p>
                      저장 후 판매·분해된 장비가 {issues.unavailableEquipmentSlots.length}부위 있어
                      해당 슬롯은 빈 상태로 적용됩니다.
                    </p>
                  ) : null}
                  {missingRunes > 0 ? (
                    <p>저장 후 분해·합성한 룬이 {missingRunes}개 있어 그 룬은 빠진 채로 적용됩니다.</p>
                  ) : null}
                  {issues.emptyEquipmentSlots.length > 0 ? (
                    <p>비어 있는 장비 슬롯이 {issues.emptyEquipmentSlots.length}개 있습니다.</p>
                  ) : null}
                  {issues.uncoveredActiveSkills.length > 0 ? (
                    <p>
                      전투패턴에 없는 장착 액티브 스킬: {issues.uncoveredActiveSkills
                        .map((skill) => skill.name)
                        .join(", ")}. 패턴에 추가하지 않으면 사용하지 않습니다.
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={saveCurrent}
                className="flex items-center gap-1 rounded-md bg-amber-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-zinc-400 dark:bg-amber-500 dark:hover:bg-amber-400 dark:disabled:bg-zinc-700"
              >
                <FloppyDisk size={16} /> 현재 세팅으로 다시 저장
              </button>
            </div>
          ) : null}

          <Section title="스킬">
            {skills.length === 0 ? (
              <div className="text-sm text-zinc-500">저장된 스킬이 없어요.</div>
            ) : (
              <ul className="space-y-2 text-sm">
                {skills.map((skill) => (
                  <li key={skill.id} className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{skill.name}</span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">항상</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="전투패턴">
            {patternActions.length === 0 ? (
              <div className="text-sm text-zinc-500">저장된 전투패턴이 없어요.</div>
            ) : (
              <ul className="space-y-2 text-sm">
                {patternActions.map((action, index) => (
                  <li key={action.key} className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-semibold">{action.name}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                        조건: {action.condition}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
                      {index + 1}순위
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="장비">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {EQUIP_SLOTS.map(({ slot, label, Icon, color }) => {
                const saved = equipmentBySlot.get(slot);
                const inst = saved?.inst ?? null;
                const item = inst ? V2_EQUIPMENT[inst.id] : null;
                const inner = (
                  <>
                    <Icon size={18} weight="duotone" className={color} />
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      {label}
                    </div>
                    <div
                      className={`flex max-w-full items-baseline justify-center text-xs font-medium ${
                        item
                          ? powerNameClass(item, inst?.roll)
                          : "text-zinc-400 dark:text-zinc-600"
                      }`}
                    >
                      <span className="truncate">
                        {item?.name ?? (saved?.iid ? "보유하지 않은 장비" : "—")}
                      </span>
                      {item && inst?.enhance && inst.enhance.level > 0 ? (
                        <span className="ml-1 shrink-0 text-amber-500">
                          +{inst.enhance.level}
                        </span>
                      ) : null}
                    </div>
                  </>
                );
                return (
                  <div
                    key={slot}
                    className={`${SURFACE_INSET} flex min-h-[6.25rem] flex-col items-center gap-1 px-2 py-2 text-center sm:min-h-[6.75rem]`}
                  >
                    {inst && item ? (
                      <button
                        type="button"
                        onClick={(e) =>
                          setCard({ inst, anchor: anchorOf(e.currentTarget) })
                        }
                        className="flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md px-1 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        {inner}
                      </button>
                    ) : (
                      <div className="flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1">
                        {inner}
                      </div>
                    )}
                    <span className="text-[10px] text-zinc-400 dark:text-zinc-600">
                      {saved?.iid ? "저장됨" : "비어있음"}
                    </span>
                  </div>
                );
              })}
            </div>
          </Section>

          {loadout.summary ? <ArenaLoadoutRunes runes={loadout.summary.runes} /> : null}
        </>
      )}
      {card &&
        (() => {
          const item = V2_EQUIPMENT[card.inst.id];
          return (
            <V2ItemCard
              item={item}
              roll={card.inst.roll}
              enhance={card.inst.enhance}
              craftQuality={card.inst.craftQuality}
              craftedBy={card.inst.craftedBy}
              anchor={card.anchor}
              onClose={() => setCard(null)}
            />
          );
        })()}
    </section>
  );
}
