// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseCombatPattern,
  type V2CombatCondition,
  type V2CombatPattern,
} from "./combat/combatPattern";
import { V2CombatPatternView } from "./V2CombatPatternView";

const locusts = "v2c_abaddon_locusts";
const abyss = "v2c_abaddon_abyss";
const abyssDefault: V2CombatCondition = {
  kind: "enemy_status",
  tag: "poison",
  op: "atLeast",
  stacks: 8,
};

// HTTP 경계만 대체한다. 저장 요청은 실제 파서를 거친 패턴으로 기록한다.
function serveSkills(pattern: V2CombatPattern) {
  const skills = { equipped: [locusts, abyss], pattern, presets: [] };
  const saved: V2CombatPattern[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/v2/me/state" && !init?.method) return Response.json({ skills });
    if (url === "/api/v2/me/combat-pattern" && init?.method === "POST") {
      const parsed = parseCombatPattern(JSON.parse(String(init.body)));
      saved.push(parsed);
      return Response.json({ ok: true, pattern: parsed });
    }
    throw new Error(`Unexpected request: ${url}`);
  }));
  return { saved };
}

function patternRows() {
  return screen.getAllByRole("listitem").filter((row) =>
    within(row).queryByText(/^우선순위 /),
  );
}

function chooseSkill(row: HTMLElement, current: RegExp, next: RegExp) {
  fireEvent.click(within(row).getByRole("button", { name: current }));
  const sheet = screen
    .getAllByRole("dialog")
    .find((node) => node.getAttribute("aria-modal") === "true")!;
  const option = within(sheet).getByRole("option", { name: next });
  fireEvent.pointerDown(option);
  fireEvent.click(option);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("패턴 편집에서 스킬을 고르면 그 스킬의 기본 조건을 채운다 (건의 #935)", () => {
  it("새 블록에서 무저갱 개방을 고르면 '적 중독 8중첩 이상' 조건이 들어간다", async () => {
    const { saved } = serveSkills({
      blocks: [{
        condition: { kind: "enemy_status", tag: "poison", op: "atMost", stacks: 9 },
        action: { kind: "skill", skillId: locusts },
      }],
    });
    const view = render(<V2CombatPatternView onBack={vi.fn()} embedded />);
    await screen.findByRole("button", { name: "+ 블록 추가" });

    fireEvent.click(screen.getByRole("button", { name: "+ 블록 추가" }));
    const row = patternRows()[1];
    fireEvent.click(within(row).getByRole("radio", { name: "특정 스킬" }));
    chooseSkill(patternRows()[1], /황충 떼/, /무저갱 개방/);
    view.unmount();

    expect(saved.at(-1)?.blocks[1]).toEqual({
      condition: abyssDefault,
      action: { kind: "skill", skillId: abyss },
    });
  });

  it("직접 고친 조건은 스킬을 바꿔도 그대로 둔다", async () => {
    const custom: V2CombatCondition = { kind: "enemy_hp", op: "below", pct: 50 };
    const { saved } = serveSkills({
      blocks: [{ condition: custom, action: { kind: "skill", skillId: locusts } }],
    });
    const view = render(<V2CombatPatternView onBack={vi.fn()} embedded />);
    await screen.findByRole("button", { name: "+ 블록 추가" });

    chooseSkill(patternRows()[0], /황충 떼/, /무저갱 개방/);
    view.unmount();

    expect(saved.at(-1)?.blocks[0]).toEqual({
      condition: custom,
      action: { kind: "skill", skillId: abyss },
    });
  });

  it("기본 조건이 그대로인 무저갱 블록을 황충 떼로 바꾸면 황충 떼의 기본 조건으로 돌아간다", async () => {
    const { saved } = serveSkills({
      blocks: [{ condition: abyssDefault, action: { kind: "skill", skillId: abyss } }],
    });
    const view = render(<V2CombatPatternView onBack={vi.fn()} embedded />);
    await screen.findByRole("button", { name: "+ 블록 추가" });

    chooseSkill(patternRows()[0], /무저갱 개방/, /황충 떼/);
    view.unmount();

    expect(saved.at(-1)?.blocks[0]).toEqual({
      condition: { kind: "always" },
      action: { kind: "skill", skillId: locusts },
    });
  });
});
