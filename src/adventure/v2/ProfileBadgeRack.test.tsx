// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileBadgeRack } from "./ProfileBadgeRack";
import type { ProfileShowcaseSlots } from "@/adventure/profile/profileShowcase";

const SLOTS: ProfileShowcaseSlots = [
  { kind: "achievement", achievementId: "combat_100" },
  { kind: "masteryTrophy", trophyId: "mastery:fish" },
  null,
];
const MASTERY = [
  { trophyId: "mastery:fish", title: "만경의 어탁", currentTier: "platinum" as const },
];

afterEach(() => {
  cleanup();
});

describe("다른 모험가에게 보이는 대표 트로피", () => {
  it("메달에 마우스를 올리면 트로피 이름과 등급, 설명이 뜨고 벗어나면 사라진다", () => {
    // Break caught: 무슨 트로피인지 알 길이 브라우저 기본 풍선(느리고 휴대폰에서는 안 뜸)뿐이다.
    render(
      <ProfileBadgeRack
        initialSlots={SLOTS}
        masteryTrophies={MASTERY}
        standOwned
        initialVisible
        owned={[]}
        editable={false}
      />,
    );

    expect(screen.queryByRole("tooltip")).toBeNull();
    const medal = screen.getByRole("button", { name: "만경의 어탁, 백금 · 도감 숙련" });
    fireEvent.pointerEnter(medal.parentElement!, { pointerType: "mouse" });
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("만경의 어탁");
    expect(tip.textContent).toContain("백금 · 도감 숙련");
    expect(tip.textContent).toContain("도감 숙련의 누적 기록으로 획득한 성장형 트로피입니다.");
    fireEvent.pointerLeave(medal.parentElement!, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("휴대폰에서는 메달을 누르면 설명이 뜨고 다시 누르면 닫힌다", () => {
    // Break caught: 마우스가 없는 기기에서는 트로피 이름을 볼 방법이 없다.
    render(
      <ProfileBadgeRack
        initialSlots={SLOTS}
        masteryTrophies={MASTERY}
        standOwned
        initialVisible
        owned={[]}
        editable={false}
      />,
    );

    const medal = screen.getByRole("button", { name: "백전, 10점" });
    fireEvent.click(medal);
    expect(screen.getByRole("tooltip").textContent).toContain("백전");
    fireEvent.click(medal);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("메달을 내 화면의 작은 메달보다 크게 그린다", () => {
    // Break caught: 전시한 트로피가 프로필에서 눈에 띄지 않는다.
    const view = render(
      <ProfileBadgeRack
        initialSlots={SLOTS}
        masteryTrophies={MASTERY}
        standOwned
        initialVisible
        owned={[]}
        editable={false}
      />,
    );
    const rack = screen.getByRole("region", { name: "대표 트로피" });
    expect(rack.querySelectorAll(".size-11.rounded-full").length).toBe(2);
    expect(rack.querySelector(".size-8.rounded-full")).toBeNull();
    view.unmount();

    // 내 화면(편집 가능)은 지금처럼 작은 메달이고, 누르면 전시대로 간다.
    const onOpenCabinet = vi.fn();
    render(
      <ProfileBadgeRack
        initialSlots={SLOTS}
        masteryTrophies={MASTERY}
        standOwned
        initialVisible
        owned={[]}
        editable
        onOpenCabinet={onOpenCabinet}
      />,
    );
    const ownRack = screen.getByRole("region", { name: "대표 트로피" });
    // 빈 칸(점선 원)은 세지 않는다.
    expect(ownRack.querySelectorAll(".size-8.shadow-sm").length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "백전 배지 편집" }));
    expect(onOpenCabinet).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
