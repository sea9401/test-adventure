// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./presetConfirmation", () => {
  const confirm = async ({ onConfirm }: { onConfirm: () => void | Promise<void> }) => {
    await onConfirm();
    return true;
  };
  return { confirmPresetOverwrite: confirm, confirmPresetDelete: confirm };
});

import { V2LoadoutPresetsPanel } from "./V2LoadoutPresetsPanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPanel(saved: object) {
  const current = { ok: true, presets: [{ name: "사냥", skills: ["a"] }], totalSlots: 10 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => ({
      ok: true,
      json: async () => (init?.method === "POST" ? { ...current, ...saved } : current),
    })),
  );
  render(<V2LoadoutPresetsPanel currentEquipped={["a", "b"]} spBudget={100} library={[]} />);
}

describe("스킬 프리셋 저장 안내", () => {
  it("덮어쓰면 함께 바뀐 전투 프리셋 수를 알린다", async () => {
    renderPanel({ linked: { updated: ["보스"], unlinked: [] } });
    fireEvent.click(await screen.findByRole("button", { name: "사냥 프리셋을 현재 스킬로 덮어쓰기" }));
    expect(
      await screen.findByText(
        "'사냥' 프리셋을 현재 스킬로 덮어썼어요. 연결한 전투 프리셋 1개에도 반영했어요.",
      ),
    ).toBeTruthy();
  });

  it("지우면 연결이 풀린 전투 프리셋 수를 알린다", async () => {
    renderPanel({ presets: [], linked: { updated: [], unlinked: ["보스"] } });
    fireEvent.click(await screen.findByRole("button", { name: "사냥 프리셋 삭제" }));
    expect(
      await screen.findByText(
        "'사냥' 프리셋을 삭제했어요. 전투 프리셋 1개는 연결만 풀리고 내용은 그대로예요.",
      ),
    ).toBeTruthy();
  });

  it("같은 이름으로 저장하면 서버가 붙인 이름으로 알린다", async () => {
    renderPanel({
      presets: [{ name: "사냥", skills: ["a"] }, { name: "사냥 (2)", skills: ["a", "b"] }],
    });
    fireEvent.change(await screen.findByPlaceholderText("프리셋 이름"), { target: { value: "사냥" } });
    fireEvent.click(screen.getByRole("button", { name: "현재 스킬 저장" }));
    expect(await screen.findByText("'사냥 (2)' 프리셋을 저장했어요.")).toBeTruthy();
  });
});
