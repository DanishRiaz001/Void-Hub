import { isQuantity, toCents, totalCents } from "./money";

export type PriceLevel = { min_quantity: number; unit_price: string | number };

export type SuggestedPrice =
  | { ok: true; quantity: number; levelQuantity: number; unitCents: number; totalCents: number }
  | { ok: false; reason: "bad_quantity" | "no_levels" | "below_smallest_level" | "price_missing"; message: string };

export function suggestPrice(levels: PriceLevel[], quantity: number): SuggestedPrice {
  const refuse = (reason: Extract<SuggestedPrice, { ok: false }>["reason"], message: string): SuggestedPrice => ({
    ok: false,
    reason,
    message,
  });
  if (!isQuantity(quantity)) return refuse("bad_quantity", "The quantity must be a whole number, 1 or more.");
  if (levels.length === 0) return refuse("no_levels", "This product has no prices yet. Add them in Products.");

  const reached = levels.filter((level) => level.min_quantity <= quantity);
  if (reached.length === 0) {
    const smallest = Math.min(...levels.map((level) => level.min_quantity));
    return refuse("below_smallest_level", `No price for this quantity. The smallest priced quantity is ${smallest} pieces.`);
  }
  const level = reached.reduce((best, next) => (next.min_quantity > best.min_quantity ? next : best));
  const unitCents = toCents(level.unit_price);
  if (unitCents === 0) {
    return refuse("price_missing", `The price for ${level.min_quantity} pieces is 0. Enter the real price in Products.`);
  }
  return { ok: true, quantity, levelQuantity: level.min_quantity, unitCents, totalCents: totalCents(unitCents, quantity) };
}
