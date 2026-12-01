import type { V2EquipSlot } from "@/adventure/data/v2/v2Equipment";
import {
  SUPERIOR_ENHANCE_STONE_FROM,
  type EnhanceChoice,
} from "@/adventure/data/v2/v2Enhance";

export function statusToneOf(
  kind: "success" | "fail" | "error",
): "success" | "error" | "warning" {
  return kind === "success" ? "success" : kind === "fail" ? "error" : "warning";
}

export type EnhanceStoneCounts = Record<Exclude<EnhanceChoice, "none">, number>;

export type CombineRecipeKey =
  | "reforge-stone"
  | "stamina-potion"
  | "blue-enhance-stone"
  | "red-enhance-stone"
  | "superior-blue-enhance-stone"
  | "superior-red-enhance-stone"
  | "rare-map";

export const SLOT_TABS: { key: V2EquipSlot; label: string }[] = [
  { key: "weapon", label: "무기" },
  { key: "armor", label: "갑옷" },
  { key: "gloves", label: "장갑" },
  { key: "boots", label: "신발" },
  { key: "ring", label: "반지" },
  { key: "necklace", label: "목걸이" },
];

/** 강화 단계에 따라 고를 수 있는 강화 방식. 상급 강화석이 열리면 골드만은 이미 쓸 수 없어 뺀다. */
export function enhanceChoiceOptions(level: number): EnhanceChoice[] {
  return level >= SUPERIOR_ENHANCE_STONE_FROM
    ? ["blue", "red", "superior_blue", "superior_red"]
    : ["none", "blue", "red"];
}
