"use client";

import { Card } from "@/components/ui/Card";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SKILL_SECRET_SLOT_COUNT } from "@/adventure/data/v2/skillSecrets";
import type { SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import { SKILL_SECRET_GRADE_TONE, skillSecretText, type SkillSecretsView } from "./skillSecretViewModel";

/** 칸 3개. 누르면 그 칸의 비결 상세를 연다. 스킬을 장착하지 않은 칸은 이유를 한 줄 보인다. */
export function SkillSecretSlotsCard({
  view,
  selectedIid,
  onSelect,
}: {
  view: SkillSecretsView;
  selectedIid: string | null;
  onSelect: (iid: string) => void;
}) {
  const filled = view.save.slots.filter(Boolean).length;
  const itemOf = (iid: string | null): SkillSecretItem | undefined =>
    iid ? view.save.items.find((item) => item.iid === iid) : undefined;
  return (
    <Card as="section" aria-label="비결 칸" padding="md" className="space-y-2.5">
      <SectionHeading
        title="비결 칸"
        right={<span className="text-sm tabular-nums text-zinc-600 dark:text-zinc-300">{filled} / {SKILL_SECRET_SLOT_COUNT}</span>}
      />
      {filled === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 px-3 py-3 text-sm text-zinc-600 dark:border-zinc-600 dark:text-zinc-300">
          칸 {SKILL_SECRET_SLOT_COUNT}개가 모두 비어 있습니다. 가진 비결에서 골라 끼웁니다.
        </p>
      ) : (
      <ol className="grid gap-2 lg:grid-cols-3">
        {view.save.slots.map((iid, index) => {
          const item = itemOf(iid);
          const status = view.slotStatus[index];
          if (!item) {
            return (
              <li key={index} className="flex min-h-14 items-center gap-3 rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-sm text-zinc-600 dark:border-zinc-600 dark:text-zinc-300">
                <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">칸 {index + 1}</span>
                <span>비어 있음</span>
              </li>
            );
          }
          const text = skillSecretText(item);
          const selected = selectedIid === item.iid;
          return (
            <li key={index}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(item.iid)}
                className={`flex min-h-14 w-full flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                  selected ? "border-selected-line bg-primary/10" : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                }`}
              >
                <span className="flex items-baseline gap-2">
                  <span className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">칸 {index + 1}</span>
                  <span className="min-w-0 truncate text-sm font-bold">{text.name}</span>
                  <span className={`shrink-0 text-xs font-bold ${SKILL_SECRET_GRADE_TONE[item.grade]}`}>{text.gradeLabel} {text.valueText}</span>
                </span>
                <span className="text-xs text-zinc-600 dark:text-zinc-300">{text.skillName}</span>
                {status && !status.active && status.inactiveReason && (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-300">{status.inactiveReason}</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      )}
    </Card>
  );
}
