"use client";

import { useEffect, useState } from "react";
import type { SeasonPassView } from "@/adventure/data/v2/seasonPass";
import { loadHomeQuestSnapshot } from "./homeQuestSnapshot";
import { SeasonPassEntry } from "./SeasonPassEntry";

/**
 * 홈의 시즌 패스 줄. 지금 단계와 받을 보상 수를 보여 주고, 누르면 시즌 패스 화면으로 간다.
 * 불러오는 동안과 실패했을 때는 아무것도 그리지 않아 홈에 빈 칸을 남기지 않는다.
 */
export function SeasonPassHomeWidget() {
  const [view, setView] = useState<SeasonPassView | null>(null);

  useEffect(() => {
    let alive = true;
    void loadHomeQuestSnapshot().then((snapshot) => {
      if (alive && snapshot?.seasonPass) setView(snapshot.seasonPass);
    });
    return () => {
      alive = false;
    };
  }, []);

  return view ? <SeasonPassEntry view={view} /> : null;
}
