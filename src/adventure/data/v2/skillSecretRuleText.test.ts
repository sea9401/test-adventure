import { describe, expect, it } from "vitest";
import { CRIT_PCT_CAP } from "@/adventure/data/stats";
import type { SkillSecretFrame } from "./skillSecretFrames";
import { SKILL_SECRET_KINDS, SKILL_SECRET_WORDING_NOTE } from "./skillSecrets";

// 룬 문장은 수치(n)를 두 가지로만 말한다(건의 #962).
//   원래 값에 더한다: "n% 늘어납니다·줄어듭니다", 확률은 "n%p 오릅니다", 방어 무시는 "n% 무시합니다"
//   원래 값을 바꾼다: "n%가 됩니다"
// 그 밖에는 수치가 무엇의 몫인지 말하는 꼴(확률로·만큼·의·를)만 쓴다.
const ADD = /^n(?:%(?: 더)? (?:늘어납니다|늘어나고|줄어듭니다|줄어들고|무시합니다)|%p(?: 더)? (?:오릅니다|오르고)| 줄어듭니다)/;
const REPLACE = /^n(?:%p?)?(?:가|이) (?:됩니다|되고)|^n% 이하가 됩니다/;
const SHARE = /^n(?:% 확률로|%만큼|%의 |%를 |%\)|중첩 )/;
const VALUE_SLOT = /(?<![A-Za-z])n(?![A-Za-z])/g;

const slots = (text: string) => [...text.matchAll(VALUE_SLOT)].map((match) => text.slice(match.index));

type Use = "add" | "replace";

/** 틀 부품이 수치 n을 어떻게 쓰는지. 전용 함수만 있는 종류는 부품이 없어 비어 있다. */
function valueUses(frame: SkillSecretFrame): Set<Use> {
  const uses = new Set<Use>();
  for (const op of frame.passive ?? []) {
    if (op.op === "set" || op.op === "scaleToN" || (op.op === "focusStat" && op.mode === "only")) uses.add("replace");
    if (op.op === "add" || (op.op === "focusStat" && op.mode === "boost")) uses.add("add");
  }
  for (const op of frame.effects ?? []) {
    if (op.op === "set" || op.op === "damagePct") uses.add("replace");
    if (op.op === "scale" && op.pct === undefined) uses.add(op.plus === undefined ? "replace" : "add");
  }
  if ((frame.modifiers ?? []).length > 0) uses.add("add");
  return uses;
}

describe("룬 문장의 수치 표현", () => {
  it("모든 종류가 수치 뒤에 정해진 말만 쓴다", () => {
    const off = SKILL_SECRET_KINDS.flatMap((kind) =>
      slots(kind.ruleText)
        .filter((slot) => !ADD.test(slot) && !REPLACE.test(slot) && !SHARE.test(slot))
        .map((slot) => `${kind.name}: ${slot.slice(0, 18)}`),
    );
    expect(off).toEqual([]);
  });

  it("원래 값을 바꾸는 부품은 \"n%가 됩니다\"로, 더하는 부품은 \"늘어납니다\" 꼴로 쓴다", () => {
    const off: string[] = [];
    for (const kind of SKILL_SECRET_KINDS) {
      const uses = valueUses(kind.frame);
      const texts = slots(kind.ruleText);
      if (uses.has("replace") && !texts.some((slot) => REPLACE.test(slot))) off.push(`${kind.name}: 바꾸는데 "가 됩니다"가 없음`);
      if (uses.has("add") && !texts.some((slot) => ADD.test(slot) || SHARE.test(slot))) off.push(`${kind.name}: 더하는데 "늘어납니다"가 없음`);
      if (!uses.has("replace") && uses.size > 0 && texts.some((slot) => REPLACE.test(slot))) {
        off.push(`${kind.name}: 더하기만 하는데 "가 됩니다"를 씀`);
      }
    }
    expect(off).toEqual([]);
  });

  it("한 능력치에 몰아 주는 전환형은 사라지는 능력치까지 바꾸기로 적는다", () => {
    const text = (id: string) => SKILL_SECRET_KINDS.find((kind) => kind.id === id)!.ruleText;
    expect(text("dangak")).toBe("룬 각인의 힘·지능 증가가 둘 가운데 더 많이 기른 쪽에만 걸리고 n%가 됩니다.");
    expect(text("pyeongeom")).toBe("검의 균형의 힘·행운·민첩 증가가 힘과 행운 가운데 더 많이 기른 쪽에만 걸리고 n%가 됩니다.");
    expect(text("ilgeuk")).toBe("초월 조화의 능력치 증가가 민첩을 뺀 능력치 가운데 가장 많이 기른 하나에만 걸리고 n%가 됩니다.");
  });

  // 룬이 올린 스킬 치명타 확률도 캐릭터 치명타 확률과 합쳐 상한에서 잘린다(건의 #999).
  it("스킬 치명타 확률을 올리는 종류는 상한이 그대로라고 적는다", () => {
    const raising = SKILL_SECRET_KINDS.filter((kind) => (kind.frame.modifiers ?? []).some((modifier) => modifier.channel === "critPct"));
    expect(raising.length).toBeGreaterThan(0);
    const note = `치명타 확률 상한 ${CRIT_PCT_CAP}%는 그대로입니다.`;
    expect(raising.filter((kind) => !kind.ruleText.endsWith(` ${note}`)).map((kind) => kind.name)).toEqual([]);
  });

  it("두 표현의 뜻을 한 문장으로 알린다", () => {
    expect(SKILL_SECRET_WORDING_NOTE).toBe(
      "효과 문장의 \"늘어납니다·줄어듭니다·오릅니다\"는 원래 값에 그만큼 더한다는 뜻이고, \"~가 됩니다\"는 원래 값 대신 그 수치가 된다는 뜻입니다.",
    );
  });
});
