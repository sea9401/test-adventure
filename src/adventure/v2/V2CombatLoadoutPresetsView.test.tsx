// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SURFACE_CARD } from "@/components/ui/surfaces";
import { LOADOUT_CHANGED_EVENT } from "./useActivePresetRefresh";

// 룬 칸 줄은 미개척지가 켜진 운영 설정에서만 가진 룬을 읽는다.
vi.mock("@/adventure/data/v2/coreLoopConfig", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/adventure/data/v2/coreLoopConfig")>()),
  V2_UNEXPLORED: true,
}));
import type { CombatLoadoutPreset } from "@/adventure/data/v2/combatLoadoutPresets";
import {
  CombatLoadoutPresetList,
  type CombatLoadoutSpSummary,
  V2CombatLoadoutPresetsView,
  applyResultMessage,
  firstEmptyPresetSlot,
  linkBreakNote,
} from "./V2CombatLoadoutPresetsView";

const saved: CombatLoadoutPreset = {
  name: "보스 사냥",
  savedAt: "2026-08-12T01:02:03.000Z",
  skills: ["v2c_warrior_strike", "v2c_warrior_might"],
  pattern: {
    blocks: [
      {
        condition: { kind: "always" },
        action: { kind: "skill", skillId: "v2c_warrior_strike" },
      },
      {
        condition: { kind: "self_hp", op: "below", pct: 50 },
        action: { kind: "role", role: "heal" },
      },
      {
        condition: { kind: "enemy_hp", op: "below", pct: 25 },
        action: { kind: "role", role: "main_attack" },
      },
    ],
  },
  equipment: {
    weapon: "w",
    armor: "a",
    gloves: "g",
    boots: "b",
    ring: "r",
    necklace: "n",
  },
};

const noop = vi.fn();

function renderList(
  presets: Array<CombatLoadoutPreset | null>,
  activeSlot: number | null = null,
  sp: CombatLoadoutSpSummary | null = null,
  slotLimit = 10,
) {
  return renderToStaticMarkup(
    <CombatLoadoutPresetList
      presets={presets}
      slotLimit={slotLimit}
      baseSlots={10}
      activeSlot={activeSlot}
      sp={sp}
      busySlot={null}
      draftName=""
      onDraftNameChange={noop}
      onSave={noop}
      onApply={noop}
      onDelete={noop}
      onOverwrite={noop}
      onRename={noop}
      onMove={noop}
      onLink={noop}
    />,
  );
}

afterEach(cleanup);

describe("첫 빈 프리셋 칸", () => {
  it("비어 있는 첫 칸 번호를 돌려준다", () => {
    expect(firstEmptyPresetSlot([saved, null, saved, null, null])).toBe(1);
  });

  it("열 칸이 모두 차면 null", () => {
    expect(firstEmptyPresetSlot(Array.from({ length: 10 }, () => saved))).toBeNull();
  });
});

