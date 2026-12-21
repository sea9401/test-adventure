// 산타의 선물 주머니: 2026 크리스마스 가짜 산타 토벌에서 처치마다 참여자 전원이 받는 상자.
// 이벤트가 끝나도 가방에 남은 주머니는 열 수 있어야 하므로 이벤트 코드와 따로 둔다.

export const SANTA_GIFT_SACK_ITEM_ID = "santa_gift_sack" as const;
export const SANTA_GIFT_SACK_IMAGE = "/images/event/santa-gift-sack.webp";
/** 주머니 하나를 열 때마다 반드시 나오는 스태미나 회복약(귀속). */
export const SANTA_GIFT_SACK_POTIONS = 10;
export const SANTA_GIFT_TITLE_ID = "xmas_gift_rescuer";

export type SantaGiftReward =
  | { kind: "stamina_potion"; count: number }
  | { kind: "cash_item"; itemId: "enchant_scroll" | "emblem_box"; count: number }
  | { kind: "mastery_certificate"; count: number }
  | { kind: "coop_coin"; count: number }
  | { kind: "boss_summon_scroll"; count: number }
  | { kind: "title"; titleId: typeof SANTA_GIFT_TITLE_ID };

/**
 * 추가 보상 하나를 고르는 표. 가중치 합은 1,000이라 10이 1%다.
 * 낱개로 세는 품목(마법부여서·문장 상자·보스 소환서)은 1개가 흔하고 2개가 드물게 나온다.
 */
export const SANTA_GIFT_BONUS_TABLE: readonly { weight: number; reward: SantaGiftReward }[] = [
  { weight: 140, reward: { kind: "cash_item", itemId: "enchant_scroll", count: 1 } },
  { weight: 60, reward: { kind: "cash_item", itemId: "enchant_scroll", count: 2 } },
  { weight: 140, reward: { kind: "cash_item", itemId: "emblem_box", count: 1 } },
  { weight: 60, reward: { kind: "cash_item", itemId: "emblem_box", count: 2 } },
  { weight: 200, reward: { kind: "mastery_certificate", count: 130 } },
  { weight: 180, reward: { kind: "coop_coin", count: 20 } },
  { weight: 120, reward: { kind: "boss_summon_scroll", count: 1 } },
  { weight: 60, reward: { kind: "boss_summon_scroll", count: 2 } },
  // 확정 회복약에 더해 나오는 몫이라 드물게만 둔다.
  { weight: 30, reward: { kind: "stamina_potion", count: 7 } },
  { weight: 10, reward: { kind: "title", titleId: SANTA_GIFT_TITLE_ID } },
];

function eligibleEntries(ownsTitle: boolean) {
  return ownsTitle
    ? SANTA_GIFT_BONUS_TABLE.filter((entry) => entry.reward.kind !== "title")
    : SANTA_GIFT_BONUS_TABLE;
}

/** 굴림 값의 범위(0 이상 이 값 미만). 칭호를 이미 가졌으면 칭호 몫이 빠진다. */
export function santaGiftBonusWeight(ownsTitle: boolean): number {
  return eligibleEntries(ownsTitle).reduce((sum, entry) => sum + entry.weight, 0);
}

export function drawSantaGiftBonus(ownsTitle: boolean, roll: number): SantaGiftReward {
  const entries = eligibleEntries(ownsTitle);
  const total = santaGiftBonusWeight(ownsTitle);
  let remaining = Math.max(0, Math.min(total - 1, Math.floor(Number(roll) || 0)));
  for (const entry of entries) {
    if (remaining < entry.weight) return entry.reward;
    remaining -= entry.weight;
  }
  return entries[entries.length - 1].reward;
}

export function santaGiftRewardLabel(reward: SantaGiftReward): string {
  switch (reward.kind) {
    case "stamina_potion":
      return `스태미나 회복약 ${reward.count}개`;
    case "cash_item":
      return reward.itemId === "enchant_scroll"
        ? `마법부여서 ${reward.count}장`
        : `문장 상자 ${reward.count}개`;
    case "mastery_certificate":
      return `숙련 증서 ${reward.count}개`;
    case "coop_coin":
      return `협동 주화 ${reward.count}개`;
    case "boss_summon_scroll":
      return `보스 소환서 ${reward.count}장`;
    case "title":
      return "칭호 ‘선물을 되찾은 모험가’";
  }
}

/** 화면과 안내서에 그대로 적는 확률 표. */
export function santaGiftBonusOdds(): { label: string; percent: number }[] {
  const total = santaGiftBonusWeight(false);
  return SANTA_GIFT_BONUS_TABLE.map((entry) => ({
    label: santaGiftRewardLabel(entry.reward),
    percent: (entry.weight / total) * 100,
  }));
}
