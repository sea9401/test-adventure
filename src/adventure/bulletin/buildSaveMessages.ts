import type { BulletinBuildSaveResult } from "@/lib/bulletinBuildSave";

// 세팅 카드의 "내 프리셋으로 저장" 결과 안내문.

/** 저장 결과 → 안내문. 무엇을 어디에 넣었는지, 빠지는 스킬, 넣지 못한 것을 차례로 적는다. */
export function buildSaveMessage(result: BulletinBuildSaveResult): string {
  const where =
    result.skillPreset && result.patternPreset
      ? "스킬 프리셋과 패턴 프리셋"
      : result.skillPreset
        ? "스킬 프리셋"
        : "패턴 프리셋";
  const parts = [
    `${where}에 '${result.name}' 이름으로 저장했습니다.`,
    "스킬 화면의 프리셋에서 적용할 수 있습니다.",
  ];
  const notLearned = (result.skillPreset ?? result.patternPreset)?.notLearned ?? 0;
  if (notLearned > 0) {
    parts.push(`아직 배우지 않은 스킬 ${notLearned}개는 적용할 때 빠집니다.`);
  }
  if (result.skillPresetsFull) {
    parts.push("스킬 프리셋 칸이 가득 차 스킬 목록은 저장하지 못했습니다.");
  }
  if (result.patternPresetsFull) {
    parts.push("패턴 프리셋 칸이 가득 차 전투 패턴은 저장하지 못했습니다.");
  }
  return parts.join(" ");
}

const ERROR_MESSAGE: Record<string, string> = {
  "presets full":
    "프리셋 칸이 가득 찼습니다. 스킬 화면에서 프리셋을 지운 뒤 다시 저장해 주세요.",
  "nothing to save": "저장할 스킬이나 전투 패턴이 없습니다.",
  "not found": "글을 찾을 수 없습니다.",
  "no build": "글을 찾을 수 없습니다.",
};

/** 서버 오류 본문 → 안내문. */
export function buildSaveErrorMessage(serverText: string): string {
  return (
    ERROR_MESSAGE[serverText] ?? "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요."
  );
}