describe("통합 전투 프리셋 화면", () => {
  it("저장 카드 하나와 저장된 프리셋 행을 보여 주고 빈 칸은 개수로 접는다", () => {
    const html = renderList([null, saved, null, null, null], 1);

    expect(html).toContain("현재 세팅 저장");
    expect(html).toContain("보스 사냥");
    expect(html).toContain("적용 중");
    expect(html).toContain("스킬 2 · 패턴 3 · 장비 6/6");
    expect(html).toContain("빈 칸 9개");
    expect(html).not.toContain("빈 프리셋");
    expect(html).toContain('aria-label="보스 사냥 프리셋 적용"');
    expect(html).toContain('aria-label="보스 사냥 프리셋을 현재 세팅으로 덮어쓰기"');
    expect(html).toContain('aria-label="보스 사냥 프리셋 삭제"');
  });

  it("최대 SP와 현재 장착 SP, 프리셋별 사용 SP를 보여 준다", () => {
    const container = document.createElement("div");
    container.innerHTML = renderList([saved, saved, null], null, {
      budget: 1200,
      currentUsed: 1100,
      presetUsed: [1150, 1300, null],
    });
    const text = container.textContent ?? "";

    expect(text).toContain("장착 SP 1,100 / 최대 1,200");
    expect(text).toContain("스킬 2 · SP 1,150/1,200 · 패턴 3 · 장비 6/6");
    expect(text).toContain("SP 1,300/1,200 (100 초과)");
  });

  it("건의 #981: 늘 함께 적용되는 생활 스킬은 프리셋 스킬 개수에서 뺀다", () => {
    const html = renderList([
      {
        ...saved,
        skills: ["v2c_survivor_baitcraft", "v2c_cook_prepwork", ...saved.skills],
      },
    ]);

    expect(html).toContain("스킬 2 · 패턴 3 · 장비 6/6");
  });

  it("SP 정보가 없으면 SP 표기를 생략한다", () => {
    const html = renderList([saved], null, null);

    expect(html).not.toContain("SP");
  });

  it("저장된 프리셋이 없으면 빈 상태를 안내한다", () => {
    const html = renderList([null, null, null, null, null]);

    expect(html).toContain("저장한 프리셋이 없습니다");
    expect(html).not.toContain("빈 칸 10개");
  });

  it("열 칸이 모두 차면 저장을 막고 덮어쓰기·삭제를 안내한다", () => {
    const html = renderList(Array.from({ length: 10 }, () => saved));
    const container = document.createElement("div");
    container.innerHTML = html;
    const saveButton = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("현재 세팅 저장"),
    );

    expect(saveButton?.disabled).toBe(true);
    expect(html).toContain("빈 칸이 없습니다. 아래 프리셋을 덮어쓰거나 삭제하세요.");
    expect(html).toContain("모험 지원권 이용 중에는 10칸이 더 열립니다.");
    expect(html).toContain('aria-label="보스 사냥 프리셋을 현재 세팅으로 덮어쓰기"');
  });

  it("지원권 이용 중에는 스무 칸 기준으로 빈 칸을 세고 열한 번째 칸에 저장할 수 있다", () => {
    const presets = Array.from({ length: 20 }, (_, slot) => (slot < 10 ? saved : null));
    const html = renderList(presets, null, null, 20);
    const container = document.createElement("div");
    container.innerHTML = html;
    const saveButton = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("현재 세팅 저장"),
    );

    expect(firstEmptyPresetSlot(presets, 20)).toBe(10);
    expect(saveButton?.disabled).toBe(false);
    expect(html).toContain("빈 칸 10개");
    expect(html).not.toContain("모험 지원권 이용 중에는");
    expect(html).not.toContain("잠김");
  });

  it("지원권이 끝난 추가 칸의 프리셋은 잠김으로 보이고 삭제만 남는다", () => {
    const presets: Array<CombatLoadoutPreset | null> = Array.from({ length: 20 }, () => null);
    presets[0] = saved;
    presets[12] = { ...saved, name: "잠긴 세팅" };
    const html = renderList(presets);

    expect(html).toContain("잠김");
    expect(html).toContain("모험 지원권 이용 중에만 쓸 수 있는 칸입니다.");
    expect(html).toContain('aria-label="잠긴 세팅 프리셋 삭제"');
    expect(html).not.toContain('aria-label="잠긴 세팅 프리셋 적용"');
    expect(html).not.toContain('aria-label="잠긴 세팅 프리셋을 현재 세팅으로 덮어쓰기"');
    expect(html).not.toContain('aria-label="잠긴 세팅 프리셋 이름 변경"');
    expect(html).toContain('aria-label="보스 사냥 프리셋 적용"');
    // 잠긴 칸은 빈 칸 계산에 넣지 않는다(기본 열 칸 중 하나만 씀).
    expect(html).toContain("빈 칸 9개");
  });

  it("카드와 중첩 요약에 공용 불투명 surface를 사용한다", () => {
    const html = renderList([null, saved, null, null, null]);

    expect(html).toContain(SURFACE_CARD.split(" ")[0]);
    expect(html).not.toMatch(/bg-[^\s"]+\/40/);
  });
});

