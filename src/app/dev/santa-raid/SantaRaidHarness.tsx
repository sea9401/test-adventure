"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  SANTA_RAID_DAILY_ATTACKS,
  SANTA_RAID_ENDS_AT,
  SANTA_RAID_STARTS_AT,
  santaRaidMaxHp,
  santaRaidSacksEarned,
  type SantaRaidAttackResult,
  type SantaRaidState,
} from "@/adventure/data/v2/santaRaid";
import { applyGuildRaidDamage } from "@/adventure/data/v2/guildRaid";
import { SantaRaidContent } from "@/adventure/v2/V2SantaRaidView";
import { PageShell } from "@/components/ui/PageShell";

const EOK = 100_000_000;

function stateOf(scenario: string): SantaRaidState {
  const base = { ok: true as const, startsAt: SANTA_RAID_STARTS_AT, endsAt: SANTA_RAID_ENDS_AT };
  if (scenario === "pending") {
    return {
      ...base,
      phase: "pending",
      raid: { stage: 1, hp: santaRaidMaxHp(1), maxHp: santaRaidMaxHp(1), myDamage: 0, attacksRemaining: 3, participantCount: 0, sacksEarned: 0 },
    };
  }
  if (scenario === "ended") {
    return {
      ...base,
      phase: "ended",
      raid: { stage: 13, hp: 212 * EOK, maxHp: santaRaidMaxHp(13), myDamage: 61.4 * EOK, attacksRemaining: 3, participantCount: 214, sacksEarned: 12 },
    };
  }
  if (scenario === "first") {
    return {
      ...base,
      phase: "active",
      raid: { stage: 4, hp: 163.2 * EOK, maxHp: santaRaidMaxHp(4), myDamage: 0, attacksRemaining: 3, participantCount: 96, sacksEarned: 0 },
    };
  }
  return {
    ...base,
    phase: "active",
    raid: { stage: 7, hp: 48.6 * EOK, maxHp: santaRaidMaxHp(7), myDamage: 9_876_543_210, attacksRemaining: 2, participantCount: 171, sacksEarned: 6 },
  };
}

function Harness() {
  const scenario = useSearchParams().get("s") ?? "mid";
  const [state, setState] = useState(() => stateOf(scenario));
  const [lastAttack, setLastAttack] = useState<SantaRaidAttackResult | null>(null);

  const attack = () => {
    const damage = scenario === "first" ? 4_321_987 : 52.3 * EOK;
    const applied = applyGuildRaidDamage(state.raid, damage, santaRaidMaxHp);
    const firstAttack = state.raid.myDamage === 0;
    const sacksGranted = (firstAttack ? state.raid.stage - 1 : 0) + applied.stagesCleared;
    setState({
      ...state,
      raid: {
        ...state.raid,
        ...applied,
        myDamage: state.raid.myDamage + damage,
        attacksRemaining: Math.max(0, state.raid.attacksRemaining - 1),
        participantCount: state.raid.participantCount + (firstAttack ? 1 : 0),
        sacksEarned: santaRaidSacksEarned(applied.stage, true),
      },
    });
    setLastAttack({
      ok: true,
      damageDealt: damage,
      stagesCleared: applied.stagesCleared,
      sacksGranted,
      stage: applied.stage,
      hp: applied.hp,
      maxHp: applied.maxHp,
      replay: {} as SantaRaidAttackResult["replay"],
    });
  };

  return (
    <PageShell>
      <p className="text-xs text-zinc-500">
        ?s=mid|first|pending|ended · 하루 {SANTA_RAID_DAILY_ATTACKS}회 · 전투 로그는 실제 화면에서만 보인다
      </p>
      <SantaRaidContent state={state} busy={false} onAttack={attack} lastAttack={lastAttack} />
    </PageShell>
  );
}

export function SantaRaidHarness() {
  return (
    <Suspense>
      <Harness />
    </Suspense>
  );
}
