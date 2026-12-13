import { describe, expect, it } from "vitest";
import { MUSEUN_COIN_PACKAGES } from "@/adventure/data/v2/adventureSupport";
import {
  GOOGLE_PLAY_COIN_PRODUCTS,
  findGooglePlayCoinProduct,
} from "./googlePlayCoinProducts";

describe("Google Play coin products", () => {
  it("sells the same four fixed packs as the web, 10% higher", () => {
    expect(GOOGLE_PLAY_COIN_PRODUCTS).toEqual([
      { sku: "coin_1000", coins: 1_000, priceKrw: 11_000 },
      { sku: "coin_2000", coins: 2_000, priceKrw: 22_000 },
      { sku: "coin_3000", coins: 3_000, priceKrw: 33_000 },
      { sku: "coin_5000", coins: 5_000, priceKrw: 55_000 },
    ]);
    expect(GOOGLE_PLAY_COIN_PRODUCTS.map((item) => [item.sku, item.coins])).toEqual(
      MUSEUN_COIN_PACKAGES.map((item) => [item.id, item.coins]),
    );
  });

  it("keeps the per-coin refund amount a whole number of won", () => {
    for (const item of GOOGLE_PLAY_COIN_PRODUCTS) {
      expect(item.priceKrw % item.coins).toBe(0);
    }
  });

  it("finds a product by its Play product id and rejects anything else", () => {
    expect(findGooglePlayCoinProduct("coin_3000")?.coins).toBe(3_000);
    expect(findGooglePlayCoinProduct("coin_custom")).toBeNull();
    expect(findGooglePlayCoinProduct("")).toBeNull();
  });
});
