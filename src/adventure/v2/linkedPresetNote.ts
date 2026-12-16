/** 스킬·패턴 프리셋을 저장한 응답의 linked. 예전 서버 응답에는 없다. */
export type LinkedCombatPresetChanges = { updated: string[]; unlinked: string[] };

/** 저장 결과 안내 뒤에 붙일 문장. 영향을 받은 전투 프리셋이 없으면 "". */
export function linkedPresetNote(linked: LinkedCombatPresetChanges | undefined): string {
  const notes = [
    linked?.updated.length ? `연결한 전투 프리셋 ${linked.updated.length}개에도 반영했어요.` : "",
    linked?.unlinked.length
      ? `전투 프리셋 ${linked.unlinked.length}개는 연결만 풀리고 내용은 그대로예요.`
      : "",
  ].filter(Boolean);
  return notes.join(" ");
}
