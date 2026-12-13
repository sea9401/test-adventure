import { type FishingSpotId } from "@/adventure/data/v2/fishingSpots";
import { FISHING_POND_SRC } from "./fishingCanvasDrawing";

// 낚시터마다 다른 배경 그림. 그림이 없는 낚시터(새로 추가한 곳)는 연못 그림을 쓴다.
// 새 그림은 `public/images/ui/fishing-spot-<낚시터 id>.webp`로 넣고 여기에 한 줄 추가한다.
// 구도는 연못 그림과 맞춘다: 16:9, 수면이 화면 높이의 절반쯤에서 시작하고 아래 절반은 물.
export const FISHING_SPOT_BACKDROP_SRC: Partial<Record<FishingSpotId, string>> = {
  // 연못과 나무 선착장 그림이라 마을 선착장 그대로다.
  village_pier: FISHING_POND_SRC,
  reed_wetlands: "/images/ui/fishing-spot-reed_wetlands.webp",
  rocky_coast: "/images/ui/fishing-spot-rocky_coast.webp",
  mist_lake: "/images/ui/fishing-spot-mist_lake.webp",
  black_tideflat: "/images/ui/fishing-spot-black_tideflat.webp",
  rapid_gorge: "/images/ui/fishing-spot-rapid_gorge.webp",
};

export function fishingSpotBackdropSrc(
  spotId: FishingSpotId | null | undefined,
): string {
  return (spotId && FISHING_SPOT_BACKDROP_SRC[spotId]) || FISHING_POND_SRC;
}
