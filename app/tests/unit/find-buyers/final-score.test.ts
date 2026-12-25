import { expect, test } from "vitest";
import { businessKinds, buySignals, neverBuys } from "@/lib/find-buyers/business-kinds";
import { finalScore } from "@/lib/find-buyers/final-score";

test("a kind that never buys stays at 3 or lower, whatever else is said", () => {
  for (const kind of businessKinds.filter(neverBuys)) {
    expect(finalScore({ kind, could_buy: "yes", signals: [...buySignals] }, 10), kind).toBeLessThanOrEqual(3);
  }
  for (const kind of businessKinds) expect(finalScore({ kind, could_buy: "no", signals: [...buySignals] }, 10), kind).toBeLessThanOrEqual(3);
});

test("a small own brand that sells the product scores high, even when the AI doubts the fit", () => {
  const brand = { kind: "own_brand", could_buy: "yes", signals: ["own_label", "similar_products", "small_company", "contact_details"] } as const;
  expect(finalScore({ ...brand, signals: [...brand.signals] }, 9)).toBe(10);
  expect(finalScore({ ...brand, signals: [...brand.signals] }, 4)).toBeGreaterThanOrEqual(8);
});

test("a maybe is never saved with the good ones, and every score is a whole number from 1 to 10", () => {
  for (const kind of businessKinds) {
    for (const fit of [null, 1, 5, 10]) {
      for (const signals of [[], [...buySignals]]) {
        for (const could_buy of ["yes", "maybe", "no"] as const) {
          const score = finalScore({ kind, could_buy, signals }, fit);
          expect(Number.isInteger(score) && score >= 1 && score <= 10).toBe(true);
          if (could_buy === "maybe") expect(score).toBeLessThan(7);
        }
      }
    }
  }
});
