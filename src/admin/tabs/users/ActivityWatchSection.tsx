"use client";

import { useCallback, useEffect, useState } from "react";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { Button, Field, Select } from "../../ui/Field";
import { confirmGameAction } from "@/components/ui/gameDialog";

type WatchDays = "7" | "14" | "30" | "90";

export type ActivityWatchStatus = {
  watch: { setAt: number; until: number } | null;
  checkpointRange: [number, number];
};

const DAY_OPTIONS: Array<{ value: WatchDays; label: string }> = [
  { value: "7", label: "7일" },
  { value: "14", label: "14일" },
  { value: "30", label: "30일" },
  { value: "90", label: "90일" },
];

const ERROR_LABEL: Record<string, string> = {
  user_not_found: "대상 유저를 찾을 수 없습니다.",
  forbidden: "최고 관리자만 사용할 수 있습니다.",
  bad_request: "기간을 다시 골라 주세요.",
};

function responseError(status: number, body: unknown): string {
  const error =
    body && typeof body === "object"
      ? (body as { error?: unknown }).error
      : null;
  return typeof error === "string" && ERROR_LABEL[error]
    ? ERROR_LABEL[error]
    : `요청 실패 (HTTP ${status})`;
}

async function fetchStatus(userId: string): Promise<ActivityWatchStatus> {
  const response = await fetch(
    `/api/admin/users/activity-watch?userId=${encodeURIComponent(userId)}`,
    { cache: "no-store" },
  );
  const body = (await response.json().catch(() => null)) as
    | ({ ok?: boolean } & ActivityWatchStatus)
    | null;
  if (!response.ok || !body?.ok) {
    throw new Error(responseError(response.status, body));
  }
  return { watch: body.watch, checkpointRange: body.checkpointRange };
}

export function ActivityWatchSectionView({
  days,
  status,
  readOnly,
  busy,
  error,
  onDaysChange,
  onSet,
  onClear,
}: {
  days: WatchDays;
  status: ActivityWatchStatus | null;
  readOnly: boolean;
  busy: boolean;
  error: string | null;
  onDaysChange: (days: WatchDays) => void;
  onSet: () => void;
  onClear: () => void;
}) {
  const range = status?.checkpointRange ?? null;
  return (
    <section className={`${SURFACE_CARD} p-3`}>
      <h2 className="text-sm font-semibold">사람 확인 집중 적용</h2>
      <p className="mt-1 max-w-2xl text-xs leading-5 text-zinc-600 dark:text-zinc-400">
        이 계정의 낚시·벌목·채광·위험 해역 사람 확인을 정한 기간 동안
        {range ? ` ${range[0]}~${range[1]}회마다` : " 짧은 주기로"} 표시합니다.
        평소 주기는 400~700회입니다. 적용 중에는 확인마다 그림 맞추기까지
        풀어야 합니다. 의심 점수·대기 시간·보상은 바뀌지 않고, 유저에게 따로
        안내가 가지 않습니다.
      </p>

      {!status ? (
        <p className="mt-3 text-xs text-zinc-500">상태를 불러오는 중…</p>
      ) : status.watch ? (
        <div
          className={`${SURFACE_INSET} mt-3 flex flex-wrap items-center justify-between gap-2 p-3 text-xs`}
        >
          <span>
            <strong>적용 중</strong>
            <span className="ml-2 text-zinc-500 dark:text-zinc-400">
              {new Date(status.watch.until).toLocaleString("ko-KR")}까지
            </span>
          </span>
          <Button variant="danger" disabled={readOnly || busy} onClick={onClear}>
            해제
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-zinc-500">적용 중이 아닙니다.</p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="기간">
          <Select
            value={days}
            options={DAY_OPTIONS}
            onChange={onDaysChange}
            disabled={readOnly || busy}
          />
        </Field>
      </div>

      {error ? (
        <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}

      <Button
        variant="primary"
        className="mt-3"
        disabled={readOnly || busy || !status}
        onClick={onSet}
      >
        {busy ? "처리 중…" : status?.watch ? "기간 다시 정하기" : "적용"}
      </Button>
    </section>
  );
}

export function ActivityWatchSection({
  userId,
  readOnly,
}: {
  userId: string;
  readOnly: boolean;
}) {
  const [days, setDays] = useState<WatchDays>("30");
  const [status, setStatus] = useState<ActivityWatchStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus(await fetchStatus(userId));
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    void fetchStatus(userId)
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "상태 조회 실패");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function send(method: "POST" | "DELETE", body: unknown, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/users/activity-watch", {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseError(response.status, json));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  async function setWatch() {
    if (busy || readOnly) return;
    if (
      !(await confirmGameAction(
        `이 계정에 ${days}일 동안 사람 확인을 집중 적용할까요?\n\n지금부터 생활 활동 중 사람 확인이 자주 표시되고, 확인마다 그림 맞추기까지 풀어야 합니다.`,
      ))
    ) {
      return;
    }
    await send("POST", { userId, days: Number(days) }, "적용 실패");
  }

  async function clearWatch() {
    if (busy || readOnly) return;
    if (!(await confirmGameAction("사람 확인 집중 적용을 해제할까요?"))) return;
    await send("DELETE", { userId }, "해제 실패");
  }

  return (
    <ActivityWatchSectionView
      days={days}
      status={status}
      readOnly={readOnly}
      busy={busy}
      error={error}
      onDaysChange={setDays}
      onSet={() => void setWatch()}
      onClear={() => void clearWatch()}
    />
  );
}