describe("프리셋 이름 변경", () => {
  function renderInteractive(onRename = vi.fn()) {
    render(
      <CombatLoadoutPresetList
        presets={[null, saved]}
        activeSlot={null}
        sp={null}
        busySlot={null}
        draftName=""
        onDraftNameChange={noop}
        onSave={noop}
        onApply={noop}
        onDelete={noop}
        onOverwrite={noop}
        onRename={onRename}
        onMove={noop}
        onLink={noop}
      />,
    );
    return onRename;
  }

  it("이름 변경을 누르면 현재 이름이 채워진 입력칸이 열리고 저장하면 새 이름을 넘긴다", () => {
    const onRename = renderInteractive();

    fireEvent.click(screen.getByRole("button", { name: "보스 사냥 프리셋 이름 변경" }));
    const input = screen.getByRole("textbox", { name: "보스 사냥 프리셋 새 이름" });
    expect((input as HTMLInputElement).value).toBe("보스 사냥");

    fireEvent.change(input, { target: { value: "필드 사냥" } });
    fireEvent.click(screen.getByRole("button", { name: "이름 저장" }));

    expect(onRename).toHaveBeenCalledWith(1, "필드 사냥");
    expect(screen.queryByRole("textbox", { name: "보스 사냥 프리셋 새 이름" })).toBeNull();
  });

  it("엔터로 저장하고 Esc로 취소한다", () => {
    const onRename = renderInteractive();

    fireEvent.click(screen.getByRole("button", { name: "보스 사냥 프리셋 이름 변경" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "보스 사냥 프리셋 새 이름" }), {
      key: "Escape",
    });
    expect(screen.queryByRole("textbox", { name: "보스 사냥 프리셋 새 이름" })).toBeNull();
    expect(onRename).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "보스 사냥 프리셋 이름 변경" }));
    const input = screen.getByRole("textbox", { name: "보스 사냥 프리셋 새 이름" });
    fireEvent.change(input, { target: { value: "레이드" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRename).toHaveBeenCalledWith(1, "레이드");
  });

  it("빈 이름이나 같은 이름이면 저장 버튼을 막는다", () => {
    renderInteractive();

    fireEvent.click(screen.getByRole("button", { name: "보스 사냥 프리셋 이름 변경" }));
    const submit = screen.getByRole("button", { name: "이름 저장" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByRole("textbox", { name: "보스 사냥 프리셋 새 이름" }), {
      target: { value: "   " },
    });
    expect(submit.disabled).toBe(true);
  });
});

describe("프리셋 순서 바꾸기", () => {
  const named = (name: string): CombatLoadoutPreset => ({ ...saved, name });

  function renderMovable(presets: Array<CombatLoadoutPreset | null>) {
    const onMove = vi.fn();
    render(
      <CombatLoadoutPresetList
        presets={presets}
        activeSlot={null}
        sp={null}
        busySlot={null}
        draftName=""
        onDraftNameChange={noop}
        onSave={noop}
        onApply={noop}
        onDelete={noop}
        onOverwrite={noop}
        onRename={noop}
        onMove={onMove}
        onLink={noop}
      />,
    );
    return onMove;
  }
  const button = (name: string) =>
    screen.getByRole("button", { name }) as HTMLButtonElement;

  it("위·아래 버튼이 칸 번호와 방향을 넘기고 양 끝에서는 막힌다", () => {
    const onMove = renderMovable([null, named("첫째"), null, named("둘째"), named("셋째")]);

    expect(button("첫째 프리셋 위로 이동").disabled).toBe(true);
    expect(button("셋째 프리셋 아래로 이동").disabled).toBe(true);
    fireEvent.click(button("둘째 프리셋 위로 이동"));
    fireEvent.click(button("첫째 프리셋 아래로 이동"));

    expect(onMove.mock.calls).toEqual([
      [3, "up"],
      [1, "down"],
    ]);
  });

  it("옮길 상대가 없는 프리셋 하나와 잠긴 프리셋에는 버튼을 두지 않는다", () => {
    const presets: Array<CombatLoadoutPreset | null> = Array.from({ length: 20 }, () => null);
    presets[0] = named("하나");
    presets[12] = named("잠긴 세팅");
    renderMovable(presets);

    expect(screen.queryByRole("button", { name: /이동$/ })).toBeNull();
  });

  it("쓸 수 있는 마지막 프리셋은 잠긴 프리셋이 아래에 있어도 더 내려가지 않는다", () => {
    const presets: Array<CombatLoadoutPreset | null> = Array.from({ length: 20 }, () => null);
    presets[0] = named("하나");
    presets[1] = named("둘");
    presets[12] = named("잠긴 세팅");
    renderMovable(presets);

    expect(button("둘 프리셋 아래로 이동").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "잠긴 세팅 프리셋 위로 이동" })).toBeNull();
  });

  it("이름을 바꾸는 동안에는 입력칸이 다른 프리셋에 붙지 않게 순서를 막는다", () => {
    renderMovable([named("첫째"), named("둘째")]);

    fireEvent.click(button("첫째 프리셋 이름 변경"));
    expect(button("둘째 프리셋 위로 이동").disabled).toBe(true);

    fireEvent.click(button("취소"));
    expect(button("둘째 프리셋 위로 이동").disabled).toBe(false);
  });
});

