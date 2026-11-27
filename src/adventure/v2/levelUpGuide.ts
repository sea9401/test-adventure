// 첫 레벨 업 안내 창을 언제 띄울지.
//   새로 온 모험가는 처음 몇 분 동안 사냥 화면에서 눈을 떼지 않게 한다. 안내 창은 그 구간을 지난 뒤 한 번만 띄운다.
export const LEVEL_UP_GUIDE_MIN_LEVEL = 5;

export function shouldShowLevelUpGuide(input: {
  levelsGained: number;
  /** 이번 사냥 뒤의 레벨. */
  levelAfter: number;
  tutorialEnabled: boolean;
  alreadySeen: boolean;
}): boolean {
  return (
    input.levelsGained > 0 &&
    input.levelAfter >= LEVEL_UP_GUIDE_MIN_LEVEL &&
    input.tutorialEnabled &&
    !input.alreadySeen
  );
}
