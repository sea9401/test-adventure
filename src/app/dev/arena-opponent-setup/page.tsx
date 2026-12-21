"use client";

import { ArenaOpponentSetupCard } from "@/adventure/v2/ArenaOpponentSetupCard";
import type { ArenaOpponentSetup } from "@/adventure/data/v2/arenaOpponentSetup";
import { SKILL_SECRET_KINDS } from "@/adventure/data/v2/skillSecrets";
import { V2_EQUIPMENT, type V2EquipSlot } from "@/adventure/data/v2/v2Equipment";
import { V2_SKILLS, isLifestyleSkill } from "@/adventure/data/v2/v2Skills";

const SLOTS: V2EquipSlot[] = ["weapon", "armor", "gloves", "boots", "ring"];
const lastOf = (slot: V2EquipSlot) =>
  Object.values(V2_EQUIPMENT).filter((item) => item.slot === slot).at(-1)!;
const combatSkills = Object.values(V2_SKILLS).filter((skill) => !isLifestyleSkill(skill));

const FULL: ArenaOpponentSetup = {
  equipment: Object.fromEntries(
    SLOTS.map((slot, index) => [
      slot,
      { id: lastOf(slot).id, enhance: { level: 12 - index, bonusPct: 0 } },
    ]),
  ),
  skills: [
    ...combatSkills.filter((skill) => !skill.passive).slice(0, 9),
    ...combatSkills.filter((skill) => skill.passive).slice(0, 14),
  ].map((skill) => skill.id),
  runes: SKILL_SECRET_KINDS.slice(0, 2).map((kind, index) => ({
    kindId: kind.id,
    grade: index === 0 ? ("high" as const) : ("low" as const),
    value: kind.ranges[index === 0 ? "high" : "low"][0],
  })),
};

// 개발 전용 — 아레나 다시보기의 상대 세팅 카드를 로그인 없이 확인한다(건의 #994).
export default function ArenaOpponentSetupPreview() {
  return (
    <main className="mx-auto max-w-[720px] space-y-4 p-6">
      <ArenaOpponentSetupCard setup={FULL} defaultOpen />
      <ArenaOpponentSetupCard setup={{ equipment: {}, skills: [], runes: [] }} defaultOpen />
      <ArenaOpponentSetupCard setup={FULL} />
    </main>
  );
}
