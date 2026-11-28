import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { V2_QUESTS, isTutorialLine } from "./v2Quests";
import { CODEX_MASTERY_TROPHY_DEFINITIONS } from "./codexMasteryTrophies";
import {
  TROPHY_SYMBOLS,
  TROPHY_SYMBOL_CHAINS,
  isTrophySymbol,
  trophySymbolForChain,
  trophySymbolForCodexTrophy,
} from "./trophySymbols";

const badgeQuests = V2_QUESTS.filter((quest) => !isTutorialLine(quest.line) && quest.badgeTier != null);

describe("트로피 그림", () => {
  it("등급이 붙은 업적은 모두 상징이 있다", () => {
    const missing = badgeQuests.filter((quest) => trophySymbolForChain(quest.chain) == null).map((quest) => `${quest.id} (${quest.chain})`);
    expect(missing).toEqual([]);
  });

  it("상징을 정해 둔 묶음은 실제로 있는 업적 묶음이다", () => {
    const chains = new Set(badgeQuests.map((quest) => quest.chain));
    expect(TROPHY_SYMBOL_CHAINS.filter((chain) => !chains.has(chain))).toEqual([]);
  });

  it("업적 묶음마다 서로 다른 상징을 쓴다", () => {
    const symbols = TROPHY_SYMBOL_CHAINS.map((chain) => trophySymbolForChain(chain));
    expect(new Set(symbols).size).toBe(symbols.length);
  });

  it("도감 숙련 트로피와 월간 연구 트로피에도 상징이 있다", () => {
    for (const definition of CODEX_MASTERY_TROPHY_DEFINITIONS) {
      expect(trophySymbolForCodexTrophy(definition.id), definition.id).not.toBeNull();
    }
    expect(trophySymbolForCodexTrophy("research:2026-11")).toBe("research");
    expect(trophySymbolForCodexTrophy("combat_100")).toBeNull();
  });

  it("상징마다 그림 파일이 있다", () => {
    const missing = TROPHY_SYMBOLS.filter((symbol) => !existsSync(join(process.cwd(), "public", "images", "trophy", `${symbol}.webp`)));
    expect(missing).toEqual([]);
  });

  it("모르는 묶음과 값은 상징이 아니다", () => {
    expect(trophySymbolForChain("없는 묶음")).toBeNull();
    expect(trophySymbolForChain(undefined)).toBeNull();
    expect(isTrophySymbol("battles")).toBe(true);
    expect(isTrophySymbol("../secret")).toBe(false);
  });
});
