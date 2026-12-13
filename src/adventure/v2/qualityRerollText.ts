// 품질 재굴림권 화면 문구 — 가방의 장비 상세 창에서 쓴다.

export function qualityRerollConfirmMessage(
  itemName: string,
  quality: number,
  tickets: number,
): string {
  return [
    `${itemName}의 품질을 다시 굴립니다.`,
    `지금 품질 ${quality}% 이상에서만 나오며, 내려가지 않습니다.`,
    `품질 재굴림권 1장을 씁니다. (보유 ${tickets.toLocaleString()}장)`,
  ].join("\n");
}

export function qualityRerollResultMessage(
  itemName: string,
  before: number,
  after: number,
): string {
  return after > before
    ? `${itemName} 품질 ${before}% → ${after}%`
    : `${itemName} 품질 ${before}% 그대로 (더 높은 값이 나오지 않았습니다)`;
}

export function qualityRerollErrorMessage(error: string): string {
  switch (error) {
    case "no_ticket":
      return "품질 재굴림권이 없습니다";
    case "max_quality":
      return "품질 100%인 장비에는 쓸 수 없습니다";
    case "no_quality":
      return "품질이 없는 장비에는 쓸 수 없습니다";
    case "not_owned":
    case "unknown_item":
      return "보유 장비를 찾을 수 없습니다";
    case "rate_limited":
      return "잠시 뒤에 다시 시도해 주세요";
    default:
      return error;
  }
}
