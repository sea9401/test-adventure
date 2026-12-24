// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StormExpeditionAutoplayPlan } from "./stormExpeditionAutoplayPolicy";
import { StormExpeditionAutoPlanDialog } from "./StormExpeditionAutoPlanDialog";

const plan: StormExpeditionAutoplayPlan = {
  version: 1,
  mode: "normal",
  outerRouteId: "gale",
  middleRouteId: "thunder",
  guardianRouteId: "wreckage",
  boonStrategy: "offense",
};

afterEach(cleanup);

describe("StormExpeditionAutoPlanDialog", () => {
  it("모드·세 구간 항로·축복 전략과 패배 경고를 한 번에 설정한다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoPlanDialog
        open
        value={plan}
        attemptsLeft={2}
        busy={false}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain("일괄 진행 설정");
    expect(html).toContain("실전");
    expect(html).toContain("연습");
    expect(html).toContain("외곽 항로");
    expect(html).toContain("중층 항로");
    expect(html).toContain("수호자 항로");
    expect(html).toContain("칼바람");
    expect(html).toContain("뇌운");
    expect(html).toContain("잔해");
    expect(html).toContain("공격 우선");
    expect(html).toContain("생존 우선");
    expect(html).toContain("자원 우선");
    expect(html).toContain("패배하면 임시 전리품을 모두 잃으며 자동 귀환하지 않습니다.");
    expect(html).toContain("일괄 진행 시작");
    expect(html).toContain("min-h-11");
  });

  it("현재 계획을 aria-pressed로 표시한다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoPlanDialog open value={plan} attemptsLeft={2} busy={false} onChange={vi.fn()} onSubmit={vi.fn()} onClose={vi.fn()} />,
    );
    expect(html).toMatch(/aria-label="외곽 항로 칼바람" aria-pressed="true"/);
    expect(html).toMatch(/aria-label="중층 항로 뇌운" aria-pressed="true"/);
    expect(html).toMatch(/aria-label="수호자 항로 잔해" aria-pressed="true"/);
    expect(html).toMatch(/aria-label="축복 전략 공격 우선" aria-pressed="true"/);
  });

  it("위험 이벤트별 수락과 지나치기를 설정한다", () => {
    const onChange = vi.fn();
    render(
      <StormExpeditionAutoPlanDialog open value={plan} attemptsLeft={2} busy={false} onChange={onChange} onSubmit={vi.fn()} onClose={vi.fn()} />,
    );

    expect(screen.getByText("위험 이벤트")).toBeTruthy();
    expect(screen.getByText("균열 상자")).toBeTruthy();
    expect(screen.getByRole("button", { name: "균열 상자 지나치기" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "균열 상자 수락" }));

    expect(onChange).toHaveBeenCalledWith({
      ...plan,
      riskEventDecisions: { rift_cache: "accept" },
    });
  });

  it("진행 중 이미 방문한 항로는 현재 경로로 고정하고 남은 항로만 바꿀 수 있다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoPlanDialog
        open
        value={plan}
        lockedMode="normal"
        visitedNodeIds={["wreckage_outer", "supply", "gale_middle"]}
        attemptsLeft={2}
        busy={false}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toMatch(/aria-label="외곽 항로 잔해" aria-pressed="true"[^>]* disabled=""/);
    expect(html).toMatch(/aria-label="중층 항로 칼바람" aria-pressed="true"[^>]* disabled=""/);
    expect(html).not.toMatch(/aria-label="수호자 항로 잔해"[^>]* disabled=""/);
  });

  it("입장 횟수가 없으면 실전만 비활성화하고 연습은 유지한다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoPlanDialog open value={plan} attemptsLeft={0} busy={false} onChange={vi.fn()} onSubmit={vi.fn()} onClose={vi.fn()} />,
    );
    expect(html).toMatch(/aria-label="실전 모드"[^>]* disabled=""/);
    expect(html).not.toMatch(/aria-label="연습 모드"[^>]* disabled=""/);
  });

  it("이미 진행 중인 실전 원정은 남은 입장 횟수가 없어도 일괄 진행할 수 있다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoPlanDialog
        open
        value={plan}
        lockedMode="normal"
        visitedNodeIds={["gale_outer"]}
        attemptsLeft={0}
        busy={false}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain("일괄 진행 시작");
    expect(html).not.toMatch(/disabled=""[^>]*>일괄 진행 시작<\/button>/);
  });

  it("진행 중인 연습 원정에서는 연습 모드를 표시하고 모드 변경을 막는다", () => {
    const html = renderToStaticMarkup(
      <StormExpeditionAutoPlanDialog
        open
        value={plan}
        lockedMode="practice"
        attemptsLeft={2}
        busy={false}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toMatch(/aria-label="실전 모드" aria-pressed="false"[^>]* disabled=""/);
    expect(html).toMatch(/aria-label="연습 모드" aria-pressed="true"[^>]* disabled=""/);
    expect(html).toContain("진행 중인 원정에서는 모드를 변경할 수 없습니다.");
  });

  it("진행 중인 원정의 고정 모드를 제출 값에도 적용한다", () => {
    const onSubmit = vi.fn();
    render(
      <StormExpeditionAutoPlanDialog
        open
        value={plan}
        lockedMode="practice"
        attemptsLeft={2}
        busy={false}
        onChange={vi.fn()}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "일괄 진행 시작" }));

    expect(onSubmit).toHaveBeenCalledWith({ ...plan, mode: "practice" });
  });

  it("닫힌 상태에서는 아무것도 렌더하지 않는다", () => {
    expect(renderToStaticMarkup(
      <StormExpeditionAutoPlanDialog open={false} value={plan} attemptsLeft={2} busy={false} onChange={vi.fn()} onSubmit={vi.fn()} onClose={vi.fn()} />,
    )).toBe("");
  });

  it("실전 입장이 두 번 이상 남았을 때만 이어서 진행할지 고른다", () => {
    const onChange = vi.fn();
    const props = { open: true, busy: false, onChange, onSubmit: vi.fn(), onClose: vi.fn() };
    const { rerender } = render(<StormExpeditionAutoPlanDialog {...props} value={plan} attemptsLeft={3} />);
    fireEvent.click(screen.getByRole("button", { name: "남은 3회 모두" }));
    expect(onChange).toHaveBeenCalledWith({ ...plan, repeatRemaining: true });
    rerender(<StormExpeditionAutoPlanDialog {...props} value={plan} attemptsLeft={1} />);
    expect(screen.queryByText("진행 횟수")).toBeNull();
    rerender(<StormExpeditionAutoPlanDialog {...props} value={plan} lockedMode="normal" attemptsLeft={1} />);
    expect(screen.getByRole("button", { name: "이번 원정과 남은 1회" })).toBeTruthy();
    rerender(<StormExpeditionAutoPlanDialog {...props} value={{ ...plan, mode: "practice" }} attemptsLeft={3} />);
    expect(screen.queryByText("진행 횟수")).toBeNull();
  });
});
