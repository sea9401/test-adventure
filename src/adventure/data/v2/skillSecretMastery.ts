// 탐색 숙련과 탐색 포인트(설계 7.2). 숙련은 사냥에서 떨어진 비결로만 오른다.
//   숙련 점수와 필요량은 측정 전 시작값이다.
import type { SkillSecretSave } from "./skillSecretSave";
import type { SkillSecretGrade } from "./skillSecrets";

/** 처음부터 가진 탐색 포인트. 한 무리의 탐색과 표적 지정을 찍을 수 있다. */
export const SECRET_START_POINTS = 2;
/** 가지를 모두 찍는 데 드는 포인트(12무리 × 4칸). 포인트는 여기서 멈춘다. */
export const SECRET_BRANCH_POINT_CAP = 48;
/** 사냥에서 얻은 비결 하나가 올리는 숙련. */
export const SECRET_MASTERY_SCORE: Record<SkillSecretGrade, number> = { low: 1, mid: 3, high: 10, apex: 50 };

/** k번째 추가 포인트 하나에 드는 숙련. */
const masteryForExtraPoint = (k: number) => 4 + k;

export type SecretMasteryProgress = {
  /** 지금까지 얻은 탐색 포인트(처음 2 포함). */
  points: number;
  /** 다음 포인트를 향해 쌓인 숙련. */
  intoNext: number;
  /** 다음 포인트에 드는 숙련. 포인트를 다 얻었으면 0. */
  needNext: number;
};

export function secretMasteryProgress(mastery: number): SecretMasteryProgress {
  let left = Number.isFinite(mastery) && mastery > 0 ? Math.floor(mastery) : 0;
  let points = SECRET_START_POINTS;
  while (points < SECRET_BRANCH_POINT_CAP) {
    const need = masteryForExtraPoint(points - SECRET_START_POINTS + 1);
    if (left < need) return { points, intoNext: left, needNext: need };
    left -= need;
    points += 1;
  }
  return { points, intoNext: 0, needNext: 0 };
}

export function secretPointsForMastery(mastery: number): number {
  return secretMasteryProgress(mastery).points;
}

/** 사냥에서 떨어진 비결 하나의 숙련을 더한다. 합성·제작·거래·분해에서는 부르지 않는다. */
export function grantSecretMastery(save: SkillSecretSave, grade: SkillSecretGrade): SkillSecretSave {
  return { ...save, mastery: save.mastery + SECRET_MASTERY_SCORE[grade] };
}
