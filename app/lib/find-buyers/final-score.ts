import { goodScore } from "./choices";
import { neverBuys, type BusinessJudgement, type BusinessKind } from "./business-kinds";

export const highestForNoBuyer = 3;
const highestForMaybe = goodScore - 1;

const startsAt: Record<BusinessKind, number> = {
  own_brand: 7, shop: 6, team_or_club_supplier: 7, print_or_promo: 6, uniform_or_workwear: 7, distributor: 6, medical_supplier: 6,
  manufacturer_competitor: 1, marketplace: 1, directory_or_article: 1, big_chain: 2, service_only: 1, not_a_business: 1, unclear: 4,
};

/**
 * The one score the owner sees. The kind of business and the signals count twice, the opinion of the AI about the fit counts once,
 * so a website can never talk itself into a high score.
 */
export function finalScore({ kind, could_buy, signals }: Omit<BusinessJudgement, "evidence">, fit: number | null): number {
  const has = (signal: BusinessJudgement["signals"][number]) => signals.includes(signal);
  if (could_buy === "no" || neverBuys(kind)) return Math.min(startsAt[kind], highestForNoBuyer);

  let points = startsAt[kind];
  points += has("similar_products") ? 1 : -2;
  for (const signal of ["own_label", "asks_for_suppliers", "custom_work", "small_company", "newly_launched"] as const) {
    if (has(signal)) points += 1;
  }
  if (!has("contact_details")) points -= 1;
  points = Math.min(Math.max(points, 1), 10);
  const score = Math.round((points * 2 + (fit ?? points)) / 3);
  return could_buy === "yes" ? score : Math.min(score, highestForMaybe);
}
