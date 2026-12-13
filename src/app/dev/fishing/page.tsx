import { notFound } from "next/navigation";
import { getFishingSpot, isFishingSpotId } from "@/adventure/data/v2/fishingSpots";
import { FishingHarness } from "./FishingHarness";

// staging(IS_STAGING=true) 또는 dev 빌드에서만 노출. 라이브 prod 는 404.
// `?spot=<낚시터 id>`로 낚시터별 화면(이름·배경 그림)을 본다.
export default async function FishingDevPage({
  searchParams,
}: {
  searchParams: Promise<{ spot?: string | string[] }>;
}) {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.IS_STAGING !== "true"
  ) {
    notFound();
  }
  const { spot } = await searchParams;
  const spotId = typeof spot === "string" && isFishingSpotId(spot) ? spot : null;
  return <FishingHarness fishingSpot={spotId ? getFishingSpot(spotId) : undefined} />;
}
