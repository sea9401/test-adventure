import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TabBar } from "./TabBar";

describe("TabBar 모바일 폭", () => {
  it("스크롤 탭의 전체 길이가 부모 너비를 밀어내지 않는다", () => {
    const html = renderToStaticMarkup(
      <TabBar
        tabs={[
          { key: "one", label: "첫 번째" },
          { key: "two", label: "두 번째" },
          { key: "three", label: "세 번째" },
        ]}
        active="one"
        onChange={() => {}}
        ariaLabel="예시 탭"
        scrollable
      />,
    );

    expect(html).toContain("w-full min-w-0 max-w-full");
    expect(html).toContain("overflow-x-auto");
  });

  it.each(["sm", "md", "lg"] as const)(
    "%s 탭은 모바일에서 최소 40px 높이를 확보한다",
    (size) => {
      const html = renderToStaticMarkup(
        <TabBar
          tabs={[{ key: "one", label: "첫 번째" }]}
          active="one"
          onChange={() => {}}
          ariaLabel="예시 탭"
          size={size}
        />,
      );

      expect(html).toContain("min-h-10");
      expect(html).toContain("sm:min-h-0");
    },
  );
});

describe("TabBar 선택과 알림", () => {
  it("선택 탭은 선택 색 밑줄을, 알림은 접근 가능한 라벨을 사용한다", () => {
    const html = renderToStaticMarkup(
      <TabBar
        tabs={[
          { key: "home", label: "모험" },
          {
            key: "life",
            label: "생활",
            badge: "",
            badgeLabel: "처리 가능한 생활 항목 있음",
          },
        ]}
        active="home"
        onChange={() => {}}
        ariaLabel="메인 탭"
        variant="highlight"
      />,
    );

    expect(html).toContain("text-selected");
    expect(html).toContain("border-selected-line");
    expect(html).not.toContain("violet");
    expect(html).toContain("border-b-2");
    expect(html).toContain('aria-label="처리 가능한 생활 항목 있음"');
  });
});

describe("TabBar 점 표시", () => {
  it("점을 켠 탭에만 라벨이 붙은 작은 점을 그린다", () => {
    const html = renderToStaticMarkup(
      <TabBar
        tabs={[
          { key: "weapon", label: "무기" },
          { key: "armor", label: "갑옷", dot: true, dotLabel: "새 장비 있음" },
        ]}
        active="weapon"
        onChange={() => {}}
        ariaLabel="인벤토리 카테고리"
      />,
    );
    expect(html.match(/aria-label="새 장비 있음"/g)).toHaveLength(1);
    expect(html).toContain("bg-rose-500");
  });
});

describe("TabBar PC 좁은 칸", () => {
  it("desktopColumns를 주면 1024px 이상에서 가로 스크롤 대신 여러 줄 격자로 놓는다", () => {
    const html = renderToStaticMarkup(
      <TabBar
        tabs={["무기", "갑옷", "장갑", "신발", "반지", "목걸이", "재료", "소모품"].map((label) => ({
          key: label,
          label,
        }))}
        active="무기"
        onChange={() => {}}
        ariaLabel="분류"
        scrollable
        desktopColumns={4}
      />,
    );

    expect(html).toMatch(/role="tablist"[^>]*class="[^"]*lg:grid lg:grid-cols-4 lg:overflow-visible/);
    expect(html.match(/lg:text-center/g)).toHaveLength(8);
  });
});
