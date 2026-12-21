"use client";

import { useState } from "react";
import { notifyLoadoutChanged } from "@/adventure/v2/useActivePresetRefresh";
import { Button } from "@/components/ui/Button";
import { StatusBanner } from "@/components/ui/StatusBanner";
import type { BulletinBuildSaveResult } from "@/lib/bulletinBuildSave";
import { buildSaveErrorMessage, buildSaveMessage } from "./buildSaveMessages";

export type BuildShareSaveFn = () => Promise<BulletinBuildSaveResult>;

// 세팅 카드의 저장 줄 — 글에 붙은 스킬 목록과 전투 패턴을 내 프리셋에 더한다.
// 지금 장착한 세팅은 바뀌지 않으므로 확인 창 없이 바로 저장하고 결과를 그 자리에 알린다.
export function BuildShareSave({ onSave }: { onSave: BuildShareSaveFn }) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const save = async () => {
    if (busy || saved) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await onSave();
      setSaved(true);
      setNotice({
        tone:
          result.skillPresetsFull || result.patternPresetsFull
            ? "warning"
            : "success",
        text: buildSaveMessage(result),
      });
      // 저장한 프리셋이 지금 세팅과 같으면 상단 바의 프리셋 이름이 바뀔 수 있다.
      notifyLoadoutChanged();
    } catch (error) {
      setNotice({
        tone: "error",
        text: buildSaveErrorMessage(error instanceof Error ? error.message : ""),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          스킬과 전투 패턴만 저장합니다.
        </p>
        <Button onClick={save} disabled={busy || saved}>
          {saved ? "저장됨" : busy ? "저장하는 중" : "내 프리셋으로 저장"}
        </Button>
      </div>
      {notice ? (
        <StatusBanner
          tone={notice.tone}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </StatusBanner>
      ) : null}
    </div>
  );
}
