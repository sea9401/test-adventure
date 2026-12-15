// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LifeMajorView } from "./lifeMajor";
import { LifeMajorBadge } from "./LifeMajorBadge";
import { LifeMajorCard } from "./LifeMajorCard";

const NOW = Date.parse("2026-10-11T12:00:00+09:00");

function activity(id: LifeMajorView["activities"][number]["id"], name: string, overrides: Partial<LifeMajorView["activities"][number]> = {}) {
  return {
    id,
    name,
    level: 100,
    eligible: true,
    role: null,
    masteryXp: 0,
    stage: 0,
    stageXpInto: 0,
    stageXpForNext: 1000,
    capped: false,
    grandGrade: 0,
    grandXpInto: 0,
    grandXpForNext: 48_020,
    effectText: null,
    productName: id === "cooking" ? null : `명장 ${name}`,
    productChancePct: 0,
    productsEarned: 0,
    ...overrides,
  };
}

function view(overrides: Partial<LifeMajorView> = {}): LifeMajorView {
  return {
    renown: 0,
    major: null,
    minor: null,
    nextChangeAt: null,
    crafting: { catalystUnlocked: false, requiredStage: 3, alloy: 0, wood: 0, catalysts: 0 },
    activities: [
      activity("farming", "농사"),
      activity("woodcutting", "벌목", { level: 62, eligible: false }),
      activity("mining", "채광"),
      activity("fishing", "낚시"),
      activity("cooking", "요리", { level: 40, eligible: false }),
    ],
    ...overrides,
  };
}

