"use client";

import { useState } from "react";
import {
  HandFist,
  Shield,
  Sneaker,
  Sword,
  type Icon,
} from "@phosphor-icons/react";
import type {
  ArenaOpponentSetup,
  ArenaSetupEquipment,
} from "@/adventure/data/v2/arenaOpponentSetup";
import { V2_EQUIPMENT, type V2EquipSlot } from "@/adventure/data/v2/v2Equipment";
import { V2_SKILLS } from "@/adventure/data/v2/v2Skills";
import {
  V2ItemCard,
  anchorOf,
  powerNameClass,
  type ItemCardAnchor,
} from "@/adventure/v2/V2ItemCard";
import { SURFACE_CARD, SURFACE_INSET } from "@/components/ui/surfaces";
import { NecklaceIcon, RingIcon } from "./EquipmentSlotIcons";
import {
  SKILL_SECRET_GRADE_TONE,
  skillSecretText,
} from "./skillSecrets/skillSecretViewModel";

const EQUIP_SLOTS: { slot: V2EquipSlot; label: string; Icon: Icon }[] = [
  { slot: "weapon", label: "무기", Icon: Sword },
  { slot: "armor", label: "갑옷", Icon: Shield },
  { slot: "gloves", label: "장갑", Icon: HandFist },
  { slot: "boots", label: "신발", Icon: Sneaker },
  { slot: "ring", label: "반지", Icon: RingIcon },
  { slot: "necklace", label: "목걸이", Icon: NecklaceIcon },
];

function SkillRow({ label, names }: { label: string; names: string[] }) {
  return (
    <div className="flex gap-3">
      <dt className="w-12 shrink-0 text-xs leading-6 text-zinc-500 dark:text-zinc-400">
        {label}
      </dt>
      <dd className="min-w-0 flex-1 leading-6">
        {names.length > 0 ? names.join(" · ") : "없음"}
      </dd>
    </div>
  );
}

/** 아레나 다시보기의 상대 세팅 — 그 전투에 쓰인 장비·스킬·룬. 기본은 접혀 있다(건의 #994). */
export function ArenaOpponentSetupCard({
  setup,
  defaultOpen = false,
}: {
  setup: ArenaOpponentSetup;
  defaultOpen?: boolean;
}) {
  const [card, setCard] = useState<{
    inst: ArenaSetupEquipment;
    anchor: ItemCardAnchor;
  } | null>(null);
  const skills = setup.skills.flatMap((id) => {
    const skill = V2_SKILLS[id];
    return skill ? [{ name: skill.name, passive: Boolean(skill.passive) }] : [];
  });
  const activeNames = skills.filter((s) => !s.passive).map((s) => s.name);
  const passiveNames = skills.filter((s) => s.passive).map((s) => s.name);
  const cardItem = card ? V2_EQUIPMENT[card.inst.id] : null;

  return (
    <details open={defaultOpen} className={`${SURFACE_CARD} group text-sm`}>
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-bold">상대 세팅</span>
        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
          <span className="group-open:hidden">펼치기</span>
          <span className="hidden group-open:inline">접기</span>
        </span>
      </summary>
      <div className="space-y-4 border-t border-zinc-200 px-4 py-4 dark:border-zinc-700">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          이 전투에서 상대가 쓴 장비, 스킬, 룬입니다. 지금 세팅과 다를 수 있습니다.
        </p>

        <section>
          <h3 className="mb-2 text-xs font-bold text-zinc-500 dark:text-zinc-400">장비</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {EQUIP_SLOTS.map(({ slot, label, Icon }) => {
              const inst = setup.equipment[slot] ?? null;
              const item = inst ? V2_EQUIPMENT[inst.id] : null;
              const inner = (
                <>
                  <Icon
                    size={18}
                    weight="duotone"
                    className="shrink-0 text-zinc-500 dark:text-zinc-400"
                  />
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      {label}
                    </span>
                    <span
                      className={`flex items-baseline text-xs font-medium ${
                        item && inst
                          ? powerNameClass(item, inst.roll)
                          : "text-zinc-400 dark:text-zinc-600"
                      }`}
                    >
                      <span className="truncate">{item?.name ?? "없음"}</span>
                      {item && inst?.enhance && inst.enhance.level > 0 ? (
                        <span className="ml-1 shrink-0 text-amber-500">
                          +{inst.enhance.level}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </>
              );
              return inst && item ? (
                <button
                  key={slot}
                  type="button"
                  onClick={(e) => setCard({ inst, anchor: anchorOf(e.currentTarget) })}
                  className={`${SURFACE_INSET} flex min-h-11 min-w-0 items-center gap-2 px-2.5 py-2 transition-colors hover:border-zinc-400 dark:hover:border-zinc-500`}
                >
                  {inner}
                </button>
              ) : (
                <div
                  key={slot}
                  className={`${SURFACE_INSET} flex min-h-11 min-w-0 items-center gap-2 px-2.5 py-2`}
                >
                  {inner}
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold text-zinc-500 dark:text-zinc-400">스킬</h3>
          <dl className="space-y-1">
            <SkillRow label="액티브" names={activeNames} />
            <SkillRow label="패시브" names={passiveNames} />
          </dl>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold text-zinc-500 dark:text-zinc-400">룬</h3>
          {setup.runes.length === 0 ? (
            <div className="text-zinc-500 dark:text-zinc-400">효과가 난 룬이 없습니다.</div>
          ) : (
            <ul className="space-y-2">
              {setup.runes.map((rune, index) => {
                const text = skillSecretText(rune);
                return (
                  <li
                    key={`${rune.kindId}-${index}`}
                    className="flex items-start justify-between gap-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold">{text.name}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                        {text.effect}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 text-xs font-bold tabular-nums ${SKILL_SECRET_GRADE_TONE[rune.grade]}`}
                    >
                      {text.gradeLabel} {text.valueText}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {card && cardItem ? (
        <V2ItemCard
          item={cardItem}
          roll={card.inst.roll}
          enhance={card.inst.enhance}
          craftQuality={card.inst.craftQuality}
          craftedBy={card.inst.craftedBy}
          liberation={card.inst.liberation}
          anchor={card.anchor}
          onClose={() => setCard(null)}
        />
      ) : null}
    </details>
  );
}
