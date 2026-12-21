import { describe, expect, it } from "vitest";
import type { BulletinBuildSaveResult } from "@/lib/bulletinBuildSave";
import { buildSaveErrorMessage, buildSaveMessage } from "./buildSaveMessages";

const both: BulletinBuildSaveResult = {
  name: "노스페라투 종말예언자",
  skillPreset: { skillCount: 28, notLearned: 0 },
  patternPreset: { blockCount: 8, notLearned: 0 },
  skillPresetsFull: false,
  patternPresetsFull: false,
};

describe("buildSaveMessage", () => {
  it("둘 다 저장하면 이름과 적용하는 곳을 알린다", () => {
    expect(buildSaveMessage(both)).toBe(
      "스킬 프리셋과 패턴 프리셋에 '노스페라투 종말예언자' 이름으로 저장했습니다. 스킬 화면의 프리셋에서 적용할 수 있습니다.",
    );
  });

  it("전투 패턴이 없는 세팅은 스킬 프리셋만 말한다", () => {
    expect(buildSaveMessage({ ...both, patternPreset: null })).toBe(
      "스킬 프리셋에 '노스페라투 종말예언자' 이름으로 저장했습니다. 스킬 화면의 프리셋에서 적용할 수 있습니다.",
    );
  });

  it("스킬이 없는 세팅은 패턴 프리셋만 말한다", () => {
    expect(buildSaveMessage({ ...both, skillPreset: null })).toContain(
      "패턴 프리셋에 '노스페라투 종말예언자' 이름으로 저장했습니다.",
    );
  });

  it("배우지 않은 스킬이 있으면 개수와 적용할 때 빠진다는 것을 알린다", () => {
    const message = buildSaveMessage({
      ...both,
      skillPreset: { skillCount: 28, notLearned: 3 },
      patternPreset: { blockCount: 8, notLearned: 2 },
    });

    expect(message).toContain(
      "아직 배우지 않은 스킬 3개는 적용할 때 빠집니다.",
    );
  });

  it("스킬 목록을 저장하지 못했으면 패턴이 가리키는 배우지 않은 스킬 수를 쓴다", () => {
    const message = buildSaveMessage({
      ...both,
      skillPreset: null,
      skillPresetsFull: true,
      patternPreset: { blockCount: 8, notLearned: 2 },
    });

    expect(message).toContain("아직 배우지 않은 스킬 2개는 적용할 때 빠집니다.");
    expect(message).toContain(
      "스킬 프리셋 칸이 가득 차 스킬 목록은 저장하지 못했습니다.",
    );
  });

  it("패턴 프리셋 칸이 가득 차면 전투 패턴을 저장하지 못했다고 알린다", () => {
    const message = buildSaveMessage({
      ...both,
      patternPreset: null,
      patternPresetsFull: true,
    });

    expect(message).toContain(
      "패턴 프리셋 칸이 가득 차 전투 패턴은 저장하지 못했습니다.",
    );
  });
});

describe("buildSaveErrorMessage", () => {
  it("칸이 모두 가득 찬 경우를 안내한다", () => {
    expect(buildSaveErrorMessage("presets full")).toBe(
      "프리셋 칸이 가득 찼습니다. 스킬 화면에서 프리셋을 지운 뒤 다시 저장해 주세요.",
    );
  });

  it("저장할 내용이 없는 세팅을 안내한다", () => {
    expect(buildSaveErrorMessage("nothing to save")).toBe(
      "저장할 스킬이나 전투 패턴이 없습니다.",
    );
  });

  it("지워진 글을 안내한다", () => {
    expect(buildSaveErrorMessage("not found")).toBe("글을 찾을 수 없습니다.");
    expect(buildSaveErrorMessage("no build")).toBe("글을 찾을 수 없습니다.");
  });

  it("그 밖의 오류는 다시 시도하라고 안내한다", () => {
    expect(buildSaveErrorMessage("boom")).toBe(
      "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
    );
  });
});
