import type { SeasonPassView } from "@/adventure/data/v2/seasonPass";
import type { QuestView } from "@/adventure/data/v2/v2Quests";
import type { RepeatBundleView } from "@/adventure/data/v2/v2RepeatQuests";

/** 홈의 퀘스트 카드와 시즌 패스 줄이 함께 읽는 퀘스트 조회 응답. */
export type HomeQuestSnapshot = {
  ok?: boolean;
  quests?: QuestView[];
  current?: QuestView | null;
  repeat?: { dailyBundle: RepeatBundleView; weeklyBundle: RepeatBundleView };
  trackedQuestId?: string | null;
  seasonPass?: SeasonPassView | null;
};

let inFlight: Promise<HomeQuestSnapshot | null> | null = null;

/**
 * 퀘스트 조회를 부른다. 홈의 위젯 둘이 같은 때 요청하면 한 번만 보내고 응답을 같이 쓴다
 * (조회할 때마다 서버가 시즌 패스 경험치를 맞추므로 두 번 부르지 않는다). 응답을 기억해 두지는
 * 않아서, 끝난 뒤의 요청은 새로 보낸다. 실패하면 null.
 */
export function loadHomeQuestSnapshot(): Promise<HomeQuestSnapshot | null> {
  if (inFlight) return inFlight;
  const request: Promise<HomeQuestSnapshot | null> = fetch("/api/v2/me/quests")
    .then((response) => response.json())
    .then((json: HomeQuestSnapshot | null) => (json?.ok ? json : null))
    .catch(() => null)
    .finally(() => {
      if (inFlight === request) inFlight = null;
    });
  inFlight = request;
  return request;
}
