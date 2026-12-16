"use client";

import { useState } from "react";
import type { CombatPresetLinks } from "@/adventure/data/v2/combatLoadoutPresets";
import type { CombatPresetLinkChoice } from "@/adventure/data/v2/combatPresetLinks";
import { Button } from "@/components/ui/Button";
import { SURFACE_INSET } from "@/components/ui/surfaces";

/** 연결할 수 있는 스킬·패턴 프리셋. count는 스킬 수와 패턴 블록 수. */
export type CombatPresetLibrary = {
  skills: { name: string; count: number }[];
  patterns: { name: string; count: number }[];
};

/** "스킬 '사냥' · 패턴 '보스'". 연결이 없으면 "". */
export function combatPresetLinkText(links: CombatPresetLinks | undefined): string {
  return [
    links?.skills ? `스킬 '${links.skills}'` : "",
    links?.pattern ? `패턴 '${links.pattern}'` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function LinkSelect({
  label,
  directLabel,
  unit,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  directLabel: string;
  unit: string;
  value: string | null;
  options: { name: string; count: number }[];
  disabled: boolean;
  onChange: (name: string | null) => void;
}) {
  return (
    <label className="min-w-0 space-y-1">
      <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-300">{label}</span>
      <select
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value || null)}
        className="h-10 w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-2 text-sm text-zinc-800 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
      >
        <option value="">{directLabel}</option>
        {options.map((option) => (
          <option key={option.name} value={option.name}>
            {option.name} ({unit} {option.count})
          </option>
        ))}
      </select>
    </label>
  );
}

/** 전투 프리셋 한 줄 안에서 여는 연결 설정. 고른 뒤 저장을 눌러야 바뀐다. */
export function CombatPresetLinkEditor({
  links,
  library,
  disabled,
  onSave,
  onCancel,
}: {
  links: CombatPresetLinks | undefined;
  library: CombatPresetLibrary;
  disabled: boolean;
  onSave: (choice: CombatPresetLinkChoice) => void;
  onCancel: () => void;
}) {
  const [skills, setSkills] = useState(links?.skills ?? null);
  const [pattern, setPattern] = useState(links?.pattern ?? null);
  const empty = library.skills.length === 0 && library.patterns.length === 0;
  const unchanged =
    skills === (links?.skills ?? null) && pattern === (links?.pattern ?? null);

  return (
    <div className={`${SURFACE_INSET} space-y-3 p-3`}>
      {empty ? (
        <p className="text-xs text-zinc-600 dark:text-zinc-300">
          연결할 프리셋이 없습니다. 스킬 화면에서 스킬 프리셋이나 패턴 프리셋을 먼저 저장하세요.
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <LinkSelect
              label="스킬 프리셋"
              directLabel="연결 안 함 (직접 저장)"
              unit="스킬"
              value={skills}
              options={library.skills}
              disabled={disabled}
              onChange={setSkills}
            />
            <LinkSelect
              label="패턴 프리셋"
              directLabel="연결 안 함 (직접 저장)"
              unit="블록"
              value={pattern}
              options={library.patterns}
              disabled={disabled}
              onChange={setPattern}
            />
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            이 칸의 스킬·패턴이 고른 프리셋의 내용으로 바뀌고, 그 프리셋을 덮어쓸 때마다 함께
            바뀝니다. 장비와 룬은 그대로입니다.
          </p>
        </>
      )}
      <div className="flex gap-2">
        {empty ? null : (
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled || unchanged}
            onClick={() => onSave({ skills, pattern })}
          >
            연결 저장
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {empty ? "닫기" : "취소"}
        </Button>
      </div>
    </div>
  );
}
