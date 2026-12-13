import { TITLES } from "@/adventure/data/titles";
import { SUMMON_SCROLL_MATERIAL_ID } from "./coopBosses";
import { V2_MATERIALS } from "./dungeonDrops";
import {
  ENCHANT_SCROLL_ITEM_ID,
  MUSEUN_CASH_ITEMS,
  QUALITY_REROLL_TICKET_ITEM_ID,
  type MuseunInventoryItemId,
} from "./museunCashItems";

/** 주화 상점과 시즌 패스가 주는 보상. 저장에 넣는 일은 서버(adventureRewardGrants)가 맡는다. */
export type AdventureReward =
  | { kind: "bound_stamina_potion"; count: number }
  | { kind: "cash_item"; itemId: MuseunInventoryItemId; count: number }
  | { kind: "mastery_certificate"; count: number }
  | { kind: "material"; materialId: string; count: number }
  | { kind: "rune_fragment"; count: number }
  | { kind: "title"; titleId: string }
  | { kind: "adventure_support_days"; days: number };

const SHEET_CASH_ITEMS: readonly string[] = [
  ENCHANT_SCROLL_ITEM_ID,
  QUALITY_REROLL_TICKET_ITEM_ID,
];

function materialName(materialId: string): string {
  return (
    (V2_MATERIALS as Record<string, { name: string } | undefined>)[materialId]
      ?.name ?? materialId
  );
}

/** 화면과 안내에 쓰는 보상 이름. 예: "마법부여서 1장", "귀속 스태미나 회복약 3개". */
export function adventureRewardLabel(reward: AdventureReward): string {
  switch (reward.kind) {
    case "bound_stamina_potion":
      return `귀속 스태미나 회복약 ${reward.count.toLocaleString("ko-KR")}개`;
    case "cash_item":
      return `${MUSEUN_CASH_ITEMS[reward.itemId].name} ${reward.count.toLocaleString("ko-KR")}${
        SHEET_CASH_ITEMS.includes(reward.itemId) ? "장" : "개"
      }`;
    case "mastery_certificate":
      return `숙련 증서 ${reward.count.toLocaleString("ko-KR")}개`;
    case "material":
      return `${materialName(reward.materialId)} ${reward.count.toLocaleString("ko-KR")}${
        reward.materialId === SUMMON_SCROLL_MATERIAL_ID ? "장" : "개"
      }`;
    case "rune_fragment":
      return `룬 조각 ${reward.count.toLocaleString("ko-KR")}개`;
    case "title":
      return `칭호 ${TITLES[reward.titleId]?.name ?? reward.titleId}`;
    case "adventure_support_days":
      return `월간 모험 지원 ${reward.days}일`;
  }
}

function mergeKey(reward: AdventureReward): string {
  switch (reward.kind) {
    case "cash_item":
      return `cash_item:${reward.itemId}`;
    case "material":
      return `material:${reward.materialId}`;
    case "title":
      return `title:${reward.titleId}`;
    default:
      return reward.kind;
  }
}

/** 같은 종류·같은 아이템을 하나로 합친다. 처음 나온 순서를 지킨다. */
export function mergeAdventureRewards(
  rewards: readonly AdventureReward[],
): AdventureReward[] {
  const merged = new Map<string, AdventureReward>();
  for (const reward of rewards) {
    const key = mergeKey(reward);
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, { ...reward });
    } else if (prev.kind === "adventure_support_days") {
      if (reward.kind === "adventure_support_days") prev.days += reward.days;
    } else if (prev.kind !== "title" && "count" in reward) {
      prev.count += reward.count;
    }
  }
  return [...merged.values()];
}
