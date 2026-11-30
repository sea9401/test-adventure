import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 기기 하단 안전 영역(아이폰 홈 막대 자리)은 globals.css의 --safe-area-bottom 하나로 정한다.
// Firefox for Android(150~)는 주소창이 위에 있을 때 시스템 버튼 줄 높이를 하단 안전 영역으로
// 알려 주는데(Mozilla 버그 2057232), 화면은 그 줄 위에서 끝나므로 같은 높이가 두 번 비워진다.
// 값이 누르는 도중에도 바뀌어 하단 메뉴가 밀려 올라가고 첫 터치가 빈 여백에 떨어졌다.
const RAW_BOTTOM_INSET = "env(safe-area-inset-bottom";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("하단 안전 영역 값", () => {
  const css = readFileSync("src/app/globals.css", "utf8");

  it("한 곳에서 정한다", () => {
    expect(css).toMatch(
      /:root\s*\{[^}]*--safe-area-bottom: env\(safe-area-inset-bottom, 0px\);/,
    );
  });

  it("Firefox에서는 0으로 둔다", () => {
    expect(css).toMatch(
      /@supports \(-moz-appearance: none\)\s*\{\s*:root\s*\{\s*--safe-area-bottom: 0px;/,
    );
  });

  it("화면 코드는 기기 값을 직접 읽지 않는다", () => {
    const offenders = sourceFiles("src").filter((file) => {
      const source = readFileSync(file, "utf8");
      const uses = source.split(RAW_BOTTOM_INSET).length - 1;
      // globals.css에서 값을 정하는 한 줄만 기기 값을 읽는다.
      return file.endsWith(join("app", "globals.css")) ? uses !== 1 : uses > 0;
    });
    expect(offenders).toEqual([]);
  });
});
