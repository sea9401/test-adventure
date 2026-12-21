"use client";

import { useState } from "react";
import {
  V2_EQUIPMENT,
  V2_SLOT_LABEL,
} from "@/adventure/data/v2/v2Equipment";
import {
  LiberationBadge,
  V2ItemCard,
  anchorOf,
  powerNameClass,
  type ItemCardAnchor,
} from "@/adventure/v2/V2ItemCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import type { BulletinBuildView } from "@/lib/bulletinBuildShare";
import { BuildShareSave, type BuildShareSaveFn } from "./BuildShareSave";
import {
  chatEquipmentLinkSummary,
  type ChatEquipmentLink,
} from "@/lib/chat-item-link";

const GROUP_TITLE =
  "text-xs font-semibold text-zinc-500 dark:text-zinc-400";
const GROUP = "border-t border-zinc-200 pt-3 dark:border-zinc-700";
const EMPTY = "text-sm text-zinc-500 dark:text-zinc-400";

// 글에 붙은 세팅 — 글을 올린 시점의 스킬·전투 패턴·장비 복사본.
// onSave를 받으면 스킬 목록과 전투 패턴을 내 프리셋으로 저장하는 줄을 머리줄 아래에 둔다.
// 글 카드 안에 놓이므로 인셋 한 단계만 쓰고, 구역은 구분선으로 나눈다.
export function BuildShareCard({
  build,
  onSave,
}: {
  build: BulletinBuildView;
  onSave?: BuildShareSaveFn;
}) {
  const [card, setCard] = useState<{
    link: ChatEquipmentLink;
    anchor: ItemCardAnchor;
  } | null>(null);

  return (
    <section className={`${SURFACE_INSET} mt-4 space-y-3 p-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <SectionHeading as="h3" title={`${build.jobName} · Lv.${build.level}`} />
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          글을 올린 시점의 세팅
        </p>
      </div>

      {onSave && (build.skills.length > 0 || build.patternActions.length > 0) ? (
        <BuildShareSave onSave={onSave} />
      ) : null}

      <div className={GROUP}>
        <h4 className={GROUP_TITLE}>스킬</h4>
        {build.skills.length === 0 ? (
          <p className={`mt-1.5 ${EMPTY}`}>장착한 스킬 없음</p>
        ) : (
          <ol className="mt-1.5 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            {build.skills.map((skill, index) => (
              <li key={skill.id} className="flex min-w-0 items-baseline gap-2">
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {index + 1}
                </span>
                <span className="min-w-0 break-words font-medium text-zinc-800 dark:text-zinc-100">
                  {skill.name}
                </span>
                {skill.passive ? (
                  <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
                    항상
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className={GROUP}>
        <h4 className={GROUP_TITLE}>전투 패턴</h4>
        {build.patternActions.length === 0 ? (
          <p className={`mt-1.5 ${EMPTY}`}>기본 패턴 사용</p>
        ) : (
          <ol className="mt-1.5 space-y-2 text-sm">
            {build.patternActions.map((action, index) => (
              <li key={action.key} className="flex min-w-0 items-baseline gap-2">
                <span className="w-12 shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {index + 1}순위
                </span>
                <span className="min-w-0">
                  <span className="block break-words font-medium text-zinc-800 dark:text-zinc-100">
                    {action.name}
                  </span>
                  <span className="block break-words text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                    조건: {action.condition}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className={GROUP}>
        <h4 className={GROUP_TITLE}>장비</h4>
        <ul className="mt-1.5 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {build.equipment.map(({ slot, link }) => {
            const item = link ? V2_EQUIPMENT[link.itemId] : null;
            return (
              <li key={slot} className="flex min-w-0 items-center gap-2">
                <span className="w-10 shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
                  {V2_SLOT_LABEL[slot]}
                </span>
                {link && item ? (
                  <button
                    type="button"
                    onClick={(event) =>
                      setCard({ link, anchor: anchorOf(event.currentTarget) })
                    }
                    aria-label={`${chatEquipmentLinkSummary(link)} 옵션 보기`}
                    className={`flex min-h-10 min-w-0 flex-1 items-center gap-1 rounded-md px-1 text-left font-medium underline-offset-2 hover:underline ${powerNameClass(
                      item,
                      link.roll,
                      link.enhance,
                      link.craftQuality,
                    )}`}
                  >
                    <span className="min-w-0 truncate">{item.name}</span>
                    {link.enhance && link.enhance.level > 0 ? (
                      <span className="shrink-0 tabular-nums text-amber-600 dark:text-amber-400">
                        +{link.enhance.level}
                      </span>
                    ) : null}
                    <LiberationBadge liberation={link.liberation} />
                  </button>
                ) : (
                  <span className={`flex min-h-10 items-center px-1 ${EMPTY}`}>
                    비어 있음
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {card ? (
        <V2ItemCard
          item={V2_EQUIPMENT[card.link.itemId]}
          anchor={card.anchor}
          onClose={() => setCard(null)}
          roll={card.link.roll}
          enhance={card.link.enhance}
          craftQuality={card.link.craftQuality}
          craftedBy={card.link.craftedBy}
          liberation={card.link.liberation}
        />
      ) : null}
    </section>
  );
}

export default BuildShareCard;
