"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LoadErrorBanner } from "@/components/ui/LoadErrorBanner";
import { SURFACE_INSET } from "@/components/ui/surfaces";
import type {
  BulletinBuildSourceRow,
  BulletinBuildView,
} from "@/lib/bulletinBuildShare";
import { fetchBuildSources } from "./api";
import type { BuildShareDraft } from "./buildShareCompose";

/** 고르는 목록 한 줄의 요약. 붙일 내용이 없는 줄은 이유를 적는다. */
export function buildSourceSummary(row: BulletinBuildSourceRow): string {
  if (row.empty) return "붙일 스킬이나 장비가 없음";
  const pattern =
    row.patternCount > 0 ? `전투 패턴 ${row.patternCount}줄` : "기본 패턴";
  return `스킬 ${row.skillCount}개 · ${pattern} · 장비 ${row.equipmentCount}부위`;
}

/** 지금 첨부 상태를 한 줄로. */
export function buildShareStatus(
  draft: BuildShareDraft,
  attached: BulletinBuildView | null,
): string {
  if (draft.kind === "pick") return `첨부: ${draft.label}`;
  if (draft.kind === "keep" && attached) {
    return `첨부된 세팅 유지 (${attached.jobName} · Lv.${attached.level})`;
  }
  return attached ? "수정하면 붙어 있던 세팅을 뗍니다." : "";
}

// 글쓰기 화면의 세팅 첨부 줄. 단추를 누르면 그 자리에 고르는 목록이 펼쳐진다.
//   세팅 내용은 글을 올리는 순간 서버가 복사하므로 여기서는 무엇을 붙일지만 고른다.
export function BuildShareAttach({
  draft,
  onChange,
  attached,
  disabled,
}: {
  draft: BuildShareDraft;
  onChange: (draft: BuildShareDraft) => void;
  /** 수정 중인 글에 이미 붙어 있는 세팅. 새 글이면 null. */
  attached: BulletinBuildView | null;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<BulletinBuildSourceRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    setRows(null);
    try {
      setRows(await fetchBuildSources());
    } catch {
      setFailed(true);
    }
  }, []);

  const openList = () => {
    setOpen(true);
    void load();
  };

  const status = buildShareStatus(draft, attached);
  const hasAttachment = draft.kind !== "none";

  return (
    <div className={`${SURFACE_INSET} space-y-2 p-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words text-sm text-zinc-700 dark:text-zinc-200">
          {status || "내 스킬·전투 패턴·장비를 글에 붙일 수 있습니다."}
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {attached && draft.kind !== "keep" ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={disabled}
              onClick={() => {
                onChange({ kind: "keep" });
                setOpen(false);
              }}
            >
              그대로 두기
            </Button>
          ) : null}
          {hasAttachment ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={disabled}
              onClick={() => {
                onChange({ kind: "none" });
                setOpen(false);
              }}
            >
              떼기
            </Button>
          ) : null}
          <Button
            size="xs"
            disabled={disabled}
            aria-expanded={open}
            onClick={() => (open ? setOpen(false) : openList())}
          >
            {open ? "닫기" : hasAttachment ? "다시 고르기" : "내 세팅 첨부"}
          </Button>
        </div>
      </div>

      {draft.kind === "pick" ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          글을 올리는 순간의 내용이 글에 남습니다. 나중에 세팅을 바꿔도 글은 그대로입니다.
        </p>
      ) : null}

      {open ? (
        <div className="border-t border-zinc-200 pt-2 dark:border-zinc-700">
          {failed ? (
            <LoadErrorBanner
              onRetry={() => void load()}
              message="세팅 목록을 불러오지 못했습니다."
            />
          ) : rows == null ? (
            <p className="py-2 text-sm text-zinc-500 dark:text-zinc-400">
              불러오는 중...
            </p>
          ) : (
            <>
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
                {rows.map((row) => (
                  <li key={row.source.source === "preset" ? row.source.slot : "current"}>
                    <button
                      type="button"
                      disabled={disabled || row.empty}
                      onClick={() => {
                        onChange({
                          kind: "pick",
                          source: row.source,
                          label: row.label,
                        });
                        setOpen(false);
                      }}
                      className="flex min-h-11 w-full min-w-0 flex-col justify-center gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-zinc-100 disabled:cursor-not-allowed disabled:hover:bg-transparent dark:hover:bg-zinc-800"
                    >
                      <span
                        className={`min-w-0 break-words text-sm font-medium ${
                          row.empty
                            ? "text-zinc-400 dark:text-zinc-500"
                            : "text-zinc-800 dark:text-zinc-100"
                        }`}
                      >
                        {row.label}
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        {buildSourceSummary(row)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {rows.length <= 1 ? (
                <p className="pt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  전투 프리셋을 저장해 두면 여기서 고를 수 있습니다.
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
