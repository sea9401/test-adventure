// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const currentBlocks = [
  {
    condition: { kind: "always" as const },
    action: { kind: "role" as const, role: "main_attack" as const },
  },
];

vi.mock("./fetchGameState", () => ({
  fetchGameState: vi.fn(async () =>
    new Response(
      JSON.stringify({
        ok: true,
        skills: {
          equipped: [],
          library: [],
          pattern: { blocks: currentBlocks },
          presets: [
            {
              name: "보스용",
              pattern: {
                blocks: [
                  {
                    condition: { kind: "self_hp", op: "below", pct: 50 },
                    action: { kind: "basic_attack" },
                  },
                ],
              },
            },
          ],
        },
      }),
      { headers: { "content-type": "application/json" } },
    ),
  ),
}));

vi.mock("./presetConfirmation", () => ({
  confirmPresetOverwrite: vi.fn(
    async ({ onConfirm }: { onConfirm: () => void | Promise<void> }) => {
      await onConfirm();
      return true;
    },
  ),
}));

import { V2CombatPatternView } from "./V2CombatPatternView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("스킬 패턴 프리셋 덮어쓰기", () => {
  it("현재 패턴으로 선택한 프리셋을 확인 후 덮어쓴다", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          presets: [{ name: "보스용", pattern: { blocks: currentBlocks } }],
        }),
        { headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<V2CombatPatternView onBack={vi.fn()} />);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "보스용 프리셋을 현재 패턴으로 덮어쓰기",
      }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v2/me/combat-pattern/presets",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          presets: [{ name: "보스용", pattern: { blocks: currentBlocks } }],
        }),
      }),
    );
    expect(await screen.findByText("✓ 프리셋 '보스용' 덮어쓰기 완료")).toBeTruthy();
  });
});

describe("연결한 전투 프리셋 안내 (#971)", () => {
  it("프리셋을 덮어쓰거나 지우면 함께 바뀐 전투 프리셋 수를 알린다", async () => {
    const linked = [
      { updated: ["협동보스", "숙탑"], unlinked: [] },
      { updated: [], unlinked: ["협동보스"] },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            presets: [{ name: "보스용", pattern: { blocks: currentBlocks } }],
            linked: linked.shift(),
          }),
          { headers: { "content-type": "application/json" } },
        ),
      ),
    );
    render(<V2CombatPatternView onBack={vi.fn()} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "보스용 프리셋을 현재 패턴으로 덮어쓰기" }),
    );
    expect(
      await screen.findByText(
        "✓ 프리셋 '보스용' 덮어쓰기 완료. 연결한 전투 프리셋 2개에도 반영했어요.",
      ),
    ).toBeTruthy();

    const row = screen.getByText("보스용").closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "✕" }));
    expect(
      await screen.findByText(
        "✓ 프리셋 '보스용' 삭제. 전투 프리셋 1개는 연결만 풀리고 내용은 그대로예요.",
      ),
    ).toBeTruthy();
  });
});

describe("스킬 패턴 프리셋 위치 (#971)", () => {
  it.each([false, true])(
    "블록 목록보다 위에 펼친 채로 보여 준다 (embedded=%s)",
    async (embedded) => {
      render(<V2CombatPatternView onBack={vi.fn()} embedded={embedded} />);

      const panel = (await screen.findByText(/^패턴 프리셋/)).closest("details")!;
      expect(panel.open).toBe(true);
      expect(within(panel).getByRole("button", { name: "불러오기" })).toBeTruthy();
      expect(within(panel).getByRole("button", { name: "프리셋으로 저장" })).toBeTruthy();
      const firstBlock = screen.getByText(/^우선순위 1/);
      expect(
        panel.compareDocumentPosition(firstBlock) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );

  it("불러온 결과를 프리셋 칸 안에서 알리고, 패턴을 고치면 지운다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ ok: true }), {
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    render(<V2CombatPatternView onBack={vi.fn()} />);
    const panel = (await screen.findByText(/^패턴 프리셋/)).closest("details")!;

    fireEvent.click(within(panel).getByRole("button", { name: "불러오기" }));
    expect(await within(panel).findByText("✓ '보스용' 적용됨")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "+ 블록 추가" }));
    expect(screen.queryByText("✓ '보스용' 적용됨")).toBeNull();
  });
});
