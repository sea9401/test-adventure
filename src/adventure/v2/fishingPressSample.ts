// 챔질 입력이 어떤 모양으로 들어왔는지(종류·누른 자리·누르고 있던 시간).
// 운영 기록 전용이다. 판정·보상·대기 시간에는 쓰지 않는다.

export const FISHING_POINTER_KINDS = ["mouse", "touch", "pen"] as const;
export type FishingPointerKind = (typeof FISHING_POINTER_KINDS)[number];
export type FishingPressKind = FishingPointerKind | "key";

export type FishingPressSample = {
  kind: FishingPressKind;
  /** 화면 안에서 누른 자리(px). 키 입력에는 없다. */
  x?: number;
  y?: number;
  /** 누르기 시작해서 뗄 때까지 걸린 시간. 키 입력에는 없다. */
  holdMs?: number;
};

const MAX_COORDINATE_PX = 20_000;
const MAX_HOLD_MS = 10_000;

export function isFishingPointerKind(value: unknown): value is FishingPointerKind {
  return FISHING_POINTER_KINDS.includes(value as FishingPointerKind);
}

function boundedInt(value: unknown, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= 0 && rounded <= max ? rounded : null;
}

export function parseFishingPressSample(
  raw: unknown,
): FishingPressSample | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (r.kind === "key") return { kind: "key" };
  if (!isFishingPointerKind(r.kind)) return undefined;
  const sample: FishingPressSample = { kind: r.kind };
  const x = boundedInt(r.x, MAX_COORDINATE_PX);
  const y = boundedInt(r.y, MAX_COORDINATE_PX);
  if (x !== null && y !== null) {
    sample.x = x;
    sample.y = y;
  }
  const holdMs = boundedInt(r.holdMs, MAX_HOLD_MS);
  if (holdMs !== null) sample.holdMs = holdMs;
  return sample;
}
