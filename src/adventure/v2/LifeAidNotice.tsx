import {
  LIFE_CRAFTING_RECIPES,
  lifeAidStatusForGrade,
  switchLifeAidForGrade,
  type LifeAidActivity,
  type LifeCraftingState,
  type LifeFinishedItemId,
} from "./lifeCrafting";

function aidName(itemId: LifeFinishedItemId): string {
  return (
    LIFE_CRAFTING_RECIPES.find((recipe) => recipe.outputId === itemId)?.name ??
    itemId
  );
}

/** 이번 등급에서 보조품이 어떻게 적용되는지 한 줄로 만든다. 켜 둔 보조품이 없으면 null. */
export function lifeAidNoticeText(
  aids: LifeCraftingState,
  activity: LifeAidActivity,
  grade: number,
): { text: string; applied: boolean } | null {
  // 시작할 때 서버가 하는 전환을 그대로 미리 계산한다.
  const switched = switchLifeAidForGrade(aids, activity, grade);
  const status = lifeAidStatusForGrade(switched.state, activity, grade);
  if (status.kind === "none") return null;
  if (status.kind === "paused") {
    return { text: `보조품: ${aidName(status.itemId)} 사용 꺼짐`, applied: false };
  }
  if (status.kind === "mismatch") {
    return {
      text: `보조품 미적용: 켜 둔 ${aidName(status.itemId)} (${status.gradeMin}~${status.gradeMax}등급용), 이 등급에 맞는 보조품 없음`,
      applied: false,
    };
  }
  const uses = `남은 성공 ${status.remainingUses.toLocaleString("ko-KR")}회`;
  return {
    text: switched.switchedTo
      ? `보조품: 시작하면 등급에 맞는 ${aidName(status.itemId)} 사용 · ${uses}`
      : `보조품: ${aidName(status.itemId)} 적용 · ${uses} · 여분 ${status.spare.toLocaleString("ko-KR")}개`,
    applied: true,
  };
}

/** 벌목·채광 화면의 보조품 한 줄(건의 #920). 등급이 달라 적용되지 않을 때 알려 준다. */
export function LifeAidNotice({
  aids,
  activity,
  grade,
  className = "",
}: {
  aids?: LifeCraftingState | null;
  activity: LifeAidActivity;
  grade: number;
  className?: string;
}) {
  const notice = aids ? lifeAidNoticeText(aids, activity, grade) : null;
  if (!notice) return null;
  return (
    <div
      data-testid="life-aid-notice"
      className={`text-xs ${
        notice.applied
          ? "text-zinc-600 dark:text-zinc-300"
          : "font-semibold text-rose-600 dark:text-rose-400"
      } ${className}`}
    >
      {notice.text}
    </div>
  );
}