describe("스킬·패턴 프리셋 연결", () => {
  const library = {
    skills: [{ name: "사냥", count: 41 }, { name: "보스", count: 38 }],
    patterns: [{ name: "보스 패턴", count: 8 }],
  };

  function renderLinkable(
    presets: Array<CombatLoadoutPreset | null>,
    options: { library?: typeof library } = {},
  ) {
    const onLink = vi.fn();
    render(
      <CombatLoadoutPresetList
        presets={presets}
        activeSlot={null}
        sp={null}
        busySlot={null}
        draftName=""
        onDraftNameChange={noop}
        onSave={noop}
        onApply={noop}
        onDelete={noop}
        onOverwrite={noop}
        onRename={noop}
        onMove={noop}
        onLink={onLink}
        library={options.library}
      />,
    );
    return onLink;
  }
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("고른 스킬·패턴 프리셋을 칸 번호와 함께 넘기고 닫는다", () => {
    const onLink = renderLinkable([null, saved], { library });
    expect(screen.queryByText(/^연결: /)).toBeNull();

    fireEvent.click(button("보스 사냥 프리셋 연결"));
    expect(button("연결 저장").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("스킬 프리셋"), { target: { value: "사냥" } });
    fireEvent.click(button("연결 저장"));

    expect(onLink).toHaveBeenCalledWith(1, { skills: "사냥", pattern: null });
    expect(screen.queryByLabelText("스킬 프리셋")).toBeNull();
  });

  it("연결 상태를 보여 주고, 지금 연결을 고른 채로 열어 풀 수 있다", () => {
    const onLink = renderLinkable(
      [{ ...saved, links: { skills: "사냥", pattern: "보스 패턴" } }],
      { library },
    );
    expect(screen.getByText("연결: 스킬 '사냥' · 패턴 '보스 패턴'")).toBeTruthy();

    fireEvent.click(button("보스 사냥 프리셋 연결"));
    const pattern = screen.getByLabelText("패턴 프리셋") as HTMLSelectElement;
    expect(pattern.value).toBe("보스 패턴");
    fireEvent.change(pattern, { target: { value: "" } });
    fireEvent.click(button("연결 저장"));

    expect(onLink).toHaveBeenCalledWith(0, { skills: "사냥", pattern: null });
  });

  it("고를 프리셋이 없으면 먼저 만들 곳을 알린다", () => {
    renderLinkable([saved]);
    fireEvent.click(button("보스 사냥 프리셋 연결"));

    expect(screen.getByText(/스킬 화면에서 스킬 프리셋이나 패턴 프리셋을 먼저 저장하세요/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "연결 저장" })).toBeNull();
  });

  it("한 번에 한 줄만 열고, 여는 동안 순서를 막고, 잠긴 칸에는 버튼을 두지 않는다", () => {
    const presets: Array<CombatLoadoutPreset | null> = Array.from({ length: 20 }, () => null);
    presets[0] = { ...saved, name: "첫째" };
    presets[1] = { ...saved, name: "둘째" };
    presets[12] = { ...saved, name: "잠긴 세팅", links: { skills: "사냥" } };
    renderLinkable(presets, { library });

    fireEvent.click(button("첫째 프리셋 연결"));
    fireEvent.click(button("둘째 프리셋 연결"));
    expect(screen.getAllByLabelText("스킬 프리셋")).toHaveLength(1);
    expect(button("둘째 프리셋 위로 이동").disabled).toBe(true);
    fireEvent.click(button("둘째 프리셋 이름 변경"));
    expect(screen.queryByLabelText("스킬 프리셋")).toBeNull();

    expect(screen.queryByRole("button", { name: "잠긴 세팅 프리셋 연결" })).toBeNull();
    expect(screen.getByText("연결: 스킬 '사냥'")).toBeTruthy();
  });

  it("덮어쓰면 풀리는 연결만 확인 창에 적는다", () => {
    const links = { skills: "사냥", pattern: "보스 패턴" };
    expect(linkBreakNote(links, { skills: true, pattern: false })).toBe(
      "지금 세팅이 연결한 프리셋과 달라 연결이 풀립니다: 스킬 '사냥'\n연결을 유지하려면 스킬 화면에서 그 프리셋을 덮어쓰세요.",
    );
    expect(linkBreakNote(links, { skills: false, pattern: false })).toBeUndefined();
    expect(linkBreakNote(undefined, null)).toBeUndefined();
  });
});

