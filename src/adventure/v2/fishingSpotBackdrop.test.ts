import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FISHING_SPOT_IDS, isFishingSpotId } from "@/adventure/data/v2/fishingSpots";
import { FISHING_POND_SRC } from "./fishingCanvasDrawing";
import { FISHING_SPOT_BACKDROP_SRC, fishingSpotBackdropSrc } from "./fishingSpotBackdrop";

describe("fishingSpotBackdropSrc", () => {
  it("falls back to the shared pond when the spot is unknown or has no picture yet", () => {
    expect(fishingSpotBackdropSrc(null)).toBe(FISHING_POND_SRC);
    expect(fishingSpotBackdropSrc(undefined)).toBe(FISHING_POND_SRC);
    for (const spotId of FISHING_SPOT_IDS) {
      expect(fishingSpotBackdropSrc(spotId)).toBe(
        FISHING_SPOT_BACKDROP_SRC[spotId] ?? FISHING_POND_SRC,
      );
    }
  });

  it("gives every fishing spot its own picture", () => {
    const sources = FISHING_SPOT_IDS.map((spotId) => fishingSpotBackdropSrc(spotId));
    expect(new Set(sources).size).toBe(FISHING_SPOT_IDS.length);
  });

  it("keeps the village pier on the pond picture it was drawn for", () => {
    expect(fishingSpotBackdropSrc("village_pier")).toBe(FISHING_POND_SRC);
  });

  it("names every spot picture after its spot id and ships the file", () => {
    for (const [spotId, src] of Object.entries(FISHING_SPOT_BACKDROP_SRC)) {
      expect(isFishingSpotId(spotId)).toBe(true);
      if (src === FISHING_POND_SRC) continue;
      expect(src).toBe(`/images/ui/fishing-spot-${spotId}.webp`);
      expect(existsSync(path.join(process.cwd(), "public", src))).toBe(true);
    }
  });
});
