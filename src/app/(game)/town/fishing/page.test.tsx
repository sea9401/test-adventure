import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FishingPage from "./page";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  onBack: null as (() => void) | null,
  onOpenDangerous: null as (() => void) | null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams("spot=village_pier"),
}));

vi.mock("@/adventure/v2/FishingPanel", () => ({
  FishingPanel: ({
    onBack,
    onOpenDangerous,
  }: {
    onBack: () => void;
    onOpenDangerous: () => void;
  }) => {
    mocks.onBack = onBack;
    mocks.onOpenDangerous = onOpenDangerous;
    return <div>낚시 화면</div>;
  },
}));

vi.mock("@/adventure/v2/FishingTrapPanel", () => ({
  FishingTrapPanel: ({ spotId }: { spotId: string }) => <div>통발 {spotId}</div>,
}));

describe("FishingPage", () => {
  beforeEach(() => {
    mocks.push.mockClear();
    mocks.replace.mockClear();
    mocks.onBack = null;
    mocks.onOpenDangerous = null;
  });

  it("낚시 판 아래에 보고 있는 낚시터의 통발을 둔다", () => {
    const html = renderToStaticMarkup(<FishingPage />);

    expect(html.indexOf("낚시 화면")).toBeGreaterThanOrEqual(0);
    expect(html.indexOf("통발 village_pier")).toBeGreaterThan(html.indexOf("낚시 화면"));
  });

  it("낚시 화면에서 뒤로가면 생활지도로 이동한다", () => {
    renderToStaticMarkup(<FishingPage />);

    expect(mocks.onBack).toBeTypeOf("function");
    mocks.onBack?.();

    expect(mocks.push).toHaveBeenCalledWith("/map");
  });

  it("위험 해역 탭은 별도 낚시 화면으로 이동한다", () => {
    renderToStaticMarkup(<FishingPage />);
    mocks.onOpenDangerous?.();
    expect(mocks.push).toHaveBeenCalledWith("/town/fishing/dangerous");
  });
});