describe("프리셋 화면의 변경 요청", () => {
  afterEach(() => vi.unstubAllGlobals());

  const first = { ...saved, name: "첫째", savedAt: "2026-12-01T00:00:00.000Z" };
  const second = { ...saved, name: "둘째", savedAt: "2026-12-02T00:00:00.000Z" };

  function stubServer(post: () => { ok: boolean; json: unknown }) {
    const bodies: unknown[] = [];
    let reads = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("skill-secrets")) return { ok: false, json: async () => ({ ok: false }) };
      if (init?.method === "POST") {
        bodies.push(JSON.parse(String(init.body)));
        const result = post();
        return { ok: result.ok, json: async () => result.json };
      }
      reads += 1;
      return { ok: true, json: async () => ({ ok: true, presets: [first, second], activeSlot: null, library: { skills: [{ name: "사냥", count: 2 }], patterns: [] } }) };
    }));
    return { bodies, reads: () => reads };
  }
  const shownNames = () =>
    screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

  it("화살표를 누르면 본 프리셋의 저장 시각과 방향을 보내고 바뀐 순서를 보여 준다", async () => {
    const server = stubServer(() => ({
      ok: true,
      json: { ok: true, presets: [second, first], activeSlot: null },
    }));
    render(<V2CombatLoadoutPresetsView onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "둘째 프리셋 위로 이동" }));

    await waitFor(() => expect(shownNames()).toEqual(["둘째", "첫째"]));
    expect(server.bodies).toEqual([
      { action: "move", slot: 1, direction: "up", savedAt: second.savedAt },
    ]);
  });

  it.each([
    ["고른 프리셋에 연결한다", true, { ok: true, presets: [{ ...first, links: { skills: "사냥" } }, second], activeSlot: null }, 1],
    ["고른 프리셋이 지워졌으면 목록을 다시 불러온다", false, { ok: false, error: "link_missing" }, 2],
  ])("%s", async (_title, ok, json, reads) => {
    const server = stubServer(() => ({ ok, json }));
    render(<V2CombatLoadoutPresetsView onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "첫째 프리셋 연결" }));
    fireEvent.change(screen.getByLabelText("스킬 프리셋"), { target: { value: "사냥" } });
    fireEvent.click(screen.getByRole("button", { name: "연결 저장" }));

    await waitFor(() => expect(server.bodies).toHaveLength(1));
    expect(server.bodies).toEqual([
      { action: "link", slot: 0, links: { skills: "사냥", pattern: null }, savedAt: first.savedAt },
    ]);
    await waitFor(() => expect(server.reads()).toBe(reads));
    expect(Boolean(await screen.findByText("첫째"))).toBe(true);
    if (ok) expect(await screen.findByText("연결: 스킬 '사냥'")).toBeTruthy();
  });

  it.each([
    ["적용하면 상단 바에 세팅이 바뀌었다고 알린다", true, 1],
    ["적용하지 못하면 알리지 않는다", false, 0],
  ])("%s", async (_title, ok, signals) => {
    const heard = vi.fn();
    window.addEventListener(LOADOUT_CHANGED_EVENT, heard);
    const server = stubServer(() => ({
      ok,
      json: ok
        ? { ok: true, presets: [first, second], activeSlot: 0 }
        : { ok: false, error: "apply_failed" },
    }));
    render(<V2CombatLoadoutPresetsView onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "첫째 프리셋 적용" }));

    await waitFor(() => expect(server.bodies).toHaveLength(1));
    // 결과 문구는 공용 알림으로 나가므로, 요청 처리가 끝나 버튼이 다시 풀릴 때까지 기다린다.
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "첫째 프리셋 적용" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect(heard).toHaveBeenCalledTimes(signals);
    window.removeEventListener(LOADOUT_CHANGED_EVENT, heard);
  });

  it("다른 화면에서 프리셋이 바뀌었으면 목록을 다시 불러온다", async () => {
    const server = stubServer(() => ({
      ok: false,
      json: { ok: false, error: "preset_changed" },
    }));
    render(<V2CombatLoadoutPresetsView onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "첫째 프리셋 적용" }));

    await waitFor(() => expect(server.reads()).toBe(2));
    expect(server.bodies).toEqual([
      { action: "apply", slot: 0, savedAt: first.savedAt },
    ]);
  });
});

