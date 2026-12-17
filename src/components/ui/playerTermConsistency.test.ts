import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// 플레이어 문구 용어 검사: 같은 능력치를 화면마다 다른 이름으로 부르지 않게 막는다.
//   기준은 능력치 창(내 정보)의 이름이다. 주석과 식별자는 보지 않고, 한글이 들어간
//   문자열과 JSX 글자만 본다. 관리자·/dev 미리보기·테스트 파일은 세지 않는다.
//   건의 #934(명중과 적중도), #879(기초 STR과 힘)처럼 다른 능력치로 오해한 문의가 있었다.

/** 영문 약자 → 능력치 창 이름. "힘(STR)", "힘 STR"처럼 바로 앞에 한글 이름을 붙인 표기는 허용한다. */
const STAT_ABBREVIATIONS: Record<string, string> = {
  STR: "힘",
  DEX: "민첩",
  VIT: "활력",
  INT: "지능",
  SPI: "정신",
  LUK: "행운",
  SPD: "속도",
  ATK: "공격력",
  DEF: "방어력",
};
const ABBREVIATION = new RegExp(`\\b(${Object.keys(STAT_ABBREVIATIONS).join("|")})\\b`, "g");
/** 능력치 이름으로 쓴 "명중". "명중 시", "명중하면", "명중 판정"처럼 맞혔다는 뜻은 허용한다. */
const ACCURACY_ALIAS = /명중(?!\s*시|하|할|한|했|되|된|\s*판정)/g;
/** 같은 아이템의 옛 이름 → 지금 이름. 출석판과 토벌전만 "숙련의 증표"로 남아 다른 아이템처럼 보였다. */
const ITEM_ALIASES: Record<string, string> = { "숙련의 증표": "숙련 증서" };
const ITEM_ALIAS = new RegExp(Object.keys(ITEM_ALIASES).join("|"), "g");
const HANGUL = /[가-힣]/;
const EXCLUDED_DIRS = ["src/app/dev", "src/admin", "src/app/admin", "src/app/api/admin"];

function findTermIssues(text: string): string[] {
  if (!HANGUL.test(text)) return [];
  const issues: string[] = [];
  for (const match of text.matchAll(ACCURACY_ALIAS)) {
    issues.push(`"명중" → "적중도": …${text.slice(Math.max(0, match.index - 15), match.index + 15)}…`);
  }
  for (const match of text.matchAll(ABBREVIATION)) {
    const korean = STAT_ABBREVIATIONS[match[1]];
    const before = text.slice(0, match.index);
    if (new RegExp(`${korean}\\s?\\(?$`).test(before)) continue;
    issues.push(`"${match[1]}" → "${korean}": …${text.slice(Math.max(0, match.index - 15), match.index + 15)}…`);
  }
  for (const match of text.matchAll(ITEM_ALIAS)) {
    issues.push(`"${match[0]}" → "${ITEM_ALIASES[match[0]]}"`);
  }
  return issues;
}

function productionSourceFiles(root = "src"): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.includes(path.replace(/\\/g, "/"))) continue;
        walk(path);
      } else if (/\.tsx?$/.test(path) && !/\.(test|spec)\.tsx?$/.test(path) && !path.endsWith(".d.ts")) {
        files.push(path);
      }
    }
  };
  walk(root);
  return files;
}

function playerTextIssues(): string[] {
  const quick = new RegExp(`명중|${ABBREVIATION.source}|${ITEM_ALIAS.source}`);
  const issues: string[] = [];
  for (const file of productionSourceFiles()) {
    const source = readFileSync(file, "utf8");
    if (!quick.test(source)) continue;
    const sourceFile = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      false,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node) => {
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node) ||
        ts.isJsxText(node)
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        for (const issue of findTermIssues(node.text)) issues.push(`${file}:${line + 1} ${issue}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return issues;
}

describe("플레이어 문구 용어", () => {
  it("맞혔다는 뜻의 명중과 한글 이름을 붙인 약자는 허용하고, 능력치 별칭은 잡는다", () => {
    expect(findTermIssues("명중 시 출혈 +1")).toEqual([]);
    expect(findTermIssues("명중하면 현재 체력을 10% 소모")).toEqual([]);
    expect(findTermIssues("일반 명중 판정에서 빗나가지 않으며")).toEqual([]);
    expect(findTermIssues("힘(STR) 기반 물리 근접")).toEqual([]);
    expect(findTermIssues("힘 STR")).toEqual([]);
    expect(findTermIssues("STR")).toEqual([]);
    expect(findTermIssues("민첩과 명중이 오른다")).toHaveLength(1);
    expect(findTermIssues("적 명중 −20%")).toHaveLength(1);
    expect(findTermIssues("VIT도 물리 공격력을 보조합니다")).toHaveLength(1);
    expect(findTermIssues("3행동 동안 ATK +20%, DEF -10%")).toHaveLength(2);
  });

  it("숙련 증서의 옛 이름을 잡는다", () => {
    expect(findTermIssues("숙련 증서 300개")).toEqual([]);
    expect(findTermIssues("숙련의 증표 300개")).toHaveLength(1);
  });

  it("능력치와 아이템을 정해진 이름과 다르게 부르지 않는다", () => {
    const issues = playerTextIssues();
    expect(issues, `정해진 이름으로 바꾸세요:\n${issues.join("\n")}`).toEqual([]);
  });
});
