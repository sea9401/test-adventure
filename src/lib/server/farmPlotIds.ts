import { FARM_MAX_PLOT_COUNT } from "@/adventure/v2/farm";

// 농장 요청 본문에서 칸 목록을 읽는다. plotIds 목록(일괄 작업) 또는 plotId 하나를 받는다.
// 목록은 중복을 지우고, 비었거나 최대 칸 수를 넘거나 문자열이 아닌 값이 섞이면 null.
export function parseFarmPlotIds(
  body: { plotId?: unknown; plotIds?: unknown } | null,
): string[] | null {
  if (Array.isArray(body?.plotIds)) {
    const ids = [...new Set(body.plotIds)];
    if (
      ids.length === 0 ||
      ids.length > FARM_MAX_PLOT_COUNT ||
      !ids.every((id): id is string => typeof id === "string" && id.length > 0)
    ) {
      return null;
    }
    return ids;
  }
  return typeof body?.plotId === "string" && body.plotId ? [body.plotId] : null;
}
