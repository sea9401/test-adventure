import { describe, expect, it } from "vitest";
import {
  parseSkillSecretListingItemId,
  restoreMarketplaceSkillSecret,
  skillSecretListingItemId,
  skillSecretListingName,
  skillSecretListingPayload,
  takeSkillSecretForListing,
} from "./marketplaceSkillSecrets";
import { emptySkillSecretSave, type SkillSecretItem, type SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";

function item(iid: string, patch: Partial<SkillSecretItem> = {}): SkillSecretItem {
  return {
    iid,
    kindId: "samchim",
    grade: "mid",
    value: 44,
    bound: false,
    locked: false,
    obtainedAt: "2026-12-01T00:00:00.000Z",
    seen: true,
    ...patch,
  };
}

function save(items: SkillSecretItem[], slots: SkillSecretSave["slots"] = [null, null, null]): SkillSecretSave {
  return { ...emptySkillSecretSave(), items, fragments: 7, slots };
}

describe("룬 거래소 품목", () => {
  it("품목 id는 종류와 등급으로 묶고 거꾸로 읽을 수 있다", () => {
    const itemId = skillSecretListingItemId("samchim", "apex");
    expect(itemId).toBe("skill_secret:samchim:apex");
    expect(parseSkillSecretListingItemId(itemId)).toEqual({ kindId: "samchim", grade: "apex" });
    expect(parseSkillSecretListingItemId("skill_secret:nope:apex")).toBeNull();
    expect(parseSkillSecretListingItemId("skill_secret:samchim:legend")).toBeNull();
    expect(parseSkillSecretListingItemId("v2_iron_ore")).toBeNull();
    expect(skillSecretListingName("samchim", "mid")).toBe("삼침 룬(중급)");
  });

  it("묶인·잠긴·장착한 룬은 올릴 수 없다", () => {
    expect(takeSkillSecretForListing(save([item("a", { bound: true })]), "a")).toEqual({ ok: false, error: "bound" });
    expect(takeSkillSecretForListing(save([item("a", { locked: true })]), "a")).toEqual({ ok: false, error: "locked" });
    expect(takeSkillSecretForListing(save([item("a")], ["a", null, null]), "a")).toEqual({ ok: false, error: "equipped" });
    expect(takeSkillSecretForListing(save([item("a")]), "zzz")).toEqual({ ok: false, error: "not_found" });
  });

  it("올리면 저장에서 빠지고 조각·다른 룬은 그대로다", () => {
    const result = takeSkillSecretForListing(save([item("a"), item("b", { value: 30 })]), "a");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.item.iid).toBe("a");
    expect(result.save.items.map((entry) => entry.iid)).toEqual(["b"]);
    expect(result.save.fragments).toBe(7);
  });

  it("낙찰되면 묶이지 않은 새 룬으로 들어오고 새로 얻음 표시가 붙는다", () => {
    const original = item("a", { value: 52, seen: true });
    const payload = skillSecretListingPayload(original);
    const restored = restoreMarketplaceSkillSecret(
      skillSecretListingItemId(original.kindId, original.grade),
      JSON.parse(JSON.stringify(payload)),
      { iid: "new-iid" },
    );
    expect(restored).toEqual({ ...original, iid: "new-iid", seen: false });
  });

  it("반환되면 원래 iid·등급·수치 그대로 돌아온다", () => {
    const original = item("a", { grade: "apex", value: 100 });
    const restored = restoreMarketplaceSkillSecret(
      skillSecretListingItemId(original.kindId, original.grade),
      skillSecretListingPayload(original),
      { preserveIid: true },
    );
    expect(restored).toEqual({ ...original, seen: false });
  });

  it("등급 범위를 올리기 전에 올린 매물은 새 범위의 같은 자리 수치로 돌아온다", () => {
    const restored = restoreMarketplaceSkillSecret(
      "skill_secret:yongnyeok:low",
      { kind: "skill_secret", iid: "old", grade: "low", value: 12.7, obtainedAt: "2026-12-21T00:00:00.000Z" },
      { preserveIid: true },
    );
    expect(restored?.value).toBe(15.2);
  });

  it("품목 id와 보관 내용이 어긋나거나 깨지면 되살리지 않는다", () => {
    expect(restoreMarketplaceSkillSecret("v2_iron_ore", skillSecretListingPayload(item("a")), { iid: "x" })).toBeNull();
    expect(restoreMarketplaceSkillSecret("skill_secret:samchim:mid", null, { iid: "x" })).toBeNull();
    expect(restoreMarketplaceSkillSecret("skill_secret:samchim:mid", { kind: "skill_secret" }, { preserveIid: true })).toBeNull();
  });
});
