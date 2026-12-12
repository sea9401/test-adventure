// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptySkillSecretSave, type SkillSecretSave } from "@/adventure/data/v2/skillSecretSave";
import { SKILL_SECRET_GRADE_TONE } from "@/adventure/v2/skillSecrets/skillSecretViewModel";
import { MarketplaceSkillSecretSell, sellableSkillSecrets } from "./MarketplaceSkillSecretSell";

afterEach(cleanup);

const base = { value: 24, obtainedAt: "", seen: true };
const save: SkillSecretSave = {
  ...emptySkillSecretSave(),
  items: [
    { ...base, iid: "free", kindId: "sayeon", grade: "low", bound: false, locked: false },
    { ...base, iid: "bound", kindId: "sayeon", grade: "mid", value: 30, bound: true, locked: false },
    { ...base, iid: "locked", kindId: "dokryu", grade: "low", value: 1, bound: false, locked: true },
    { ...base, iid: "slotted", kindId: "dokryu", grade: "high", value: 3, bound: false, locked: false },
    { ...base, iid: "apex", kindId: "dokryu", grade: "apex", value: 4, bound: false, locked: false },
  ],
  fragments: 0,
  slots: ["slotted", null, null],
};

describe("거래소에 올릴 비결", () => {
  it("묶이지 않고 잠기지 않고 끼지 않은 비결만, 높은 등급부터 고른다", () => {
    expect(sellableSkillSecrets(save).map((item) => item.iid)).toEqual(["apex", "free"]);
  });

  it("비결마다 가격 칸과 등록 버튼을 두고 누르면 그 비결을 넘긴다", () => {
    const onList = vi.fn();
    render(<MarketplaceSkillSecretSell save={save} prices={{ free: "1000" }} setPrices={vi.fn()} busy={false} onList={onList} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["독류 비결(극의)", "사연 비결(하급)"]);
    // 등급은 비결 화면과 같은 등급 색으로 적는다.
    const apex = within(rows[0]).getByText("극의");
    expect(apex.className).toContain(SKILL_SECRET_GRADE_TONE.apex);
    expect(within(rows[1]).getByText("하급").className).toContain(SKILL_SECRET_GRADE_TONE.low);
    expect(rows[1].textContent).toContain("천룡의 호흡");
    fireEvent.click(screen.getByRole("button", { name: "사연 비결(하급) 등록" }));
    expect(onList).toHaveBeenCalledWith(save.items[0]);
  });

  it("올릴 비결이 없으면 이유를 알린다", () => {
    render(<MarketplaceSkillSecretSell save={emptySkillSecretSave()} prices={{}} setPrices={vi.fn()} busy={false} onList={vi.fn()} />);
    expect(screen.getByText("거래소에 올릴 수 있는 비결이 없습니다")).toBeTruthy();
    expect(screen.getByText("한 번도 끼지 않았고 잠그지 않은 비결만 올릴 수 있습니다.")).toBeTruthy();
  });
});
