"use client";

import { Lock } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TwoPane } from "@/components/ui/TwoPane";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { activeSkillSecretTargetSkill, skillSecretKind } from "@/adventure/data/v2/skillSecrets";
import type { SkillSecretItem } from "@/adventure/data/v2/skillSecretSave";
import { skillSecretRequirementText } from "@/adventure/data/v2/skillSecretLoadout";
import { SkillSecretFilterBar } from "./SkillSecretFilterBar";
import {
  SKILL_SECRET_GRADE_TONE,
  ownedSecretRows,
  skillSecretText,
  slotIndexOf,
  type SecretOwnedFilter,
  type SkillSecretsView,
} from "./skillSecretViewModel";

export type SkillSecretOwnedActions = {
  equip: (item: SkillSecretItem, slot: number) => void;
  unequip: (slot: number) => void;
  lock: (item: SkillSecretItem, locked: boolean) => void;
  dismantle: (item: SkillSecretItem) => void;
};

/** 가진 비결: 왼쪽(휴대폰은 위) 거르기와 목록, 오른쪽(아래) 고른 비결 상세. */
export function SkillSecretOwnedPanel({
  view,
  filter,
  onFilter,
  selectedIid,
  onSelect,
  busy,
  actions,
  notice,
}: {
  view: SkillSecretsView;
  filter: SecretOwnedFilter;
  onFilter: (next: SecretOwnedFilter) => void;
  selectedIid: string | null;
  onSelect: (iid: string) => void;
  busy: boolean;
  actions: SkillSecretOwnedActions;
  notice: React.ReactNode;
}) {
  const groups = ownedSecretRows(view.save, view.equippedSkillIds, filter);
  // 장착한 스킬 보기에서 찾는 말 없이 비었으면 전체로 넘어가는 길을 준다.
  const noneForEquipped = groups.length === 0 && filter.view === "equipped" && filter.query.trim() === "";
  const selected = view.save.items.find((item) => item.iid === selectedIid) ?? null;
  return (
    <TwoPane
      sticky={false}
      stickyMain
      aside={
        <Card as="section" aria-label="가진 비결" padding="md" className="space-y-2.5">
          <SkillSecretFilterBar filter={filter} onFilter={onFilter} />
          {noneForEquipped && (
            <div className="space-y-2 py-3">
              <p className="text-sm text-zinc-600 dark:text-zinc-300">장착한 스킬에 걸리는 비결이 없습니다.</p>
              <Button size="sm" onClick={() => onFilter({ ...filter, view: "all" })}>전체 보기</Button>
            </div>
          )}
          {groups.length === 0 && !noneForEquipped && <p className="py-3 text-sm text-zinc-600 dark:text-zinc-300">조건에 맞는 비결이 없습니다.</p>}
          {groups.map((group) => (
            <div key={group.key} className="space-y-1">
              <h3 className="flex items-baseline justify-between gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                <span className="truncate">{group.label}</span>
                <span className="shrink-0 tabular-nums">{group.items.length}개</span>
              </h3>
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
                {group.items.map((item) => {
                  const text = skillSecretText(item);
                  const slot = slotIndexOf(view.save, item.iid);
                  const open = selectedIid === item.iid;
                  return (
                    <li key={item.iid}>
                      <button
                        type="button"
                        aria-pressed={selectedIid === item.iid}
                        onClick={() => onSelect(item.iid)}
                        className={`flex min-h-12 w-full items-center gap-2 px-1.5 py-2 text-left ${selectedIid === item.iid ? "bg-primary/10" : "hover:bg-zinc-50 dark:hover:bg-zinc-800"}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-1.5">
                            <span className="truncate text-sm font-semibold">{text.name}</span>
                            <span className={`shrink-0 text-xs font-bold ${SKILL_SECRET_GRADE_TONE[item.grade]}`}>{text.gradeLabel}</span>
                          </span>
                          <span className="block truncate text-xs text-zinc-600 dark:text-zinc-300">{text.skillName} · 수치 {text.valueText}</span>
                        </span>
                        {!item.seen && <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">새로 얻음</span>}
                        {slot >= 0 && <span className="shrink-0 text-xs font-semibold text-selected">칸 {slot + 1}</span>}
                        {item.locked && <Lock aria-label="잠김" weight="bold" className="size-4 shrink-0 text-zinc-500 dark:text-zinc-400" />}
                      </button>
                      {/* 휴대폰: 누른 줄 바로 아래에 상세를 펼친다. PC는 오른쪽 칸에 보인다. */}
                      {open && selected && (
                        <div className="pb-2 lg:hidden">
                          <SkillSecretDetail item={selected} view={view} busy={busy} actions={actions} notice={notice} inline />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </Card>
      }
    >
      <div className={selected ? "hidden lg:block" : undefined}>
        {selected
          ? <SkillSecretDetail item={selected} view={view} busy={busy} actions={actions} notice={notice} />
          : <Card padding="md"><p className="text-sm text-zinc-600 dark:text-zinc-300">목록에서 비결을 고르면 효과와 끼기·분해를 여기서 합니다.</p>{notice}</Card>}
      </div>
    </TwoPane>
  );
}

function DetailFrame({ inline, label, children }: { inline: boolean; label: string; children: React.ReactNode }) {
  return inline
    ? <section aria-label={label} className={`${SURFACE_INSET} space-y-3 p-3`}>{children}</section>
    : <Card as="section" aria-label={label} padding="md" className="space-y-3">{children}</Card>;
}

function SkillSecretDetail({
  item,
  view,
  busy,
  actions,
  notice,
  inline = false,
}: {
  item: SkillSecretItem;
  view: SkillSecretsView;
  busy: boolean;
  actions: SkillSecretOwnedActions;
  notice: React.ReactNode;
  /** 목록 카드 안에 펼칠 때: 카드 안 카드를 피하려고 인셋 한 단계로 그린다. */
  inline?: boolean;
}) {
  const text = skillSecretText(item);
  const kind = skillSecretKind(item.kindId)!;
  const slot = slotIndexOf(view.save, item.iid);
  const skillEquipped = activeSkillSecretTargetSkill(kind, view.equippedSkillIds) !== undefined;
  // 같은 대상의 비결이 다른 칸에 있으면 그 칸에만 바꿔 낄 수 있다.
  const sameSkillSlot = view.save.slots.findIndex((iid, index) => {
    if (!iid || index === slot) return false;
    const other = view.save.items.find((entry) => entry.iid === iid);
    return other ? skillSecretKind(other.kindId)?.targetId === kind.targetId : false;
  });
  return (
    <DetailFrame inline={inline} label={`${text.name} 상세`}>
      <div className="space-y-1">
        <h2 className="flex flex-wrap items-baseline gap-x-2 text-lg font-bold">
          {text.name}
          <span className={`text-sm font-bold ${SKILL_SECRET_GRADE_TONE[item.grade]}`}>{text.gradeLabel} · 수치 {text.valueText}</span>
        </h2>
        <p className="text-sm">{text.effect}</p>
      </div>
      <dl className={`${inline ? "" : `${SURFACE_INSET} p-3 `}grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm`}>
        <dt className="text-zinc-600 dark:text-zinc-300">대상 스킬</dt>
        <dd>{text.skillName}{skillEquipped ? " · 장착 중" : ""}</dd>
        <dt className="text-zinc-600 dark:text-zinc-300">등급 범위</dt>
        <dd className="tabular-nums">{text.rangeText}</dd>
        <dt className="text-zinc-600 dark:text-zinc-300">무리</dt>
        <dd>{text.poolName}</dd>
        <dt className="text-zinc-600 dark:text-zinc-300">거래</dt>
        <dd>{item.bound ? "계정에 묶임 · 거래할 수 없음" : "묶이지 않음 · 거래소에 올릴 수 있음"}</dd>
      </dl>
      {!skillEquipped && <p className="text-sm font-medium text-amber-700 dark:text-amber-300">{skillSecretRequirementText(kind.id)}</p>}
      <div className="space-y-1.5">
        <p className="text-sm font-semibold">{slot >= 0 ? `칸 ${slot + 1}에 끼어 있음` : "낄 칸"}</p>
        {slot >= 0
          ? <Button size="sm" disabled={busy} onClick={() => actions.unequip(slot)}>칸에서 빼기</Button>
          : (
            <div className="grid grid-cols-3 gap-2">
              {view.save.slots.map((iid, index) => {
                const blocked = sameSkillSlot >= 0 && sameSkillSlot !== index;
                return (
                  <Button
                    key={index}
                    size="sm"
                    disabled={busy || blocked}
                    onClick={() => actions.equip(item, index)}
                    aria-label={`칸 ${index + 1}${iid ? "의 비결과 바꾸기" : "에 끼기"}`}
                  >
                    칸 {index + 1}{iid ? "" : " · 빈 칸"}
                  </Button>
                );
              })}
            </div>
          )}
        {slot < 0 && sameSkillSlot < 0 && view.save.slots.some(Boolean) && (
          <p className="text-xs text-zinc-600 dark:text-zinc-300">비결이 끼어 있는 칸을 고르면 그 비결을 빼고 바꿔 낍니다.</p>
        )}
        {slot < 0 && sameSkillSlot >= 0 && (
          <p className="text-xs text-zinc-600 dark:text-zinc-300">같은 스킬의 비결이 칸 {sameSkillSlot + 1}에 있어 그 칸에서만 바꿔 낄 수 있습니다.</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => actions.lock(item, !item.locked)}>{item.locked ? "잠금 풀기" : "잠그기"}</Button>
        <Button size="sm" variant="danger" disabled={busy || item.locked || slot >= 0} onClick={() => actions.dismantle(item)}>분해 · 조각 {text.dismantleFragments}</Button>
      </div>
      {(item.locked || slot >= 0) && <p className="text-xs text-zinc-600 dark:text-zinc-300">잠갔거나 끼어 있는 비결은 분해·합성에 쓰지 않습니다.</p>}
      {notice}
    </DetailFrame>
  );
}
