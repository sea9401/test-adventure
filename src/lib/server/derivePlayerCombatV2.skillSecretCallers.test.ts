import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// 룬 입력(skillSecretsRaw)은 시험 편의로 선택 항목이다. 그래서 운영 코드가 빠뜨려도 컴파일이 된다.
//   12-14 건의(르비): 캐릭터 화면·전투력 순위·장비 비교가 룬을 빼고 계산해 천양 룬을 끼워도 공격력이 그대로 보였다.
//   운영 코드에서 직접 부르는 곳은 모두 룬 저장을 넘긴다. 일부러 뺄 곳이 생기면 skillSecretsRaw: undefined 로 적는다.
const SRC = join(__dirname, "../..");
const CALL = "derivePlayerCombatV2FromSaves(";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function callArguments(source: string, start: number): string {
  let depth = 0;
  for (let i = start + CALL.length - 1; i < source.length; i++) {
    if (source[i] === "(") depth++;
    else if (source[i] === ")" && --depth === 0) return source.slice(start, i + 1);
  }
  return source.slice(start);
}

describe("derivePlayerCombatV2FromSaves 운영 호출부", () => {
  it("모두 룬 저장(skillSecretsRaw)을 넘긴다", () => {
    const missing: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const source = readFileSync(file, "utf8");
      for (let at = source.indexOf(CALL); at >= 0; at = source.indexOf(CALL, at + CALL.length)) {
        if (source.slice(Math.max(0, at - 9), at) === "function ") continue;
        if (!callArguments(source, at).includes("skillSecretsRaw")) {
          missing.push(`${relative(SRC, file)}:${source.slice(0, at).split("\n").length}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
