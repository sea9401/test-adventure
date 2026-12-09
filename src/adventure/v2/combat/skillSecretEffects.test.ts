import { describe, expect, it } from "vitest";
import { skillSecretValue } from "./skillSecretEffects";

describe("skillSecretValue", () => {
  it("낀 비결의 수치를 돌려주고 없으면 undefined", () => {
    const effects = [
      { kindId: "samchim" as const, value: 44 },
      { kindId: "gyeolsa" as const, value: 50 },
    ];
    expect(skillSecretValue(effects, "gyeolsa")).toBe(50);
    expect(skillSecretValue(effects, "dokryu")).toBeUndefined();
    expect(skillSecretValue(undefined, "samchim")).toBeUndefined();
  });
});
