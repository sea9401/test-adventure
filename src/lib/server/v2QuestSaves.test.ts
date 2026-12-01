import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FARM_SAVE_KEY } from "@/adventure/v2/farm";
import { MINING_LOG_KEY } from "@/adventure/v2/miningSession";
import { WOODCUTTING_LOG_KEY } from "@/adventure/v2/woodcuttingSession";
import { FISHING_PROGRESS_KEY } from "@/adventure/v2/fishingProgression";
import { EQUIPMENT_CODEX_KEY } from "@/adventure/data/v2/equipmentCodex";
import { MASTERY_TOWER_SAVE_KEY } from "@/adventure/data/v2/masteryTower";
import { COOKING_SAVE_KEY } from "@/adventure/v2/cooking/state";
import { LIFE_WORKSHOP_SAVE_KEY } from "@/adventure/v2/lifeWorkshop";
import { LIFE_REQUESTS_SAVE_KEY } from "@/adventure/v2/lifeRequests";
import { LIFE_FIELD_RECORDS_KEY } from "@/adventure/v2/lifeFieldRecords";
import type { DbExecutor } from "./savesKv";
import { readQuestJudgeSaves, readRepeatSignalSaves } from "./v2QuestSaves";

function executorWith(rows: Array<{ key: string; value: unknown }>) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.then = vi.fn((resolve: (value: typeof rows) => unknown) =>
    Promise.resolve(rows).then(resolve),
  );
  const select = vi.fn(() => chain);
  return { executor: { select } as unknown as DbExecutor, select };
}

describe("퀘스트 판정 재료 읽기", () => {
  it("반복 퀘스트 신호 재료 다섯 가지를 조회 한 번으로 읽는다", async () => {
    const { executor, select } = executorWith([
      { key: "adventure-log.v2", value: { tag: "adv" } },
      { key: FARM_SAVE_KEY, value: { tag: "farm" } },
      { key: WOODCUTTING_LOG_KEY, value: { tag: "wood" } },
      { key: MINING_LOG_KEY, value: { tag: "mine" } },
      { key: "crafting.v2", value: { tag: "craft" } },
    ]);

    await expect(readRepeatSignalSaves(executor, "u-1")).resolves.toEqual({
      advLogRaw: { tag: "adv" },
      farmRaw: { tag: "farm" },
      woodcuttingRaw: { tag: "wood" },
      miningRaw: { tag: "mine" },
      craftingRaw: { tag: "craft" },
    });
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("가이드 퀘스트 판정 재료 열네 가지를 조회 한 번으로 읽는다", async () => {
    const { executor, select } = executorWith([
      { key: "proficiency.v2", value: { tag: "prof" } },
      { key: "adventure-log.v2", value: { tag: "adv" } },
      { key: "skills.v2", value: { tag: "skills" } },
      { key: "crafting.v2", value: { tag: "craft" } },
      { key: FARM_SAVE_KEY, value: { tag: "farm" } },
      { key: WOODCUTTING_LOG_KEY, value: { tag: "wood" } },
      { key: MINING_LOG_KEY, value: { tag: "mine" } },
      { key: FISHING_PROGRESS_KEY, value: { tag: "fish" } },
      { key: EQUIPMENT_CODEX_KEY, value: { tag: "codex" } },
      { key: MASTERY_TOWER_SAVE_KEY, value: { tag: "tower" } },
      { key: COOKING_SAVE_KEY, value: { tag: "cook" } },
      { key: LIFE_WORKSHOP_SAVE_KEY, value: { tag: "workshop" } },
      { key: LIFE_REQUESTS_SAVE_KEY, value: { tag: "requests" } },
      { key: LIFE_FIELD_RECORDS_KEY, value: { tag: "records" } },
    ]);

    await expect(readQuestJudgeSaves(executor, "u-1")).resolves.toEqual({
      proficiencyRaw: { tag: "prof" },
      advLogRaw: { tag: "adv" },
      skillsRaw: { tag: "skills" },
      craftingRaw: { tag: "craft" },
      farmRaw: { tag: "farm" },
      woodcuttingRaw: { tag: "wood" },
      miningRaw: { tag: "mine" },
      fishingProgressRaw: { tag: "fish" },
      equipmentCodexRaw: { tag: "codex" },
      masteryTowerRaw: { tag: "tower" },
      cookingRaw: { tag: "cook" },
      lifeWorkshopRaw: { tag: "workshop" },
      lifeRequestsRaw: { tag: "requests" },
      lifeFieldRecordsRaw: { tag: "records" },
    });
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("저장된 적 없는 재료는 빈 객체로 채운다", async () => {
    const { executor } = executorWith([]);
    const saves = await readQuestJudgeSaves(executor, "new-user");

    expect(Object.keys(saves)).toHaveLength(14);
    expect(Object.values(saves).every((value) => JSON.stringify(value) === "{}")).toBe(true);
  });
});
