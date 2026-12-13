import { beforeEach, describe, expect, it, vi } from "vitest";
import { SKILL_SECRETS_SAVE_KEY } from "@/adventure/data/v2/skillSecretSave";
import { MASTERY_CERTIFICATE_KEY } from "@/adventure/data/v2/masteryTower";
import { STAMINA_POTIONS_KEY } from "@/adventure/v2/staminaPotions";

vi.mock("server-only", () => ({}));
vi.mock("./savesKv", () => ({
  lockSaveForUpdate: vi.fn(),
  upsertSave: vi.fn(),
}));
vi.mock("./grantTitle", () => ({
  grantTitleIfMissingInTx: vi.fn(async () => true),
}));

import { grantAdventureRewardsInTx } from "./adventureRewardGrants";
import { grantTitleIfMissingInTx } from "./grantTitle";
import { lockSaveForUpdate, upsertSave, type DbExecutor } from "./savesKv";

const tx = {} as DbExecutor;
const NOW = Date.parse("2027-01-10T03:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const saves = new Map<string, unknown>();
const locked: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  saves.clear();
  locked.length = 0;
  vi.mocked(lockSaveForUpdate).mockImplementation(
    async (_tx, _userId, key, fallback) => {
      locked.push(key);
      return (saves.get(key) ?? fallback) as never;
    },
  );
  vi.mocked(upsertSave).mockImplementation(async (_tx, _userId, key, value) => {
    saves.set(key, value);
  });
});

describe("보상 지급", () => {
  it("귀속 회복약은 회복약 저장의 귀속 수량에 넣는다", async () => {
    saves.set(STAMINA_POTIONS_KEY, { count: 4, boundCount: 1 });

    await grantAdventureRewardsInTx(
      tx,
      "u1",
      [{ kind: "bound_stamina_potion", count: 10 }],
      NOW,
    );

    expect(saves.get(STAMINA_POTIONS_KEY)).toEqual({ count: 14, boundCount: 11 });
    expect(locked).toEqual([STAMINA_POTIONS_KEY]);
  });

  it("가방 아이템과 재료는 캐릭터 저장에 넣고 다른 값은 그대로 둔다", async () => {
    saves.set("character.v2", {
      gold: 77,
      cashItems: { enchant_scroll: 2 },
      materials: { v2_coop_coin: 5 },
    });

    await grantAdventureRewardsInTx(
      tx,
      "u1",
      [
        { kind: "cash_item", itemId: "enchant_scroll", count: 1 },
        { kind: "cash_item", itemId: "quality_reroll_ticket", count: 1 },
        { kind: "material", materialId: "v2_coop_coin", count: 50 },
        { kind: "material", materialId: "v2_unexplored_boss_core", count: 10 },
      ],
      NOW,
    );

    expect(saves.get("character.v2")).toEqual({
      gold: 77,
      cashItems: { enchant_scroll: 3, quality_reroll_ticket: 1 },
      materials: { v2_coop_coin: 55, v2_unexplored_boss_core: 10 },
    });
    expect(locked).toEqual(["character.v2"]);
  });

  it("모험 지원 기간은 남은 기간 뒤에 잇는다", async () => {
    saves.set("character.v2", {
      adventureSupport: { activatedAt: NOW - DAY_MS, activeUntil: NOW + 3 * DAY_MS },
    });

    await grantAdventureRewardsInTx(
      tx,
      "u1",
      [{ kind: "adventure_support_days", days: 7 }],
      NOW,
    );

    expect(saves.get("character.v2")).toEqual({
      adventureSupport: { activatedAt: NOW - DAY_MS, activeUntil: NOW + 10 * DAY_MS },
    });
  });

  it("숙련 증서는 가방 저장에, 룬 조각은 룬 저장에 넣는다", async () => {
    saves.set("inventory.v2", { [MASTERY_CERTIFICATE_KEY]: 120, other: true });
    saves.set(SKILL_SECRETS_SAVE_KEY, { fragments: 35, mastery: 9 });

    await grantAdventureRewardsInTx(
      tx,
      "u1",
      [
        { kind: "mastery_certificate", count: 100 },
        { kind: "rune_fragment", count: 10 },
      ],
      NOW,
    );

    expect(saves.get("inventory.v2")).toEqual({
      [MASTERY_CERTIFICATE_KEY]: 220,
      other: true,
    });
    expect(saves.get(SKILL_SECRETS_SAVE_KEY)).toMatchObject({
      fragments: 45,
      mastery: 9,
    });
    expect(locked).toEqual(["inventory.v2", SKILL_SECRETS_SAVE_KEY]);
  });

  it("칭호는 칭호 지급 함수로 준다", async () => {
    await grantAdventureRewardsInTx(
      tx,
      "u1",
      [{ kind: "title", titleId: "season_pass_1_pioneer" }],
      NOW,
    );

    expect(grantTitleIfMissingInTx).toHaveBeenCalledWith(
      tx,
      "u1",
      "season_pass_1_pioneer",
      NOW,
    );
    expect(locked).toEqual([]);
  });

  it("캐릭터 저장을 먼저, 회복약 저장을 마지막에 잠근다", async () => {
    await grantAdventureRewardsInTx(
      tx,
      "u1",
      [
        { kind: "bound_stamina_potion", count: 3 },
        { kind: "rune_fragment", count: 10 },
        { kind: "mastery_certificate", count: 50 },
        { kind: "cash_item", itemId: "emblem_box", count: 1 },
        { kind: "bound_stamina_potion", count: 2 },
      ],
      NOW,
    );

    expect(locked).toEqual([
      "character.v2",
      "inventory.v2",
      SKILL_SECRETS_SAVE_KEY,
      STAMINA_POTIONS_KEY,
    ]);
    expect(saves.get(STAMINA_POTIONS_KEY)).toEqual({ count: 5, boundCount: 5 });
    expect(upsertSave).toHaveBeenCalledTimes(4);
  });

  it("빈 목록이면 아무 저장도 잠그지 않는다", async () => {
    await grantAdventureRewardsInTx(tx, "u1", [], NOW);

    expect(locked).toEqual([]);
    expect(upsertSave).not.toHaveBeenCalled();
  });

  it("0 이하의 수량은 던진다", async () => {
    await expect(
      grantAdventureRewardsInTx(
        tx,
        "u1",
        [{ kind: "rune_fragment", count: 0 }],
        NOW,
      ),
    ).rejects.toThrow("invalid_reward_amount");
  });
});
