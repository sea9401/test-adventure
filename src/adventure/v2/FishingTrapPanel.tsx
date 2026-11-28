"use client";

import type { FishingSpotId } from "@/adventure/data/v2/fishingSpots";
import { FishingTrapCard } from "./FishingTrapCard";
import type { useFishingTrap } from "./useFishingTrap";

// 낚시터 화면의 낚시 판 아래에 붙는 통발. 낚시 판과 같은 폭을 쓰고, 결과 화면에서 뜨는
// "다시 던지기" 고정 버튼에 카드 끝이 가리지 않도록 아래를 비워 둔다.
// 통발 상태는 낚시 판(손낚시 잠금)과 같이 쓰므로 화면이 들고 내려 준다.
export function FishingTrapPanel({
  spotId,
  state,
}: {
  spotId: FishingSpotId;
  state: ReturnType<typeof useFishingTrap>;
}) {
  const { trap, result, loading, place, collect } = state;
  return (
    <div className="mx-auto mb-20 w-[calc(100%-1rem)] max-w-[720px] sm:w-[calc(100%-2rem)]">
      <FishingTrapCard
        // 보고 있는 낚시터가 바뀌면 놓을 곳의 처음 값도 그 낚시터로 맞춘다.
        key={spotId}
        trap={trap}
        result={result}
        loading={loading}
        defaultSpotId={spotId}
        onPlace={place}
        onCollect={collect}
      />
    </div>
  );
}
