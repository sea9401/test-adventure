"use client";

import { useRouter } from "next/navigation";
import { useGameState } from "@/adventure/v2/GameStateProvider";
import { V2TownHome, type TownAction } from "@/adventure/v2/V2TownHome";
import { useHubMenuStatus } from "@/adventure/v2/useHubMenuStatus";

// /town — 마을 탭 home. 협회/통합 교환소/생활 시설 진입.
export default function TownPage() {
  const router = useRouter();
  const menuStatus = useHubMenuStatus();
  const { gameStateLoaded, viewerGuildId } = useGameState();
  return (
    <V2TownHome
      menuStatus={menuStatus}
      gameStateLoaded={gameStateLoaded}
      viewerGuildId={viewerGuildId}
      onAction={(a: TownAction) => {
        switch (a.kind) {
          case "open-association":
            router.push("/town/association");
            break;
          case "open-healing":
            router.push("/town/healing");
            break;
          case "open-exchange":
            router.push("/town/exchange");
            break;
          case "open-coin-shop":
            router.push("/town/coin-shop");
            break;
          case "open-smithy":
            router.push("/town/smithy");
            break;
          case "open-farm":
            router.push("/town/farm");
            break;
          case "open-kitchen":
            router.push("/town/kitchen");
            break;
          case "open-bank":
            router.push("/town/bank");
            break;
          case "open-map":
            router.push("/map");
            break;
          case "open-life-workshop":
            router.push("/town/life-workshop");
            break;
        }
      }}
    />
  );
}