describe("통합 프리셋 적용 안내", () => {
  it("세 구성을 함께 적용한 성공을 안내한다", () => {
    expect(
      applyResultMessage("사냥", { skillIds: [], equipmentIids: [] }),
    ).toBe("'사냥' 프리셋의 스킬·전투패턴·장비·룬을 적용했어요.");
  });

  it("사용할 수 없어 제외된 룬 수도 안내한다", () => {
    expect(
      applyResultMessage("사냥", { skillIds: [], equipmentIids: [], skillSecretIids: ["gone"] }),
    ).toBe("'사냥' 프리셋을 적용했어요. 사용할 수 없는 룬 1개는 제외했어요.");
    expect(
      applyResultMessage("사냥", { skillIds: ["old"], equipmentIids: ["gone"], skillSecretIids: ["x", "y"] }),
    ).toBe("'사냥' 프리셋을 적용했어요. 사용할 수 없는 스킬 1개, 장비 1개와 룬 2개는 제외했어요.");
  });

  it("사용할 수 없어 제외된 스킬과 장비 수를 함께 안내한다", () => {
    expect(
      applyResultMessage("사냥", {
        skillIds: ["old"],
        equipmentIids: ["gone"],
      }),
    ).toBe(
      "'사냥' 프리셋을 적용했어요. 사용할 수 없는 스킬 1개와 장비 1개는 제외했어요.",
    );
  });
});

describe("프리셋 화면의 룬 칸", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("가진 룬을 불러와 프리셋마다 저장한 룬 칸을 이름으로 보인다", async () => {
    const preset = { name: "탑 등반", savedAt: "2026-12-10T00:00:00.000Z", skills: [], pattern: null, equipment: {}, skillSecrets: ["a", null, "gone"] };
    const secrets = { items: [{ iid: "a", kindId: "sayeon", grade: "low", value: 24, bound: true, locked: false, obtainedAt: "", seen: true }], fragments: 0, slots: [null, null, null] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.includes("skill-secrets")
        ? { ok: true, save: secrets, slotStatus: [], equippedSkillIds: [], wallet: { gold: 0, bankedGold: 0 }, poolMaterials: {} }
        : { ok: true, presets: [preset, null, null, null, null, null, null, null, null, null], activeSlot: 0 },
    })));
    render(<V2CombatLoadoutPresetsView onBack={vi.fn()} />);
    expect(await screen.findByText("룬 사연 룬(하급) · 빈 자리 · 없어짐")).toBeTruthy();
  });
});
