"use client";

import { X } from "@phosphor-icons/react";
import { useRef } from "react";
import { createPortal } from "react-dom";
import { ChoiceButton } from "@/components/ui/ChoiceButton";
import { UNEXPLORED_POOL_BY_ID, type UnexploredPoolId } from "@/adventure/data/v2/unexploredMonsterPools";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useModalA11y } from "@/lib/useModalA11y";
import { SKILL_DETAIL_BODY_CLASS, SKILL_DETAIL_OVERLAY_CLASS, SKILL_DETAIL_PANEL_CLASS } from "../SkillDetailDialog";
import { craftChoices } from "../skillSecrets/skillSecretViewModel";

const TITLE_ID = "secret-target-dialog-title";
const CHOICE = "flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-sm";

/** 표적 고르기: 그 무리의 대상 스킬 가운데 하나. 장착한 스킬이 위에 온다. */
export function SecretTargetDialog({
  poolId,
  equippedSkillIds,
  currentTargetId,
  busy,
  onPick,
  onClose,
}: {
  poolId: UnexploredPoolId;
  equippedSkillIds: readonly string[];
  currentTargetId: string | undefined;
  busy: boolean;
  onPick: (targetId: string | null) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEscapeKey(onClose);
  useModalA11y(panelRef);
  const choices = craftChoices(poolId, equippedSkillIds);
  return createPortal(
    <div
      className={SKILL_DETAIL_OVERLAY_CLASS}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={TITLE_ID} className={SKILL_DETAIL_PANEL_CLASS}>
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200 p-3 dark:border-zinc-700">
          <h2 id={TITLE_ID} className="font-bold">{UNEXPLORED_POOL_BY_ID[poolId].name} 표적 고르기</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="표적 창 닫기"
            className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X size={19} aria-hidden />
          </button>
        </div>
        <div className={`${SKILL_DETAIL_BODY_CLASS} space-y-2`}>
          <p className="text-sm text-zinc-600 dark:text-zinc-300">고른 스킬의 비결(전환형과 강화형)이 더 자주 나옵니다. 언제든 바꿀 수 있습니다.</p>
          <ul className="space-y-1.5">
            {choices.map((choice) => (
              <li key={choice.targetId}>
                <ChoiceButton
                  tone="primary"
                  selected={choice.targetId === currentTargetId}
                  disabled={busy}
                  className={CHOICE}
                  onClick={() => onPick(choice.targetId)}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{choice.name}</span>
                    <span className="block truncate text-xs text-zinc-600 dark:text-zinc-300">{choice.convert.name} · {choice.boost.name}</span>
                  </span>
                  {choice.equipped && <span className="shrink-0 text-xs font-semibold text-selected">장착 중</span>}
                </ChoiceButton>
              </li>
            ))}
            <li>
              <ChoiceButton selected={currentTargetId === undefined} disabled={busy} className={CHOICE} onClick={() => onPick(null)}>
                표적 없음
              </ChoiceButton>
            </li>
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
