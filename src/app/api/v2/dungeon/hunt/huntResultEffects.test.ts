import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/server/serverFeed", () => ({ insertFeedEntry: vi.fn() }));
import { huntEquipmentCodexEvents } from "./huntResultEffects";

describe("huntEquipmentCodexEvents", () => {
  it("retains regular and unique equipment order and duplicates", () => {
    const events = huntEquipmentCodexEvents(
      ["v2_storm_gale_bow", "v2_storm_gale_bow"],
      ["v2_cave_greatsword"],
    );
    expect(events).toEqual([
      { category: "equipment", entryId: "v2_storm_gale_bow", amount: 1, source: "equipment.drop" },
      { category: "equipment", entryId: "v2_storm_gale_bow", amount: 1, source: "equipment.drop" },
      { category: "equipment", entryId: "v2_cave_greatsword", amount: 1, source: "equipment.drop" },
    ]);
  });

  it("handles empty equipment results", () => {
    expect(huntEquipmentCodexEvents([], [])).toEqual([]);
  });
});

describe("broadcastHuntUniqueDrops 극의 비결", () => {
  it("단판·일괄 결과에서 극의 비결만 소식으로 보낸다", async () => {
    const { insertFeedEntry } = await import("@/lib/server/serverFeed");
    const { broadcastHuntUniqueDrops } = await import("./huntResultEffects");
    const mocked = vi.mocked(insertFeedEntry);
    mocked.mockClear();
    await broadcastHuntUniqueDrops("u1", {
      result: {
        droppedUniques: [],
        unexploredSummary: {
          skillSecrets: [
            { kindId: "samchim", grade: "high", value: 65 },
            { kindId: "baldok", grade: "apex", value: 130 },
          ],
        },
      },
    });
    await broadcastHuntUniqueDrops("u2", {
      batch: {
        droppedUniques: [],
        unexploredSummary: { skillSecrets: [{ kindId: "dokryu", grade: "apex", value: 4 }] },
      },
    });
    expect(mocked.mock.calls).toEqual([
      ["u1", "skill_secret_apex", { kindId: "baldok" }],
      ["u2", "skill_secret_apex", { kindId: "dokryu" }],
    ]);
  });
});
