import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BulletinBuildView } from "@/lib/bulletinBuildShare";
import {
  BuildShareAttach,
  buildShareStatus,
  buildSourceSummary,
} from "./BuildSharePicker";

const attached: BulletinBuildView = {
  jobName: "방패병",
  level: 77,
  skills: [],
  patternActions: [],
  equipment: [],
};
const row = {
  source: { source: "current" } as const,
  label: "현재 세팅",
  skillCount: 6,
  patternCount: 4,
  equipmentCount: 5,
  empty: false,
};

describe("buildSourceSummary", () => {
  it("스킬·전투 패턴·장비 개수를 적는다", () => {
    expect(buildSourceSummary(row)).toBe(
      "스킬 6개 · 전투 패턴 4줄 · 장비 5부위",
    );
  });

  it("전투 패턴이 없으면 기본 패턴이라고 적는다", () => {
    expect(buildSourceSummary({ ...row, patternCount: 0 })).toBe(
      "스킬 6개 · 기본 패턴 · 장비 5부위",
    );
  });

  it("붙일 내용이 없으면 이유를 적는다", () => {
    expect(buildSourceSummary({ ...row, empty: true })).toBe(
      "붙일 스킬이나 장비가 없음",
    );
  });
});

describe("buildShareStatus", () => {
  it("고른 세팅의 이름을 적는다", () => {
    expect(
      buildShareStatus(
        { kind: "pick", source: { source: "current" }, label: "현재 세팅" },
        null,
      ),
    ).toBe("첨부: 현재 세팅");
  });

  it("수정에서 그대로 두면 붙어 있는 세팅의 직업과 레벨을 적는다", () => {
    expect(buildShareStatus({ kind: "keep" }, attached)).toBe(
      "첨부된 세팅 유지 (방패병 · Lv.77)",
    );
  });

  it("수정에서 떼면 떼어진다고 알린다", () => {
    expect(buildShareStatus({ kind: "none" }, attached)).toBe(
      "수정하면 붙어 있던 세팅을 뗍니다.",
    );
  });

  it("새 글에서 붙이지 않았으면 비어 있다", () => {
    expect(buildShareStatus({ kind: "none" }, null)).toBe("");
  });
});

describe("BuildShareAttach", () => {
  it("새 글에서는 첨부 단추만 보인다", () => {
    const html = renderToStaticMarkup(
      <BuildShareAttach
        draft={{ kind: "none" }}
        onChange={vi.fn()}
        attached={null}
        disabled={false}
      />,
    );

    expect(html).toContain("내 세팅 첨부");
    expect(html).not.toContain("떼기");
    expect(html).not.toContain("그대로 두기");
  });

  it("세팅이 붙은 글을 수정하면 유지 상태로 시작하고 떼기와 다시 고르기를 준다", () => {
    const html = renderToStaticMarkup(
      <BuildShareAttach
        draft={{ kind: "keep" }}
        onChange={vi.fn()}
        attached={attached}
        disabled={false}
      />,
    );

    expect(html).toContain("첨부된 세팅 유지 (방패병 · Lv.77)");
    expect(html).toContain("떼기");
    expect(html).toContain("다시 고르기");
    expect(html).not.toContain("그대로 두기");
  });

  it("수정에서 세팅을 떼면 그대로 두기를 준다", () => {
    const html = renderToStaticMarkup(
      <BuildShareAttach
        draft={{ kind: "none" }}
        onChange={vi.fn()}
        attached={attached}
        disabled={false}
      />,
    );

    expect(html).toContain("그대로 두기");
    expect(html).toContain("내 세팅 첨부");
  });

  it("12px 미만 글씨를 쓰지 않는다", () => {
    const html = renderToStaticMarkup(
      <BuildShareAttach
        draft={{ kind: "pick", source: { source: "current" }, label: "현재 세팅" }}
        onChange={vi.fn()}
        attached={null}
        disabled={false}
      />,
    );

    expect(html).toContain("첨부: 현재 세팅");
    expect(html).not.toMatch(/text-\[(9|10|11)px\]/);
  });
});
