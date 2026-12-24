"use client";

import { useRef } from "react";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useModalA11y } from "@/lib/useModalA11y";

export type StormExpeditionAutoplayResultModel =
  | { kind: "complete"; reachedNodeName: string; rewards: readonly string[] }
  | { kind: "defeated"; reachedNodeName: string; lostLoot: readonly string[] };

type Props = {
  open: boolean;
  /** 진행한 원정마다 하나씩, 진행한 순서대로. */
  models: readonly StormExpeditionAutoplayResultModel[];
  /** 남은 원정을 마치기 전에 중단됐는지. */
  interrupted?: boolean;
  onClose: () => void;
};

export function StormExpeditionAutoplayResultDialog({ open, ...props }: Props) {
  return open && props.models.length > 0 ? <OpenStormExpeditionAutoplayResultDialog {...props} /> : null;
}

function OpenStormExpeditionAutoplayResultDialog({ models, interrupted = false, onClose }: Omit<Props, "open">) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEscapeKey(onClose);
  useModalA11y(panelRef);
  const defeated = models[models.length - 1].kind === "defeated";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="storm-expedition-autoplay-result-title"
        className={`${SURFACE_CARD} max-h-[min(92vh,820px)] w-full max-w-md overflow-y-auto p-4`}
      >
        <h2 id="storm-expedition-autoplay-result-title" className="text-lg font-bold">
          {defeated ? "일괄 진행 패배" : interrupted ? "일괄 진행 중단" : "일괄 진행 완료"}
        </h2>
        {models.map((model, index) => {
          const complete = model.kind === "complete";
          const lines = complete ? model.rewards : model.lostLoot;
          return (
            <section key={index} className="mt-3">
              <p className={`text-xs font-semibold ${complete ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                {models.length > 1 ? `${index + 1}회차 · ` : ""}{complete ? "완주" : "패배"}
              </p>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">도달 지점 · {model.reachedNodeName}</p>
              <div className={`${SURFACE_INSET} mt-2 space-y-1 p-3 text-sm`}>
                <p className="font-semibold">{complete ? "확정 보상" : "잃은 임시 전리품"}</p>
                {lines.length > 0
                  ? lines.map((line) => <p key={line}>{line}</p>)
                  : <p className="text-zinc-500 dark:text-zinc-400">표시할 전리품이 없습니다.</p>}
              </div>
            </section>
          );
        })}
        <button type="button" onClick={onClose} className="mt-4 min-h-11 w-full rounded-md bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-500">
          확인
        </button>
      </div>
    </div>
  );
}
