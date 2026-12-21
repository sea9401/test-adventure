// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SantaRaidContent, santaRaidAmount } from "./V2SantaRaidView";
import {
  SANTA_RAID_ENDS_AT,
  SANTA_RAID_STARTS_AT,
  type SantaRaidAttackResult,
  type SantaRaidState,
} from "../data/v2/santaRaid";

vi.mock("./GameStateProvider", () => ({
  useGameIdentityState: () => ({ viewerGender: "male1", viewerName: "모험가" }),
}));
vi.mock("./GameStateRefreshContext", () => ({ useRefreshGameState: () => vi.fn() }));

const EOK = 100_000_000;
const state: SantaRaidState = {
  ok: true,
  phase: "active",
  startsAt: SANTA_RAID_STARTS_AT,
  endsAt: SANTA_RAID_ENDS_AT,
  raid: {
    stage: 3,
    hp: 48.6 * EOK,
    maxHp: 150 * EOK,
    myDamage: 9_876_543_210,
    attacksRemaining: 2,
    participantCount: 171,
    sacksEarned: 2,
  },
};

afterEach(cleanup);

describe("가짜 산타 토벌 화면", () => {
  it("단계·체력·내 기록과 기간을 보여 주고 공격을 누를 수 있다", () => {
    const onAttack = vi.fn();
    render(<SantaRaidContent state={state} busy={false} onAttack={onAttack} />);
    expect(screen.getByText("3단계 가짜 산타")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(String(48.6 * EOK));
    expect(screen.getByText("48.6억 / 150억")).toBeTruthy();
    expect(screen.getByText("171명")).toBeTruthy();
    expect(screen.getByText("98.7억")).toBeTruthy();
    expect(screen.getByText("2개")).toBeTruthy();
    expect(screen.getByText("12월 24일 18시 ~ 1월 3일 밤")).toBeTruthy();
    expect(
      screen.getByRole("img", { name: "선물 주머니를 메고 달아나는 가짜 산타" }).getAttribute("src"),
    ).toContain("fake-santa.webp");
    fireEvent.click(screen.getByRole("button", { name: "공격 · 오늘 2/3회 남음" }));
    expect(onAttack).toHaveBeenCalledTimes(1);
  });

  it("주머니에서 나오는 보상과 확률을 모두 적는다", () => {
    render(<SantaRaidContent state={state} busy={false} onAttack={() => {}} />);
    expect(screen.getByText(/스태미나 회복약 10개와 아래 보상 중 하나/)).toBeTruthy();
    expect(screen.getByText("마법부여서 2장")).toBeTruthy();
    expect(screen.getByText("칭호 ‘선물을 되찾은 모험가’")).toBeTruthy();
    expect(screen.getByText("마법부여서 1장")).toBeTruthy();
    expect(screen.getByText("숙련 증서 130개")).toBeTruthy();
    expect(screen.getAllByText("14%")).toHaveLength(2);
    expect(screen.getAllByText("6%")).toHaveLength(3);
    expect(screen.getAllByText("20%")).toHaveLength(1);
    expect(screen.getAllByText("18%")).toHaveLength(1);
    expect(screen.getAllByText("12%")).toHaveLength(1);
    expect(screen.getAllByText("3%")).toHaveLength(1);
    expect(screen.getAllByText("1%")).toHaveLength(1);
    expect(screen.queryByText(/지원권/)).toBeNull();
  });

  it.each(["pending", "ended"] as const)("%s 상태에서는 공격할 수 없다", (phase) => {
    render(<SantaRaidContent state={{ ...state, phase }} busy={false} onAttack={() => {}} />);
    expect((screen.getByRole("button", { name: /공격/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(
      screen.getByText(phase === "pending" ? "12월 24일 18시에 시작합니다." : /가짜 산타 토벌이 끝났습니다/),
    ).toBeTruthy();
  });

  it("오늘 횟수를 다 쓰면 공격 버튼을 잠근다", () => {
    render(
      <SantaRaidContent
        state={{ ...state, raid: { ...state.raid, attacksRemaining: 0 } }}
        busy={false}
        onAttack={() => {}}
      />,
    );
    expect((screen.getByRole("button", { name: "오늘 공격 완료" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("공격 결과에 피해와 받은 주머니 수를 적는다", () => {
    const lastAttack = {
      ok: true, damageDealt: 5_230_000_000, stagesCleared: 1, sacksGranted: 3, stage: 4, hp: 1, maxHp: 2,
      replay: {},
    } as unknown as SantaRaidAttackResult;
    render(<SantaRaidContent state={state} busy={false} onAttack={() => {}} lastAttack={lastAttack} />);
    expect(screen.getByText("5,230,000,000 피해 · 1단계 처치")).toBeTruthy();
    expect(screen.getByText("산타의 선물 주머니 3개가 우편함에 도착했습니다.")).toBeTruthy();
  });

  it("큰 수는 만·억 단위로 줄여 적는다", () => {
    expect(santaRaidAmount(0)).toBe("0");
    expect(santaRaidAmount(9_999)).toBe("9,999");
    expect(santaRaidAmount(34_556_639)).toBe("3,455만");
    expect(santaRaidAmount(99_999_999)).toBe("9,999만");
    expect(santaRaidAmount(50 * EOK)).toBe("50억");
    expect(santaRaidAmount(1_234 * EOK + 56_000_000)).toBe("1,234.5억");
  });
});