let current: LifeMajorView;
let posted: unknown[];

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  current = view();
  posted = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v2/life-major/catalyst") {
        const body = JSON.parse(String(init?.body));
        posted.push({ catalyst: body });
        current = { ...current, crafting: { ...current.crafting, alloy: 0, wood: 0, catalysts: body.quantity } };
        return new Response(JSON.stringify({ ok: true, crafted: body.quantity, view: current }), { status: 200 });
      }
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        posted.push(body);
        current = view({ major: body.major, minor: body.minor });
        return new Response(JSON.stringify({ ok: true, view: current }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, ...current }), { status: 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("생활 전공 카드", () => {
  it("Lv.100 생활이 없으면 잠금 안내를 보여 준다", async () => {
    current = view({
      activities: view().activities.map((entry) => ({ ...entry, level: 70, eligible: false })),
    });
    render(<LifeMajorCard />);
    await screen.findByText(/Lv\.100을 달성한 생활이 생기면/);
    expect(screen.queryByRole("button", { name: "전공 저장" })).toBeNull();
  });

  it("Lv.100 생활만 고를 수 있고 처음 지정은 바로 저장한다", async () => {
    render(<LifeMajorCard />);
    const major = (await screen.findByLabelText("주전공")) as HTMLSelectElement;
    const options = Array.from(major.options).map((option) => option.textContent);
    expect(options).toEqual(["선택 안 함", "농사", "채광", "낚시"]);
    fireEvent.change(major, { target: { value: "mining" } });
    fireEvent.change(screen.getByLabelText("부전공"), { target: { value: "farming" } });
    fireEvent.click(screen.getByRole("button", { name: "전공 저장" }));
    await waitFor(() => expect(posted).toEqual([{ major: "mining", minor: "farming" }]));
  });

  it("전공을 바꿔도 명장 단계가 남는다는 것과 변경 주기를 미리 알려 준다", async () => {
    render(<LifeMajorCard />);
    await screen.findByLabelText("주전공");
    expect(screen.getByText(/전공을 바꿔도 쌓은 명장 단계는 생활별로 남습니다/)).toBeTruthy();
    expect(screen.getByText(/1일 동안 다시 바꿀 수 없습니다/)).toBeTruthy();
  });

  it("명장 요리를 어디서 어떤 조건으로 만드는지 알려 준다", async () => {
    render(<LifeMajorCard />);
    await screen.findByLabelText("주전공");
    expect(screen.getByText(/요리 주전공 명장 3단계부터 주방의 명장 요리 탭에서 만듭니다/)).toBeTruthy();
  });

  it("변경 대기 중이면 다음 변경 시각을 보여 주고 저장 버튼을 막는다", async () => {
    current = view({ major: "farming", nextChangeAt: NOW + 3 * 86_400_000 });
    render(<LifeMajorCard />);
    await screen.findByText(/다음 변경 가능/);
    fireEvent.change(screen.getByLabelText("주전공"), { target: { value: "mining" } });
    expect((screen.getByRole("button", { name: "전공 저장" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("전공 생활의 명장 단계와 효과·산물 확률을 보여 준다", async () => {
    current = view({
      major: "mining",
      activities: view().activities.map((entry) =>
        entry.id === "mining"
          ? {
              ...entry,
              role: "major" as const,
              stage: 3,
              effectText: "추가 광석 확률 +3%p",
              productChancePct: 0.95,
              productsEarned: 1_234,
            }
          : entry,
      ),
    });
    const { container } = render(<LifeMajorCard />);
    await screen.findByText("명장 3단계");
    expect(screen.getByText("추가 광석 확률 +3%p")).toBeTruthy();
    expect(screen.getByText(/명장 채광 확률 0\.95%/)).toBeTruthy();
    expect(screen.getByText(/누적 1,234개/)).toBeTruthy();
    expect(container.innerHTML).toContain("ui-surface-card");
    expect(container.innerHTML).not.toMatch(/bg-[a-z]+-\d+\/\d+/);
  });
});

describe("단련 촉매 제작", () => {
  it("채광 주전공 3단계 이상이면 재료와 함께 제작 버튼을 보여 준다", async () => {
    current = view({
      major: "mining",
      crafting: { catalystUnlocked: true, requiredStage: 3, alloy: 4, wood: 1, catalysts: 0 },
    });
    render(<LifeMajorCard />);
    await screen.findByText("단련 촉매");
    expect(screen.getByText("명장 합금 4 · 명장 목재 1 · 보유 촉매 0")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "1개" }));
    await waitFor(() => expect(posted).toEqual([{ catalyst: { quantity: 1 } }]));
    await screen.findByText("명장 합금 0 · 명장 목재 0 · 보유 촉매 1");
  });

  it("여러 개를 요청 한 번으로 만든다(건의 #968)", async () => {
    current = view({
      major: "mining",
      crafting: { catalystUnlocked: true, requiredStage: 3, alloy: 61, wood: 40, catalysts: 0 },
    });
    render(<LifeMajorCard />);
    // 합금 61개면 30개까지다.
    await screen.findByRole("button", { name: "최대 30개" });
    fireEvent.change(screen.getByRole("spinbutton", { name: "단련 촉매 제작 수량" }), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "30개 제작" }));
    await screen.findByText("단련 촉매 30개를 만들었습니다.");
    expect(posted).toEqual([{ catalyst: { quantity: 30 } }]);
  });

  it.each([
    ["요청 제한", { error: "rate_limited", retryAfterSec: 20 }, 429, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."],
    ["모르는 오류", { error: "unknown" }, 500, "단련 촉매를 만들지 못했습니다."],
  ])("제작 실패(%s)를 전공 저장 실패로 알리지 않는다(건의 #968)", async (_label, body, status, text) => {
    current = view({
      major: "mining",
      crafting: { catalystUnlocked: true, requiredStage: 3, alloy: 4, wood: 1, catalysts: 0 },
    });
    render(<LifeMajorCard />);
    const make = await screen.findByRole("button", { name: "1개" });
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, ...body }), { status }));
    fireEvent.click(make);
    await screen.findByText(text);
    expect(screen.queryByText(/전공을 저장하지 못했습니다/)).toBeNull();
  });

  it("재료가 모자라면 버튼을 막고, 조건 미달이면 제작 조건만 안내한다", async () => {
    current = view({
      major: "mining",
      crafting: { catalystUnlocked: true, requiredStage: 3, alloy: 1, wood: 1, catalysts: 0 },
    });
    render(<LifeMajorCard />);
    expect(((await screen.findByRole("button", { name: "1개" })) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    current = view({ major: "mining" });
    render(<LifeMajorCard />);
    await screen.findByText("단련 촉매");
    expect(screen.getByText(/채광 주전공 명장 3단계부터 이곳에서 만듭니다/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "1개" })).toBeNull();
  });
});

describe("활동 화면 전공 표시", () => {
  it("전공 생활이면 역할과 명장 단계를 한 줄로 보여 준다", async () => {
    current = view({
      major: "mining",
      activities: view().activities.map((entry) =>
        entry.id === "mining" ? { ...entry, role: "major" as const, stage: 3, effectText: "추가 광석 확률 +3%p" } : entry,
      ),
    });
    render(<LifeMajorBadge activity="mining" />);
    await screen.findByText(/주전공 · 명장 3단계/);
  });

  it("Lv.100인데 주전공이 비어 있으면 고를 수 있다고 알리고 생활 기록으로 보낸다", async () => {
    render(<LifeMajorBadge activity="farming" />);
    await screen.findByText("Lv.100 달성 · 주전공으로 고를 수 있습니다");
    expect(screen.getByRole("link", { name: "전공 고르기" }).getAttribute("href")).toBe("/character/life");
  });

  it("주전공만 정했으면 다른 Lv.100 생활에 부전공으로 고를 수 있다고 알린다", async () => {
    current = view({
      major: "mining",
      activities: view().activities.map((entry) =>
        entry.id === "mining" ? { ...entry, role: "major" as const } : entry,
      ),
    });
    render(<LifeMajorBadge activity="farming" />);
    await screen.findByText("Lv.100 달성 · 부전공으로 고를 수 있습니다");
  });

  it("주전공과 부전공이 다 찼으면 전공이 아닌 생활에는 그리지 않는다", async () => {
    current = view({ major: "mining", minor: "fishing" });
    const { container } = render(<LifeMajorBadge activity="farming" />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
  });

  it("Lv.100이 아닌 생활에는 그리지 않는다", async () => {
    const { container } = render(<LifeMajorBadge activity="woodcutting" />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
  });
});

describe("거장 등급 표시", () => {
  const grandMining = () =>
    view({
      major: "mining",
      activities: view().activities.map((entry) =>
        entry.id === "mining"
          ? {
              ...entry,
              role: "major" as const,
              stage: 10,
              capped: true,
              grandGrade: 3,
              grandXpInto: 12_005,
              grandXpForNext: 48_020,
            }
          : entry,
      ),
    });

  it("전공 카드는 명장 10단계 뒤 거장 등급과 다음 등급까지의 진행도를 보여 준다", async () => {
    current = grandMining();
    render(<LifeMajorCard />);
    await screen.findByText("명장 10단계 · 거장 3등급");
    expect(screen.getByText("다음 등급까지 12,005 / 48,020")).toBeTruthy();
    expect(screen.getByText("거장 등급")).toBeTruthy();
    // 부전공도 거장 등급이 오른다는 점을 설명에 밝힌다(건의 #908).
    expect(
      screen.getByText(/주전공과 부전공 모두 경험치가 쌓여 거장 등급이 상한 없이 오릅니다/),
    ).toBeTruthy();
  });

  it("10단계 전에는 거장 등급을 표시하지 않는다", async () => {
    current = view({
      major: "mining",
      activities: view().activities.map((entry) =>
        entry.id === "mining" ? { ...entry, role: "major" as const, stage: 4 } : entry,
      ),
    });
    render(<LifeMajorCard />);
    await screen.findByText("명장 4단계");
    expect(screen.queryByText(/다음 등급까지/)).toBeNull();
  });

  it("생활 화면 상단 줄에도 거장 등급이 붙는다", async () => {
    current = grandMining();
    render(<LifeMajorBadge activity="mining" />);
    await screen.findByText("주전공 · 명장 10단계 · 거장 3등급");
  });
});

describe("생활 명성과 편의 해금 표시", () => {
  it("명성과 편의 네 가지의 열림 여부를 보여 준다", async () => {
    current = view({ renown: 12, major: "mining" });
    render(<LifeMajorCard />);
    await screen.findByText("생활 명성 12");
    const perks = screen.getByRole("list", { name: "편의 해금" });
    const rows = within(perks).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain("정산하고 다시 시작");
    expect(rows[0].textContent).toContain("열림");
    expect(rows[1].textContent).toContain("수확하고 다시 심기");
    expect(rows[1].textContent).toContain("열림");
    expect(rows[2].textContent).toContain("대량 처리");
    expect(rows[2].textContent).toContain("명성 20");
    expect(rows[3].textContent).toContain("생활 한 번에 정산");
    expect(rows[3].textContent).toContain("명성 30");
  });
});
