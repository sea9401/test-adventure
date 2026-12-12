"use client";

import { useCallback, useEffect, useState } from "react";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { HP_GROWTH_STAGE_IDS, type HpGrowthStageRow } from "../data/v2/hpGrowthStages";
import { useSystemToast } from "./RewardToastProvider";

// 캐릭터 화면의 HP 성장 단계. 열 때마다 서버가 다시 계산하고, 새로 열린 단계는 한 번만 알린다.
type HpGrowthView = { count: number; rows: HpGrowthStageRow[] };

export function hpGrowthProgressText(row: HpGrowthStageRow): string {
  if (row.id === "personal_boss" || row.id === "final_boss") return row.current >= row.goal ? "처치" : "미처치";
  return `${row.current.toLocaleString()}/${row.goal.toLocaleString()}${row.id === "tower" ? "층" : "회"}`;
}

export function HpGrowthStagesCard() {
  const { notifySystem } = useSystemToast();
  const [view, setView] = useState<HpGrowthView | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch("/api/v2/me/hp-growth");
      const body = response.ok ? await response.json() : null;
      if (!body?.ok || !Array.isArray(body.rows)) {
        setFailed(true);
        return;
      }
      setView({ count: Number(body.count) || 0, rows: body.rows });
      if (Array.isArray(body.newlyUnlocked) && body.newlyUnlocked.length > 0) {
        notifySystem("HP 성장 단계가 열렸습니다. 다음 레벨업부터 HP가 더 오릅니다.", "success");
      }
    } catch {
      setFailed(true);
    }
  }, [notifySystem]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 화면을 열 때 한 번 불러온다.
    void load();
  }, [load]);

  if (failed) return <div className="mt-3"><LoadErrorBanner onRetry={load} message="HP 성장 단계를 불러오지 못했습니다." /></div>;
  if (!view) return null;
  return <HpGrowthStagesPanel {...view} />;
}

export function HpGrowthStagesPanel({ count, rows }: HpGrowthView) {
  return (
    <div className={`${SURFACE_INSET} mt-3 space-y-2 p-3 text-xs`}>
      <div className="font-semibold">HP 성장 단계 {count}/{HP_GROWTH_STAGE_IDS.length}</div>
      <p className="text-zinc-600 dark:text-zinc-300">목표를 이룰 때마다 다음 레벨업부터 HP가 더 오릅니다. 숙련도가 높을수록 한 단계의 폭이 큽니다. 이미 오른 레벨에는 적용되지 않습니다.</p>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-2 py-1.5">
            <span aria-hidden className={`w-4 shrink-0 text-center ${row.done ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400 dark:text-zinc-500"}`}>{row.done ? "✓" : "·"}</span>
            <span className={`min-w-0 flex-1 truncate ${row.done ? "font-semibold" : ""}`}>{row.label}</span>
            <span className="shrink-0 tabular-nums text-zinc-600 dark:text-zinc-300">{hpGrowthProgressText(row)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
