// 측정 전용: 환경 변수 SIM_SECRET_SCALE=k를 주면 모든 룬 종류의 등급 범위를 기준점에서 k배로 넓힌다.
//   게임 코드의 상수는 그대로이고, 이 모듈을 가져온 프로세스 안에서만 바뀐다(저장 해석이 수치를 범위로 자르므로
//   측정 프로세스마다 같은 배율을 줘야 한다).
//   기준점: 하급 최솟값이 극의 최댓값의 15% 이하이면 0(강화형 "n% 더"), 아니면 하급 최솟값(본전값 근처).
//   12-13 밤 세 칸 합 한도를 +20%로 올릴 때 이 규칙(k=2)으로 종류표의 범위를 다시 썼다. 확률이 이미 100%에 닿는 삼침·열상,
//   수치로 줄일 수 없는 예외 넷(반극·참풍·정풍·마류)은 그대로 두고, 풍안·멸려는 100%에서 잘랐다. 다시 재 상한을 넘은
//   관마·반석·철옹·여세·귀류는 같은 규칙으로 1.2~1.75배만 늘렸다(보고서 3.11절).
//   12-22 하급·중급·상급 자리를 위로 옮긴 뒤로는 하급 최솟값이 본전값 근처가 아니다. 기준점은 옮기기 전 하급 최솟값
//   (skillSecretLegacyRanges.ts)으로 잡는다(보고서 3.12절).
import { SKILL_SECRET_LEGACY_RANGES } from "../src/adventure/data/v2/skillSecretLegacyRanges";
import { SKILL_SECRET_GRADES, SKILL_SECRET_KINDS, type SkillSecretKind } from "../src/adventure/data/v2/skillSecrets";

type Range = readonly [number, number];

export function skillSecretScaleBase(kind: Pick<SkillSecretKind, "id" | "ranges">): number {
  const low = SKILL_SECRET_LEGACY_RANGES[kind.id]?.low?.[0] ?? kind.ranges.low[0];
  return low <= kind.ranges.apex[1] * 0.15 ? 0 : low;
}

/** 범위 하나를 기준점에서 k배로 넓힌다. 단위(1 또는 0.1)로 반올림하고 0.1보다 작아지지 않게 한다. */
export function scaleSkillSecretRange(range: Range, base: number, k: number, step: number): [number, number] {
  const round = (value: number) => (step === 1 ? Math.round(value) : Math.round(value * 10) / 10);
  const floor = step === 1 ? 1 : 0.1;
  const lo = Math.max(floor, round(base + k * (range[0] - base)));
  const hi = Math.max(lo, round(base + k * (range[1] - base)));
  return [lo, hi];
}

export function scaleAllSkillSecretRanges(k: number): void {
  for (const kind of SKILL_SECRET_KINDS) {
    const base = skillSecretScaleBase(kind);
    const ranges = kind.ranges as Record<(typeof SKILL_SECRET_GRADES)[number], Range>;
    for (const grade of SKILL_SECRET_GRADES) ranges[grade] = scaleSkillSecretRange(ranges[grade], base, k, kind.step);
  }
}

const scale = Number(process.env.SIM_SECRET_SCALE);
if (Number.isFinite(scale) && scale > 0 && scale !== 1) {
  scaleAllSkillSecretRanges(scale);
  console.error(`룬 범위 배율 ${scale} 적용(측정 전용)`);
}
