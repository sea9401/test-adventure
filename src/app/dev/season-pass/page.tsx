"use client";

import { useEffect, useState } from "react";
import {
  claimSeasonPass,
  seasonPassSeasonById,
  seasonPassView,
  type SeasonPassSave,
} from "@/adventure/data/v2/seasonPass";
import { SeasonPassView } from "@/adventure/v2/SeasonPassView";

// 시즌 패스 화면 미리보기. /api/v2/season-pass 요청을 이 페이지 안의 예시 상태로 응답한다.
//   모두 받기는 실제 규칙 함수로 계산한다(서버 없이 이 탭 안에서만 바뀐다).
//   ?state=premium  프리미엄 패스를 산 계정
//   ?state=newbie   신규 모험가 줄이 있는 계정
//   ?state=late     51단계를 넘긴 프리미엄 계정(주화만 주는 구간)
//   ?state=before   첫 시즌 전

const SEASON = seasonPassSeasonById("s1")!;
// 시즌 1의 20일째. 미리보기는 늘 이 시각으로 계산한다.
const NOW = SEASON.startsAt + 19 * 86_400_000 + 12 * 3_600_000;

let save: SeasonPassSave = { seasons: [] };
let now = NOW;
let coins = 3450;
let installed = false;

function sample(state: string | null) {
  now = state === "before" ? SEASON.startsAt - 5 * 86_400_000 : NOW;
  coins = 3450;
  save =
    state === "before"
      ? { seasons: [] }
      : {
          seasons: [
            {
              seasonId: "s1",
              xp: state === "late" ? 5360 : 1260,
              premium: state === "premium" || state === "late",
              newbie: state === "newbie",
              claimed: {
                basic: state === "late" ? 51 : 10,
                premium: state === "late" ? 50 : state === "premium" ? 10 : 0,
                newbie: state === "newbie" ? 10 : 0,
              },
              credited: { daily: null, weekly: null },
            },
          ],
        };
}

function installMockFetch() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/api/v2/season-pass")) return realFetch(input, init);
    if (url.includes("/claim")) {
      const claimed = claimSeasonPass(save, now);
      if (claimed.grants.length === 0) {
        return Response.json(
          { ok: false, error: "nothing_to_claim", ...seasonPassView(save, now) },
          { status: 400 },
        );
      }
      save = claimed.save;
      const granted = {
        coins: claimed.grants.reduce((total, grant) => total + grant.coins, 0),
        items: claimed.grants.flatMap((grant) => grant.items),
      };
      coins += granted.coins;
      return Response.json({ ok: true, coins, granted, ...seasonPassView(save, now) });
    }
    return Response.json({ ok: true, coins, ...seasonPassView(save, now) });
  };
}

export default function SeasonPassPreview() {
  const [previewNow, setPreviewNow] = useState<number | null>(null);
  useEffect(() => {
    sample(new URLSearchParams(window.location.search).get("state"));
    installMockFetch();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 주소 옵션을 읽은 뒤 한 번만 그린다
    setPreviewNow(now);
  }, []);
  return previewNow === null ? null : <SeasonPassView previewNow={previewNow} />;
}
